import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isNonEmptyString(val: unknown, maxLen: number): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

function isValidRoomId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80')) return true;
    if (low.startsWith('::ffff:')) {
      return isPrivateIpAddress(low.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP(S) URLs are supported');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Private/local hostnames are not permitted');
  }
  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) throw new Error('Private IP addresses are not permitted');
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Host DNS resolution failed');
  }
  for (const rec of records) {
    if (isPrivateIpAddress(rec.address)) {
      throw new Error('Resolved private IP address is not permitted');
    }
  }
  return parsed;
}

async function safeExternalFetch(rawUrl: string, maxBytes = 2 * 1024 * 1024): Promise<{ text: string; finalUrl: string; status: number; contentType: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'SPIDY-STREAM/1.0',
        Accept: 'application/json, text/plain, */*',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error(`Redirect missing location (HTTP ${res.status})`);
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw new Error('Response exceeds 2MB size limit');
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      throw new Error('Response exceeds 2MB size limit');
    }
    const text = Buffer.from(buf).toString('utf8');
    return {
      text,
      finalUrl: safeUrl.toString(),
      status: res.status,
      contentType: res.headers.get('content-type') || 'application/octet-stream',
    };
  }
  throw new Error('Too many redirects');
}

interface CatalogCard {
  id: string;
  imdbId?: string;
  archiveId?: string;
  ytTrailerId?: string;
  titleTa: string;
  titleEn: string;
  kind: 'movie' | 'series';
  year: number;
  rating: number;
  language: 'Tamil' | 'English' | 'Hindi';
  genres: string[];
  cast: string[];
  director: string;
  synopsis: string;
  posterUrl?: string;
  backdropUrl?: string;
  logoUrl?: string;
  streamUrl?: string;
  streamType?: 'hls' | 'mp4';
  recentlyAdded?: boolean;
  sourceBadge: string;
}

interface CinemetaMeta {
  id?: string;
  imdb_id?: string;
  name?: string;
  type?: 'movie' | 'series';
  year?: string | number;
  releaseInfo?: string;
  imdbRating?: string;
  genre?: string[];
  genres?: string[];
  cast?: string[];
  director?: string[];
  description?: string;
  poster?: string;
  background?: string;
  logo?: string;
  country?: string;
}

function mapCinemetaItem(m: CinemetaMeta, badge: string, defaultLang: 'Tamil' | 'English' = 'English'): CatalogCard | null {
  const imdbId = (m.imdb_id || m.id || '').trim();
  const title = (m.name || '').trim();
  if (!title || !imdbId) return null;
  const yearMatch = String(m.year || m.releaseInfo || '').match(/\d{4}/);
  const year = yearMatch ? Number(yearMatch[0]) : 2024;
  const rating = Number.parseFloat(String(m.imdbRating || '7.8')) || 7.8;
  const isTamil =
    defaultLang === 'Tamil' ||
    String(m.country || '').toLowerCase().includes('india') ||
    /vikram|leo|jailer|maharaja|kaithi|amaran|meiyazhagan|ponniyin|ps-1|sardar|soorarai|asuran|vada chennai/i.test(title);
  return {
    id: imdbId,
    imdbId,
    titleTa: title,
    titleEn: title,
    kind: m.type === 'series' ? 'series' : 'movie',
    year,
    rating: Number(rating.toFixed(1)),
    language: isTamil ? 'Tamil' : 'English',
    genres: Array.isArray(m.genre) ? m.genre.slice(0, 4) : Array.isArray(m.genres) ? m.genres.slice(0, 4) : ['Cinema'],
    cast: Array.isArray(m.cast) ? m.cast.slice(0, 5) : [],
    director: Array.isArray(m.director) && m.director[0] ? m.director[0] : 'Cinema Feature',
    synopsis: m.description || `${title} (${year})`,
    posterUrl: m.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
    backdropUrl: m.background || `https://images.metahub.space/background/medium/${imdbId}/img`,
    logoUrl: m.logo || `https://images.metahub.space/logo/medium/${imdbId}/img`,
    recentlyAdded: year >= 2024,
    sourceBadge: badge,
  };
}

let discoverCache: { expiresAt: number; payload: unknown } | null = null;

async function fetchCinemetaJson(url: string): Promise<CinemetaMeta[]> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return [];
    const json = (await res.json()) as { metas?: CinemetaMeta[] };
    return Array.isArray(json.metas) ? json.metas : [];
  } catch {
    return [];
  }
}

async function fetchArchiveMovies(queryExpr: string, rows = 18, page = 1): Promise<CatalogCard[]> {
  try {
    const safeQ = `${queryExpr} AND mediatype:movies AND format:"MPEG4" AND -sex AND -porn AND -erotic AND -adult AND -xxx`;
    const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(safeQ)}&fl[]=identifier,title,year,description,item_size&sort[]=downloads+desc&rows=${rows}&page=${Math.max(1, page)}&output=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      response?: { docs?: Array<{ identifier: string; title?: string; year?: string | number; description?: string; item_size?: number }> };
    };
    const docs = data.response?.docs || [];
    const out: CatalogCard[] = [];
    for (const d of docs) {
      const title = String(d.title || d.identifier).trim();
      const idLow = d.identifier.toLowerCase();
      const titleLow = title.toLowerCase();
      if (/sex|porn|erotic|xxx|nude/.test(`${titleLow} ${idLow}`)) continue;
      if (/moviesda|tamilrockers|tamilyogi|isaimini|filmzoo|z-flix|capcut|ssscap|hdrip|dvdrip|filmcollectief/.test(`${titleLow} ${idLow}`)) {
        continue;
      }
      const yearNum = Number(String(d.year || '').match(/\d{4}/)?.[0] || 2020);
      out.push({
        id: `ia-${d.identifier}`,
        archiveId: d.identifier,
        titleTa: title,
        titleEn: title,
        kind: 'movie',
        year: yearNum,
        rating: 8.1,
        language: /tamil|chennai|kollywood/.test(`${titleLow} ${String(d.description || '').toLowerCase()}`) ? 'Tamil' : 'English',
        genres: ['Full Feature', 'Archive.org'],
        cast: [],
        director: 'Internet Archive Cinema',
        synopsis: typeof d.description === 'string' ? d.description.replace(/<[^>]+>/g, '').slice(0, 320) : `${title} — Free-to-stream full public cinema on Archive.org.`,
        posterUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
        backdropUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
        recentlyAdded: false,
        sourceBadge: 'Full Movie (MP4)',
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchIptvPlaylistCards(
  playlistUrl: string,
  extName: string,
  lang: 'Tamil' | 'English' | 'Hindi',
  limitCount = 20
): Promise<CatalogCard[]> {
  try {
    const r = await fetch(playlistUrl, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) return [];
    const txt = await r.text();
    const lines = txt.split(/\r?\n/);
    const channels: CatalogCard[] = [];
    for (let i = 0; i < lines.length && channels.length < limitCount; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXTINF:')) continue;
      const nextUrl = (lines[i + 1] || '').trim();
      if (!nextUrl.startsWith('http://') && !nextUrl.startsWith('https://')) continue;
      const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      const commaIdx = line.lastIndexOf(',');
      const rawTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : 'Live Channel';
      const cleanTitle = rawTitle.replace(/\[[^\]]+\]/g, '').trim() || 'Live TV';
      if (/xxx|adult|porn/i.test(cleanTitle)) continue;
      channels.push({
        id: `live-${cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')}-${channels.length}`,
        titleTa: cleanTitle,
        titleEn: cleanTitle,
        kind: 'movie',
        year: 2026,
        rating: 8.6,
        language: lang,
        genres: ['Live TV', groupMatch?.[1] || 'HLS Stream'],
        cast: [],
        director: extName,
        synopsis: `${cleanTitle} — Live HLS channel via ${extName}`,
        posterUrl: logoMatch?.[1] || '/images/hero_tamil_cinema.jpg',
        backdropUrl: logoMatch?.[1] || '/images/hero_tamil_cinema.jpg',
        streamUrl: nextUrl,
        streamType: nextUrl.includes('.m3u8') ? 'hls' : 'mp4',
        recentlyAdded: true,
        sourceBadge: `${extName} LIVE`,
      });
    }
    return channels;
  } catch {
    return [];
  }
}

interface PeerInfo {
  peerId: string;
  displayName: string;
  role: 'host' | 'viewer';
  ws: WebSocket;
}

const rooms = new Map<string, Map<string, PeerInfo>>();

function broadcastToRoom(
  roomId: string,
  payload: Record<string, unknown>,
  excludePeerId?: string
): void {
  const roomPeers = rooms.get(roomId);
  if (!roomPeers) return;
  const serialized = JSON.stringify(payload);
  for (const [pid, peer] of roomPeers.entries()) {
    if (pid === excludePeerId) continue;
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(serialized);
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    res.json({
      ok: true,
      service: 'spidy-stream-backend',
      geminiConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
      activeLiveRooms: rooms.size,
      timestamp: Date.now(),
    });
  });

  // SSRF-safe external JSON proxy for extension manifests, Stremio addons & CloudStream repos
  app.get('/api/proxy/fetch', async (req: Request, res: Response) => {
    const targetUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!targetUrl || targetUrl.length > 1500) {
      res.status(400).json({ error: 'INVALID_URL', message: 'Valid target URL is required.' });
      return;
    }
    try {
      const result = await safeExternalFetch(targetUrl);
      res.status(result.status);
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('X-Resolved-Url', result.finalUrl);
      res.send(result.text);
    } catch (err) {
      res.status(502).json({
        error: 'PROXY_FETCH_FAILED',
        message: err instanceof Error ? err.message : 'Unable to fetch external URL.',
      });
    }
  });

  // Live Cinema Discovery (2024-2026 Recent Movies, Web Series, Full Public Cinema & Live Tamil TV)
  app.get('/api/catalog/discover', async (_req: Request, res: Response) => {
    if (discoverCache && discoverCache.expiresAt > Date.now()) {
      res.json(discoverCache.payload);
      return;
    }

    const [
      recent2026MoviesRaw,
      recent2025MoviesRaw,
      recent2026SeriesRaw,
      recent2025SeriesRaw,
      topMoviesRaw,
      topSeriesRaw,
      dragonRaw,
      vidaaRaw,
      amaranRaw,
      maharajaRaw,
      lubberRaw,
      vettaiyanRaw,
      suzhalRaw,
      panchayatRaw,
      mirzapurRaw,
      archiveFeatureRaw,
      liveTamilTv,
    ] = await Promise.all([
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/year/genre=2026.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/year/genre=2025.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/year/genre=2026.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/year/genre=2025.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/top.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=dragon.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=vidaamuyarchi.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=amaran.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=maharaja.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=lubber%20pandhu.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=vettaiyan.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/top/search=suzhal.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/top/search=panchayat.json'),
      fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/top/search=mirzapur.json'),
      fetchArchiveMovies('collection:feature_films', 20),
      fetchIptvPlaylistCards('https://iptv-org.github.io/iptv/languages/tam.m3u', 'Tamil Live TV', 'Tamil', 16),
    ]);

    const tamilRecentMap = new Map<string, CatalogCard>();
    for (const raw of [
      ...dragonRaw.slice(0, 2),
      ...vidaaRaw.slice(0, 2),
      ...amaranRaw.slice(0, 2),
      ...maharajaRaw.slice(0, 2),
      ...lubberRaw.slice(0, 2),
      ...vettaiyanRaw.slice(0, 2),
    ]) {
      const mapped = mapCinemetaItem(raw, 'Recent Tamil', 'Tamil');
      if (mapped && mapped.year >= 2020 && !tamilRecentMap.has(mapped.id)) {
        tamilRecentMap.set(mapped.id, { ...mapped, recentlyAdded: mapped.year >= 2024 });
      }
    }

    const newMoviesMap = new Map<string, CatalogCard>();
    for (const raw of [...recent2026MoviesRaw.slice(0, 10), ...recent2025MoviesRaw.slice(0, 12)]) {
      const mapped = mapCinemetaItem(raw, 'New Release');
      if (mapped && !newMoviesMap.has(mapped.id)) {
        newMoviesMap.set(mapped.id, { ...mapped, recentlyAdded: true });
      }
    }

    const webSeriesMap = new Map<string, CatalogCard>();
    for (const raw of [
      ...suzhalRaw.slice(0, 2),
      ...panchayatRaw.slice(0, 2),
      ...mirzapurRaw.slice(0, 2),
      ...recent2026SeriesRaw.slice(0, 8),
      ...recent2025SeriesRaw.slice(0, 8),
      ...topSeriesRaw.slice(0, 10),
    ]) {
      const mapped = mapCinemetaItem({ ...raw, type: 'series' }, 'Web Series');
      if (mapped && !webSeriesMap.has(mapped.id)) {
        webSeriesMap.set(mapped.id, mapped);
      }
    }

    const trendingMovies = topMoviesRaw
      .slice(0, 18)
      .map((m) => mapCinemetaItem(m, 'Cinemeta'))
      .filter((x): x is CatalogCard => x !== null);

    const payload = {
      hero:
        tamilRecentMap.values().next().value ||
        newMoviesMap.values().next().value ||
        trendingMovies[0] ||
        archiveFeatureRaw[0] ||
        null,
      sections: [
        {
          id: 'tamil-recent',
          title: 'Recent Tamil Cinema (2024–2026)',
          items: Array.from(tamilRecentMap.values()),
        },
        {
          id: 'new-releases',
          title: 'Recently Released Movies (2025–2026)',
          items: Array.from(newMoviesMap.values()),
        },
        {
          id: 'web-series',
          title: 'Web Series & Tamil Originals (With Episodes)',
          items: Array.from(webSeriesMap.values()),
        },
        {
          id: 'free-classic-films',
          title: 'Free Full Movies (Watch Full Film Now · MP4)',
          items: archiveFeatureRaw,
        },
        {
          id: 'live-tamil-tv',
          title: 'Live Tamil TV Channels (Full HLS Stream)',
          items: liveTamilTv,
        },
        {
          id: 'trending-movies',
          title: 'Trending Global Cinema',
          items: trendingMovies,
        },
      ].filter((s) => s.items.length > 0),
    };

    discoverCache = {
      expiresAt: Date.now() + 5 * 60 * 1000,
      payload,
    };
    res.json(payload);
  });

  // Live Full Metadata & Series Episodes (Seasons + Episodes from Cinemeta)
  app.get('/api/catalog/meta', async (req: Request, res: Response) => {
    const imdbId = typeof req.query.imdbId === 'string' ? req.query.imdbId.trim() : '';
    const kind = req.query.kind === 'series' ? 'series' : 'movie';
    if (!imdbId || !/^tt\d{4,12}$/i.test(imdbId)) {
      res.status(400).json({ error: 'INVALID_IMDB_ID' });
      return;
    }
    try {
      const r = await fetch(
        `https://v3-cinemeta.strem.io/meta/${kind}/${encodeURIComponent(imdbId)}.json`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!r.ok) {
        res.status(404).json({ error: 'META_NOT_FOUND' });
        return;
      }
      const data = (await r.json()) as {
        meta?: CinemetaMeta & {
          trailers?: Array<{ source?: string }>;
          trailerStreams?: Array<{ ytId?: string }>;
          videos?: Array<{
            id?: string;
            season?: number;
            episode?: number;
            number?: number;
            name?: string;
            title?: string;
            overview?: string;
            description?: string;
            thumbnail?: string;
            released?: string;
          }>;
        };
      };
      const meta = data.meta;
      if (!meta) {
        res.status(404).json({ error: 'META_NOT_FOUND' });
        return;
      }
      const ytId =
        meta.trailers?.find((t) => typeof t.source === 'string' && /^[a-zA-Z0-9_-]{6,20}$/.test(t.source.trim()))?.source?.trim() ||
        meta.trailerStreams?.find((t) => typeof t.ytId === 'string' && /^[a-zA-Z0-9_-]{6,20}$/.test(t.ytId.trim()))?.ytId?.trim();
      const episodes = Array.isArray(meta.videos)
        ? meta.videos
            .filter((v) => (v.season ?? 1) >= 0)
            .slice(0, 120)
            .map((v, idx) => {
              const season = typeof v.season === 'number' ? v.season : 1;
              const epNum = typeof v.episode === 'number' ? v.episode : typeof v.number === 'number' ? v.number : idx + 1;
              const title = (v.name || v.title || `Episode ${epNum}`).trim();
              return {
                id: v.id || `${imdbId}:${season}:${epNum}`,
                season,
                episode: epNum,
                titleTa: `S${season} E${epNum} · ${title}`,
                titleEn: `S${season} E${epNum} · ${title}`,
                durationSec: 2700,
                synopsisTa: (v.overview || v.description || `${title} — Season ${season}, Episode ${epNum}`).slice(0, 280),
                thumbnail: typeof v.thumbnail === 'string' ? v.thumbnail : undefined,
              };
            })
        : [];
      res.json({
        imdbId,
        kind,
        title: meta.name || imdbId,
        description: meta.description || '',
        cast: Array.isArray(meta.cast) ? meta.cast.slice(0, 8) : [],
        director: Array.isArray(meta.director) && meta.director[0] ? meta.director[0] : undefined,
        ytTrailerId: ytId,
        episodes,
      });
    } catch {
      res.status(502).json({ error: 'META_FETCH_FAILED' });
    }
  });

  // Live Multi-Source Catalog Search
  app.get('/api/catalog/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 120) {
      res.json({ items: [] });
      return;
    }

    const encoded = encodeURIComponent(q);
    const [moviesRaw, seriesRaw, archiveRaw] = await Promise.all([
      fetchCinemetaJson(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encoded}.json`),
      fetchCinemetaJson(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encoded}.json`),
      fetchArchiveMovies(`(${q})`, 12),
    ]);

    const cinemetaItems = [
      ...moviesRaw.slice(0, 12).map((m) => mapCinemetaItem(m, 'Cinemeta')),
      ...seriesRaw.slice(0, 8).map((m) => mapCinemetaItem({ ...m, type: 'series' }, 'Cinemeta')),
    ].filter((x): x is CatalogCard => x !== null);

    res.json({
      items: [...cinemetaItems, ...archiveRaw],
    });
  });

  // Standardized Provider API v1 endpoints (home(page) & search(q, page))
  app.get('/api/catalog/provider/home', async (req: Request, res: Response) => {
    const provider = typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'cinemeta';
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const toProviderItem = (card: CatalogCard) => ({
      id: card.id,
      url: card.streamUrl || card.archiveId || (card.imdbId ? `https://v3-cinemeta.strem.io/meta/${card.kind}/${card.imdbId}.json` : card.id),
      title: card.titleEn || card.titleTa,
      posterUrl: card.posterUrl,
      backdropUrl: card.backdropUrl,
      logoUrl: card.logoUrl,
      year: card.year,
      kind: card.kind,
      lang: card.language === 'English' ? 'en' : card.language === 'Hindi' ? 'hi' : 'ta',
      rating: card.rating,
      genres: card.genres,
      director: card.director,
      synopsis: card.synopsis,
      sourceBadge: card.sourceBadge,
      imdbId: card.imdbId,
      archiveId: card.archiveId,
      ytTrailerId: card.ytTrailerId,
      streamUrl: card.streamUrl,
      streamType: card.streamType,
    });

    if (provider === 'archive') {
      const cards = await fetchArchiveMovies('collection:feature_films', 20, page);
      res.json({ provider, page, items: cards.map(toProviderItem) });
      return;
    }

    if (provider === 'livetv') {
      const allChannels = await fetchIptvPlaylistCards(
        'https://iptv-org.github.io/iptv/languages/tam.m3u',
        'Tamil Live TV',
        'Tamil',
        60
      );
      const perPage = 20;
      const slice = allChannels.slice((page - 1) * perPage, page * perPage);
      res.json({ provider, page, items: slice.map(toProviderItem) });
      return;
    }

    const skip = (page - 1) * 20;
    const [moviesRaw, seriesRaw] = await Promise.all([
      fetchCinemetaJson(
        skip > 0
          ? `https://v3-cinemeta.strem.io/catalog/movie/year/genre=2025&skip=${skip}.json`
          : 'https://v3-cinemeta.strem.io/catalog/movie/year/genre=2026.json'
      ),
      fetchCinemetaJson(
        skip > 0
          ? `https://v3-cinemeta.strem.io/catalog/series/top/skip=${skip}.json`
          : 'https://v3-cinemeta.strem.io/catalog/series/year/genre=2026.json'
      ),
    ]);
    const cards: CatalogCard[] = [
      ...moviesRaw.slice(0, 12).map((m) => mapCinemetaItem(m, 'SPIDY Cinema')),
      ...seriesRaw.slice(0, 8).map((m) => mapCinemetaItem({ ...m, type: 'series' }, 'Web Series')),
    ].filter((x): x is CatalogCard => x !== null);
    res.json({ provider: 'cinemeta', page, items: cards.map(toProviderItem) });
  });

  app.get('/api/catalog/provider/search', async (req: Request, res: Response) => {
    const provider = typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'cinemeta';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    if (!q || q.length > 120) {
      res.json({ provider, page, items: [] });
      return;
    }

    const toProviderItem = (card: CatalogCard) => ({
      id: card.id,
      url: card.streamUrl || card.archiveId || (card.imdbId ? `https://v3-cinemeta.strem.io/meta/${card.kind}/${card.imdbId}.json` : card.id),
      title: card.titleEn || card.titleTa,
      posterUrl: card.posterUrl,
      backdropUrl: card.backdropUrl,
      logoUrl: card.logoUrl,
      year: card.year,
      kind: card.kind,
      lang: card.language === 'English' ? 'en' : card.language === 'Hindi' ? 'hi' : 'ta',
      rating: card.rating,
      genres: card.genres,
      director: card.director,
      synopsis: card.synopsis,
      sourceBadge: card.sourceBadge,
      imdbId: card.imdbId,
      archiveId: card.archiveId,
      ytTrailerId: card.ytTrailerId,
      streamUrl: card.streamUrl,
      streamType: card.streamType,
    });

    if (provider === 'archive') {
      const cards = await fetchArchiveMovies(`(${q})`, 18, page);
      res.json({ provider, page, items: cards.map(toProviderItem) });
      return;
    }

    const encoded = encodeURIComponent(q);
    const [moviesRaw, seriesRaw] = await Promise.all([
      fetchCinemetaJson(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encoded}.json`),
      fetchCinemetaJson(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encoded}.json`),
    ]);
    const cards: CatalogCard[] = [
      ...moviesRaw.slice(0, 14).map((m) => mapCinemetaItem(m, 'Cinemeta')),
      ...seriesRaw.slice(0, 8).map((m) => mapCinemetaItem({ ...m, type: 'series' }, 'Cinemeta')),
    ].filter((x): x is CatalogCard => x !== null);
    const perPage = 16;
    const paged = cards.slice((page - 1) * perPage, page * perPage);
    res.json({ provider: 'cinemeta', page, items: paged.map(toProviderItem) });
  });

  // Web Bridge for CloudStream .cs3 / Android / Meta Extensions
  app.get('/api/catalog/extension', async (req: Request, res: Response) => {
    const extName = (typeof req.query.name === 'string' ? req.query.name.trim() : '') || 'Extension';
    const language = (typeof req.query.language === 'string' ? req.query.language.trim() : '') || 'Tamil';
    const categoriesRaw = typeof req.query.categories === 'string' ? req.query.categories.trim() : '';
    const baseUrl = typeof req.query.baseUrl === 'string' ? req.query.baseUrl.trim() : '';

    const catLower = `${categoriesRaw} ${extName}`.toLowerCase();
    const wantsLive = /\blive\b|iptv|cric|sport|daddylive|jiotv|radioindia|tamilultra|playfy|playztv|livxow|sktech|m3u|clown|ppv|ntv|easyplay/.test(catLower);
    const wantsAudiobook = /\bothers\b|audiobook|librivox|goldenaudiobook/.test(catLower);
    const wantsDocu = /documentary|bilibili/.test(catLower);
    const wantsAnime = /anime|anikoto|animesuge|otaku|manga|crunchy|gogo|zoro|hianime|ova/.test(catLower);
    const wantsSeries = /series|tvseries|drama|asiandrama|tamildhool|desiserials|show/.test(catLower);
    const langLower = language.toLowerCase();
    const wantsHindi = langLower === 'hi' || langLower === 'hindi' || /cinevood|vegamovies|desiserials/.test(catLower);
    const wantsTelugu = langLower === 'te' || langLower === 'telugu' || /moviezwap/.test(catLower);
    const wantsBengali = langLower === 'bn' || langLower === 'bengali' || /cinedoze|mlsbd|movielinkbd/.test(catLower);
    const wantsTamil = langLower === 'ta' || langLower === 'tamil' || /tamil|kollywood|spidy|sangam|kural|cnc|einthusan|castletv|cinetv|moviebox|pikashow|rtally|streamflix|xon|doflix/.test(`${langLower} ${extName.toLowerCase()}`);

    const sections: Array<{ id: string; title: string; items: CatalogCard[] }> = [];

    // 1) Try remote JSON endpoint directly if it looks like an HTTP(S) API (non-.cs3, non-self-bridge)
    if (
      (baseUrl.startsWith('http://') || baseUrl.startsWith('https://')) &&
      !baseUrl.toLowerCase().endsWith('.cs3') &&
      !baseUrl.includes('/api/catalog/extension') &&
      !baseUrl.includes('archive.org/details/')
    ) {
      try {
        const fetched = await safeExternalFetch(baseUrl, 1024 * 1024);
        const parsed = JSON.parse(fetched.text) as Record<string, unknown>;
        const rawList = Array.isArray(parsed.catalog)
          ? parsed.catalog
          : Array.isArray(parsed.metas)
          ? parsed.metas
          : Array.isArray(parsed.items)
          ? parsed.items
          : Array.isArray(parsed.data)
          ? parsed.data
          : [];
        const mappedRemote = (rawList as Array<Record<string, unknown>>)
          .slice(0, 20)
          .map((item, idx) => {
            const title = String(item.titleEn || item.titleTa || item.name || item.title || '').trim();
            if (!title) return null;
            return {
              id: String(item.mediaId || item.id || item.imdb_id || `ext-${idx}-${Date.now()}`),
              imdbId: typeof item.imdb_id === 'string' ? item.imdb_id : undefined,
              titleTa: String(item.titleTa || title),
              titleEn: String(item.titleEn || title),
              kind: item.kind === 'series' || item.type === 'series' ? ('series' as const) : ('movie' as const),
              year: Number(item.year || 2024) || 2024,
              rating: Number(item.rating || item.imdbRating || 8.0) || 8.0,
              language: langLower.startsWith('en') ? ('English' as const) : ('Tamil' as const),
              genres: Array.isArray(item.genres) ? item.genres.map(String) : [extName],
              cast: [],
              director: extName,
              synopsis: typeof item.description === 'string' ? item.description : `${title} via ${extName}`,
              posterUrl: typeof item.poster === 'string' ? item.poster : typeof item.posterUrl === 'string' ? item.posterUrl : undefined,
              backdropUrl: typeof item.background === 'string' ? item.background : typeof item.backdropUrl === 'string' ? item.backdropUrl : undefined,
              recentlyAdded: true,
              sourceBadge: extName,
            } satisfies CatalogCard;
          })
          .filter((x): x is CatalogCard => x !== null);
        if (mappedRemote.length > 0) {
          sections.push({ id: 'remote-direct', title: `${extName} Catalog`, items: mappedRemote });
        }
      } catch {
        // Remote endpoint unreachable or non-JSON; seamlessly bridge via live catalog sources below
      }
    }

    const fetchIptvM3u = async (playlistUrl: string, limitCount = 24): Promise<CatalogCard[]> => {
      try {
        const r = await fetch(playlistUrl, { signal: AbortSignal.timeout(7000) });
        if (!r.ok) return [];
        const txt = await r.text();
        const lines = txt.split(/\r?\n/);
        const channels: CatalogCard[] = [];
        for (let i = 0; i < lines.length && channels.length < limitCount; i++) {
          const line = lines[i].trim();
          if (!line.startsWith('#EXTINF:')) continue;
          const nextUrl = (lines[i + 1] || '').trim();
          if (!nextUrl.startsWith('http://') && !nextUrl.startsWith('https://')) continue;
          const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
          const groupMatch = line.match(/group-title="([^"]+)"/i);
          const commaIdx = line.lastIndexOf(',');
          const rawTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : 'Live Channel';
          const cleanTitle = rawTitle.replace(/\[[^\]]+\]/g, '').trim() || 'Live TV';
          if (/xxx|adult|porn/i.test(cleanTitle)) continue;
          channels.push({
            id: `live-${cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')}-${channels.length}`,
            titleTa: cleanTitle,
            titleEn: cleanTitle,
            kind: 'movie',
            year: 2026,
            rating: 8.6,
            language: wantsTamil ? 'Tamil' : wantsHindi ? 'Hindi' : 'English',
            genres: ['Live TV', groupMatch?.[1] || 'HLS Stream'],
            cast: [],
            director: extName,
            synopsis: `${cleanTitle} — Live HLS channel via ${extName}`,
            posterUrl: logoMatch?.[1] || '/images/hero_tamil_cinema.jpg',
            backdropUrl: logoMatch?.[1] || '/images/hero_tamil_cinema.jpg',
            streamUrl: nextUrl,
            streamType: nextUrl.includes('.m3u8') ? 'hls' : 'mp4',
            recentlyAdded: true,
            sourceBadge: `${extName} LIVE`,
          });
        }
        return channels;
      } catch {
        return [];
      }
    };

    const fetchArchiveAudiobooks = async (rows = 16): Promise<CatalogCard[]> => {
      try {
        const url = `https://archive.org/advancedsearch.php?q=collection:librivoxaudio&fl[]=identifier,title,year,description&sort[]=downloads+desc&rows=${rows}&output=json`;
        const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) return [];
        const data = (await r.json()) as {
          response?: { docs?: Array<{ identifier: string; title?: string; year?: string | number; description?: string }> };
        };
        return (data.response?.docs || []).map((d) => {
          const title = String(d.title || d.identifier).trim();
          const yearNum = Number(String(d.year || '').match(/\d{4}/)?.[0] || 2020);
          return {
            id: `ia-${d.identifier}`,
            archiveId: d.identifier,
            titleTa: title,
            titleEn: title,
            kind: 'movie' as const,
            year: yearNum,
            rating: 8.5,
            language: 'English' as const,
            genres: ['Audiobook', 'LibriVox'],
            cast: [],
            director: extName,
            synopsis: typeof d.description === 'string' ? d.description.replace(/<[^>]+>/g, '').slice(0, 320) : `${title} — Free Audiobook`,
            posterUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
            backdropUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
            recentlyAdded: false,
            sourceBadge: extName,
          };
        });
      } catch {
        return [];
      }
    };

    const fetchAniListAnime = async (
      formatFilter: 'TV' | 'MOVIE',
      kind: 'movie' | 'series'
    ): Promise<CatalogCard[]> => {
      try {
        const gqlQuery = `
          query ($format: MediaFormat) {
            Page(perPage: 16) {
              media(type: ANIME, format: $format, sort: POPULARITY_DESC, isAdult: false) {
                id
                title { english romaji }
                seasonYear
                averageScore
                description(asHtml: false)
                genres
                coverImage { extraLarge large }
                bannerImage
                trailer { id site }
              }
            }
          }
        `;
        const r = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gqlQuery, variables: { format: formatFilter } }),
          signal: AbortSignal.timeout(7000),
        });
        if (!r.ok) return [];
        const json = (await r.json()) as {
          data?: {
            Page?: {
              media?: Array<{
                id?: number;
                title?: { english?: string; romaji?: string };
                seasonYear?: number;
                averageScore?: number;
                description?: string;
                genres?: string[];
                coverImage?: { extraLarge?: string; large?: string };
                bannerImage?: string;
                trailer?: { id?: string; site?: string } | null;
              }>;
            };
          };
        };
        return (json.data?.Page?.media || [])
          .filter((a) => a.title?.english || a.title?.romaji)
          .map((a) => {
            const title = (a.title?.english || a.title?.romaji || '').trim();
            const poster = a.coverImage?.extraLarge || a.coverImage?.large;
            const backdrop = a.bannerImage || poster;
            const cleanSynopsis = (a.description || `${title} — ${extName}`).replace(/<[^>]+>/g, '').slice(0, 320);
            const rawYtId = a.trailer?.site === 'youtube' && typeof a.trailer.id === 'string' ? a.trailer.id.trim() : '';
            const ytTrailerId = /^[a-zA-Z0-9_-]{6,20}$/.test(rawYtId) ? rawYtId : undefined;
            return {
              id: `anilist-${a.id || title.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
              ytTrailerId,
              titleTa: title,
              titleEn: title,
              kind,
              year: a.seasonYear || 2024,
              rating: Number(((a.averageScore || 80) / 10).toFixed(1)),
              language: wantsTamil ? ('Tamil' as const) : ('English' as const),
              genres: (a.genres || ['Anime']).slice(0, 3),
              cast: [],
              director: extName,
              synopsis: cleanSynopsis,
              posterUrl: poster,
              backdropUrl: backdrop,
              recentlyAdded: (a.seasonYear || 2024) >= 2023,
              sourceBadge: extName,
            };
          });
      } catch {
        return [];
      }
    };

    const liveSections: Array<{ id: string; title: string; items: CatalogCard[] }> = [];
    const audiobookSections: Array<{ id: string; title: string; items: CatalogCard[] }> = [];
    const animeSections: Array<{ id: string; title: string; items: CatalogCard[] }> = [];
    const tamilSections: Array<{ id: string; title: string; items: CatalogCard[] }> = [];
    const regionalSections: Array<{ id: string; title: string; items: CatalogCard[] }> = [];
    const generalSections: Array<{ id: string; title: string; items: CatalogCard[] }> = [];

    const tasks: Array<Promise<void>> = [];

    if (wantsLive) {
      tasks.push(
        (async () => {
          const isSports = /cric|sport|ppv|daddylive/.test(catLower);
          const primaryUrl = isSports
            ? 'https://iptv-org.github.io/iptv/categories/sports.m3u'
            : wantsTamil
            ? 'https://iptv-org.github.io/iptv/languages/tam.m3u'
            : wantsHindi
            ? 'https://iptv-org.github.io/iptv/languages/hin.m3u'
            : 'https://iptv-org.github.io/iptv/categories/movies.m3u';
          const secondaryUrl = isSports
            ? 'https://iptv-org.github.io/iptv/languages/tam.m3u'
            : 'https://iptv-org.github.io/iptv/categories/news.m3u';
          const [primaryChannels, secondaryChannels] = await Promise.all([
            fetchIptvM3u(primaryUrl, 24),
            fetchIptvM3u(secondaryUrl, 12),
          ]);
          if (primaryChannels.length > 0) {
            liveSections.push({
              id: 'ext-live-primary',
              title: `${extName} · Live Channels (HLS)`,
              items: primaryChannels,
            });
          }
          if (secondaryChannels.length > 0) {
            liveSections.push({
              id: 'ext-live-secondary',
              title: `${extName} · More Live TV`,
              items: secondaryChannels,
            });
          }
        })()
      );
    }

    if (wantsAudiobook) {
      tasks.push(
        (async () => {
          const books = await fetchArchiveAudiobooks(18);
          if (books.length > 0) {
            audiobookSections.push({
              id: 'ext-audiobooks',
              title: `${extName} · Free Audiobooks`,
              items: books,
            });
          }
        })()
      );
    }

    if (wantsDocu) {
      tasks.push(
        (async () => {
          const docus = await fetchArchiveMovies('subject:documentary', 14);
          if (docus.length > 0) {
            generalSections.push({
              id: 'ext-docu',
              title: `${extName} · Documentaries (Playable MP4)`,
              items: docus.map((d) => ({ ...d, sourceBadge: extName })),
            });
          }
        })()
      );
    }

    if (wantsAnime) {
      tasks.push(
        (async () => {
          const [animeSeries, animeMovies] = await Promise.all([
            fetchAniListAnime('TV', 'series'),
            fetchAniListAnime('MOVIE', 'movie'),
          ]);
          if (animeSeries.length > 0) {
            animeSections.push({ id: 'ext-anime-series', title: `${extName} · Top Anime Series`, items: animeSeries });
          }
          if (animeMovies.length > 0) {
            animeSections.push({ id: 'ext-anime-movies', title: `${extName} · Anime Movies`, items: animeMovies });
          }
        })()
      );
    }

    if (wantsHindi || wantsTelugu || wantsBengali) {
      tasks.push(
        (async () => {
          const qWord = wantsHindi ? 'hindi' : wantsTelugu ? 'telugu' : 'bengali';
          const [searchRaw, archiveReg] = await Promise.all([
            fetchCinemetaJson(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(qWord)}.json`),
            fetchArchiveMovies(`(${qWord}) AND (film OR movie)`, 12),
          ]);
          const cards = searchRaw
            .slice(0, 14)
            .map((m) => mapCinemetaItem(m, extName, wantsHindi ? 'Hindi' : 'English'))
            .filter((x): x is CatalogCard => x !== null);
          if (cards.length > 0) {
            regionalSections.push({ id: 'ext-regional-cinema', title: `${extName} · ${qWord.toUpperCase()} Hits`, items: cards });
          }
          if (archiveReg.length > 0) {
            regionalSections.push({
              id: 'ext-regional-archive',
              title: `${extName} · Playable Archive (MP4)`,
              items: archiveReg.map((item) => ({ ...item, sourceBadge: extName })),
            });
          }
        })()
      );
    }

    if (!wantsLive && !wantsAudiobook && (wantsTamil || (!wantsAnime && !wantsSeries && !wantsHindi && !wantsTelugu && !wantsBengali))) {
      tasks.push(
        (async () => {
          const [dragonRaw, vidaaRaw, amaranRaw, maharajaRaw, lubberRaw, suzhalRaw, archiveFeatureRaw] = await Promise.all([
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=dragon.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=vidaamuyarchi.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=amaran.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=maharaja.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top/search=lubber%20pandhu.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/top/search=suzhal.json'),
            fetchArchiveMovies('collection:feature_films', 14),
          ]);
          const tamilMap = new Map<string, CatalogCard>();
          for (const raw of [
            ...dragonRaw.slice(0, 3),
            ...vidaaRaw.slice(0, 3),
            ...amaranRaw.slice(0, 3),
            ...maharajaRaw.slice(0, 3),
            ...lubberRaw.slice(0, 3),
          ]) {
            const mapped = mapCinemetaItem(raw, extName, 'Tamil');
            if (mapped && mapped.year >= 2020 && !tamilMap.has(mapped.id)) {
              tamilMap.set(mapped.id, { ...mapped, recentlyAdded: mapped.year >= 2024 });
            }
          }
          const tamilItems = Array.from(tamilMap.values());
          if (tamilItems.length > 0) {
            tamilSections.push({ id: 'ext-tamil-hits', title: `${extName} · Recent Tamil Movies (2024–2026)`, items: tamilItems });
          }
          const tamilSeries = suzhalRaw
            .slice(0, 4)
            .map((raw) => mapCinemetaItem({ ...raw, type: 'series' }, extName, 'Tamil'))
            .filter((x): x is CatalogCard => x !== null);
          if (tamilSeries.length > 0) {
            tamilSections.push({ id: 'ext-tamil-series', title: `${extName} · Tamil Web Series`, items: tamilSeries });
          }
          if (archiveFeatureRaw.length > 0) {
            tamilSections.push({
              id: 'ext-playable-archive',
              title: `${extName} · Free Full Movies (MP4)`,
              items: archiveFeatureRaw.map((item) => ({ ...item, sourceBadge: `${extName} MP4` })),
            });
          }
        })()
      );
    }

    if (!wantsLive && !wantsAudiobook && (wantsSeries || !wantsAnime)) {
      tasks.push(
        (async () => {
          const [recentMovies, topMovies, recentSeries, topSeries] = await Promise.all([
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/year/genre=2025.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/movie/top.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/year/genre=2025.json'),
            fetchCinemetaJson('https://v3-cinemeta.strem.io/catalog/series/top.json'),
          ]);
          const movieCards = [...recentMovies.slice(0, 10), ...topMovies.slice(0, 10)]
            .map((m) => mapCinemetaItem(m, extName, wantsTamil ? 'Tamil' : 'English'))
            .filter((x): x is CatalogCard => x !== null);
          const seriesCards = [...recentSeries.slice(0, 10), ...topSeries.slice(0, 10)]
            .map((m) => mapCinemetaItem({ ...m, type: 'series' }, extName, wantsTamil ? 'Tamil' : 'English'))
            .filter((x): x is CatalogCard => x !== null);
          if (seriesCards.length > 0) {
            generalSections.push({ id: 'ext-series', title: `${extName} · Web Series (2025 & Popular)`, items: seriesCards });
          }
          if (movieCards.length > 0) {
            generalSections.push({ id: 'ext-movies', title: `${extName} · Recent & Featured Movies`, items: movieCards });
          }
        })()
      );
    }

    await Promise.all(tasks);
    sections.push(
      ...liveSections,
      ...audiobookSections,
      ...animeSections,
      ...regionalSections,
      ...tamilSections,
      ...generalSections
    );

    res.json({
      hero: sections[0]?.items[0] || null,
      sections,
    });
  });

  // Resolve Exact Playable Streams (Archive.org exact match or Official Trailer for metadata-only items)
  app.get('/api/catalog/resolve', async (req: Request, res: Response) => {
    const archiveId = typeof req.query.archiveId === 'string' ? req.query.archiveId.trim() : '';
    const imdbId = typeof req.query.imdbId === 'string' ? req.query.imdbId.trim() : '';
    const mediaIdParam = typeof req.query.mediaId === 'string' ? req.query.mediaId.trim() : '';
    const ytTrailerIdParam = typeof req.query.ytTrailerId === 'string' ? req.query.ytTrailerId.trim() : '';
    const kind = req.query.kind === 'series' ? 'series' : 'movie';
    const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';

    const normalizeTitle = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const isExactArchiveMatch = (candidateTitle: string, targetTitle: string) => {
      const a = normalizeTitle(candidateTitle);
      const b = normalizeTitle(targetTitle);
      if (!a || !b) return false;
      return a === b;
    };

    const extractArchiveStreams = async (identifier: string, labelPrefix: string) => {
      try {
        const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
          signal: AbortSignal.timeout(8000),
        });
        if (!metaRes.ok) return [];
        const meta = (await metaRes.json()) as {
          metadata?: { title?: string };
          files?: Array<{ name: string; format?: string; size?: string; height?: string }>;
        };
        const files = (meta.files || []).filter(
          (f) =>
            (/\.(mp4|m3u8|mp3|m4a|m4b)$/i.test(f.name)) &&
            !/^__\w+/.test(f.name) &&
            Number(f.size || 0) > 100_000
        );
        return files.slice(0, 4).map((f, idx) => ({
          id: `ia-stream-${identifier}-${idx}`,
          providerName: labelPrefix,
          url: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(f.name)}`,
          type: (f.name.toLowerCase().endsWith('.m3u8') ? 'hls' : 'mp4') as 'hls' | 'mp4',
          quality: (Number(f.height || 0) >= 1000 ? '1080p' : Number(f.height || 0) >= 600 ? '720p' : '480p') as '1080p' | '720p' | '480p',
          label: `${meta.metadata?.title || identifier} (${f.format || 'Media'})`,
        }));
      } catch {
        return [];
      }
    };

    const resolveOfficialTrailer = async (): Promise<
      Array<{ id: string; providerName: string; url: string; type: 'youtube'; quality: '1080p'; label: string }>
    > => {
      if (ytTrailerIdParam && /^[a-zA-Z0-9_-]{6,20}$/.test(ytTrailerIdParam)) {
        return [
          {
            id: `yt-trailer-${ytTrailerIdParam}`,
            providerName: 'Official Trailer (YouTube)',
            url: `https://www.youtube-nocookie.com/embed/${ytTrailerIdParam}`,
            type: 'youtube',
            quality: '1080p',
            label: `${title || 'Official'} · Trailer`,
          },
        ];
      }
      if (imdbId.startsWith('tt')) {
        try {
          const metaRes = await fetch(
            `https://v3-cinemeta.strem.io/meta/${kind}/${encodeURIComponent(imdbId)}.json`,
            { signal: AbortSignal.timeout(6000) }
          );
          if (metaRes.ok) {
            const metaJson = (await metaRes.json()) as {
              meta?: {
                name?: string;
                trailers?: Array<{ source?: string; type?: string }>;
                trailerStreams?: Array<{ ytId?: string; title?: string }>;
              };
            };
            const ytIds = new Set<string>();
            for (const tr of metaJson.meta?.trailers || []) {
              const id = typeof tr.source === 'string' ? tr.source.trim() : '';
              if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) ytIds.add(id);
            }
            for (const ts of metaJson.meta?.trailerStreams || []) {
              const id = typeof ts.ytId === 'string' ? ts.ytId.trim() : '';
              if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) ytIds.add(id);
            }
            return Array.from(ytIds)
              .slice(0, 2)
              .map((ytId, idx) => ({
                id: `yt-trailer-${imdbId}-${idx}`,
                providerName: 'Official Trailer (YouTube)',
                url: `https://www.youtube-nocookie.com/embed/${ytId}`,
                type: 'youtube' as const,
                quality: '1080p' as const,
                label: `${metaJson.meta?.name || title || imdbId} · Official Trailer`,
              }));
          }
        } catch {
          // ignore
        }
      }
      if (mediaIdParam.startsWith('anilist-')) {
        const anilistId = Number(mediaIdParam.replace(/^anilist-/, ''));
        if (Number.isFinite(anilistId) && anilistId > 0) {
          try {
            const r = await fetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                query: 'query ($id: Int) { Media(id: $id) { title { english romaji } trailer { id site } } }',
                variables: { id: anilistId },
              }),
              signal: AbortSignal.timeout(6000),
            });
            if (r.ok) {
              const j = (await r.json()) as {
                data?: { Media?: { title?: { english?: string; romaji?: string }; trailer?: { id?: string; site?: string } } };
              };
              const rawYtId = j.data?.Media?.trailer?.site === 'youtube' && typeof j.data.Media.trailer.id === 'string'
                ? j.data.Media.trailer.id.trim()
                : '';
              if (/^[a-zA-Z0-9_-]{6,20}$/.test(rawYtId)) {
                return [
                  {
                    id: `yt-trailer-anilist-${anilistId}`,
                    providerName: 'Official Anime Trailer (YouTube)',
                    url: `https://www.youtube-nocookie.com/embed/${rawYtId}`,
                    type: 'youtube' as const,
                    quality: '1080p' as const,
                    label: `${j.data?.Media?.title?.english || j.data?.Media?.title?.romaji || title} · Trailer`,
                  },
                ];
              }
            }
          } catch {
            // ignore
          }
        }
      }
      return [];
    };

    try {
      if (archiveId) {
        const cleanId = archiveId.replace(/^ia-/, '');
        const streams = await extractArchiveStreams(cleanId, 'Archive.org Direct');
        res.json({ streams });
        return;
      }

      if (imdbId.startsWith('tt') || mediaIdParam.startsWith('anilist-') || ytTrailerIdParam) {
        const trailers = await resolveOfficialTrailer();
        res.json({ streams: trailers });
        return;
      }

      const archiveMatches = title
        ? await (async () => {
            const candidates = await fetchArchiveMovies(`title:("${title.replace(/"/g, '')}")`, 6);
            const exact = candidates.filter((c) => isExactArchiveMatch(c.titleEn || c.titleTa, title));
            if (exact.length === 0) return [];
            return (
              await Promise.all(
                exact.slice(0, 2).map((c) => extractArchiveStreams(c.archiveId || c.id.replace(/^ia-/, ''), 'Archive.org Cinema'))
              )
            ).flat();
          })()
        : [];

      res.json({ streams: archiveMatches });
    } catch {
      res.json({ streams: [] });
    }
  });

  // 1. General Gemini AI Task Route (Tamil Search, Subtitles, Export Metadata, Podcast Summary, Provider Gen)
  app.post('/api/gemini/task', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_NOT_CONFIGURED',
        message: 'Gemini API key is not configured in project secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const task = body?.task;
    const prompt = body?.prompt;
    const systemInstruction = body?.systemInstruction;

    if (!isNonEmptyString(task, 64) || !isNonEmptyString(prompt, 8000)) {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'Valid task and prompt are required.' });
      return;
    }

    const safeSystem = isNonEmptyString(systemInstruction, 2000)
      ? systemInstruction.trim()
      : 'You are a helpful Tamil cinema, music, and creator assistant for SPIDY STREAM.';

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt.trim(),
        config: {
          systemInstruction: safeSystem,
        },
      });
      const text = (response.text || '').trim();
      if (!text) {
        res.status(502).json({ error: 'EMPTY_RESPONSE', message: 'Model returned empty output.' });
        return;
      }
      res.json({ text, task });
    } catch (err) {
      console.error('Gemini /api/gemini/task error:', err);
      res.status(502).json({
        error: 'GEMINI_UPSTREAM_ERROR',
        message: err instanceof Error ? err.message : 'Failed to generate AI response.',
      });
    }
  });

  // 2. SPIDY AI Chatbot Route
  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_NOT_CONFIGURED',
        message: 'Gemini API key is not configured in project secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const message = body?.message;
    const rawHistory = Array.isArray(body?.history) ? body.history : [];
    const lang = body?.lang === 'en' ? 'en' : 'ta-IN';

    if (!isNonEmptyString(message, 2000)) {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'Message must be 1-2000 characters.' });
      return;
    }

    const sanitizedHistory = rawHistory
      .slice(-16)
      .filter((item): item is { role: string; text: string } => {
        if (!item || typeof item !== 'object') return false;
        const rec = item as Record<string, unknown>;
        return (
          (rec.role === 'user' || rec.role === 'model') &&
          isNonEmptyString(rec.text, 2000)
        );
      })
      .map((item) => ({
        role: item.role as 'user' | 'model',
        parts: [{ text: item.text.trim() }],
      }));

    try {
      const chat = ai.chats.create({
        model: GEMINI_MODEL,
        history: sanitizedHistory,
        config: {
          systemInstruction:
            lang === 'ta-IN'
              ? 'You are SPIDY AI, a warm and knowledgeable Tamil cinema, indie music, folk podcast, and video-editing companion inside SPIDY STREAM. Reply clearly in Tamil with helpful English titles in parentheses when useful. Keep answers concise and family-friendly.'
              : 'You are SPIDY AI, a helpful Tamil cinema, indie music, podcast, and creator studio assistant inside SPIDY STREAM. Keep replies concise, accurate, and family-friendly.',
        },
      });
      const reply = await chat.sendMessage({ message: message.trim() });
      const text = (reply.text || '').trim();
      if (!text) {
        res.status(502).json({ error: 'EMPTY_RESPONSE', message: 'Empty response from assistant.' });
        return;
      }
      res.json({ text });
    } catch (err) {
      console.error('Gemini /api/gemini/chat error:', err);
      res.status(502).json({
        error: 'GEMINI_UPSTREAM_ERROR',
        message: err instanceof Error ? err.message : 'Chat request failed.',
      });
    }
  });

  // 3. Personalized Recommendations Route
  app.post('/api/gemini/recommend', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_NOT_CONFIGURED',
        message: 'Gemini API key is not configured in project secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const recentTitles = Array.isArray(body?.recentTitles)
      ? body.recentTitles.filter((x): x is string => isNonEmptyString(x, 120)).slice(0, 15)
      : [];
    const catalogCandidates = Array.isArray(body?.catalogCandidates)
      ? body.catalogCandidates.filter((x): x is string => isNonEmptyString(x, 140)).slice(0, 45)
      : [];
    const mood = isNonEmptyString(body?.mood, 120) ? body.mood.trim() : 'Tamil Cinema & Indie Music';
    const lang = body?.lang === 'en' ? 'en' : 'ta-IN';

    if (catalogCandidates.length === 0) {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'catalogCandidates list is required.' });
      return;
    }

    try {
      const prompt = `User recently watched/listened: ${recentTitles.join(', ') || 'None yet'}
Current mood/preference: ${mood}
Preferred UI language: ${lang}
Candidate SPIDY STREAM titles (format "id::titleEn::kind::genres"):
${catalogCandidates.join('\n')}

Pick 5 best matching items from the candidate list and explain briefly why each fits.`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a personalized Tamil media recommender for SPIDY STREAM. Select strictly from provided candidate IDs and respond in JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headlineTa: { type: Type.STRING },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    mediaId: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ['mediaId', 'reason'],
                },
              },
            },
            required: ['headlineTa', 'recommendations'],
          },
        },
      });

      const rawText = (response.text || '').trim();
      const parsed = JSON.parse(rawText) as {
        headlineTa: string;
        recommendations: Array<{ mediaId: string; reason: string }>;
      };
      res.json(parsed);
    } catch (err) {
      console.error('Gemini /api/gemini/recommend error:', err);
      res.status(502).json({
        error: 'GEMINI_UPSTREAM_ERROR',
        message: err instanceof Error ? err.message : 'Recommendation request failed.',
      });
    }
  });

  const server = http.createServer(app);

  // WebRTC & Watch-Party Real-Time Signaling Server
  const wss = new WebSocketServer({
    server,
    path: '/ws/rtc',
    maxPayload: 64 * 1024,
  });

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws: WebSocket) => {
    let joinedRoomId: string | null = null;
    let joinedPeerId: string | null = null;

    const cleanupPeer = () => {
      if (!joinedRoomId || !joinedPeerId) return;
      const roomPeers = rooms.get(joinedRoomId);
      if (roomPeers) {
        roomPeers.delete(joinedPeerId);
        broadcastToRoom(joinedRoomId, {
          type: 'peer:left',
          peerId: joinedPeerId,
          viewerCount: roomPeers.size,
        });
        if (roomPeers.size === 0) {
          rooms.delete(joinedRoomId);
        }
      }
      joinedRoomId = null;
      joinedPeerId = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        const str = typeof raw === 'string' ? raw : raw.toString('utf8');
        msg = JSON.parse(str) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') return;

      if (type === 'join-room') {
        const roomId = msg.roomId;
        const peerId = msg.peerId;
        const displayName = isNonEmptyString(msg.displayName, 80) ? msg.displayName.trim() : 'Guest';
        const role = msg.role === 'host' ? 'host' : 'viewer';

        if (!isValidRoomId(roomId) || !isValidRoomId(peerId)) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid roomId or peerId' }));
          return;
        }

        cleanupPeer();
        joinedRoomId = roomId;
        joinedPeerId = peerId;

        let roomPeers = rooms.get(roomId);
        if (!roomPeers) {
          roomPeers = new Map<string, PeerInfo>();
          rooms.set(roomId, roomPeers);
        }

        const existingPeers = Array.from(roomPeers.values()).map((p) => ({
          peerId: p.peerId,
          displayName: p.displayName,
          role: p.role,
        }));

        roomPeers.set(peerId, { peerId, displayName, role, ws });

        ws.send(
          JSON.stringify({
            type: 'room:joined',
            roomId,
            peers: existingPeers,
            viewerCount: roomPeers.size,
          })
        );

        broadcastToRoom(
          roomId,
          {
            type: 'peer:joined',
            peerId,
            displayName,
            role,
            viewerCount: roomPeers.size,
          },
          peerId
        );
        return;
      }

      if (!joinedRoomId || !joinedPeerId) return;

      if (type === 'rtc:offer' || type === 'rtc:answer' || type === 'rtc:ice') {
        const targetPeerId = msg.targetPeerId;
        const roomPeers = rooms.get(joinedRoomId);
        if (!roomPeers) return;

        const outPayload = JSON.stringify({
          type,
          fromPeerId: joinedPeerId,
          sdp: msg.sdp,
          candidate: msg.candidate,
        });

        if (isValidRoomId(targetPeerId)) {
          const target = roomPeers.get(targetPeerId);
          if (target && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(outPayload);
          }
        } else {
          broadcastToRoom(
            joinedRoomId,
            {
              type,
              fromPeerId: joinedPeerId,
              sdp: msg.sdp,
              candidate: msg.candidate,
            },
            joinedPeerId
          );
        }
        return;
      }

      if (type === 'party:sync') {
        broadcastToRoom(
          joinedRoomId,
          {
            type: 'party:sync',
            fromPeerId: joinedPeerId,
            action: msg.action === 'pause' ? 'pause' : 'play',
            positionSec: typeof msg.positionSec === 'number' ? msg.positionSec : 0,
            mediaId: typeof msg.mediaId === 'string' ? msg.mediaId : undefined,
          },
          joinedPeerId
        );
        return;
      }

      if (type === 'leave-room') {
        cleanupPeer();
      }
    });

    ws.on('close', cleanupPeer);
    ws.on('error', cleanupPeer);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/ws')
      ) {
        res.sendFile(path.join(distDir, 'index.html'));
        return;
      }
      next();
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SPIDY STREAM server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SPIDY STREAM server:', err);
  process.exit(1);
});
