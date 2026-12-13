import { db } from '@/db/database';
import { getSharedAudioContext, unlockSharedAudioContext } from '@/services/audioUnlock';
import { synthesizeTrackWavBlob } from '@/services/syntheticMedia';
import { useAppStore } from '@/store/useAppStore';
import type { TrackItem } from '@/types';

const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS: Record<string, number[]> = {
  'Tamil Cinema Warm': [2, 3, 2, 1, 0, 0, 1, 2, 2, 1],
  'Flat Studio': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Carnatic Strings': [-1, 0, 1, 2, 3, 2, 2, 3, 2, 1],
  'Kuthu Bass Boost': [6, 5, 4, 2, 0, -1, 0, 1, 2, 1],
  'Podcast Voice': [-4, -3, -1, 2, 4, 4, 3, 2, 0, -2],
  'Night Lo-Fi': [2, 2, 1, 0, -1, -2, -2, -3, -4, -4],
};

class GlobalAudioEngine {
  private nativeEl: HTMLAudioElement | null = null;
  private eqEl: HTMLAudioElement | null = null;
  private activeEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private gainNode: GainNode | null = null;
  private currentUrl: string | null = null;
  private currentTrackId: string | null = null;
  private sleepInterval: number | null = null;
  private gestureBound = false;

  private wireElementEvents(audio: HTMLAudioElement) {
    audio.addEventListener('timeupdate', () => {
      if (this.activeEl !== audio) return;
      const store = useAppStore.getState();
      store.setPlaybackProgress(audio.currentTime, Number.isFinite(audio.duration) ? audio.duration : undefined);
      this.updatePositionState(audio);
    });

    audio.addEventListener('ended', () => {
      if (this.activeEl !== audio) return;
      const store = useAppStore.getState();
      if (store.repeatMode === 'one') {
        audio.currentTime = 0;
        void audio.play().catch(() => {});
      } else {
        store.nextTrack();
      }
    });

    audio.addEventListener('play', () => {
      if (this.activeEl !== audio) return;
      useAppStore.getState().setIsPlaying(true);
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    });

    audio.addEventListener('pause', () => {
      if (this.activeEl !== audio) return;
      useAppStore.getState().setIsPlaying(false);
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    });
  }

  init() {
    if (typeof window === 'undefined' || this.nativeEl) return;

    const native = new Audio();
    native.preload = 'auto';
    native.volume = 1;
    this.wireElementEvents(native);
    this.nativeEl = native;
    this.activeEl = native;

    const eq = new Audio();
    eq.crossOrigin = 'anonymous';
    eq.preload = 'auto';
    eq.volume = 1;
    this.wireElementEvents(eq);
    this.eqEl = eq;

    this.setupMediaSession();

    if (!this.gestureBound) {
      this.gestureBound = true;
      const onGesture = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', onGesture, { passive: true });
      window.addEventListener('keydown', onGesture, { passive: true });
    }

    this.sleepInterval = window.setInterval(() => {
      const { sleepTimerEndsAt, isPlaying } = useAppStore.getState();
      if (sleepTimerEndsAt && Date.now() >= sleepTimerEndsAt) {
        if (isPlaying) this.pause();
        useAppStore.getState().setSleepTimer(null);
        useAppStore.getState().showToast('Sleep timer ended · தூக்க நேரம் முடிந்தது', 'amber');
      }
    }, 1000);
  }

  /**
   * Call synchronously inside user click/tap handlers so mobile & Safari
   * AudioContext never stays suspended when async DB loads complete.
   */
  unlock() {
    this.init();
    unlockSharedAudioContext();
    this.ctx = getSharedAudioContext();
  }

  private ensureWebAudioGraph(): boolean {
    if (!this.eqEl) return false;
    try {
      this.ctx = getSharedAudioContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (!this.sourceNode) {
        this.sourceNode = this.ctx.createMediaElementSource(this.eqEl);
        this.gainNode = this.ctx.createGain();
        this.gainNode.gain.value = 1;
        const bands = useAppStore.getState().settings.eqBands;

        this.filters = EQ_FREQS.map((freq, idx) => {
          const f = this.ctx!.createBiquadFilter();
          f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
          f.frequency.value = freq;
          f.Q.value = 1.2;
          f.gain.value = bands[idx] ?? 0;
          return f;
        });

        let prev: AudioNode = this.sourceNode;
        for (const f of this.filters) {
          prev.connect(f);
          prev = f;
        }
        prev.connect(this.gainNode);
        this.gainNode.connect(this.ctx.destination);
      }
      return this.ctx.state === 'running';
    } catch {
      return false;
    }
  }

  applyEqBands(bands: number[]) {
    this.filters.forEach((f, idx) => {
      if (bands[idx] !== undefined) {
        f.gain.value = bands[idx];
      }
    });
  }

  async loadAndPlay(track: TrackItem) {
    this.init();
    if (!this.nativeEl || !this.eqEl) return;

    if (this.currentTrackId === track.id && this.currentUrl && this.activeEl) {
      if (this.activeEl === this.eqEl) {
        this.ensureWebAudioGraph();
      }
      this.activeEl.muted = false;
      this.activeEl.volume = 1;
      try {
        await this.activeEl.play();
      } catch {
        useAppStore.getState().setIsPlaying(false);
        useAppStore.getState().showToast('Tap play again to allow browser audio', 'amber');
      }
      return;
    }

    // Stop both elements before switching
    this.nativeEl.pause();
    this.eqEl.pause();

    if (this.currentUrl && this.currentUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.currentUrl);
    }

    let playableUrl = '';

    // 1) Check offline Dexie downloads first (works in airplane mode!)
    const offline = await db.downloads.where('itemId').equals(track.id).first();
    if (offline?.blob) {
      playableUrl = URL.createObjectURL(offline.blob);
    } else if (track.streamUrl.startsWith('blob:')) {
      playableUrl = track.streamUrl;
    } else if (track.streamUrl.startsWith('http')) {
      playableUrl = track.streamUrl;
    } else {
      const wavBlob = synthesizeTrackWavBlob(track, 22);
      playableUrl = URL.createObjectURL(wavBlob);
    }

    this.currentTrackId = track.id;
    this.currentUrl = playableUrl;

    // Only route through WebAudio EQ element when AudioContext is verified running AND source is blob: (never CORS-tainted!)
    const canUseEqGraph = playableUrl.startsWith('blob:') && this.ensureWebAudioGraph();
    const targetEl = canUseEqGraph ? this.eqEl : this.nativeEl;
    this.activeEl = targetEl;

    targetEl.muted = false;
    targetEl.volume = 1;
    targetEl.src = playableUrl;

    if (canUseEqGraph && this.gainNode && this.ctx) {
      const crossfade = useAppStore.getState().settings.crossfadeSec;
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      if (crossfade > 0) {
        this.gainNode.gain.setValueAtTime(0.25, now);
        this.gainNode.gain.linearRampToValueAtTime(1, now + Math.min(crossfade, 1.8));
      } else {
        this.gainNode.gain.setValueAtTime(1, now);
      }
    }

    // Fallback to synthesized audio if external HTTP stream fails to load
    targetEl.onerror = () => {
      if (this.activeEl !== targetEl) return;
      if (!playableUrl.startsWith('blob:')) {
        const wavBlob = synthesizeTrackWavBlob(track, 22);
        const fallbackUrl = URL.createObjectURL(wavBlob);
        this.currentUrl = fallbackUrl;
        targetEl.src = fallbackUrl;
        void targetEl.play().catch(() => {});
      }
    };

    this.updateMediaMetadata(track);

    void db.history.put({
      id: `hist-${track.id}`,
      itemId: track.id,
      itemType: 'track',
      titleTa: track.titleTa,
      titleEn: track.titleEn,
      positionSec: 0,
      durationSec: track.durationSec,
      updatedAt: Date.now(),
    });

    try {
      await targetEl.play();
    } catch {
      // If WebAudio EQ element was blocked, retry natively without WebAudio
      if (targetEl === this.eqEl && this.nativeEl) {
        this.activeEl = this.nativeEl;
        this.nativeEl.muted = false;
        this.nativeEl.volume = 1;
        this.nativeEl.src = playableUrl;
        try {
          await this.nativeEl.play();
          return;
        } catch {
          // still blocked
        }
      }
      useAppStore.getState().setIsPlaying(false);
      useAppStore.getState().showToast('Tap play to start audio', 'amber');
    }
  }

  play() {
    this.unlock();
    if (this.activeEl === this.eqEl) {
      this.ensureWebAudioGraph();
    }
    void this.activeEl?.play().catch(() => {});
  }

  pause() {
    this.nativeEl?.pause();
    this.eqEl?.pause();
  }

  seek(sec: number) {
    const audio = this.activeEl;
    if (!audio) return;
    const dur = Number.isFinite(audio.duration) ? audio.duration : sec;
    audio.currentTime = Math.max(0, Math.min(dur, sec));
  }

  private updateMediaMetadata(track: TrackItem) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${track.titleTa} · ${track.titleEn}`,
      artist: track.artist,
      album: `${track.album} · SPIDY STREAM`,
      artwork: [
        {
          src: track.coverUrl || '/pwa-192x192.png',
          sizes: '192x192',
          type: track.coverUrl ? 'image/jpeg' : 'image/png',
        },
        {
          src: track.coverUrl || '/pwa-512x512.png',
          sizes: '512x512',
          type: track.coverUrl ? 'image/jpeg' : 'image/png',
        },
      ],
    });
  }

  private updatePositionState(audio: HTMLAudioElement) {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: audio.duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.min(audio.currentTime, audio.duration),
      });
    } catch {
      // ignore invalid position bounds
    }
  }

  private setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => this.play());
    ms.setActionHandler('pause', () => this.pause());
    ms.setActionHandler('previoustrack', () => useAppStore.getState().prevTrack());
    ms.setActionHandler('nexttrack', () => useAppStore.getState().nextTrack());
    ms.setActionHandler('seekto', (details) => {
      if (details.seekTime !== undefined) this.seek(details.seekTime);
    });
    ms.setActionHandler('seekbackward', (details) => {
      this.seek((this.activeEl?.currentTime || 0) - (details.seekOffset || 10));
    });
    ms.setActionHandler('seekforward', (details) => {
      this.seek((this.activeEl?.currentTime || 0) + (details.seekOffset || 10));
    });
  }

  dispose() {
    if (this.sleepInterval) clearInterval(this.sleepInterval);
  }
}

export const audioEngine = new GlobalAudioEngine();
