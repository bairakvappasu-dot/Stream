import type { MediaItem, StreamLink } from '@/lib/types';

export type AspectMode = 'contain' | 'cover' | 'fill' | '16:9' | '4:3';
export type PreferredQuality = 'auto' | '1080p' | '720p' | '480p';
export type ThemeMode = 'dark' | 'light' | 'system';
export type DecoderMode = 'auto' | 'hw' | 'sw';

export interface AppSettings {
  themeMode: ThemeMode;
  defaultPlaybackSpeed: number;
  seekStepSec: number;
  autoPlayNext: boolean;
  rememberPosition: boolean;
  defaultAspectMode: AspectMode;
  preferredQuality: PreferredQuality;
  enableGestures: boolean;
  defaultSubtitlesEnabled: boolean;
  decoderMode: DecoderMode;
  audioBoostPercent: number; // 100..200
  audioDelayMs: number; // -500..500
  backgroundPlay: boolean;
  autoFrameRate: boolean;
}

export const PLAYBACK_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3] as const;
export const SEEK_STEPS = [5, 10, 15, 30] as const;
export const SLEEP_TIMER_MINUTES = [0, 15, 30, 45, 60] as const;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  themeMode: 'dark',
  defaultPlaybackSpeed: 1,
  seekStepSec: 10,
  autoPlayNext: true,
  rememberPosition: true,
  defaultAspectMode: 'contain',
  preferredQuality: 'auto',
  enableGestures: true,
  defaultSubtitlesEnabled: true,
  decoderMode: 'auto',
  audioBoostPercent: 100,
  audioDelayMs: 0,
  backgroundPlay: true,
  autoFrameRate: true,
};

export function normalizeAppSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_SETTINGS };
  const r = raw as Record<string, unknown>;

  const themeMode: ThemeMode =
    r.themeMode === 'light' || r.themeMode === 'system' || r.themeMode === 'dark'
      ? r.themeMode
      : DEFAULT_APP_SETTINGS.themeMode;

  const rawSpeed = Number(r.defaultPlaybackSpeed);
  const defaultPlaybackSpeed = PLAYBACK_SPEEDS.includes(
    rawSpeed as (typeof PLAYBACK_SPEEDS)[number]
  )
    ? rawSpeed
    : DEFAULT_APP_SETTINGS.defaultPlaybackSpeed;

  const rawSeek = Number(r.seekStepSec);
  const seekStepSec = SEEK_STEPS.includes(rawSeek as (typeof SEEK_STEPS)[number])
    ? rawSeek
    : DEFAULT_APP_SETTINGS.seekStepSec;

  const defaultAspectMode: AspectMode =
    r.defaultAspectMode === 'cover' ||
    r.defaultAspectMode === 'fill' ||
    r.defaultAspectMode === '16:9' ||
    r.defaultAspectMode === '4:3' ||
    r.defaultAspectMode === 'contain'
      ? r.defaultAspectMode
      : DEFAULT_APP_SETTINGS.defaultAspectMode;

  const preferredQuality: PreferredQuality =
    r.preferredQuality === '1080p' ||
    r.preferredQuality === '720p' ||
    r.preferredQuality === '480p' ||
    r.preferredQuality === 'auto'
      ? r.preferredQuality
      : DEFAULT_APP_SETTINGS.preferredQuality;

  const decoderMode: DecoderMode =
    r.decoderMode === 'hw' || r.decoderMode === 'sw' || r.decoderMode === 'auto'
      ? r.decoderMode
      : DEFAULT_APP_SETTINGS.decoderMode;

  const rawBoost = Number(r.audioBoostPercent);
  const audioBoostPercent = Number.isFinite(rawBoost)
    ? Math.max(100, Math.min(200, Math.round(rawBoost / 10) * 10))
    : DEFAULT_APP_SETTINGS.audioBoostPercent;

  const rawDelay = Number(r.audioDelayMs);
  const audioDelayMs = Number.isFinite(rawDelay)
    ? Math.max(-500, Math.min(500, Math.round(rawDelay / 50) * 50))
    : DEFAULT_APP_SETTINGS.audioDelayMs;

  return {
    themeMode,
    defaultPlaybackSpeed,
    seekStepSec,
    autoPlayNext:
      typeof r.autoPlayNext === 'boolean'
        ? r.autoPlayNext
        : DEFAULT_APP_SETTINGS.autoPlayNext,
    rememberPosition:
      typeof r.rememberPosition === 'boolean'
        ? r.rememberPosition
        : DEFAULT_APP_SETTINGS.rememberPosition,
    defaultAspectMode,
    preferredQuality,
    enableGestures:
      typeof r.enableGestures === 'boolean'
        ? r.enableGestures
        : DEFAULT_APP_SETTINGS.enableGestures,
    defaultSubtitlesEnabled:
      typeof r.defaultSubtitlesEnabled === 'boolean'
        ? r.defaultSubtitlesEnabled
        : DEFAULT_APP_SETTINGS.defaultSubtitlesEnabled,
    decoderMode,
    audioBoostPercent,
    audioDelayMs,
    backgroundPlay:
      typeof r.backgroundPlay === 'boolean'
        ? r.backgroundPlay
        : DEFAULT_APP_SETTINGS.backgroundPlay,
    autoFrameRate:
      typeof r.autoFrameRate === 'boolean'
        ? r.autoFrameRate
        : DEFAULT_APP_SETTINGS.autoFrameRate,
  };
}

export function resolveEffectiveDark(mode: ThemeMode, systemPrefersDark: boolean): boolean {
  if (mode === 'light') return false;
  if (mode === 'dark') return true;
  return systemPrefersDark;
}

export function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function clampSeek(currentSec: number, deltaSec: number, durationSec: number): number {
  const safeCurrent = Number.isFinite(currentSec) ? currentSec : 0;
  const maxDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.min(maxDur, safeCurrent + deltaSec));
}

export function clampBrightness(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Math.max(0.4, Math.min(1.4, Math.round(val * 100) / 100));
}

export function validateDirectStreamUrl(rawUrl: string): string {
  const clean = rawUrl.trim();
  if (!clean) {
    throw new Error('Enter a stream URL (https:// or http://).');
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Invalid stream URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS stream URLs are supported.');
  }
  return parsed.toString();
}

export interface FormattedServerInfo {
  index: number;
  serverName: string;
  qualityLabel: string;
  formatLabel: string;
  host: string;
}

export function formatServerInfo(link: StreamLink, index: number): FormattedServerInfo {
  let host = 'stream';
  try {
    host = new URL(link.url).hostname.replace(/^www\./, '');
  } catch {
    host = 'stream';
  }
  const isHls = Boolean(link.isHls) || /\.m3u8(\?|$)/i.test(link.url);
  const isDash = /\.mpd(\?|$)/i.test(link.url);
  const formatLabel = isHls ? 'HLS' : isDash ? 'DASH' : 'MP4';
  const qualityLabel = (link.quality || '').trim() || 'Auto';
  const serverName =
    (link.name || '').trim() ||
    (link.source || '').trim() ||
    `Server ${index + 1}`;

  return {
    index,
    serverName,
    qualityLabel,
    formatLabel,
    host,
  };
}

export function pickPreferredLinkIndex(
  links: StreamLink[],
  preferredQuality: PreferredQuality
): number {
  if (!Array.isArray(links) || links.length === 0) return 0;
  if (preferredQuality === 'auto') return 0;

  const targetNum = parseInt(preferredQuality, 10);
  const exactIdx = links.findIndex((lnk) => {
    const q = `${lnk.quality || ''} ${lnk.name || ''}`.toLowerCase();
    return q.includes(preferredQuality.toLowerCase()) || q.includes(String(targetNum));
  });
  if (exactIdx >= 0) return exactIdx;

  let bestIdx = 0;
  let bestScore = -1;
  links.forEach((lnk, idx) => {
    const m = `${lnk.quality || ''} ${lnk.name || ''}`.match(/(\d{3,4})p/i);
    if (!m) return;
    const res = Number(m[1]);
    if (res <= targetNum && res > bestScore) {
      bestScore = res;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

export function computeNextEpisodeIndex(
  episodes: MediaItem[],
  currentEpisodeUrl: string
): number {
  if (!Array.isArray(episodes) || episodes.length < 2) return -1;
  const idx = episodes.findIndex((ep) => ep.url === currentEpisodeUrl);
  if (idx < 0 || idx + 1 >= episodes.length) return -1;
  return idx + 1;
}
