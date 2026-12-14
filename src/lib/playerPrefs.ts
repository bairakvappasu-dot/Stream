export type PlayerType = 'builtin' | 'vlc' | 'mx' | 'mpv' | 'just';
export type PlayerAspect = 'fit' | 'fill' | 'cover';

export interface PlayerPrefs {
  playerType: PlayerType;
  seekSec: number;
  holdSpeed: number;
  bufferSec: number;
  autoResume: boolean;
  aspect: PlayerAspect;
  subSize: number;
}

export const PLAYER_PREFS_STORAGE_KEY = 'spidy_player_prefs_v1';

export const DEFAULT_PLAYER_PREFS: PlayerPrefs = {
  playerType: 'builtin',
  seekSec: 10,
  holdSpeed: 2,
  bufferSec: 30,
  autoResume: true,
  aspect: 'fit',
  subSize: 18,
};

const ALLOWED_PLAYER_TYPES: readonly PlayerType[] = ['builtin', 'vlc', 'mx', 'mpv', 'just'];
const ALLOWED_ASPECTS: readonly PlayerAspect[] = ['fit', 'fill', 'cover'];

export function normalizePlayerPrefs(raw: unknown): PlayerPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PLAYER_PREFS };
  const r = raw as Record<string, unknown>;

  const playerType: PlayerType = ALLOWED_PLAYER_TYPES.includes(r.playerType as PlayerType)
    ? (r.playerType as PlayerType)
    : DEFAULT_PLAYER_PREFS.playerType;

  const seekNum = Number(r.seekSec);
  const seekSec = Number.isFinite(seekNum)
    ? Math.max(3, Math.min(60, Math.round(seekNum)))
    : DEFAULT_PLAYER_PREFS.seekSec;

  const holdNum = Number(r.holdSpeed);
  const holdSpeed = Number.isFinite(holdNum)
    ? Math.max(1.25, Math.min(3, Math.round(holdNum * 4) / 4))
    : DEFAULT_PLAYER_PREFS.holdSpeed;

  const bufNum = Number(r.bufferSec);
  const bufferSec = Number.isFinite(bufNum)
    ? Math.max(10, Math.min(120, Math.round(bufNum)))
    : DEFAULT_PLAYER_PREFS.bufferSec;

  const autoResume =
    typeof r.autoResume === 'boolean' ? r.autoResume : DEFAULT_PLAYER_PREFS.autoResume;

  const aspect: PlayerAspect = ALLOWED_ASPECTS.includes(r.aspect as PlayerAspect)
    ? (r.aspect as PlayerAspect)
    : DEFAULT_PLAYER_PREFS.aspect;

  const subNum = Number(r.subSize);
  const subSize = Number.isFinite(subNum)
    ? Math.max(12, Math.min(36, Math.round(subNum)))
    : DEFAULT_PLAYER_PREFS.subSize;

  return {
    playerType,
    seekSec,
    holdSpeed,
    bufferSec,
    autoResume,
    aspect,
    subSize,
  };
}

export function loadPlayerPrefs(): PlayerPrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_PLAYER_PREFS };
    const raw = localStorage.getItem(PLAYER_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_PREFS };
    return normalizePlayerPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PLAYER_PREFS };
  }
}

export function savePlayerPrefs(patch: Partial<PlayerPrefs>): PlayerPrefs {
  const merged = normalizePlayerPrefs({ ...loadPlayerPrefs(), ...patch });
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PLAYER_PREFS_STORAGE_KEY, JSON.stringify(merged));
    }
  } catch {
    // ignore storage errors
  }
  return merged;
}

export function resetPlayerPrefs(): PlayerPrefs {
  const defaults = { ...DEFAULT_PLAYER_PREFS };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PLAYER_PREFS_STORAGE_KEY, JSON.stringify(defaults));
    }
  } catch {
    // ignore
  }
  return defaults;
}
