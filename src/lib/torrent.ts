import { fetchWithProxy } from './proxy';

export type TorrentInputKind = 'magnet' | 'torrent_url' | 'torrent_file' | 'direct_video';

export interface ParsedTorrentInput {
  kind: TorrentInputKind;
  raw: string;
  infoHash?: string;
  displayName: string;
  trackers: string[];
}

export interface TorrentFileItem {
  index: number;
  path: string;
  length: number;
  isVideo: boolean;
}

export interface ParsedTorrentMetadata {
  infoHash: string;
  displayName: string;
  trackers: string[];
  files: TorrentFileItem[];
  magnetUri: string;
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

export const DEFAULT_WEBRTC_TRACKERS: string[] = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.btorrent.sh',
  'wss://tracker.files.fm:7073/announce',
];

const VIDEO_EXT_RE = /\.(mp4|mkv|webm|mov|avi|m4v|ts|m3u8|flv|wmv|ogv)(\?|$|#)/i;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });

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
 * Ensures a magnet URI includes WebRTC-compatible wss:// trackers
 * so browser WebTorrent clients can discover peers.
 */
export function enrichMagnetWithWebRtcTrackers(
  magnetUri: string,
  extraTrackers: string[] = DEFAULT_WEBRTC_TRACKERS
): string {
  const trimmed = magnetUri.trim();
  if (!/^magnet:\?/i.test(trimmed)) return trimmed;

  const qIdx = trimmed.indexOf('?');
  const rawQuery = trimmed.slice(qIdx + 1);
  const existingParams = new URLSearchParams(rawQuery);
  const existingTrackers = new Set(
    existingParams.getAll('tr').map((t) => t.trim().toLowerCase())
  );

  const additions: string[] = [];
  for (const tracker of extraTrackers) {
    const clean = tracker.trim();
    if (clean && !existingTrackers.has(clean.toLowerCase())) {
      existingTrackers.add(clean.toLowerCase());
      additions.push(`tr=${encodeURIComponent(clean)}`);
    }
  }

  if (additions.length === 0) return trimmed;
  return `${trimmed}${rawQuery.length > 0 && !rawQuery.endsWith('&') ? '&' : ''}${additions.join('&')}`;
}

export function buildMagnetUri(
  infoHash: string,
  displayName?: string,
  trackers: string[] = []
): string {
  const parts: string[] = [`xt=urn:btih:${infoHash.toLowerCase()}`];
  if (displayName && displayName.trim()) {
    parts.push(`dn=${encodeURIComponent(displayName.trim())}`);
  }
  const seen = new Set<string>();
  for (const tr of [...trackers, ...DEFAULT_WEBRTC_TRACKERS]) {
    const clean = tr.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(`tr=${encodeURIComponent(clean)}`);
  }
  return `magnet:?${parts.join('&')}`;
}

/**
 * Pure TypeScript bencode decoder.
 * Returns the decoded value and the exact byte slice of the top-level "info" dict for SHA-1 hashing.
 */
export function decodeBencode(input: Uint8Array): {
  value: unknown;
  infoSlice?: Uint8Array;
} {
  let pos = 0;
  let infoSlice: Uint8Array | undefined;

  const readByte = (): number => {
    if (pos >= input.length) {
      throw new Error('Unexpected end of bencoded data.');
    }
    return input[pos];
  };

  const readUntil = (delimiter: number): string => {
    const start = pos;
    while (pos < input.length && input[pos] !== delimiter) {
      pos++;
    }
    if (pos >= input.length) {
      throw new Error('Malformed bencoded data: missing delimiter.');
    }
    const str = UTF8_DECODER.decode(input.subarray(start, pos));
    pos++; // consume delimiter
    return str;
  };

  const parseValue = (depth: number): unknown => {
    const b = readByte();
    // Integer: i<num>e
    if (b === 0x69) {
      pos++;
      const numStr = readUntil(0x65);
      const num = Number(numStr);
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid bencode integer: ${numStr}`);
      }
      return num;
    }
    // List: l<items>e
    if (b === 0x6c) {
      pos++;
      const arr: unknown[] = [];
      while (readByte() !== 0x65) {
        arr.push(parseValue(depth + 1));
      }
      pos++;
      return arr;
    }
    // Dict: d<key><value>...e
    if (b === 0x64) {
      pos++;
      const dict: Record<string, unknown> = {};
      while (readByte() !== 0x65) {
        const keyBytes = parseBytes();
        const key = UTF8_DECODER.decode(keyBytes);
        const valStart = pos;
        const val = parseValue(depth + 1);
        const valEnd = pos;
        if (depth === 0 && key === 'info') {
          infoSlice = input.subarray(valStart, valEnd);
        }
        dict[key] = val;
      }
      pos++;
      return dict;
    }
    // Byte string: <len>:<bytes>
    if (b >= 0x30 && b <= 0x39) {
      return parseBytes();
    }
    throw new Error(`Unexpected bencode token byte 0x${b.toString(16)} at offset ${pos}`);
  };

  const parseBytes = (): Uint8Array => {
    const lenStr = readUntil(0x3a);
    const len = Number(lenStr);
    if (!Number.isInteger(len) || len < 0 || pos + len > input.length) {
      throw new Error(`Invalid bencode string length: ${lenStr}`);
    }
    const slice = input.subarray(pos, pos + len);
    pos += len;
    return slice;
  };

  const value = parseValue(0);
  return { value, infoSlice };
}

function bytesToString(v: unknown): string {
  if (v instanceof Uint8Array) return UTF8_DECODER.decode(v);
  if (typeof v === 'string') return v;
  return '';
}

export async function computeSha1Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SHA-1 is not available in this environment.');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await subtle.digest('SHA-1', copy.buffer);
  const out = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < out.length; i++) {
    hex += out[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Parses raw .torrent file bytes into infoHash, file list, trackers, and a WebRTC-enriched magnet URI.
 */
export async function parseTorrentFileBytes(
  bytes: Uint8Array,
  sourceLabel?: string
): Promise<ParsedTorrentMetadata> {
  const { value, infoSlice } = decodeBencode(bytes);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid .torrent file: root is not a dictionary.');
  }
  if (!infoSlice || infoSlice.length === 0) {
    throw new Error('Invalid .torrent file: missing info dictionary.');
  }

  const root = value as Record<string, unknown>;
  const info = root.info as Record<string, unknown> | undefined;
  if (!info || typeof info !== 'object') {
    throw new Error('Invalid .torrent file: malformed info section.');
  }

  const infoHash = await computeSha1Hex(infoSlice);
  const displayName =
    bytesToString(info['name.utf-8']) ||
    bytesToString(info.name) ||
    sourceLabel ||
    `Torrent ${infoHash.slice(0, 8)}`;

  const trackers: string[] = [];
  const announce = bytesToString(root.announce);
  if (announce && /^(udp|https?|wss?):\/\//i.test(announce)) {
    trackers.push(announce);
  }
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) {
        for (const item of tier) {
          const url = bytesToString(item);
          if (url && /^(udp|https?|wss?):\/\//i.test(url)) {
            trackers.push(url);
          }
        }
      }
    }
  }

  const files: TorrentFileItem[] = [];
  if (Array.isArray(info.files)) {
    info.files.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const rec = entry as Record<string, unknown>;
      const pathArr = Array.isArray(rec['path.utf-8'])
        ? rec['path.utf-8']
        : Array.isArray(rec.path)
          ? rec.path
          : [];
      const filePath =
        pathArr.map((seg) => bytesToString(seg)).filter(Boolean).join('/') ||
        `File ${idx + 1}`;
      const length = typeof rec.length === 'number' ? rec.length : 0;
      files.push({
        index: idx + 1,
        path: filePath,
        length,
        isVideo: isVideoFileName(filePath),
      });
    });
  } else {
    const length = typeof info.length === 'number' ? info.length : 0;
    files.push({
      index: 1,
      path: displayName,
      length,
      isVideo: isVideoFileName(displayName),
    });
  }

  files.sort((a, b) => Number(b.isVideo) - Number(a.isVideo) || b.length - a.length);
  const uniqueTrackers = Array.from(new Set(trackers));

  return {
    infoHash,
    displayName,
    trackers: uniqueTrackers,
    files,
    magnetUri: buildMagnetUri(infoHash, displayName, uniqueTrackers),
  };
}

export async function fetchAndParseTorrentUrl(url: string): Promise<ParsedTorrentMetadata> {
  const res = await fetchWithProxy(url, { timeoutMs: 12000 });
  const buf = await res.arrayBuffer();
  const label = url.split('/').filter(Boolean).pop()?.replace(/\.torrent(\?.*)?$/i, '');
  return parseTorrentFileBytes(new Uint8Array(buf), label);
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
  timeoutMs = 2500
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
