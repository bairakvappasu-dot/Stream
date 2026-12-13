import { create } from 'zustand';
import { db, DEFAULT_SETTINGS } from '@/db/database';
import { unlockSharedAudioContext } from '@/services/audioUnlock';
import type {
  ActiveScreen,
  ActiveTab,
  AppSettings,
  LangCode,
  ThemeMode,
  TrackItem,
} from '@/types';

interface ToastMessage {
  id: string;
  message: string;
  tone: 'emerald' | 'amber' | 'error' | 'neutral';
}

export interface AuthUserSummary {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
}

interface AppState {
  ready: boolean;
  authReady: boolean;
  authUser: AuthUserSummary | null;
  screen: ActiveScreen;
  historyStack: ActiveScreen[];
  settings: AppSettings;
  isOnline: boolean;
  toast: ToastMessage | null;
  selectedExtensionId: string;

  // Global Music Player state
  currentTrack: TrackItem | null;
  queue: TrackItem[];
  queueIndex: number;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  sleepTimerMin: number | null;
  sleepTimerEndsAt: number | null;

  // Actions
  setReady: (ready: boolean) => void;
  setAuthState: (authReady: boolean, authUser: AuthUserSummary | null) => void;
  setOnline: (online: boolean) => void;
  showToast: (message: string, tone?: ToastMessage['tone']) => void;
  clearToast: () => void;
  setSelectedExtensionId: (id: string) => void;

  navigate: (screen: ActiveScreen) => void;
  setTab: (tab: ActiveTab) => void;
  goBack: () => void;

  loadSettings: () => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  setLang: (lang: LangCode) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;

  // Music Controls
  playTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  setPlaybackProgress: (pos: number, dur?: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  reorderQueue: (fromIdx: number, toIdx: number) => void;
  removeFromQueue: (idx: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setSleepTimer: (minutes: number | null) => void;
  stopPlayback: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  authReady: false,
  authUser: null,
  screen: { name: 'tabs', tab: 'home' },
  historyStack: [],
  settings: DEFAULT_SETTINGS,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  toast: null,
  selectedExtensionId: 'all',

  currentTrack: null,
  queue: [],
  queueIndex: 0,
  isPlaying: false,
  positionSec: 0,
  durationSec: 0,
  shuffle: false,
  repeatMode: 'off',
  sleepTimerMin: null,
  sleepTimerEndsAt: null,

  setReady: (ready) => set({ ready }),
  setAuthState: (authReady, authUser) => set({ authReady, authUser }),
  setOnline: (isOnline) => set({ isOnline }),
  showToast: (message, tone = 'neutral') => {
    const id = String(Date.now());
    set({ toast: { id, message, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 3600);
  },
  clearToast: () => set({ toast: null }),
  setSelectedExtensionId: (selectedExtensionId) => set({ selectedExtensionId }),

  navigate: (next) =>
    set((state) => ({
      historyStack: [...state.historyStack.slice(-15), state.screen],
      screen: next,
    })),

  setTab: (tab) =>
    set({
      screen: { name: 'tabs', tab },
      historyStack: [],
    }),

  goBack: () =>
    set((state) => {
      if (state.historyStack.length === 0) {
        return { screen: { name: 'tabs', tab: 'home' } };
      }
      const prev = state.historyStack[state.historyStack.length - 1];
      return {
        screen: prev,
        historyStack: state.historyStack.slice(0, -1),
      };
    }),

  loadSettings: async () => {
    const saved = await db.settings.get('default');
    const merged = saved ? { ...DEFAULT_SETTINGS, ...saved } : DEFAULT_SETTINGS;
    applyThemeToDom(merged.theme);
    set({ settings: merged });
  },

  updateSettings: async (partial) => {
    const next = { ...get().settings, ...partial, id: 'default' as const };
    if (partial.tmdbApiKey !== undefined && typeof localStorage !== 'undefined') {
      localStorage.setItem('spidy_tmdb_key', partial.tmdbApiKey);
    }
    if (partial.theme) {
      applyThemeToDom(partial.theme);
    }
    await db.settings.put(next);
    set({ settings: next });
  },

  setLang: async (lang) => get().updateSettings({ lang }),
  setTheme: async (theme) => get().updateSettings({ theme }),

  playTrack: (track, newQueue) => {
    unlockSharedAudioContext();
    const queue = newQueue && newQueue.length > 0 ? newQueue : [track];
    const idx = Math.max(0, queue.findIndex((t) => t.id === track.id));
    set({
      currentTrack: track,
      queue,
      queueIndex: idx,
      isPlaying: true,
      positionSec: 0,
      durationSec: track.durationSec,
    });
  },

  togglePlayPause: () => {
    unlockSharedAudioContext();
    set((s) => ({ isPlaying: !s.isPlaying }));
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setPlaybackProgress: (positionSec, durationSec) =>
    set((s) => ({
      positionSec,
      durationSec: durationSec ?? s.durationSec,
    })),

  nextTrack: () => {
    unlockSharedAudioContext();
    const { queue, queueIndex, shuffle, repeatMode } = get();
    if (queue.length === 0) return;
    let nextIdx = queueIndex + 1;
    if (shuffle && queue.length > 1) {
      nextIdx = Math.floor(Math.random() * queue.length);
    } else if (nextIdx >= queue.length) {
      if (repeatMode === 'all') nextIdx = 0;
      else {
        set({ isPlaying: false });
        return;
      }
    }
    const next = queue[nextIdx];
    if (next) {
      set({
        currentTrack: next,
        queueIndex: nextIdx,
        isPlaying: true,
        positionSec: 0,
        durationSec: next.durationSec,
      });
    }
  },

  prevTrack: () => {
    unlockSharedAudioContext();
    const { queue, queueIndex, positionSec } = get();
    if (queue.length === 0) return;
    if (positionSec > 3) {
      set({ positionSec: 0 });
      return;
    }
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    const prev = queue[prevIdx];
    if (prev) {
      set({
        currentTrack: prev,
        queueIndex: prevIdx,
        isPlaying: true,
        positionSec: 0,
        durationSec: prev.durationSec,
      });
    }
  },

  reorderQueue: (fromIdx, toIdx) =>
    set((state) => {
      if (toIdx < 0 || toIdx >= state.queue.length) return state;
      const copy = [...state.queue];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      const newActiveIdx = state.currentTrack
        ? Math.max(0, copy.findIndex((t) => t.id === state.currentTrack!.id))
        : 0;
      return { queue: copy, queueIndex: newActiveIdx };
    }),

  removeFromQueue: (idx) =>
    set((state) => {
      const copy = state.queue.filter((_, i) => i !== idx);
      const newIdx = Math.min(state.queueIndex, Math.max(0, copy.length - 1));
      return {
        queue: copy,
        queueIndex: newIdx,
        currentTrack: copy.length === 0 ? null : state.currentTrack,
        isPlaying: copy.length === 0 ? false : state.isPlaying,
      };
    }),

  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () =>
    set((s) => ({
      repeatMode: s.repeatMode === 'off' ? 'all' : s.repeatMode === 'all' ? 'one' : 'off',
    })),

  setSleepTimer: (minutes) =>
    set({
      sleepTimerMin: minutes,
      sleepTimerEndsAt: minutes ? Date.now() + minutes * 60 * 1000 : null,
    }),

  stopPlayback: () =>
    set({
      currentTrack: null,
      isPlaying: false,
      positionSec: 0,
    }),
}));

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}
