import type {
  EpisodeItem,
  MediaItem,
  ProviderManifest,
  SourceStream,
  StreamQuality,
} from '@/types';

export interface ProviderMediaItem {
  id: string;
  url: string;
  title: string;
  posterUrl?: string;
  backdropUrl?: string;
  logoUrl?: string;
  year?: number;
  kind: 'movie' | 'series';
  lang: string;
  rating?: number;
  genres?: string[];
  director?: string;
  synopsis?: string;
  sourceBadge?: string;
  imdbId?: string;
  archiveId?: string;
  ytTrailerId?: string;
  streamUrl?: string;
  streamType?: 'hls' | 'mp4';
}

export interface ProviderEpisode {
  id: string;
  url: string;
  season: number;
  episode: number;
  title: string;
  synopsis?: string;
  thumbnail?: string;
}

export interface ProviderMediaDetails {
  url: string;
  title: string;
  synopsis: string;
  posterUrl?: string;
  backdropUrl?: string;
  year?: number;
  rating?: number;
  kind: 'movie' | 'series';
  lang: string;
  genres: string[];
  cast: string[];
  director?: string;
  episodes: ProviderEpisode[];
  ytTrailerId?: string;
}

export interface ProviderStreamLink {
  url: string;
  name: string;
  quality: StreamQuality;
  type: 'hls' | 'mp4' | 'youtube' | 'webm';
  headers?: Record<string, string>;
  subtitles?: Array<{ label: string; lang: string; url: string }>;
}

/**
 * Core Provider interface (API v1) matching the Kotlin Provider contract:
 * - apiVersion: Int (default 1)
 * - name, lang, baseUrl
 * - home(page), search(q, page), details(url), links(url)
 */
export interface Provider {
  readonly apiVersion: number;
  readonly name: string;
  readonly lang: string;
  readonly baseUrl: string;
  home(page: number): Promise<ProviderMediaItem[]>;
  search(q: string, page: number): Promise<ProviderMediaItem[]>;
  details(url: string): Promise<ProviderMediaDetails>;
  links(url: string): Promise<ProviderStreamLink[]>;
}

export abstract class BaseProvider implements Provider {
  readonly apiVersion: number = 1;
  abstract readonly name: string;
  abstract readonly lang: string;
  abstract readonly baseUrl: string;

  abstract home(page: number): Promise<ProviderMediaItem[]>;
  abstract search(q: string, page: number): Promise<ProviderMediaItem[]>;
  abstract details(url: string): Promise<ProviderMediaDetails>;
  abstract links(url: string): Promise<ProviderStreamLink[]>;
}

export function providerMediaItemToMediaItem(
  item: ProviderMediaItem,
  fallbackLang: 'Tamil' | 'English' | 'Hindi' = 'Tamil'
): MediaItem {
  const normalizedLang: MediaItem['language'] =
    item.lang === 'en' || item.lang === 'English'
      ? 'English'
      : item.lang === 'hi' || item.lang === 'Hindi'
      ? 'Hindi'
      : fallbackLang;

  return {
    id: item.id,
    imdbId: item.imdbId,
    archiveId: item.archiveId,
    titleTa: item.title,
    titleEn: item.title,
    kind: item.kind === 'series' ? 'series' : 'movie',
    year: item.year || 2025,
    durationSec: item.kind === 'series' ? 2700 : 7500,
    rating: item.rating || 8.0,
    language: normalizedLang,
    genres: item.genres && item.genres.length > 0 ? item.genres : ['Cinema'],
    cast: [],
    director: item.director || item.sourceBadge || 'SPIDY Provider',
    synopsisTa: item.synopsis || `${item.title} (${item.year || 2025})`,
    synopsisEn: item.synopsis || `${item.title} (${item.year || 2025})`,
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl || item.posterUrl,
    logoUrl: item.logoUrl,
    ytTrailerId: item.ytTrailerId,
    streamUrl: item.streamUrl,
    streamType: item.streamType,
    recentlyAdded: (item.year || 2025) >= 2024,
    sourceBadge: item.sourceBadge,
    accentColor: '#16A34A',
    sourcesCount: item.streamUrl || item.archiveId ? 2 : 1,
    qualities: item.streamType === 'hls' ? ['HLS', '720p'] : ['1080p', '720p'],
  };
}

export function providerDetailsToEpisodes(details: ProviderMediaDetails): EpisodeItem[] {
  return details.episodes.map((ep) => ({
    id: ep.id || ep.url,
    season: ep.season,
    episode: ep.episode,
    titleTa: `S${ep.season} E${ep.episode} · ${ep.title}`,
    titleEn: `S${ep.season} E${ep.episode} · ${ep.title}`,
    durationSec: 2700,
    synopsisTa: ep.synopsis || `${ep.title} — Season ${ep.season}, Episode ${ep.episode}`,
    thumbnail: ep.thumbnail,
  }));
}

export function providerStreamLinkToSourceStream(
  link: ProviderStreamLink,
  mediaId: string,
  providerId: string,
  providerName: string,
  lang: 'Tamil' | 'English' = 'Tamil',
  idx = 0,
  episodeId?: string
): SourceStream {
  return {
    id: `prov-${providerId}-${idx}-${Date.now()}`,
    mediaId,
    providerId,
    providerName,
    url: link.url,
    type: link.type,
    quality: link.quality,
    language: lang,
    reliabilityScore: link.type === 'youtube' ? 96 : 92,
    label: link.name,
    episodeId,
    subtitles: link.subtitles?.map((s, sIdx) => ({
      id: `sub-${providerId}-${sIdx}`,
      label: s.label,
      language: s.lang === 'en' ? 'en' : 'ta',
      url: s.url,
    })),
  };
}

async function fetchJsonProxy(url: string): Promise<Record<string, unknown>> {
  const isRemote = url.startsWith('http://') || url.startsWith('https://');
  const target = isRemote ? `/api/proxy/fetch?url=${encodeURIComponent(url)}` : url;
  const res = await fetch(target, { cache: 'no-cache', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${url})`);
  }
  return (await res.json()) as Record<string, unknown>;
}

/**
 * 1. CinemetaProvider — Live Tamil + Global Recent Cinema (2024-2026) & Web Series
 */
export class CinemetaProvider extends BaseProvider {
  readonly name = 'SPIDY Cinema (Cinemeta)';
  readonly lang = 'ta';
  readonly baseUrl = 'https://v3-cinemeta.strem.io';

  async home(page: number): Promise<ProviderMediaItem[]> {
    const safePage = Math.max(1, Math.floor(page));
    const res = await fetch(
      `/api/catalog/provider/home?provider=cinemeta&page=${safePage}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: ProviderMediaItem[] };
    return data.items || [];
  }

  async search(q: string, page: number): Promise<ProviderMediaItem[]> {
    const clean = q.trim();
    if (!clean) return [];
    const safePage = Math.max(1, Math.floor(page));
    const res = await fetch(
      `/api/catalog/provider/search?provider=cinemeta&q=${encodeURIComponent(clean)}&page=${safePage}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: ProviderMediaItem[] };
    return data.items || [];
  }

  async details(url: string): Promise<ProviderMediaDetails> {
    const parsed = parseCinemetaRef(url);
    const res = await fetch(
      `/api/catalog/meta?imdbId=${encodeURIComponent(parsed.imdbId)}&kind=${parsed.kind}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch details for ${url}`);
    }
    const meta = (await res.json()) as {
      imdbId: string;
      kind: 'movie' | 'series';
      title: string;
      description?: string;
      cast?: string[];
      director?: string;
      ytTrailerId?: string;
      episodes?: Array<{
        id: string;
        season: number;
        episode: number;
        titleEn?: string;
        titleTa?: string;
        synopsisTa?: string;
        thumbnail?: string;
      }>;
    };
    return {
      url: `${this.baseUrl}/meta/${meta.kind}/${meta.imdbId}.json`,
      title: meta.title || parsed.imdbId,
      synopsis: meta.description || '',
      posterUrl: `https://images.metahub.space/poster/medium/${meta.imdbId}/img`,
      backdropUrl: `https://images.metahub.space/background/medium/${meta.imdbId}/img`,
      kind: meta.kind,
      lang: this.lang,
      genres: ['Cinema'],
      cast: meta.cast || [],
      director: meta.director,
      ytTrailerId: meta.ytTrailerId,
      episodes: (meta.episodes || []).map((ep) => ({
        id: ep.id,
        url: `${this.baseUrl}/meta/series/${meta.imdbId}.json#${ep.id}`,
        season: ep.season,
        episode: ep.episode,
        title: ep.titleEn || ep.titleTa || `Episode ${ep.episode}`,
        synopsis: ep.synopsisTa,
        thumbnail: ep.thumbnail,
      })),
    };
  }

  async links(url: string): Promise<ProviderStreamLink[]> {
    const parsed = parseCinemetaRef(url);
    const res = await fetch(
      `/api/catalog/resolve?imdbId=${encodeURIComponent(parsed.imdbId)}&kind=${parsed.kind}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      streams?: Array<{
        providerName: string;
        url: string;
        type: 'hls' | 'mp4' | 'youtube';
        quality: StreamQuality;
        label: string;
      }>;
    };
    return (data.streams || []).map((s) => ({
      url: s.url,
      name: s.label || s.providerName,
      quality: s.quality || '1080p',
      type: s.type || 'youtube',
    }));
  }
}

/**
 * 2. ArchiveCinemaProvider — Free-to-stream Full MP4 Feature Films (Archive.org)
 */
export class ArchiveCinemaProvider extends BaseProvider {
  readonly name = 'Archive.org Cinema (MP4)';
  readonly lang = 'ta';
  readonly baseUrl = 'https://archive.org';

  async home(page: number): Promise<ProviderMediaItem[]> {
    const safePage = Math.max(1, Math.floor(page));
    const res = await fetch(
      `/api/catalog/provider/home?provider=archive&page=${safePage}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: ProviderMediaItem[] };
    return data.items || [];
  }

  async search(q: string, page: number): Promise<ProviderMediaItem[]> {
    const clean = q.trim();
    if (!clean) return [];
    const safePage = Math.max(1, Math.floor(page));
    const res = await fetch(
      `/api/catalog/provider/search?provider=archive&q=${encodeURIComponent(clean)}&page=${safePage}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: ProviderMediaItem[] };
    return data.items || [];
  }

  async details(url: string): Promise<ProviderMediaDetails> {
    const archiveId = extractArchiveId(url);
    const json = await fetchJsonProxy(`https://archive.org/metadata/${encodeURIComponent(archiveId)}`);
    const meta = (json.metadata as Record<string, unknown> | undefined) || {};
    const title = String(meta.title || archiveId);
    const desc = String(meta.description || `${title} — Public Cinema on Archive.org`).replace(/<[^>]+>/g, '');
    const yearMatch = String(meta.year || meta.date || '').match(/\d{4}/);
    return {
      url: `https://archive.org/details/${archiveId}`,
      title,
      synopsis: desc.slice(0, 500),
      posterUrl: `https://archive.org/services/img/${encodeURIComponent(archiveId)}`,
      backdropUrl: `https://archive.org/services/img/${encodeURIComponent(archiveId)}`,
      year: yearMatch ? Number(yearMatch[0]) : 2020,
      rating: 8.1,
      kind: 'movie',
      lang: this.lang,
      genres: ['Full Feature', 'MP4'],
      cast: [],
      director: String(meta.creator || 'Internet Archive Cinema'),
      episodes: [],
    };
  }

  async links(url: string): Promise<ProviderStreamLink[]> {
    const archiveId = extractArchiveId(url);
    const res = await fetch(
      `/api/catalog/resolve?archiveId=${encodeURIComponent(archiveId)}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      streams?: Array<{
        url: string;
        label: string;
        quality: StreamQuality;
        type: 'hls' | 'mp4' | 'youtube';
      }>;
    };
    return (data.streams || []).map((s) => ({
      url: s.url,
      name: s.label || 'Archive.org MP4',
      quality: s.quality || '720p',
      type: s.type || 'mp4',
    }));
  }
}

/**
 * 3. TamilLiveTvProvider — Live Tamil IPTV HLS Channels
 */
export class TamilLiveTvProvider extends BaseProvider {
  readonly name = 'Tamil Live TV (HLS)';
  readonly lang = 'ta';
  readonly baseUrl = 'https://iptv-org.github.io';

  async home(page: number): Promise<ProviderMediaItem[]> {
    const safePage = Math.max(1, Math.floor(page));
    const res = await fetch(
      `/api/catalog/provider/home?provider=livetv&page=${safePage}`,
      { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: ProviderMediaItem[] };
    return data.items || [];
  }

  async search(q: string, page: number): Promise<ProviderMediaItem[]> {
    const items = await this.home(page);
    const low = q.trim().toLowerCase();
    if (!low) return items;
    return items.filter((item) => item.title.toLowerCase().includes(low));
  }

  async details(url: string): Promise<ProviderMediaDetails> {
    const cleanName = url.startsWith('http') ? 'Tamil Live TV Channel' : url;
    return {
      url,
      title: cleanName,
      synopsis: `Live HLS stream via ${this.name}`,
      kind: 'movie',
      lang: this.lang,
      genres: ['Live TV', 'HLS'],
      cast: [],
      director: this.name,
      episodes: [],
    };
  }

  async links(url: string): Promise<ProviderStreamLink[]> {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return [
        {
          url,
          name: 'Live HLS Stream',
          quality: 'HLS',
          type: url.toLowerCase().includes('.m3u8') ? 'hls' : 'mp4',
        },
      ];
    }
    const items = await this.home(1);
    const found = items.find((c) => c.id === url || c.title.toLowerCase() === url.toLowerCase());
    if (found?.streamUrl) {
      return [
        {
          url: found.streamUrl,
          name: `${found.title} · Live HLS`,
          quality: 'HLS',
          type: found.streamType || 'hls',
        },
      ];
    }
    return [];
  }
}

/**
 * 4. StremioProviderAdapter — Adapts any installed Stremio HTTP addon manifest.json into Provider
 */
export class StremioProviderAdapter extends BaseProvider {
  readonly apiVersion: number;
  readonly name: string;
  readonly lang: string;
  readonly baseUrl: string;
  private readonly manifest: ProviderManifest;

  constructor(manifest: ProviderManifest) {
    super();
    this.manifest = manifest;
    this.apiVersion = manifest.apiVersion || 1;
    this.name = manifest.name;
    this.lang = manifest.languageCode || manifest.language || 'multi';
    this.baseUrl = manifest.baseUrl.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
  }

  async home(page: number): Promise<ProviderMediaItem[]> {
    const cat = this.manifest.stremioCatalogs?.[0];
    if (!cat) return [];
    const skip = Math.max(0, (Math.max(1, page) - 1) * 20);
    const url =
      skip > 0
        ? `${this.baseUrl}/catalog/${encodeURIComponent(cat.type)}/${encodeURIComponent(cat.id)}/skip=${skip}.json`
        : `${this.baseUrl}/catalog/${encodeURIComponent(cat.type)}/${encodeURIComponent(cat.id)}.json`;
    const json = await fetchJsonProxy(url);
    const metas = Array.isArray(json.metas) ? (json.metas as Array<Record<string, unknown>>) : [];
    return metas
      .slice(0, 20)
      .map((m) => mapStremioMetaToProviderItem(m, cat.type, this.lang, this.name, this.baseUrl))
      .filter((x) => x.title.length > 0);
  }

  async search(q: string, page: number): Promise<ProviderMediaItem[]> {
    const cat = this.manifest.stremioCatalogs?.[0];
    if (!cat || !q.trim()) return [];
    const skip = Math.max(0, (Math.max(1, page) - 1) * 20);
    const suffix = skip > 0 ? `/search=${encodeURIComponent(q.trim())}&skip=${skip}.json` : `/search=${encodeURIComponent(q.trim())}.json`;
    const url = `${this.baseUrl}/catalog/${encodeURIComponent(cat.type)}/${encodeURIComponent(cat.id)}${suffix}`;
    const json = await fetchJsonProxy(url);
    const metas = Array.isArray(json.metas) ? (json.metas as Array<Record<string, unknown>>) : [];
    return metas
      .slice(0, 20)
      .map((m) => mapStremioMetaToProviderItem(m, cat.type, this.lang, this.name, this.baseUrl))
      .filter((x) => x.title.length > 0);
  }

  async details(url: string): Promise<ProviderMediaDetails> {
    const parsed = parseCinemetaRef(url);
    const metaUrl = url.includes('/meta/')
      ? url
      : `${this.baseUrl}/meta/${parsed.kind}/${encodeURIComponent(parsed.imdbId)}.json`;
    const json = await fetchJsonProxy(metaUrl);
    const m = (json.meta as Record<string, unknown> | undefined) || {};
    const videos = Array.isArray(m.videos) ? (m.videos as Array<Record<string, unknown>>) : [];
    const trailers = Array.isArray(m.trailers) ? (m.trailers as Array<Record<string, unknown>>) : [];
    const ytId = trailers.find((t) => typeof t.source === 'string')?.source as string | undefined;

    return {
      url: metaUrl,
      title: String(m.name || parsed.imdbId),
      synopsis: String(m.description || ''),
      posterUrl: typeof m.poster === 'string' ? m.poster : undefined,
      backdropUrl: typeof m.background === 'string' ? m.background : undefined,
      year: Number(String(m.year || m.releaseInfo || '2024').match(/\d{4}/)?.[0] || 2024),
      rating: Number.parseFloat(String(m.imdbRating || '7.8')) || 7.8,
      kind: m.type === 'series' ? 'series' : 'movie',
      lang: this.lang,
      genres: Array.isArray(m.genre) ? m.genre.map(String) : ['Cinema'],
      cast: Array.isArray(m.cast) ? m.cast.map(String) : [],
      director: Array.isArray(m.director) && m.director[0] ? String(m.director[0]) : this.name,
      ytTrailerId: ytId,
      episodes: videos.slice(0, 120).map((v, idx) => {
        const season = typeof v.season === 'number' ? v.season : 1;
        const episode = typeof v.episode === 'number' ? v.episode : idx + 1;
        const id = String(v.id || `${parsed.imdbId}:${season}:${episode}`);
        return {
          id,
          url: `${this.baseUrl}/stream/series/${encodeURIComponent(id)}.json`,
          season,
          episode,
          title: String(v.name || v.title || `Episode ${episode}`),
          synopsis: typeof v.overview === 'string' ? v.overview : undefined,
          thumbnail: typeof v.thumbnail === 'string' ? v.thumbnail : undefined,
        };
      }),
    };
  }

  async links(url: string): Promise<ProviderStreamLink[]> {
    const parsed = parseCinemetaRef(url);
    const streamUrl = url.includes('/stream/')
      ? url
      : `${this.baseUrl}/stream/${parsed.kind}/${encodeURIComponent(parsed.episodeTarget || parsed.imdbId)}.json`;
    const json = await fetchJsonProxy(streamUrl);
    const streams = Array.isArray(json.streams) ? (json.streams as Array<Record<string, unknown>>) : [];
    const out: ProviderStreamLink[] = [];
    for (const s of streams.slice(0, 10)) {
      const directUrl = typeof s.url === 'string' ? s.url.trim() : '';
      const ytId = typeof s.ytId === 'string' ? s.ytId.trim() : '';
      const label = String(s.title || s.name || `${this.name} Stream`).replace(/\n/g, ' · ');
      if (directUrl.startsWith('http://') || directUrl.startsWith('https://')) {
        out.push({
          url: directUrl,
          name: label,
          quality: label.includes('1080') ? '1080p' : label.includes('480') ? '480p' : '720p',
          type: directUrl.includes('.m3u8') ? 'hls' : 'mp4',
        });
      } else if (/^[a-zA-Z0-9_-]{6,20}$/.test(ytId)) {
        out.push({
          url: `https://www.youtube-nocookie.com/embed/${ytId}`,
          name: label,
          quality: '1080p',
          type: 'youtube',
        });
      }
    }
    return out;
  }
}

/**
 * 5. BridgedExtensionProvider — Wraps CloudStream / JSON Extension manifests into Provider API v1
 */
export class BridgedExtensionProvider extends BaseProvider {
  readonly apiVersion: number;
  readonly name: string;
  readonly lang: string;
  readonly baseUrl: string;
  private readonly manifest: ProviderManifest;

  constructor(manifest: ProviderManifest) {
    super();
    this.manifest = manifest;
    this.apiVersion = manifest.apiVersion || 1;
    this.name = manifest.name;
    this.lang = manifest.languageCode || manifest.language || 'ta';
    this.baseUrl = manifest.baseUrl || manifest.pluginUrl || '/api/catalog/extension';
  }

  async home(page: number): Promise<ProviderMediaItem[]> {
    const params = new URLSearchParams({
      name: this.manifest.name,
      language: this.lang,
      categories: [...(this.manifest.categories || []), ...(this.manifest.tvTypes || [])].join(','),
      baseUrl: this.manifest.baseUrl || '',
      sourceType: this.manifest.sourceType || '',
      page: String(Math.max(1, page)),
    });
    const res = await fetch(`/api/catalog/extension?${params.toString()}`, {
      cache: 'no-cache',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      sections?: Array<{ items?: Array<Record<string, unknown>> }>;
    };
    const items: ProviderMediaItem[] = [];
    for (const sec of data.sections || []) {
      for (const raw of sec.items || []) {
        items.push({
          id: String(raw.id || ''),
          url: String(raw.streamUrl || raw.imdbId || raw.archiveId || raw.id || ''),
          title: String(raw.titleEn || raw.titleTa || ''),
          posterUrl: typeof raw.posterUrl === 'string' ? raw.posterUrl : undefined,
          backdropUrl: typeof raw.backdropUrl === 'string' ? raw.backdropUrl : undefined,
          year: Number(raw.year || 2025),
          kind: raw.kind === 'series' ? 'series' : 'movie',
          lang: this.lang,
          rating: Number(raw.rating || 8.0),
          genres: Array.isArray(raw.genres) ? raw.genres.map(String) : ['Cinema'],
          director: String(raw.director || this.name),
          synopsis: typeof raw.synopsis === 'string' ? raw.synopsis : undefined,
          sourceBadge: String(raw.sourceBadge || this.name),
          imdbId: typeof raw.imdbId === 'string' ? raw.imdbId : undefined,
          archiveId: typeof raw.archiveId === 'string' ? raw.archiveId : undefined,
          ytTrailerId: typeof raw.ytTrailerId === 'string' ? raw.ytTrailerId : undefined,
          streamUrl: typeof raw.streamUrl === 'string' ? raw.streamUrl : undefined,
          streamType: raw.streamType === 'hls' || raw.streamType === 'mp4' ? raw.streamType : undefined,
        });
      }
    }
    const perPage = 20;
    const start = (Math.max(1, page) - 1) * perPage;
    return items.slice(start, start + perPage);
  }

  async search(q: string, page: number): Promise<ProviderMediaItem[]> {
    const clean = q.trim();
    if (!clean) return this.home(page);
    const res = await fetch(`/api/catalog/search?q=${encodeURIComponent(clean)}`, {
      cache: 'no-cache',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: Array<Record<string, unknown>> };
    return (data.items || []).map((raw) => ({
      id: String(raw.id || ''),
      url: String(raw.streamUrl || raw.imdbId || raw.archiveId || raw.id || ''),
      title: String(raw.titleEn || raw.titleTa || ''),
      posterUrl: typeof raw.posterUrl === 'string' ? raw.posterUrl : undefined,
      backdropUrl: typeof raw.backdropUrl === 'string' ? raw.backdropUrl : undefined,
      year: Number(raw.year || 2025),
      kind: raw.kind === 'series' ? 'series' : 'movie',
      lang: this.lang,
      rating: Number(raw.rating || 8.0),
      sourceBadge: this.name,
      imdbId: typeof raw.imdbId === 'string' ? raw.imdbId : undefined,
      archiveId: typeof raw.archiveId === 'string' ? raw.archiveId : undefined,
      streamUrl: typeof raw.streamUrl === 'string' ? raw.streamUrl : undefined,
      streamType: raw.streamType === 'hls' || raw.streamType === 'mp4' ? raw.streamType : undefined,
    }));
  }

  async details(url: string): Promise<ProviderMediaDetails> {
    if (url.startsWith('ia-') || url.includes('archive.org')) {
      return new ArchiveCinemaProvider().details(url);
    }
    return new CinemetaProvider().details(url);
  }

  async links(url: string): Promise<ProviderStreamLink[]> {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (url.includes('.m3u8') || url.includes('.mp4')) {
        return [
          {
            url,
            name: `${this.name} Direct`,
            quality: url.includes('.m3u8') ? 'HLS' : '1080p',
            type: url.includes('.m3u8') ? 'hls' : 'mp4',
          },
        ];
      }
    }
    if (url.startsWith('ia-') || url.includes('archive.org')) {
      return new ArchiveCinemaProvider().links(url);
    }
    return new CinemetaProvider().links(url);
  }
}

function parseCinemetaRef(input: string): {
  imdbId: string;
  kind: 'movie' | 'series';
  episodeTarget?: string;
} {
  const trimmed = input.trim();
  const isSeries = trimmed.includes('/series/') || /^tt\d+:\d+:\d+$/.test(trimmed);
  const epMatch = trimmed.match(/(tt\d{4,12}:\d+:\d+)/i);
  const idMatch = trimmed.match(/(tt\d{4,12})/i);
  return {
    imdbId: idMatch ? idMatch[1] : trimmed.replace(/^.*\/([^/]+)\.json$/, '$1'),
    kind: isSeries ? 'series' : 'movie',
    episodeTarget: epMatch?.[1],
  };
}

function extractArchiveId(input: string): string {
  const trimmed = input.trim();
  const detailMatch = trimmed.match(/archive\.org\/(?:details|metadata|download)\/([^/?#]+)/i);
  if (detailMatch) return decodeURIComponent(detailMatch[1]);
  return trimmed.replace(/^ia-/, '');
}

function mapStremioMetaToProviderItem(
  m: Record<string, unknown>,
  catType: string,
  lang: string,
  badge: string,
  baseUrl: string
): ProviderMediaItem {
  const rawId = String(m.imdb_id || m.id || '');
  const kind: 'movie' | 'series' = catType === 'series' || m.type === 'series' ? 'series' : 'movie';
  return {
    id: rawId,
    url: `${baseUrl}/meta/${kind}/${encodeURIComponent(rawId)}.json`,
    title: String(m.name || ''),
    posterUrl: typeof m.poster === 'string' ? m.poster : undefined,
    backdropUrl: typeof m.background === 'string' ? m.background : undefined,
    logoUrl: typeof m.logo === 'string' ? m.logo : undefined,
    year: Number(String(m.year || m.releaseInfo || '2024').match(/\d{4}/)?.[0] || 2024),
    kind,
    lang,
    rating: Number.parseFloat(String(m.imdbRating || '7.8')) || 7.8,
    genres: Array.isArray(m.genre) ? m.genre.map(String) : ['Cinema'],
    director: badge,
    synopsis: typeof m.description === 'string' ? m.description : '',
    sourceBadge: badge,
    imdbId: rawId.startsWith('tt') ? rawId : undefined,
  };
}

export function getBuiltinProviders(): Array<{ id: string; provider: Provider }> {
  return [
    { id: 'builtin-cinemeta', provider: new CinemetaProvider() },
    { id: 'builtin-archive', provider: new ArchiveCinemaProvider() },
    { id: 'builtin-livetv', provider: new TamilLiveTvProvider() },
  ];
}

export function manifestToProvider(manifest: ProviderManifest): Provider {
  if (manifest.resolverType === 'stremio-addon') {
    return new StremioProviderAdapter(manifest);
  }
  return new BridgedExtensionProvider(manifest);
}
