export type TorrentInputKind = 'magnet' | 'torrent_url' | 'direct_video';

export interface ParsedTorrentInput {
  kind: TorrentInputKind;
  raw: string;
  infoHash?: string;
  displayName: string;
  trackers: string[];
}

export interface TorrentHistoryEntry {
  id: string;
  raw: string;
  kind: TorrentInputKind;
  displayName: string;
  infoHash?: string;
  addedAt: number;
}

export interface TorrServerFile {
  id: number;
  path: string;
  length: number;
  isVideo: boolean;
}

export const TORRSERVER_URL_STORAGE_KEY = 'spidy_torrserver_url_v1';
export const TORRENT_HISTORY_STORAGE_KEY = 'spidy_torrent_history_v1';
export const DEFAULT_TORRSERVER_URL = 'http://127.0.0.1:8090';

const VIDEO_EXT_RE = /\.(mp4|mkv|webm|mov|avi|m4v|ts|m3u8|flv|wmv|ogv)(\?|$|#)/i;

function safeGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function isTorrentOrMagnet(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  if (/^magnet:\?/i.test(s)) return true;
  if (/^https?:\/\/.+\.torrent(\?|$|#)/i.test(s)) return true;
  return false;
}

export function isVideoFileName(name: string): boolean {
  return VIDEO_EXT_RE.test(name.trim());
}

/**
 * Parses and validates magnet URIs (40-char hex or 32-char base32 BTIH),
 * HTTP/HTTPS .torrent URLs, or direct video URLs.
 */
export function parseTorrentInput(raw: string): ParsedTorrentInput {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Paste a magnet:? link or a .torrent URL.');
  }

  if (/^magnet:\?/i.test(trimmed)) {
    const query = trimmed.slice(trimmed.indexOf('?') + 1);
    const params = new URLSearchParams(query);
    const xtValues = params.getAll('xt');
    let infoHash: string | undefined;

    for (const xt of xtValues) {
      const m = xt.match(/^urn:btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})$/);
      if (m) {
        infoHash = m[1].toLowerCase();
        break;
      }
      const mV2 = xt.match(/^urn:btmh:1220([a-fA-F0-9]{64})$/);
      if (mV2) {
        infoHash = mV2[1].toLowerCase();
        break;
      }
    }

    if (!infoHash) {
      throw new Error('Invalid magnet link: missing a valid BTIH info hash (40 hex or 32 base32 chars).');
    }

    const dn = params.get('dn')?.trim();
    const trackers = params
      .getAll('tr')
      .map((t) => t.trim())
      .filter((t) => /^(udp|https?|wss?):\/\//i.test(t));

    return {
      kind: 'magnet',
      raw: trimmed,
      infoHash,
      displayName: dn || `Torrent ${infoHash.slice(0, 8)}`,
      trackers,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new Error('Invalid link. Paste a magnet:?xt=urn:btih:... URI or an HTTPS .torrent URL.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Only magnet:, http://, and https:// links are supported.');
  }

  const lastSegment = parsedUrl.pathname.split('/').filter(Boolean).pop() || 'Remote Torrent';
  const cleanName = decodeURIComponent(lastSegment).replace(/\.torrent$/i, '');

  if (/\.torrent$/i.test(parsedUrl.pathname) || parsedUrl.search.toLowerCase().includes('.torrent')) {
    return {
      kind: 'torrent_url',
      raw: trimmed,
      displayName: cleanName || 'Remote Torrent',
      trackers: [],
    };
  }

  if (VIDEO_EXT_RE.test(parsedUrl.pathname) || parsedUrl.pathname.includes('/stream')) {
    return {
      kind: 'direct_video',
      raw: trimmed,
      displayName: cleanName || 'Direct Stream',
      trackers: [],
    };
  }

  throw new Error('Link does not look like a magnet URI, .torrent file, or video stream URL.');
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function normalizeTorrServerBase(raw: string): string {
  const clean = (raw.trim() || DEFAULT_TORRSERVER_URL).replace(/\/+$/, '');
  const u = new URL(clean);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('TorrServer URL must start with http:// or https://');
  }
  return u.toString().replace(/\/+$/, '');
}

export function getSavedTorrServerUrl(): string {
  return safeGet(TORRSERVER_URL_STORAGE_KEY) || DEFAULT_TORRSERVER_URL;
}

export function saveTorrServerUrl(raw: string): string {
  const normalized = normalizeTorrServerBase(raw);
  safeSet(TORRSERVER_URL_STORAGE_KEY, normalized);
  return normalized;
}

export function getTorrentHistory(): TorrentHistoryEntry[] {
  const raw = safeGet(TORRENT_HISTORY_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTorrentHistoryItem(parsed: ParsedTorrentInput): TorrentHistoryEntry[] {
  const current = getTorrentHistory();
  const id = parsed.infoHash || parsed.raw;
  const entry: TorrentHistoryEntry = {
    id,
    raw: parsed.raw,
    kind: parsed.kind,
    displayName: parsed.displayName,
    infoHash: parsed.infoHash,
    addedAt: Date.now(),
  };
  const next = [entry, ...current.filter((item) => item.id !== id && item.raw !== parsed.raw)].slice(0, 20);
  safeSet(TORRENT_HISTORY_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function removeTorrentHistoryItem(id: string): TorrentHistoryEntry[] {
  const next = getTorrentHistory().filter((item) => item.id !== id);
  safeSet(TORRENT_HISTORY_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function clearTorrentHistory(): void {
  safeSet(TORRENT_HISTORY_STORAGE_KEY, '[]');
}

export function buildTorrServerStreamUrl(
  serverBase: string,
  magnetOrUrl: string,
  fileIndex = 1,
  preloadOnly = false
): string {
  const base = normalizeTorrServerBase(serverBase);
  const encodedLink = encodeURIComponent(magnetOrUrl.trim());
  const mode = preloadOnly ? 'preload' : 'play';
  return `${base}/stream?link=${encodedLink}&index=${Math.max(1, Math.floor(fileIndex))}&${mode}`;
}

export async function testTorrServerConnection(
  serverBase: string,
  timeoutMs = 4000
): Promise<{ ok: boolean; version?: string; ms: number; error?: string }> {
  const start = Date.now();
  let base: string;
  try {
    base = normalizeTorrServerBase(serverBase);
  } catch (err) {
    return { ok: false, ms: 0, error: err instanceof Error ? err.message : String(err) };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/echo`, { signal: controller.signal });
    if (!res.ok) {
      return { ok: false, ms: Date.now() - start, error: `HTTP ${res.status}` };
    }
    const text = (await res.text()).trim();
    return { ok: true, version: text || 'TorrServer', ms: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      ms: Date.now() - start,
      error: err instanceof Error ? err.message : 'Server unreachable',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function resolveTorrServerFiles(
  serverBase: string,
  magnetOrUrl: string,
  timeoutMs = 15000
): Promise<{ title: string; files: TorrServerFile[] }> {
  const base = normalizeTorrServerBase(serverBase);
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${base}/torrents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add',
        link: magnetOrUrl.trim(),
        save_to_db: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`TorrServer returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      title?: string;
      file_stats?: Array<{ id?: number; path?: string; length?: number }>;
    };
    const rawFiles = Array.isArray(data.file_stats) ? data.file_stats : [];
    const files: TorrServerFile[] = rawFiles.map((f, idx) => {
      const path = String(f.path || `File ${idx + 1}`);
      return {
        id: typeof f.id === 'number' && f.id > 0 ? f.id : idx + 1,
        path,
        length: Number(f.length) || 0,
        isVideo: isVideoFileName(path),
      };
    });
    files.sort((a, b) => Number(b.isVideo) - Number(a.isVideo) || b.length - a.length);
    return {
      title: data.title || 'Torrent Stream',
      files,
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function openMagnetInExternalApp(magnetUrl: string): void {
  if (typeof window !== 'undefined') {
    window.location.href = magnetUrl.trim();
  }
}
