import { fetchJsonWithProxy, fetchWithProxy } from '@/lib/proxy';
import type { MediaItem, Provider, RepoPlugin, StreamLink } from '@/lib/types';

function extractArchiveId(urlOrId: string): string {
  const match = urlOrId.match(/archive\.org\/(?:details|metadata|download)\/([^/?#]+)/i);
  if (match) return decodeURIComponent(match[1]);
  return urlOrId.trim().replace(/^ia-/, '');
}

function cleanHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export class ArchiveCinemaProvider implements Provider {
  internalName = 'archive-cinema';
  name = 'Archive Cinema (MP4)';
  lang = 'en';
  baseUrl = 'https://archive.org';

  async home(page: number): Promise<MediaItem[]> {
    const safePage = Math.max(1, Math.floor(page));
    const q = 'collection:feature_films AND mediatype:movies AND format:"MPEG4" AND -sex AND -porn AND -erotic AND -adult';
    const targetUrl = `${this.baseUrl}/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier,title&sort[]=downloads+desc&rows=18&page=${safePage}&output=json`;
    const data = await fetchJsonWithProxy<{
      response?: { docs?: Array<{ identifier?: string; title?: string }> };
    }>(targetUrl);

    const docs = data.response?.docs || [];
    const items: MediaItem[] = [];
    for (const d of docs) {
      const id = (d.identifier || '').trim();
      const title = (d.title || id).trim();
      if (!id || !title) continue;
      if (/moviesda|tamilrockers|tamilyogi|isaimini|filmzoo|z-flix|capcut|filmcollectief/i.test(`${id} ${title}`)) {
        continue;
      }
      items.push({
        title,
        url: `${this.baseUrl}/details/${encodeURIComponent(id)}`,
        poster: `${this.baseUrl}/services/img/${encodeURIComponent(id)}`,
      });
    }
    return items;
  }

  async search(q: string, page: number): Promise<MediaItem[]> {
    const clean = q.trim();
    if (!clean) return [];
    const safePage = Math.max(1, Math.floor(page));
    const expr = `(${clean}) AND mediatype:movies AND format:"MPEG4" AND -sex AND -porn AND -erotic AND -adult`;
    const targetUrl = `${this.baseUrl}/advancedsearch.php?q=${encodeURIComponent(expr)}&fl[]=identifier,title&sort[]=downloads+desc&rows=18&page=${safePage}&output=json`;
    const data = await fetchJsonWithProxy<{
      response?: { docs?: Array<{ identifier?: string; title?: string }> };
    }>(targetUrl);

    return (data.response?.docs || [])
      .filter((d) => Boolean(d.identifier))
      .map((d) => {
        const id = d.identifier!.trim();
        return {
          title: (d.title || id).trim(),
          url: `${this.baseUrl}/details/${encodeURIComponent(id)}`,
          poster: `${this.baseUrl}/services/img/${encodeURIComponent(id)}`,
        };
      });
  }

  async details(url: string): Promise<{ title: string; plot?: string; episodes: MediaItem[] }> {
    const id = extractArchiveId(url);
    const meta = await fetchJsonWithProxy<{
      metadata?: { title?: string; description?: string; year?: string };
      files?: Array<{ name: string; format?: string; size?: string }>;
    }>(`${this.baseUrl}/metadata/${encodeURIComponent(id)}`);

    const title = meta.metadata?.title?.trim() || id;
    const plot = cleanHtml(meta.metadata?.description) || `${title} — Free full-length feature on Archive.org.`;
    const videoFiles = (meta.files || []).filter(
      (f) => /\.(mp4|m3u8)$/i.test(f.name) && !f.name.startsWith('__') && Number(f.size || 0) > 100_000
    );

    const episodes: MediaItem[] =
      videoFiles.length > 0
        ? videoFiles.slice(0, 12).map((f, idx) => ({
            title: videoFiles.length === 1 ? `Full Movie · ${f.format || 'MP4'}` : `Part ${idx + 1} · ${f.name}`,
            url: `${this.baseUrl}/download/${encodeURIComponent(id)}/${encodeURIComponent(f.name)}`,
            poster: `${this.baseUrl}/services/img/${encodeURIComponent(id)}`,
          }))
        : [
            {
              title: 'Watch Full Movie',
              url: `${this.baseUrl}/details/${encodeURIComponent(id)}`,
              poster: `${this.baseUrl}/services/img/${encodeURIComponent(id)}`,
            },
          ];

    return { title, plot, episodes };
  }

  async links(url: string): Promise<StreamLink[]> {
    if (/\.(mp4|m3u8)(\?|$)/i.test(url)) {
      return [
        {
          url,
          quality: '720p',
          isHls: url.toLowerCase().includes('.m3u8'),
        },
      ];
    }

    const id = extractArchiveId(url);
    const meta = await fetchJsonWithProxy<{
      files?: Array<{ name: string; format?: string; size?: string; height?: string }>;
    }>(`${this.baseUrl}/metadata/${encodeURIComponent(id)}`);

    const files = (meta.files || []).filter(
      (f) => /\.(mp4|m3u8)$/i.test(f.name) && !f.name.startsWith('__') && Number(f.size || 0) > 100_000
    );

    return files.slice(0, 6).map((f) => {
      const h = Number(f.height || 0);
      const quality = h >= 1000 ? '1080p' : h >= 600 ? '720p' : '480p';
      const isHls = f.name.toLowerCase().endsWith('.m3u8');
      return {
        url: `${this.baseUrl}/download/${encodeURIComponent(id)}/${encodeURIComponent(f.name)}`,
        quality: `${quality} (${f.format || (isHls ? 'HLS' : 'MP4')})`,
        isHls,
      };
    });
  }
}

export class TamilLiveTvProvider implements Provider {
  internalName = 'tamil-live-tv';
  name = 'Tamil Live TV (HLS)';
  lang = 'ta';
  baseUrl = 'https://iptv-org.github.io';

  private async fetchChannels(): Promise<MediaItem[]> {
    const res = await fetchWithProxy(`${this.baseUrl}/iptv/languages/tam.m3u`);
    const txt = await res.text();
    const lines = txt.split(/\r?\n/);
    const channels: MediaItem[] = [];
    for (let i = 0; i < lines.length - 1; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXTINF:')) continue;
      const streamUrl = lines[i + 1].trim();
      if (!streamUrl.startsWith('http://') && !streamUrl.startsWith('https://')) continue;
      const logo = line.match(/tvg-logo="([^"]+)"/i)?.[1];
      const comma = line.lastIndexOf(',');
      const title = (comma >= 0 ? line.slice(comma + 1) : 'Live TV').replace(/\[[^\]]+\]/g, '').trim();
      if (/xxx|adult|porn/i.test(title)) continue;
      channels.push({
        title: title || 'Tamil Live TV',
        url: streamUrl,
        poster: logo,
      });
    }
    return channels;
  }

  async home(page: number): Promise<MediaItem[]> {
    const all = await this.fetchChannels();
    const perPage = 14;
    const start = (Math.max(1, page) - 1) * perPage;
    return all.slice(start, start + perPage);
  }

  async search(q: string, page: number): Promise<MediaItem[]> {
    const low = q.trim().toLowerCase();
    if (!low) return [];
    const all = await this.fetchChannels();
    const filtered = all.filter((c) => c.title.toLowerCase().includes(low));
    const perPage = 18;
    const start = (Math.max(1, page) - 1) * perPage;
    return filtered.slice(start, start + perPage);
  }

  async details(url: string): Promise<{ title: string; plot?: string; episodes: MediaItem[] }> {
    const channels = await this.fetchChannels().catch(() => [] as MediaItem[]);
    const match = channels.find((c) => c.url === url);
    return {
      title: match?.title || 'Tamil Live TV',
      plot: 'Live HLS television stream from public Tamil IPTV directory.',
      episodes: [
        {
          title: 'Watch Live HLS Stream',
          url,
          poster: match?.poster,
        },
      ],
    };
  }

  async links(url: string): Promise<StreamLink[]> {
    return [
      {
        url,
        quality: 'Live HLS',
        isHls: url.toLowerCase().includes('.m3u8'),
      },
    ];
  }
}

export class CinemetaCatalogProvider implements Provider {
  internalName = 'cinemeta-catalog';
  name = 'Cinemeta (Series & Info)';
  lang = 'en';
  baseUrl = 'https://v3-cinemeta.strem.io';

  async home(page: number): Promise<MediaItem[]> {
    const safePage = Math.max(1, Math.floor(page));
    const skip = (safePage - 1) * 18;
    const url =
      safePage === 1
        ? `${this.baseUrl}/catalog/series/year/genre=2025.json`
        : `${this.baseUrl}/catalog/movie/top/skip=${skip}.json`;
    const data = await fetchJsonWithProxy<{
      metas?: Array<{ id?: string; imdb_id?: string; name?: string; type?: string; poster?: string }>;
    }>(url);

    return (data.metas || [])
      .slice(0, 18)
      .filter((m) => Boolean(m.name && (m.imdb_id || m.id)))
      .map((m) => {
        const imdbId = (m.imdb_id || m.id || '').trim();
        const kind = m.type === 'series' ? 'series' : 'movie';
        return {
          title: m.name!.trim(),
          url: `${this.baseUrl}/meta/${kind}/${encodeURIComponent(imdbId)}.json`,
          poster: m.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
        };
      });
  }

  async search(q: string, page: number): Promise<MediaItem[]> {
    const clean = q.trim();
    if (!clean) return [];
    const encoded = encodeURIComponent(clean);
    const [movies, series] = await Promise.all([
      fetchJsonWithProxy<{ metas?: Array<{ id?: string; imdb_id?: string; name?: string; poster?: string }> }>(
        `${this.baseUrl}/catalog/movie/top/search=${encoded}.json`
      ),
      fetchJsonWithProxy<{ metas?: Array<{ id?: string; imdb_id?: string; name?: string; poster?: string }> }>(
        `${this.baseUrl}/catalog/series/top/search=${encoded}.json`
      ),
    ]);
    const combined: MediaItem[] = [
      ...(movies.metas || []).map((m) => {
        const imdbId = (m.imdb_id || m.id || '').trim();
        return {
          title: (m.name || imdbId).trim(),
          url: `${this.baseUrl}/meta/movie/${encodeURIComponent(imdbId)}.json`,
          poster: m.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
        };
      }),
      ...(series.metas || []).map((m) => {
        const imdbId = (m.imdb_id || m.id || '').trim();
        return {
          title: (m.name || imdbId).trim(),
          url: `${this.baseUrl}/meta/series/${encodeURIComponent(imdbId)}.json`,
          poster: m.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
        };
      }),
    ].filter((x) => Boolean(x.title));
    const perPage = 18;
    const start = (Math.max(1, page) - 1) * perPage;
    return combined.slice(start, start + perPage);
  }

  async details(url: string): Promise<{ title: string; plot?: string; episodes: MediaItem[] }> {
    const data = await fetchJsonWithProxy<{
      meta?: {
        id?: string;
        name?: string;
        description?: string;
        poster?: string;
        videos?: Array<{ id?: string; season?: number; episode?: number; name?: string; title?: string; thumbnail?: string }>;
      };
    }>(url);
    const meta = data.meta;
    const videos = Array.isArray(meta?.videos) ? meta!.videos : [];
    const episodes: MediaItem[] =
      videos.length > 0
        ? videos.slice(0, 60).map((v, idx) => {
            const s = v.season ?? 1;
            const e = v.episode ?? idx + 1;
            const epTitle = (v.name || v.title || `Episode ${e}`).trim();
            return {
              title: `S${s} E${e} · ${epTitle}`,
              url,
              poster: v.thumbnail || meta?.poster,
            };
          })
        : [{ title: meta?.name || 'Movie', url, poster: meta?.poster }];

    return {
      title: meta?.name || 'Untitled',
      plot: meta?.description,
      episodes,
    };
  }

  async links(url: string): Promise<StreamLink[]> {
    const data = await fetchJsonWithProxy<{
      meta?: {
        name?: string;
        trailers?: Array<{ source?: string }>;
      };
    }>(url);
    const title = (data.meta?.name || '').trim();
    if (!title) return [];
    // Attempt exact match on Archive.org public cinema for playable MP4
    const archive = new ArchiveCinemaProvider();
    const hits = await archive.search(title, 1);
    const exact = hits.find(
      (h) => h.title.toLowerCase().replace(/[^a-z0-9]/g, '') === title.toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    if (exact) {
      const mp4Links = await archive.links(exact.url);
      if (mp4Links.length > 0) return mp4Links;
    }
    return [];
  }
}

export const BUILTIN_PROVIDERS: Provider[] = [
  new ArchiveCinemaProvider(),
  new TamilLiveTvProvider(),
  new CinemetaCatalogProvider(),
];

export const BUILTIN_PLUGIN_MANIFESTS: RepoPlugin[] = BUILTIN_PROVIDERS.map((p) => ({
  internalName: p.internalName,
  name: p.name,
  url: `https://cdn.jsdelivr.net/gh/spidy-stream/builtin@main/${p.internalName}.js`,
  className: p.internalName,
  version: 1,
  apiVersion: 1,
  lang: p.lang,
}));
