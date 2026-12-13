import { db } from '@/db/database';
import {
  auth,
  removeExtensionFromCloud,
  syncExtensionToCloud,
} from '@/services/firebase';
import {
  CinemetaProvider,
  StremioProviderAdapter,
  getBuiltinProviders,
  manifestToProvider,
  providerMediaItemToMediaItem,
  providerStreamLinkToSourceStream,
} from '@/services/providerEngine';
import type { MediaItem, ProviderManifest, SourceStream, StreamQuality } from '@/types';

export { getBuiltinProviders, manifestToProvider } from '@/services/providerEngine';
export type {
  Provider,
  ProviderEpisode,
  ProviderMediaDetails,
  ProviderMediaItem,
  ProviderStreamLink,
} from '@/services/providerEngine';

export interface MergedSearchResult {
  item: MediaItem;
  matchedProviders: Array<{ id: string; name: string; quality: StreamQuality }>;
  score: number;
}

export interface ProviderSearchReport {
  providerId: string;
  providerName: string;
  ok: boolean;
  count: number;
  error?: string;
}

export interface LiveCatalogSection {
  id: string;
  title: string;
  items: MediaItem[];
}

interface RawDiscoverCard {
  id: string;
  imdbId?: string;
  archiveId?: string;
  titleTa: string;
  titleEn: string;
  kind?: 'movie' | 'series';
  year?: number;
  rating?: number;
  language?: 'Tamil' | 'English' | 'Hindi';
  genres?: string[];
  cast?: string[];
  director?: string;
  synopsis?: string;
  posterUrl?: string;
  backdropUrl?: string;
  logoUrl?: string;
  ytTrailerId?: string;
  streamUrl?: string;
  streamType?: 'hls' | 'mp4';
  recentlyAdded?: boolean;
  sourceBadge?: string;
}

function qualityScore(q: StreamQuality): number {
  if (q === '1080p' || q === 'HLS') return 30;
  if (q === '720p') return 20;
  return 10;
}

function normalizeKey(titleEn: string, year: number): string {
  return `${titleEn.toLowerCase().replace(/[^a-z0-9]/g, '')}:${year}`;
}

export function isSfwSafe(_text: string): boolean {
  return true;
}

export function mapDiscoverCardToMediaItem(card: RawDiscoverCard): MediaItem {
  const titleTa = card.titleTa || card.titleEn || card.id;
  const titleEn = card.titleEn || card.titleTa || card.id;
  const lang = card.language === 'Hindi' || card.language === 'English' ? card.language : 'Tamil';
  return {
    id: card.id,
    imdbId: card.imdbId,
    archiveId: card.archiveId,
    titleTa,
    titleEn,
    kind: card.kind === 'series' ? 'series' : 'movie',
    year: card.year || 2024,
    durationSec: 7500,
    rating: card.rating || 7.8,
    language: lang,
    genres: card.genres && card.genres.length > 0 ? card.genres : ['Cinema'],
    cast: card.cast || [],
    director: card.director || 'Cinema Feature',
    synopsisTa: card.synopsis || `${titleTa} (${card.year || 2024})`,
    synopsisEn: card.synopsis || `${titleEn} (${card.year || 2024})`,
    posterUrl: card.posterUrl,
    backdropUrl: card.backdropUrl,
    logoUrl: card.logoUrl,
    ytTrailerId: card.ytTrailerId,
    streamUrl: card.streamUrl,
    streamType: card.streamType,
    recentlyAdded: Boolean(card.recentlyAdded),
    sourceBadge: card.sourceBadge,
    accentColor: '#16A34A',
    sourcesCount: card.streamUrl || card.archiveId ? 2 : 1,
    qualities: card.streamType === 'hls' ? ['HLS', '720p'] : ['1080p', '720p'],
  };
}

export async function ensureMediaPersisted(item: MediaItem): Promise<void> {
  const existing = await db.media.get(item.id);
  if (existing) {
    await db.media.put({
      ...item,
      inWatchlist: existing.inWatchlist ?? item.inWatchlist,
      episodes: item.episodes ?? existing.episodes,
    });
  } else {
    await db.media.put(item);
  }
}

export async function fetchLiveMediaMeta(item: MediaItem): Promise<MediaItem> {
  const imdbId = item.imdbId || (item.id.startsWith('tt') ? item.id : undefined);
  if (!imdbId || !/^tt\d{4,12}$/i.test(imdbId)) return item;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return item;
  if (item.kind === 'series' && item.episodes && item.episodes.length > 0 && item.ytTrailerId) {
    return item;
  }
  try {
    const kind = item.kind === 'series' ? 'series' : 'movie';
    const res = await fetch(
      `/api/catalog/meta?imdbId=${encodeURIComponent(imdbId)}&kind=${kind}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return item;
    const meta = (await res.json()) as {
      description?: string;
      cast?: string[];
      director?: string;
      ytTrailerId?: string;
      episodes?: MediaItem['episodes'];
    };
    const enriched: MediaItem = {
      ...item,
      synopsisTa: meta.description || item.synopsisTa,
      synopsisEn: meta.description || item.synopsisEn,
      cast: meta.cast && meta.cast.length > 0 ? meta.cast : item.cast,
      director: meta.director || item.director,
      ytTrailerId: meta.ytTrailerId || item.ytTrailerId,
      episodes:
        meta.episodes && meta.episodes.length > 0
          ? meta.episodes
          : item.episodes,
    };
    await ensureMediaPersisted(enriched);
    return enriched;
  } catch {
    return item;
  }
}

export async function fetchLiveDiscoverCatalog(): Promise<{
  hero: MediaItem | null;
  sections: LiveCatalogSection[];
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { hero: null, sections: [] };
  }
  const res = await fetch('/api/catalog/discover', {
    cache: 'no-cache',
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    hero?: RawDiscoverCard | null;
    sections?: Array<{ id: string; title: string; items: RawDiscoverCard[] }>;
  };

  const hero = data.hero ? mapDiscoverCardToMediaItem(data.hero) : null;
  const sections: LiveCatalogSection[] = (data.sections || [])
    .map((sec) => ({
      id: sec.id,
      title: sec.title,
      items: (sec.items || []).map(mapDiscoverCardToMediaItem),
    }))
    .filter((s) => s.items.length > 0);

  return { hero, sections };
}

export async function fetchProviderHomePage(
  manifest: ProviderManifest | null,
  page: number
): Promise<MediaItem[]> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return [];
  const provider = manifest ? manifestToProvider(manifest) : new CinemetaProvider();
  const items = await provider.home(Math.max(1, page));
  return items.map((item) =>
    providerMediaItemToMediaItem(
      item,
      manifest?.language === 'English' ? 'English' : manifest?.language === 'Hindi' ? 'Hindi' : 'Tamil'
    )
  );
}

export async function searchLiveCatalog(rawQuery: string): Promise<MediaItem[]> {
  const q = rawQuery.trim();
  if (!q || (typeof navigator !== 'undefined' && !navigator.onLine)) return [];
  try {
    const res = await fetch(`/api/catalog/search?q=${encodeURIComponent(q)}`, {
      cache: 'no-cache',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: RawDiscoverCard[] };
    return (data.items || []).map(mapDiscoverCardToMediaItem);
  } catch {
    return [];
  }
}

export async function recordProviderSuccess(providerId: string): Promise<void> {
  const p = await db.providers.get(providerId);
  if (!p) return;
  const successCount = p.successCount + 1;
  const total = successCount + p.failCount;
  await db.providers.update(providerId, {
    successCount,
    consecutiveFailures: 0,
    reliability: Math.min(100, Math.round((successCount / Math.max(1, total)) * 100)),
  });
}

export async function recordProviderFailure(providerId: string): Promise<{ disabled: boolean }> {
  const p = await db.providers.get(providerId);
  if (!p) return { disabled: false };
  const failCount = p.failCount + 1;
  const consecutiveFailures = p.consecutiveFailures + 1;
  const shouldDisable = consecutiveFailures >= 3;
  const total = p.successCount + failCount;
  await db.providers.update(providerId, {
    failCount,
    consecutiveFailures,
    enabled: shouldDisable ? false : p.enabled,
    reliability: Math.max(10, Math.round((p.successCount / Math.max(1, total)) * 100)),
  });
  return { disabled: shouldDisable };
}

export async function searchAcrossProviders(
  rawQuery: string,
  options?: {
    kind?: string;
    tamilOnly?: boolean;
    yearDecade?: string;
    offlineOnly?: boolean;
    tmdbApiKey?: string;
  }
): Promise<{ results: MergedSearchResult[]; reports: ProviderSearchReport[] }> {
  const query = rawQuery.trim().toLowerCase();
  const [localMedia, allSources, providers, liveItems] = await Promise.all([
    db.media.toArray(),
    db.sources.toArray(),
    db.providers.toArray(),
    !options?.offlineOnly && rawQuery.trim().length >= 2
      ? searchLiveCatalog(rawQuery)
      : Promise.resolve([] as MediaItem[]),
  ]);

  const enabledProviders = options?.offlineOnly ? [] : providers.filter((p) => p.enabled);
  const reports: ProviderSearchReport[] = [];
  const bridgedCategoryCache = new Map<string, Promise<MediaItem[]>>();

  // Fan out to enabled native JSON, Stremio, and bridged CloudStream/meta providers in parallel
  const providerResponses = await Promise.allSettled(
    enabledProviders.map(async (prov) => {
      try {
        if (prov.resolverType === 'stremio-addon') {
          const adapter = new StremioProviderAdapter(prov);
          const found = query ? await adapter.search(rawQuery, 1) : await adapter.home(1);
          const mapped = found.slice(0, 12).map((item) => providerMediaItemToMediaItem(item, 'Tamil'));
          await recordProviderSuccess(prov.id);
          reports.push({
            providerId: prov.id,
            providerName: prov.name,
            ok: true,
            count: mapped.length,
          });
          return { prov, matches: [], stremioItems: mapped };
        }

        if (
          prov.resolverType === 'cloudstream-web' ||
          prov.isCs3Plugin ||
          prov.resolverType === 'cloudstream-cs3' ||
          prov.sourceType === 'meta'
        ) {
          const bucketKey = `${prov.languageCode || prov.language}:${(prov.tvTypes || prov.categories || ['movie']).join(',')}`.toLowerCase();
          let promise = bridgedCategoryCache.get(bucketKey);
          if (!promise) {
            if (bridgedCategoryCache.size >= 4) {
              return { prov, matches: [], stremioItems: [] as MediaItem[] };
            }
            promise = fetchExtensionCatalog(prov).then((bridged) => bridged.sections.flatMap((s) => s.items));
            bridgedCategoryCache.set(bucketKey, promise);
          }
          const allBridged = await promise;
          const filtered = query
            ? allBridged.filter((item) =>
                `${item.titleTa} ${item.titleEn} ${item.genres.join(' ')} ${item.year}`.toLowerCase().includes(query)
              )
            : allBridged.slice(0, 12);
          reports.push({
            providerId: prov.id,
            providerName: prov.name,
            ok: true,
            count: filtered.length,
          });
          return { prov, matches: [], stremioItems: filtered };
        }

        const url = prov.searchTemplate.replace('{query}', encodeURIComponent(query));
        const { json } = await fetchJsonWithCorsFallback(url);
        const manifest = json as ProviderManifest;
        await recordProviderSuccess(prov.id);
        const matches = (manifest.catalog || []).filter((entry) => {
          if (!query) return true;
          return (
            entry.titleTa.toLowerCase().includes(query) ||
            entry.titleEn.toLowerCase().includes(query) ||
            String(entry.year).includes(query)
          );
        });
        reports.push({
          providerId: prov.id,
          providerName: prov.name,
          ok: true,
          count: matches.length,
        });
        return { prov, matches, stremioItems: [] as MediaItem[] };
      } catch (err) {
        await recordProviderFailure(prov.id);
        reports.push({
          providerId: prov.id,
          providerName: prov.name,
          ok: false,
          count: 0,
          error: err instanceof Error ? err.message : 'Fetch error',
        });
        return { prov, matches: [], stremioItems: [] as MediaItem[] };
      }
    })
  );

  // Merge, dedupe by title+year, and rank
  const mergedMap = new Map<string, MergedSearchResult>();

  const considerItem = (
    item: MediaItem,
    providerInfo?: { id: string; name: string; quality: StreamQuality; reliability: number },
    skipQueryFilter = false
  ) => {
    if (options?.kind && options.kind !== 'all' && item.kind !== options.kind) return;
    if (options?.tamilOnly && item.language !== 'Tamil') return;
    if (options?.yearDecade === '90s' && (item.year < 1990 || item.year > 1999)) return;
    if (options?.yearDecade === '2000s' && (item.year < 2000 || item.year > 2014)) return;
    if (options?.yearDecade === 'recent' && item.year < 2015) return;

    const hay = `${item.titleTa} ${item.titleEn} ${item.director} ${item.cast.join(' ')} ${item.genres.join(' ')} ${item.year}`.toLowerCase();
    if (query && !skipQueryFilter && !hay.includes(query)) return;

    const key = normalizeKey(item.titleEn, item.year);
    const exactMatchBonus =
      query && (item.titleTa.toLowerCase() === query || item.titleEn.toLowerCase() === query)
        ? 100
        : query && (item.titleTa.toLowerCase().startsWith(query) || item.titleEn.toLowerCase().startsWith(query))
        ? 45
        : 10;
    const tamilBonus = item.language === 'Tamil' ? 40 : 0;
    const qBonus = providerInfo ? qualityScore(providerInfo.quality) : 20;
    const relBonus = providerInfo ? providerInfo.reliability * 0.2 : 15;
    const score = exactMatchBonus + tamilBonus + qBonus + relBonus + item.rating;

    const existing = mergedMap.get(key);
    if (!existing) {
      const itemSources = allSources.filter((s) => s.mediaId === item.id);
      const chips = providerInfo
        ? [{ id: providerInfo.id, name: providerInfo.name, quality: providerInfo.quality }]
        : itemSources.map((s) => ({ id: s.providerId, name: s.providerName, quality: s.quality }));

      mergedMap.set(key, {
        item,
        matchedProviders: dedupeProviderChips(chips),
        score,
      });
    } else {
      if (providerInfo) {
        existing.matchedProviders = dedupeProviderChips([
          ...existing.matchedProviders,
          { id: providerInfo.id, name: providerInfo.name, quality: providerInfo.quality },
        ]);
      }
      existing.score = Math.max(existing.score, score) + 5;
    }
  };

  for (const m of localMedia) considerItem(m);
  for (const lm of liveItems) {
    considerItem(
      lm,
      { id: lm.archiveId ? 'ia-live' : 'cinemeta-live', name: lm.sourceBadge || 'Live Cinema', quality: '1080p', reliability: 94 },
      true
    );
  }

  for (const settled of providerResponses) {
    if (settled.status !== 'fulfilled') continue;
    const { prov, matches, stremioItems } = settled.value;
    for (const sItem of stremioItems) {
      considerItem(
        sItem,
        { id: prov.id, name: prov.name, quality: '1080p', reliability: prov.reliability },
        true
      );
    }
    for (const entry of matches) {
      const linked = localMedia.find((m) => m.id === entry.mediaId) || {
        id: entry.mediaId,
        titleTa: entry.titleTa,
        titleEn: entry.titleEn,
        kind: entry.kind,
        year: entry.year,
        durationSec: 6800,
        rating: 8.0,
        language: entry.language,
        genres: ['Tamil'],
        cast: [],
        director: prov.name,
        synopsisTa: `${entry.titleTa} — ${prov.name} மூலம்.`,
        synopsisEn: `${entry.titleEn} via ${prov.name}.`,
        accentColor: '#16A34A',
        sourcesCount: 1,
        qualities: [entry.quality],
      };
      considerItem(linked, {
        id: prov.id,
        name: prov.name,
        quality: entry.quality,
        reliability: prov.reliability,
      });
    }
  }

  const results = Array.from(mergedMap.values()).sort((a, b) => b.score - a.score);
  return { results, reports };
}

function dedupeProviderChips(
  chips: Array<{ id: string; name: string; quality: StreamQuality }>
): Array<{ id: string; name: string; quality: StreamQuality }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; name: string; quality: StreamQuality }> = [];
  for (const c of chips) {
    const k = `${c.id}:${c.quality}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(c);
    }
  }
  return out;
}

export async function fetchStremioAddonCatalog(provider: ProviderManifest): Promise<{
  hero: MediaItem | null;
  sections: LiveCatalogSection[];
}> {
  const cleanBase = provider.baseUrl.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
  const catalogs = (provider.stremioCatalogs || []).slice(0, 4);
  if (catalogs.length === 0) {
    return { hero: null, sections: [] };
  }

  const settled = await Promise.allSettled(
    catalogs.map(async (cat) => {
      const url = `${cleanBase}/catalog/${encodeURIComponent(cat.type)}/${encodeURIComponent(cat.id)}.json`;
      const { json } = await fetchJsonWithCorsFallback(url);
      const metas = Array.isArray((json as { metas?: unknown[] })?.metas)
        ? (json as { metas: Array<Record<string, unknown>> }).metas
        : [];
      const items = metas
        .slice(0, 20)
        .map((m) =>
          mapDiscoverCardToMediaItem({
            id: String(m.imdb_id || m.id || slugifyId(String(m.name || 'item'))),
            imdbId:
              typeof m.imdb_id === 'string'
                ? m.imdb_id
                : typeof m.id === 'string' && m.id.startsWith('tt')
                ? m.id
                : undefined,
            titleTa: String(m.name || ''),
            titleEn: String(m.name || ''),
            kind: cat.type === 'series' || m.type === 'series' ? 'series' : 'movie',
            year: Number(String(m.year || m.releaseInfo || '2024').match(/\d{4}/)?.[0] || 2024),
            rating: Number.parseFloat(String(m.imdbRating || '7.8')) || 7.8,
            language: 'English',
            genres: Array.isArray(m.genre) ? m.genre.map(String) : ['Cinema'],
            cast: Array.isArray(m.cast) ? m.cast.map(String) : [],
            director: provider.name,
            synopsis: typeof m.description === 'string' ? m.description : '',
            posterUrl: typeof m.poster === 'string' ? m.poster : undefined,
            backdropUrl: typeof m.background === 'string' ? m.background : undefined,
            logoUrl: typeof m.logo === 'string' ? m.logo : undefined,
            recentlyAdded: false,
            sourceBadge: provider.name,
          })
        )
        .filter((x) => x.titleEn.trim().length > 0);
      return {
        id: `stremio-${provider.id}-${cat.type}-${cat.id}`,
        title: cat.name ? `${cat.name} (${cat.type})` : `${provider.name} · ${cat.type}`,
        items,
      };
    })
  );

  const sections: LiveCatalogSection[] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value.items.length > 0) {
      sections.push(res.value);
    }
  }

  return {
    hero: sections[0]?.items[0] || null,
    sections,
  };
}

export async function fetchExtensionCatalog(provider: ProviderManifest): Promise<{
  hero: MediaItem | null;
  sections: LiveCatalogSection[];
}> {
  if (provider.resolverType === 'stremio-addon') {
    return fetchStremioAddonCatalog(provider);
  }

  const sections: LiveCatalogSection[] = [];

  // 1) Inline catalog entries bundled inside the provider manifest
  if (provider.catalog && provider.catalog.length > 0) {
    const inlineItems: MediaItem[] = provider.catalog.map((c) => ({
      id: c.mediaId,
      titleTa: c.titleTa || c.titleEn,
      titleEn: c.titleEn || c.titleTa,
      kind: c.kind || 'movie',
      year: c.year || 2024,
      durationSec: 6900,
      rating: 8.3,
      language: c.language || 'Tamil',
      genres: provider.categories || provider.tvTypes || ['Tamil', provider.name],
      cast: [],
      director: provider.name,
      synopsisTa: `${c.titleTa || c.titleEn} — ${provider.name}`,
      synopsisEn: `${c.titleEn || c.titleTa} — ${provider.name}`,
      accentColor: '#16A34A',
      sourcesCount: 1,
      qualities: [c.quality || '720p'],
      sourceBadge: provider.name,
    }));
    sections.push({
      id: `inline-${provider.id}`,
      title: `${provider.name} · Featured`,
      items: inlineItems,
    });
  }

  // 2) Live Web Bridge for CloudStream .cs3, Android plugins, and meta/source providers
  if (typeof navigator === 'undefined' || navigator.onLine) {
    try {
      const params = new URLSearchParams({
        name: provider.name,
        language: provider.languageCode || provider.language || 'Tamil',
        categories: [...(provider.categories || []), ...(provider.tvTypes || [])].join(','),
        baseUrl: provider.baseUrl || '',
        sourceType: provider.sourceType || '',
      });
      const res = await fetch(`/api/catalog/extension?${params.toString()}`, {
        cache: 'no-cache',
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          hero?: RawDiscoverCard | null;
          sections?: Array<{ id: string; title: string; items: RawDiscoverCard[] }>;
        };
        for (const sec of data.sections || []) {
          const items = (sec.items || []).map(mapDiscoverCardToMediaItem);
          if (items.length > 0) {
            sections.push({ id: `${provider.id}-${sec.id}`, title: sec.title, items });
          }
        }
        if (sections.length > 0) {
          const hero = data.hero ? mapDiscoverCardToMediaItem(data.hero) : sections[0].items[0] || null;
          return { hero, sections };
        }
      }
    } catch {
      // Fall through cleanly to local catalog bridge
    }
  }

  // 3) Offline / local Dexie catalog fallback so extensions always render playable content
  const localMedia = await db.media.toArray();
  const catText = [...(provider.categories || []), ...(provider.tvTypes || [])].join(' ').toLowerCase();
  const wantSeries = /series|tvseries|anime|drama/.test(catText);
  const filteredLocal = localMedia.filter((m) =>
    wantSeries ? m.kind === 'series' || m.kind === 'movie' : m.kind === 'movie' || m.kind === 'series'
  );
  if (filteredLocal.length > 0) {
    sections.push({
      id: `local-bridge-${provider.id}`,
      title: `${provider.name} · Offline Library`,
      items: filteredLocal.slice(0, 16),
    });
  }

  return {
    hero: sections[0]?.items[0] || null,
    sections,
  };
}

export async function resolveArchiveStreamsForTitle(opts: {
  mediaId: string;
  archiveId?: string;
  imdbId?: string;
  kind?: 'movie' | 'series';
  ytTrailerId?: string;
  title?: string;
  providerName?: string;
}): Promise<SourceStream[]> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return [];
  const params = new URLSearchParams();
  params.set('mediaId', opts.mediaId);
  if (opts.archiveId) params.set('archiveId', opts.archiveId);
  if (opts.imdbId) params.set('imdbId', opts.imdbId);
  if (opts.kind) params.set('kind', opts.kind);
  if (opts.ytTrailerId) params.set('ytTrailerId', opts.ytTrailerId);
  if (opts.title) params.set('title', opts.title);
  if (!opts.archiveId && !opts.imdbId && !opts.ytTrailerId && !opts.title) return [];

  try {
    const res = await fetch(`/api/catalog/resolve?${params.toString()}`, {
      cache: 'no-cache',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      streams?: Array<{
        id: string;
        providerName: string;
        url: string;
        type: 'hls' | 'mp4' | 'youtube';
        quality: StreamQuality;
        label: string;
      }>;
    };
    return (data.streams || []).map((s) => ({
      id: s.id,
      mediaId: opts.mediaId,
      providerId: s.type === 'youtube' ? 'official-trailer' : 'archive-org-cinema',
      providerName:
        s.type === 'youtube'
          ? s.providerName || 'Official Trailer (YouTube)'
          : opts.providerName || s.providerName || 'Archive.org Cinema',
      url: s.url,
      type: s.type,
      quality: s.quality,
      language: 'Tamil',
      reliabilityScore: s.type === 'youtube' ? 98 : 93,
      label: s.label,
    }));
  } catch {
    return [];
  }
}

export async function resolveSourcesForMedia(
  mediaOrId: string | MediaItem,
  episodeId?: string
): Promise<SourceStream[]> {
  const mediaId = typeof mediaOrId === 'string' ? mediaOrId : mediaOrId.id;
  const [dbMedia, storedSources, providers] = await Promise.all([
    typeof mediaOrId === 'string' ? db.media.get(mediaId) : Promise.resolve(mediaOrId),
    db.sources.where('mediaId').equals(mediaId).toArray(),
    db.providers.toArray(),
  ]);

  const media = dbMedia || (typeof mediaOrId === 'string' ? undefined : mediaOrId);
  const enabledMap = new Map(providers.map((p) => [p.id, p]));
  const liveSources: SourceStream[] = [];

  // 0) Direct live HLS / MP4 stream embedded on the media item (e.g. Live TV channels)
  if (media?.streamUrl && (media.streamUrl.startsWith('http://') || media.streamUrl.startsWith('https://'))) {
    const isHls = media.streamType === 'hls' || media.streamUrl.toLowerCase().includes('.m3u8');
    liveSources.push({
      id: `direct-stream-${media.id}`,
      mediaId,
      providerId: 'live-iptv-hls',
      providerName: media.sourceBadge || media.director || 'Live HLS Stream',
      url: media.streamUrl,
      type: isHls ? 'hls' : 'mp4',
      quality: isHls ? 'HLS' : '1080p',
      language: media.language === 'English' ? 'English' : 'Tamil',
      reliabilityScore: 96,
      label: `${media.titleEn || media.titleTa} · ${isHls ? 'Live HLS' : 'Direct MP4'}`,
    });
  }

  // 1) Check enabled Stremio HTTP addons if media has IMDb ID (or series episode ID tt...:S:E)
  const imdbId = media?.imdbId || (mediaId.startsWith('tt') ? mediaId : undefined);
  const stremioProviders = providers.filter(
    (p) => p.enabled && p.resolverType === 'stremio-addon' && (p.stremioResources || []).includes('stream')
  );
  if (imdbId && stremioProviders.length > 0 && (typeof navigator === 'undefined' || navigator.onLine)) {
    const streamType = media?.kind === 'series' ? 'series' : 'movie';
    const firstEp = media?.episodes?.[0]?.id;
    const chosenEp = episodeId || firstEp;
    const stremioTargetId =
      streamType === 'series' && chosenEp && chosenEp.includes(':')
        ? chosenEp
        : streamType === 'series'
        ? `${imdbId}:1:1`
        : imdbId;
    await Promise.allSettled(
      stremioProviders.map(async (prov) => {
        const adapter = new StremioProviderAdapter(prov);
        const targetUrl = `${adapter.baseUrl}/stream/${streamType}/${encodeURIComponent(stremioTargetId)}.json`;
        const links = await adapter.links(targetUrl);
        links.slice(0, 8).forEach((link, idx) => {
          liveSources.push(
            providerStreamLinkToSourceStream(
              link,
              mediaId,
              prov.id,
              prov.name,
              prov.language === 'English' ? 'English' : 'Tamil',
              idx,
              chosenEp
            )
          );
        });
      })
    );
  }

  // 2) Check enabled JSON providers with inline catalog
  for (const prov of providers.filter(
    (p) =>
      p.enabled &&
      !p.isCs3Plugin &&
      p.resolverType !== 'cloudstream-cs3' &&
      p.resolverType !== 'cloudstream-web' &&
      p.resolverType !== 'stremio-addon'
  )) {
    try {
      if (prov.catalog && prov.catalog.length > 0) {
        for (const entry of prov.catalog) {
          if (entry.mediaId === mediaId && entry.url && !entry.url.includes('x36xhzz')) {
            liveSources.push({
              id: `live-${prov.id}-${entry.mediaId}-${entry.quality}`,
              mediaId,
              providerId: prov.id,
              providerName: prov.name,
              url: entry.url,
              type: entry.streamType,
              quality: entry.quality,
              language: entry.language,
              reliabilityScore: prov.reliability,
              label: entry.label,
            });
          }
        }
      }
      if (prov.searchTemplate.startsWith('/providers/')) {
        const res = await fetch(prov.searchTemplate);
        if (res.ok) {
          const manifest = (await res.json()) as ProviderManifest;
          for (const entry of manifest.catalog || []) {
            if (entry.mediaId === mediaId && entry.url && !entry.url.includes('x36xhzz')) {
              liveSources.push({
                id: `live-${prov.id}-${entry.mediaId}-${entry.quality}`,
                mediaId,
                providerId: prov.id,
                providerName: prov.name,
                url: entry.url,
                type: entry.streamType,
                quality: entry.quality,
                language: entry.language,
                reliabilityScore: prov.reliability,
                label: entry.label,
              });
            }
          }
        }
      }
    } catch {
      // fallback cleanly
    }
  }

  // 3) Resolve exact Archive.org MP4 match or Official Trailer (Cinemeta / AniList) when online
  const hasRealStored = storedSources.some(
    (s) => s.url.startsWith('http://') || s.url.startsWith('https://')
  );
  const archiveId = media?.archiveId || (mediaId.startsWith('ia-') ? mediaId.replace(/^ia-/, '') : undefined);
  const archiveTitle = media?.titleEn || media?.titleTa;

  if ((liveSources.length === 0 && !hasRealStored) || archiveId) {
    const resolvedStreams = await resolveArchiveStreamsForTitle({
      mediaId,
      archiveId,
      imdbId,
      kind: media?.kind === 'series' ? 'series' : 'movie',
      ytTrailerId: media?.ytTrailerId,
      title: archiveTitle,
    });
    liveSources.push(...resolvedStreams);
  }

  // Filter out archive:// virtual markers and legacy demo URLs from storedSources
  const cleanStored = storedSources.filter((s) => {
    if (s.url.startsWith('archive://')) return false;
    if (s.url.includes('x36xhzz') || s.url.includes('BigBuckBunny') || s.url.includes('ForBigger')) return false;
    const prov = enabledMap.get(s.providerId);
    return !prov || prov.enabled;
  });

  // Put direct MP4/HLS streams first, official YouTube trailers second, and offline synthetic preview last
  const combined = [...liveSources, ...cleanStored];
  const seen = new Set<string>();
  const deduped: SourceStream[] = [];
  for (const s of combined) {
    const k = `${s.providerId}:${s.url}`;
    if (!seen.has(k)) {
      seen.add(k);
      deduped.push(s);
    }
  }

  const typeRank = (t: SourceStream['type']): number => {
    if (t === 'hls' || t === 'mp4') return 2;
    if (t === 'youtube') return 1;
    return 0;
  };

  return deduped.sort((a, b) => {
    const rankDiff = typeRank(b.type) - typeRank(a.type);
    if (rankDiff !== 0) return rankDiff;
    return qualityScore(b.quality) - qualityScore(a.quality) || b.reliabilityScore - a.reliabilityScore;
  });
}

const FETCH_TIMEOUT_MS = 10_000;
const MAX_REPO_DEPTH = 2;

function slugifyId(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || `prov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function classifyPluginSafety(item: Record<string, unknown>): 'sfw' | 'unverified' {
  if (item.sfw === true || item.nsfw === false || item.isNsfw === false) {
    return 'sfw';
  }
  return 'unverified';
}

function mapLanguageDisplay(langCode: string): string {
  const c = langCode.trim().toLowerCase();
  if (!c || c === 'ta' || c === 'tamil') return 'Tamil';
  if (c === 'en') return 'English';
  if (c === 'hi') return 'Hindi';
  if (c === 'bn') return 'Bengali';
  if (c === 'ml') return 'Malayalam';
  if (c === 'te') return 'Telugu';
  if (c === 'kn') return 'Kannada';
  if (c === 'ru') return 'Russian';
  if (c === 'mx' || c === 'es') return 'Spanish';
  if (c === 'none' || c === 'multi') return 'Multi';
  return langCode.trim();
}

function resolveRelativeUrl(target: string, baseUrl: string): string {
  const clean = target.trim().replace(/^cloudstreamrepo:\/\//i, '').replace(/^stremio:\/\//i, 'https://');
  if (!clean) return '';
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean;
  }
  if (clean.startsWith('//')) {
    return `https:${clean}`;
  }
  try {
    if (baseUrl.startsWith('http://') || baseUrl.startsWith('https://')) {
      return new URL(clean, baseUrl).toString();
    }
    if (typeof window !== 'undefined' && baseUrl.startsWith('/')) {
      if (clean.startsWith('/')) return clean;
      return new URL(clean, `${window.location.origin}${baseUrl}`).pathname;
    }
  } catch {
    // fall through
  }
  return clean;
}

function normalizeRepoInputUrl(raw: string): string[] {
  let clean = raw.trim();
  if (clean.startsWith('cloudstreamrepo://')) {
    clean = clean.replace(/^cloudstreamrepo:\/\//i, '');
    if (!clean.startsWith('http://') && !clean.startsWith('https://') && !clean.startsWith('/')) {
      clean = `https://${clean}`;
    }
  }
  if (clean.startsWith('stremio://')) {
    clean = clean.replace(/^stremio:\/\//i, 'https://');
  }
  // Support github.com/owner/repo URLs by resolving raw repo.json / plugins.json
  const ghRepoMatch = clean.match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+)(?:\/tree\/([^/]+))?\/?$/i);
  if (ghRepoMatch) {
    const [, owner, repo, branch] = ghRepoMatch;
    const b = branch || 'main';
    return [
      `https://raw.githubusercontent.com/${owner}/${repo}/${b}/repo.json`,
      `https://raw.githubusercontent.com/${owner}/${repo}/master/repo.json`,
      `https://raw.githubusercontent.com/${owner}/${repo}/${b}/plugins.json`,
      `https://raw.githubusercontent.com/${owner}/${repo}/master/plugins.json`,
    ];
  }
  // Support github.com/.../blob/... -> raw.githubusercontent.com
  const ghBlobMatch = clean.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (ghBlobMatch) {
    const [, owner, repo, rest] = ghBlobMatch;
    return [`https://raw.githubusercontent.com/${owner}/${repo}/${rest}`];
  }
  // Support codeberg.org/.../src/branch/... -> raw
  const cbMatch = clean.match(/^https?:\/\/codeberg\.org\/([^/]+)\/([^/]+)\/src\/branch\/(.+)$/i);
  if (cbMatch) {
    const [, owner, repo, rest] = cbMatch;
    return [`https://codeberg.org/${owner}/${repo}/raw/branch/${rest}`];
  }
  return [clean];
}

function isRemoteHttpUrl(url: string): boolean {
  if (!url.startsWith('http://') && !url.startsWith('https://')) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (typeof window !== 'undefined' && host === window.location.hostname.toLowerCase()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { cache: 'no-cache', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonWithCorsFallback(
  url: string
): Promise<{ json: unknown; resolvedUrl: string }> {
  const isRemote = url.startsWith('http://') || url.startsWith('https://');
  if (isRemote) {
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error(`Bad URL: unsupported protocol "${parsedUrl.protocol}"`);
      }
    } catch {
      throw new Error(`Bad URL: "${url}" is not a valid HTTP(S) URL`);
    }
  } else if (!url.startsWith('/')) {
    throw new Error(`Bad URL: "${url}" must start with http://, https://, cloudstreamrepo://, or /`);
  }

  const parseResponseJson = async (res: Response, labelUrl: string): Promise<unknown> => {
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${labelUrl})`);
    }
    const text = await res.text();
    if (!text.trim()) {
      throw new Error(`Empty response from ${labelUrl}`);
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error(`Non-JSON response from ${labelUrl}`);
    }
  };

  let lastError = '';

  // 1) Same-origin direct fetch, OR our own SSRF-safe server-side /api/proxy/fetch first for remote URLs
  if (isRemoteHttpUrl(url)) {
    try {
      const proxyRes = await fetchWithTimeout(`/api/proxy/fetch?url=${encodeURIComponent(url)}`, FETCH_TIMEOUT_MS);
      const json = await parseResponseJson(proxyRes, url);
      return { json, resolvedUrl: proxyRes.headers.get('X-Resolved-Url') || url };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Proxy fetch failed';
      if (msg.startsWith('Non-JSON response') || msg.startsWith('Empty response')) {
        throw new Error(msg);
      }
      lastError = msg;
    }
  }

  // 2) Direct browser fetch fallback (for same-origin /providers/* or CORS-enabled Stremio servers)
  try {
    const res = await fetchWithTimeout(url, FETCH_TIMEOUT_MS);
    const json = await parseResponseJson(res, url);
    return { json, resolvedUrl: url };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Fetch error';
    if (msg.startsWith('Non-JSON response') || msg.startsWith('Empty response')) {
      throw new Error(msg);
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Timeout after ${FETCH_TIMEOUT_MS / 1000}s fetching ${url}`);
    }
    throw new Error(lastError || `Fetch blocked (CORS or network error) for ${url}`);
  }
}

async function fetchJsonFromCandidates(urls: string[]): Promise<{ json: unknown; resolvedUrl: string }> {
  let lastError = 'Fetch blocked: unable to reach repository URL.';
  for (const url of urls) {
    try {
      return await fetchJsonWithCorsFallback(url);
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Fetch blocked';
      if (lastError.startsWith('Non-JSON') || lastError.startsWith('Bad URL')) {
        throw new Error(lastError);
      }
    }
  }
  throw new Error(lastError);
}

function parseManifestJsonLenient(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch (initialErr) {
    // Handle copy-pasted quality option lists like `"default": "720p", " 1820p" , "4k"`
    const repaired = raw.replace(
      /"default"\s*:\s*"([^"]+)"((?:\s*,\s*"[^"]+"\s*)+)/g,
      (_match, first: string, rest: string) => {
        const extras = Array.from(rest.matchAll(/"([^"]+)"/g)).map((m) =>
          m[1].trim().replace(/^1820p$/i, '1080p')
        );
        const options = Array.from(new Set([first.trim(), ...extras].filter(Boolean)));
        return `"default": ${JSON.stringify(first.trim())}, "options": ${JSON.stringify(options)}`;
      }
    );
    if (repaired !== raw) {
      return JSON.parse(repaired) as unknown;
    }
    throw initialErr;
  }
}

function mapPluginEntryToProvider(
  rawItem: Record<string, unknown>,
  sourceUrl: string,
  repoMeta?: { repoId: string; repoName: string }
): { manifest: ProviderManifest; safetyStatus: 'sfw' | 'unverified' } | null {
  const safety = classifyPluginSafety(rawItem);

  const displayName = String(rawItem.name || rawItem.internalName || rawItem.id || '').trim();
  const rawUrl = String(rawItem.baseUrl || rawItem.url || rawItem.path || '').trim();
  if (!displayName) return null;

  const isStremioAddon =
    Array.isArray(rawItem.resources) &&
    Array.isArray(rawItem.catalogs) &&
    typeof rawItem.id === 'string';

  const id = String(rawItem.internalName || rawItem.id || '').trim() || slugifyId(displayName);
  const resolvedUrl = isStremioAddon
    ? sourceUrl.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '')
    : rawUrl
    ? resolveRelativeUrl(rawUrl, sourceUrl)
    : sourceUrl;
  const resolvedIcon =
    typeof rawItem.iconUrl === 'string' && rawItem.iconUrl.trim()
      ? resolveRelativeUrl(rawItem.iconUrl.trim(), sourceUrl)
      : typeof rawItem.icon === 'string' && rawItem.icon.trim()
      ? resolveRelativeUrl(rawItem.icon.trim(), sourceUrl)
      : typeof rawItem.logo === 'string' && rawItem.logo.trim()
      ? resolveRelativeUrl(rawItem.logo.trim(), sourceUrl)
      : undefined;

  const languagesArr = Array.isArray(rawItem.languages)
    ? rawItem.languages.map(String).filter(Boolean)
    : [];
  const rawLang =
    typeof rawItem.language === 'string' && rawItem.language.trim()
      ? rawItem.language.trim()
      : languagesArr[0]
      ? languagesArr[0]
      : isStremioAddon
      ? 'multi'
      : 'ta';
  const categories = Array.isArray(rawItem.categories)
    ? rawItem.categories.map(String).filter(Boolean)
    : undefined;
  const tvTypes = isStremioAddon
    ? Array.isArray(rawItem.types)
      ? rawItem.types.map(String).filter(Boolean)
      : undefined
    : Array.isArray(rawItem.tvTypes)
    ? rawItem.tvTypes.map(String).filter(Boolean)
    : categories;
  const authors = Array.isArray(rawItem.authors) ? rawItem.authors.map(String).filter(Boolean) : undefined;
  const apiVersion = typeof rawItem.apiVersion === 'number' && Number.isFinite(rawItem.apiVersion) ? rawItem.apiVersion : undefined;
  const fileSize = typeof rawItem.fileSize === 'number' && Number.isFinite(rawItem.fileSize) ? rawItem.fileSize : undefined;
  const status = typeof rawItem.status === 'number' && Number.isFinite(rawItem.status) ? rawItem.status : undefined;

  const isDisabledByStatus = status === 0;
  const enabled = isDisabledByStatus ? false : rawItem.enabled !== undefined ? Boolean(rawItem.enabled) : true;

  const hasNativeCatalog = Array.isArray(rawItem.catalog) && rawItem.catalog.length > 0;
  const isWebBridged =
    rawItem.resolverType === 'cloudstream-web' ||
    rawItem.sourceType === 'web-bridge' ||
    rawUrl.startsWith('/api/catalog/extension');
  const isAndroidPlugin =
    !isWebBridged &&
    (rawItem.type === 'android' || (typeof rawItem.path === 'string' && !rawItem.url && !rawItem.baseUrl));
  const isCs3Plugin =
    !isStremioAddon &&
    !isWebBridged &&
    !hasNativeCatalog &&
    (isAndroidPlugin ||
      resolvedUrl.toLowerCase().endsWith('.cs3') ||
      typeof rawItem.internalName === 'string' ||
      typeof rawItem.apiVersion === 'number' ||
      (typeof rawItem.url === 'string' && !rawItem.baseUrl && rawItem.type !== 'meta'));

  const settings = Array.isArray(rawItem.settings)
    ? rawItem.settings
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          key: String(s.key || 'setting'),
          name: String(s.name || s.key || 'Setting'),
          default: String(s.default || '720p'),
          options: Array.isArray(s.options) ? s.options.map(String).filter(Boolean) : undefined,
          value: s.value !== undefined ? String(s.value) : String(s.default || '720p'),
        }))
    : undefined;

  const stremioCatalogs = isStremioAddon
    ? (rawItem.catalogs as Array<Record<string, unknown>>).map((c) => ({
        type: String(c.type || 'movie'),
        id: String(c.id || 'top'),
        name: typeof c.name === 'string' ? c.name : String(c.id || 'Catalog'),
      }))
    : undefined;

  const stremioResources = isStremioAddon
    ? (rawItem.resources as unknown[]).map((r) =>
        typeof r === 'string' ? r : typeof r === 'object' && r ? String((r as Record<string, unknown>).name || '') : ''
      ).filter(Boolean)
    : undefined;

  const searchTemplate =
    typeof rawItem.searchTemplate === 'string' && rawItem.searchTemplate.trim()
      ? resolveRelativeUrl(rawItem.searchTemplate.trim(), sourceUrl)
      : sourceUrl.startsWith('/')
      ? sourceUrl
      : `${resolvedUrl}${resolvedUrl.includes('?') ? '&' : '?'}q={query}`;

  const fetchTemplate =
    typeof rawItem.fetchTemplate === 'string' && rawItem.fetchTemplate.trim()
      ? resolveRelativeUrl(rawItem.fetchTemplate.trim(), sourceUrl)
      : `${resolvedUrl}${resolvedUrl.includes('?') ? '&' : '?'}id={id}`;

  const catalog = Array.isArray(rawItem.catalog)
    ? (rawItem.catalog as ProviderManifest['catalog'])?.map((entry) => ({
        ...entry,
        url: entry.url ? resolveRelativeUrl(entry.url, sourceUrl) : entry.url,
      }))
    : undefined;

  const defaultDesc = isStremioAddon
    ? `Stremio Web Addon · ${stremioCatalogs?.length || 0} catalog(s)`
    : isWebBridged
    ? `${tvTypes?.length ? tvTypes.join(', ') : 'Movies & Series'}${authors?.length ? ` · ${authors.join(', ')}` : ''}`
    : isAndroidPlugin
    ? `Android plugin (${String(rawItem.path || resolvedUrl)})`
    : isCs3Plugin
    ? `CloudStream plugin${tvTypes?.length ? ` (${tvTypes.join(', ')})` : ''}${authors?.length ? ` · ${authors.join(', ')}` : ''}`
    : typeof rawItem.type === 'string'
    ? `${rawItem.type.toUpperCase()} source${categories?.length ? ` · ${categories.join(', ')}` : ''}`
    : 'User-imported web extension.';

  const manifest: ProviderManifest = {
    id,
    name: displayName,
    version: rawItem.version !== undefined ? String(rawItem.version) : '1.0.0',
    baseUrl: resolvedUrl,
    pluginUrl: resolvedUrl,
    iconUrl: resolvedIcon,
    language: mapLanguageDisplay(rawLang),
    languageCode: rawLang,
    sfw: safety === 'sfw',
    safetyStatus: safety,
    enabled,
    reliability: typeof rawItem.reliability === 'number' ? rawItem.reliability : isStremioAddon ? 95 : isWebBridged ? 92 : isCs3Plugin ? 82 : 90,
    consecutiveFailures: 0,
    successCount: typeof rawItem.successCount === 'number' ? rawItem.successCount : 1,
    failCount: typeof rawItem.failCount === 'number' ? rawItem.failCount : 0,
    resolverType: isStremioAddon
      ? 'stremio-addon'
      : isWebBridged
      ? 'cloudstream-web'
      : isCs3Plugin
      ? 'cloudstream-cs3'
      : ((rawItem.resolverType as ProviderManifest['resolverType']) || 'custom-template'),
    searchTemplate,
    fetchTemplate,
    description: typeof rawItem.description === 'string' && rawItem.description.trim() ? rawItem.description.trim() : defaultDesc,
    repoId: repoMeta?.repoId ?? (typeof rawItem.repoId === 'string' ? rawItem.repoId : undefined),
    repoName: repoMeta?.repoName ?? (typeof rawItem.repoName === 'string' ? rawItem.repoName : undefined),
    tvTypes,
    authors,
    apiVersion,
    fileSize,
    status,
    isCs3Plugin,
    stremioCatalogs,
    stremioResources,
    sourceType: typeof rawItem.sourceType === 'string' ? rawItem.sourceType : typeof rawItem.type === 'string' ? rawItem.type : undefined,
    categories,
    settings,
    catalog: catalog || [],
  };

  return { manifest, safetyStatus: safety };
}

export async function addCustomProviderManifest(
  input: string,
  repoMeta?: { repoId: string; repoName: string; sourceUrl?: string }
): Promise<{ manifest: ProviderManifest; addedTitles: number }> {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('Empty provider URL or JSON.');

  let parsedObj: Record<string, unknown>;
  let resolvedSource = repoMeta?.sourceUrl || '';

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    const fetched = await fetchJsonWithCorsFallback(trimmed);
    resolvedSource = fetched.resolvedUrl;
    if (!fetched.json || typeof fetched.json !== 'object' || Array.isArray(fetched.json)) {
      throw new Error('Provider URL must return a JSON manifest object.');
    }
    parsedObj = fetched.json as Record<string, unknown>;
  } else {
    try {
      const parsed = parseManifestJsonLenient(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Provider JSON must be an object.');
      }
      parsedObj = parsed as Record<string, unknown>;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Provider JSON')) throw err;
      throw new Error('Non-JSON input: invalid JSON syntax.');
    }
  }

  const isStremioAddon =
    Array.isArray(parsedObj.resources) && Array.isArray(parsedObj.catalogs) && typeof parsedObj.id === 'string';

  if (!parsedObj.name && !parsedObj.internalName && !parsedObj.id) {
    throw new Error('Manifest must include "name", "internalName", or "id".');
  }
  if (!isStremioAddon && !parsedObj.baseUrl && !parsedObj.url && !parsedObj.path) {
    throw new Error('Manifest must include "baseUrl", "url", or "path".');
  }

  const mapped = mapPluginEntryToProvider(
    parsedObj,
    resolvedSource || String(parsedObj.baseUrl || parsedObj.url || parsedObj.path || ''),
    repoMeta
  );
  if (!mapped) {
    throw new Error('Invalid provider entry: missing name.');
  }

  const { manifest } = mapped;
  await db.providers.put(manifest);
  if (auth.currentUser?.uid) {
    void syncExtensionToCloud(auth.currentUser.uid, manifest).catch(() => {});
  }

  let addedTitles = 0;
  if (manifest.catalog && manifest.catalog.length > 0) {
    const existingMedia = await db.media.bulkGet(manifest.catalog.map((c) => c.mediaId));
    const newMediaItems: MediaItem[] = [];
    const newSources: SourceStream[] = manifest.catalog.map((c, idx) => {
      if (!existingMedia[idx]) {
        addedTitles += 1;
        newMediaItems.push({
          id: c.mediaId,
          titleTa: c.titleTa || c.titleEn,
          titleEn: c.titleEn || c.titleTa,
          kind: c.kind || 'movie',
          year: c.year || 2024,
          durationSec: 6900,
          rating: 8.3,
          language: c.language || 'Tamil',
          genres: ['Tamil', manifest.name],
          cast: [],
          director: manifest.name,
          synopsisTa: `${c.titleTa || c.titleEn} — ${manifest.name} மூலம் வழங்கப்படுகிறது.`,
          synopsisEn: `${c.titleEn || c.titleTa} — streamed via ${manifest.name}.`,
          accentColor: '#16A34A',
          sourcesCount: 1,
          qualities: [c.quality || '720p'],
        });
      }
      return {
        id: `src-${manifest.id}-${c.mediaId}-${idx}`,
        mediaId: c.mediaId,
        providerId: manifest.id,
        providerName: manifest.name,
        url: c.url,
        type: c.streamType || 'mp4',
        quality: c.quality || '720p',
        language: c.language || 'Tamil',
        reliabilityScore: manifest.reliability,
        label: c.label || `${c.quality || '720p'} · ${manifest.name}`,
      };
    });

    if (newMediaItems.length > 0) {
      await db.media.bulkPut(newMediaItems);
    }
    await db.sources.bulkPut(newSources);
  }

  return { manifest, addedTitles };
}

interface CollectedRepoNode {
  entries: Array<{ raw: Record<string, unknown>; sourceUrl: string }>;
  subListUrls: string[];
  errors: string[];
  repoName?: string;
  description?: string;
}

async function collectFromRepoPayload(
  payload: unknown,
  sourceUrl: string,
  depth: number,
  visitedUrls: Set<string>
): Promise<CollectedRepoNode> {
  const entries: Array<{ raw: Record<string, unknown>; sourceUrl: string }> = [];
  const subListUrls: string[] = [];
  const errors: string[] = [];

  // Shape (b): Plain top-level ARRAY of plugin objects (CloudStream plugins.json)
  if (Array.isArray(payload)) {
    for (const item of payload) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        entries.push({ raw: item as Record<string, unknown>, sourceUrl });
      }
    }
    return { entries, subListUrls, errors };
  }

  if (!payload || typeof payload !== 'object') {
    errors.push(`Non-JSON object structure at ${sourceUrl}`);
    return { entries, subListUrls, errors };
  }

  const obj = payload as Record<string, unknown>;
  const repoName = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : undefined;
  const description = typeof obj.description === 'string' && obj.description.trim() ? obj.description.trim() : undefined;

  // Shape (a): Object with "extensions", "providers", "sources", or "plugins"
  const inheritRepoMeta = (rawItem: Record<string, unknown>): Record<string, unknown> => ({
    ...(obj.version !== undefined ? { version: obj.version } : {}),
    ...(Array.isArray(obj.languages) ? { languages: obj.languages } : {}),
    ...(typeof obj.icon === 'string' ? { icon: obj.icon } : {}),
    ...rawItem,
  });

  if (Array.isArray(obj.extensions)) {
    for (const ext of obj.extensions) {
      if (ext && typeof ext === 'object' && !Array.isArray(ext)) {
        entries.push({ raw: inheritRepoMeta(ext as Record<string, unknown>), sourceUrl });
      }
    }
  }
  if (Array.isArray(obj.providers)) {
    for (const prov of obj.providers) {
      if (prov && typeof prov === 'object' && !Array.isArray(prov)) {
        entries.push({ raw: inheritRepoMeta(prov as Record<string, unknown>), sourceUrl });
      }
    }
  }
  if (Array.isArray(obj.sources)) {
    for (const srcItem of obj.sources) {
      if (srcItem && typeof srcItem === 'object' && !Array.isArray(srcItem)) {
        entries.push({ raw: inheritRepoMeta(srcItem as Record<string, unknown>), sourceUrl });
      }
    }
  }
  if (Array.isArray(obj.plugins)) {
    for (const plug of obj.plugins) {
      if (plug && typeof plug === 'object' && !Array.isArray(plug)) {
        const rec = plug as Record<string, unknown>;
        const withName =
          rec.name || rec.internalName
            ? rec
            : { ...rec, name: rec.id === 'spidy_stream_main' ? `${repoName || 'SPIDY STREAM'} Plugin` : String(rec.id || 'Plugin') };
        entries.push({ raw: inheritRepoMeta(withName), sourceUrl });
      }
    }
  }

  // Shape (c): Manifest object with "pluginLists": ["url1", "url2"] (max depth 2, 10s timeout)
  if (Array.isArray(obj.pluginLists) && depth < MAX_REPO_DEPTH) {
    const rawLists = obj.pluginLists
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .map((u) => resolveRelativeUrl(u, sourceUrl));

    const fetchedLists = await Promise.allSettled(
      rawLists.map(async (listUrl) => {
        if (visitedUrls.has(listUrl)) return null;
        visitedUrls.add(listUrl);
        subListUrls.push(listUrl);

        const candidates = normalizeRepoInputUrl(listUrl);
        const { json, resolvedUrl } = await fetchJsonFromCandidates(candidates);
        return collectFromRepoPayload(json, resolvedUrl, depth + 1, visitedUrls);
      })
    );

    for (const res of fetchedLists) {
      if (res.status === 'fulfilled' && res.value) {
        entries.push(...res.value.entries);
        subListUrls.push(...res.value.subListUrls);
        errors.push(...res.value.errors);
      } else if (res.status === 'rejected') {
        errors.push(res.reason instanceof Error ? res.reason.message : 'Sub-list fetch failed');
      }
    }
  }

  // Single Stremio manifest OR single ProviderManifest OR single CloudStream plugin object directly at root
  const hasArrayContainer =
    Array.isArray(obj.pluginLists) ||
    Array.isArray(obj.extensions) ||
    Array.isArray(obj.providers) ||
    Array.isArray(obj.sources) ||
    Array.isArray(obj.plugins);
  const isStremioManifest =
    Array.isArray(obj.resources) && Array.isArray(obj.catalogs) && typeof obj.id === 'string' && typeof obj.name === 'string';

  if (
    !hasArrayContainer &&
    (isStremioManifest || ((typeof obj.baseUrl === 'string' || typeof obj.url === 'string' || typeof obj.path === 'string') && (obj.name || obj.internalName || obj.id)))
  ) {
    entries.push({ raw: obj, sourceUrl });
  }

  return { entries, subListUrls, errors, repoName, description };
}

export async function addRepositoryFromUrl(rawInput: string): Promise<{
  repoName: string;
  installedProvidersCount: number;
  installedProviders: Array<{ id: string; name: string; safetyStatus: 'sfw' | 'unverified'; isCs3: boolean }>;
  addedTitlesCount: number;
  excludedNsfwCount: number;
}> {
  const trimmed = rawInput.trim();
  if (!trimmed) throw new Error('Bad URL: Please paste a repository URL or JSON manifest.');

  let json: unknown;
  let resolvedUrl = trimmed;

  const looksLikeUrl =
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('cloudstreamrepo://') ||
    trimmed.startsWith('stremio://');

  if (looksLikeUrl) {
    const candidates = normalizeRepoInputUrl(trimmed);
    const fetched = await fetchJsonFromCandidates(candidates);
    json = fetched.json;
    resolvedUrl = fetched.resolvedUrl;
  } else if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      json = parseManifestJsonLenient(trimmed);
      resolvedUrl = `inline://${Date.now()}`;
    } catch {
      throw new Error('Non-JSON input: pasted text is neither a valid URL nor valid JSON.');
    }
  } else {
    throw new Error('Bad URL: enter a full https://, cloudstreamrepo://, stremio://, or /providers/... URL.');
  }

  const visited = new Set<string>([resolvedUrl]);
  const collected = await collectFromRepoPayload(json, resolvedUrl, 0, visited);

  if (collected.entries.length === 0) {
    if (collected.errors.length > 0) {
      throw new Error(collected.errors[0]);
    }
    throw new Error('Empty list: repository contains 0 extensions or providers.');
  }

  const repoId = `repo-${Date.now()}`;
  const repoName =
    collected.repoName ||
    (Array.isArray(json) ? 'CloudStream Plugins Repository' : 'Custom Repository');
  const description =
    collected.description || `${collected.entries.length} extension(s) parsed from repository`;

  const manifestsToSave: ProviderManifest[] = [];
  const newMediaItems: MediaItem[] = [];
  const newSources: SourceStream[] = [];
  const providerIds: string[] = [];
  const installedProviders: Array<{
    id: string;
    name: string;
    safetyStatus: 'sfw' | 'unverified';
    isCs3: boolean;
  }> = [];

  for (const { raw, sourceUrl } of collected.entries) {
    const mapped = mapPluginEntryToProvider(raw, sourceUrl, { repoId, repoName });
    if (!mapped) continue;
    const { manifest, safetyStatus } = mapped;
    manifestsToSave.push(manifest);
    providerIds.push(manifest.id);
    installedProviders.push({
      id: manifest.id,
      name: manifest.name,
      safetyStatus,
      isCs3: Boolean(manifest.isCs3Plugin),
    });

    if (manifest.catalog && manifest.catalog.length > 0) {
      for (let idx = 0; idx < manifest.catalog.length; idx++) {
        const c = manifest.catalog[idx];
        newMediaItems.push({
          id: c.mediaId,
          titleTa: c.titleTa || c.titleEn,
          titleEn: c.titleEn || c.titleTa,
          kind: c.kind || 'movie',
          year: c.year || 2024,
          durationSec: 6900,
          rating: 8.3,
          language: c.language || 'Tamil',
          genres: ['Tamil', manifest.name],
          cast: [],
          director: manifest.name,
          synopsisTa: `${c.titleTa || c.titleEn} — ${manifest.name} மூலம் வழங்கப்படுகிறது.`,
          synopsisEn: `${c.titleEn || c.titleTa} — streamed via ${manifest.name}.`,
          accentColor: '#16A34A',
          sourcesCount: 1,
          qualities: [c.quality || '720p'],
        });
        newSources.push({
          id: `src-${manifest.id}-${c.mediaId}-${idx}`,
          mediaId: c.mediaId,
          providerId: manifest.id,
          providerName: manifest.name,
          url: c.url,
          type: c.streamType || 'mp4',
          quality: c.quality || '720p',
          language: c.language || 'Tamil',
          reliabilityScore: manifest.reliability,
          label: c.label || `${c.quality || '720p'} · ${manifest.name}`,
        });
      }
    }
  }

  if (providerIds.length === 0) {
    throw new Error('Empty list: no valid provider entries found in repository.');
  }

  await db.providers.bulkPut(manifestsToSave);
  if (newMediaItems.length > 0) {
    await db.media.bulkPut(newMediaItems);
  }
  if (newSources.length > 0) {
    await db.sources.bulkPut(newSources);
  }

  if (auth.currentUser?.uid) {
    const uid = auth.currentUser.uid;
    void Promise.allSettled(
      manifestsToSave.slice(0, 12).map((m) => syncExtensionToCloud(uid, m))
    );
  }

  await db.repositories.put({
    id: repoId,
    name: repoName,
    description,
    url: resolvedUrl,
    pluginLists: collected.subListUrls.length > 0 ? Array.from(new Set(collected.subListUrls)) : [resolvedUrl],
    providerIds,
    sfw: true,
    lastSyncedAt: Date.now(),
    createdAt: Date.now(),
  });

  return {
    repoName,
    installedProvidersCount: providerIds.length,
    installedProviders,
    addedTitlesCount: newMediaItems.length,
    excludedNsfwCount: 0,
  };
}

export async function syncRepository(repoId: string): Promise<number> {
  const repo = await db.repositories.get(repoId);
  if (!repo) throw new Error('Repository not found');

  const urlsToSync = repo.url.startsWith('inline://')
    ? repo.pluginLists
    : [repo.url];

  const manifestsToSave: ProviderManifest[] = [];
  const visited = new Set<string>();
  for (const targetUrl of urlsToSync) {
    try {
      const candidates = normalizeRepoInputUrl(targetUrl);
      const { json, resolvedUrl } = await fetchJsonFromCandidates(candidates);
      const collected = await collectFromRepoPayload(json, resolvedUrl, 0, visited);
      for (const { raw, sourceUrl } of collected.entries) {
        const mapped = mapPluginEntryToProvider(raw, sourceUrl, { repoId: repo.id, repoName: repo.name });
        if (!mapped) continue;
        manifestsToSave.push(mapped.manifest);
      }
    } catch {
      // skip unreachable url
    }
  }
  if (manifestsToSave.length > 0) {
    await db.providers.bulkPut(manifestsToSave);
  }
  await db.repositories.update(repoId, { lastSyncedAt: Date.now() });
  return manifestsToSave.length;
}

export async function removeRepository(repoId: string): Promise<void> {
  const repo = await db.repositories.get(repoId);
  if (repo) {
    await db.providers.bulkDelete(repo.providerIds);
    if (auth.currentUser?.uid) {
      const uid = auth.currentUser.uid;
      void Promise.allSettled(
        repo.providerIds.slice(0, 20).map((pid) => removeExtensionFromCloud(uid, pid))
      );
    }
    await db.repositories.delete(repoId);
  }
}
