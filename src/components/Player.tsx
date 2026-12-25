import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Gauge,
  ListVideo,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Monitor,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scan,
  Settings,
  SkipBack,
  SkipForward,
  Subtitles,
  Sun,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  loadPlayerPrefs,
  type PlayerAspect,
  type PlayerPrefs,
} from '@/lib/playerPrefs';
import { formatClock } from '@/lib/playerPreferences';
import { getProxyBase, isDirectMode, px, pxUrl } from '@/lib/proxy';
import type { MediaItem, StreamLink, SubtitleTrack } from '@/lib/types';

export interface PlayerProps {
  src: string;
  title: string;
  subtitle?: string;
  isHls?: boolean;
  headers?: Record<string, string>;
  externalSubtitles?: SubtitleTrack[];
  resumeKey: string;
  initialSavedTimeSec?: number;
  prefs?: PlayerPrefs;
  servers?: StreamLink[];
  activeServerIndex?: number;
  episodes?: MediaItem[];
  currentEpisodeUrl?: string;
  onSelectEpisode?: (episode: MediaItem) => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  onSelectServer?: (index: number) => void;
  onOpenExternalPicker?: () => void;
  onProgress?: (positionSec: number, durationSec: number) => void;
  onEnded?: () => void;
  onBack: () => void;
}

interface QualityOption {
  index: number;
  label: string;
}

interface AudioOption {
  index: number;
  label: string;
  lang: string;
  kind: 'hls' | 'native';
}

interface SubOption {
  id: string;
  label: string;
  kind: 'hls' | 'vtt';
  hlsIndex?: number;
  src?: string;
}

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const ASPECT_CYCLE: PlayerAspect[] = ['fit', 'fill', 'cover'];
const RESUME_STORAGE_PREFIX = 'spidy_resume_v1:';

/**
 * Converts SubRip (.srt) subtitle content to WebVTT (.vtt).
 * Replaces timecode commas with dots and prepends WEBVTT header.
 */
export function convertSrtToVtt(srtText: string): string {
  const clean = srtText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return 'WEBVTT\n\n';
  if (/^WEBVTT\b/i.test(clean)) return `${clean}\n`;
  const converted = clean.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${converted}\n`;
}

export function getSavedResumeSeconds(resumeKey: string): number {
  try {
    if (typeof localStorage === 'undefined' || !resumeKey) return 0;
    const raw = localStorage.getItem(`${RESUME_STORAGE_PREFIX}${resumeKey}`);
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function saveResumeSeconds(resumeKey: string, seconds: number): void {
  try {
    if (typeof localStorage === 'undefined' || !resumeKey) return;
    if (!Number.isFinite(seconds) || seconds <= 0) {
      localStorage.removeItem(`${RESUME_STORAGE_PREFIX}${resumeKey}`);
      return;
    }
    localStorage.setItem(`${RESUME_STORAGE_PREFIX}${resumeKey}`, String(Math.floor(seconds)));
  } catch {
    // ignore quota errors
  }
}

export const Player: React.FC<PlayerProps> = ({
  src,
  title,
  subtitle,
  isHls,
  headers,
  externalSubtitles = [],
  resumeKey,
  initialSavedTimeSec,
  prefs: prefsProp,
  servers = [],
  activeServerIndex = 0,
  episodes = [],
  currentEpisodeUrl,
  onSelectEpisode,
  onPrevEpisode,
  onNextEpisode,
  onSelectServer,
  onOpenExternalPicker,
  onProgress,
  onEnded,
  onBack,
}) => {
  const prefs = useMemo(() => prefsProp || loadPlayerPrefs(), [prefsProp]);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; zone: 'left' | 'center' | 'right' } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const isHoldingSpeedRef = useRef(false);
  const preHoldRateRef = useRef(1);
  const suppressNextClickRef = useRef(false);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    mode: 'pending' | 'brightness' | 'volume';
    baseBrightness: number;
    baseVolume: number;
  } | null>(null);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [aspect, setAspect] = useState<PlayerAspect>(prefs.aspect);
  const [locked, setLocked] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [holdingBadge, setHoldingBadge] = useState(false);
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [gestureBar, setGestureBar] = useState<null | { kind: 'brightness' | 'volume'; pct: number }>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const [useProxyMode, setUseProxyMode] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [retryingProxy, setRetryingProxy] = useState(false);

  const [resumeOfferSec, setResumeOfferSec] = useState<number | null>(null);
  const [activeMenu, setActiveMenu] = useState<
    null | 'speed' | 'quality' | 'audio' | 'subtitles' | 'servers' | 'episodes' | 'settings'
  >(null);

  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<number>(-1);
  const [audioTracks, setAudioTracks] = useState<AudioOption[]>([]);
  const [selectedAudioIndex, setSelectedAudioIndex] = useState<number>(0);
  const [hlsSubTracks, setHlsSubTracks] = useState<SubOption[]>([]);
  const [uploadedSubs, setUploadedSubs] = useState<SubOption[]>([]);
  const [activeSubId, setActiveSubId] = useState<string>('off');

  const blobUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    setAspect(prefs.aspect);
  }, [prefs.aspect]);

  useEffect(() => {
    return () => {
      for (const u of blobUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      blobUrlsRef.current = [];
    };
  }, []);

  const streamIsHls = useMemo(
    () => Boolean(isHls) || /\.m3u8(\?|$|#)/i.test(src),
    [isHls, src]
  );

  const effectiveSrc = useMemo(() => {
    if (!src) return '';
    if (!useProxyMode) return src;
    if (!isDirectMode(getProxyBase()) && src.startsWith(getProxyBase())) return src;
    return pxUrl(src);
  }, [src, useProxyMode]);

  const vttSubtitleOptions: SubOption[] = useMemo(() => {
    const streamSubs: SubOption[] = externalSubtitles.map((s, idx) => ({
      id: `ext-sub:${idx}`,
      label: s.label || s.lang || `Subtitle ${idx + 1}`,
      kind: 'vtt',
      src: s.url,
    }));
    return [...streamSubs, ...uploadedSubs];
  }, [externalSubtitles, uploadedSubs]);

  const allSubOptions = useMemo(
    () => [...hlsSubTracks, ...vttSubtitleOptions],
    [hlsSubTracks, vttSubtitleOptions]
  );

  const flashNotice = useCallback((msg: string) => {
    setHudNotice(msg);
    globalThis.setTimeout(() => {
      setHudNotice((cur) => (cur === msg ? null : cur));
    }, 1100);
  }, []);

  const scheduleAutoHide = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    const v = videoRef.current;
    if (v && !v.paused && !activeMenu && !locked) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 4000);
    }
  }, [activeMenu, locked]);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  useEffect(() => {
    scheduleAutoHide();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [playing, activeMenu, locked, scheduleAutoHide]);

  // Mount-time resume offer check
  useEffect(() => {
    const localSaved = getSavedResumeSeconds(resumeKey);
    const candidate = Math.max(localSaved, initialSavedTimeSec || 0);
    if (prefs.autoResume && candidate > 10) {
      setResumeOfferSec(Math.floor(candidate));
    } else {
      setResumeOfferSec(null);
    }
  }, [resumeKey, initialSavedTimeSec, prefs.autoResume]);

  // Save currentTime every 5s while playing + on unmount
  useEffect(() => {
    const interval = window.setInterval(() => {
      const v = videoRef.current;
      if (!v || v.paused || v.currentTime <= 0) return;
      saveResumeSeconds(resumeKey, v.currentTime);
      onProgress?.(v.currentTime, v.duration || 0);
    }, 5000);

    return () => {
      window.clearInterval(interval);
      const v = videoRef.current;
      if (v && v.currentTime > 0) {
        saveResumeSeconds(resumeKey, v.currentTime);
        onProgress?.(v.currentTime, v.duration || 0);
      }
    };
  }, [resumeKey, onProgress]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Screen Wake Lock: keep display awake while video is actively playing
  useEffect(() => {
    let cancelled = false;
    type WakeLockNav = Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
      };
    };

    const releaseWakeLock = async () => {
      const current = wakeLockRef.current;
      wakeLockRef.current = null;
      if (current) {
        try {
          await current.release();
        } catch {
          // ignore already-released wake lock
        }
      }
    };

    const requestWakeLock = async () => {
      if (cancelled || typeof navigator === 'undefined') return;
      const wl = (navigator as WakeLockNav).wakeLock;
      if (!wl || wakeLockRef.current) return;
      try {
        const sentinel = await wl.request('screen');
        if (cancelled) {
          await sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // unsupported / low battery / document hidden
      }
    };

    if (playing && !fatalError) {
      void requestWakeLock();
    } else {
      void releaseWakeLock();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const v = videoRef.current;
        if (v && !v.paused && !v.ended && !fatalError) {
          void requestWakeLock();
        }
      } else {
        void releaseWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseWakeLock();
    };
  }, [playing, fatalError]);

  // Attach hls.js or native <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectiveSrc) return;

    hlsRef.current?.destroy();
    hlsRef.current = null;
    setFatalError(null);
    setBuffering(true);
    setQualities([]);
    setSelectedQuality(-1);
    setAudioTracks([]);
    setHlsSubTracks([]);

    const syncNativeAudio = () => {
      const nativeList = (
        video as HTMLVideoElement & {
          audioTracks?: ArrayLike<{ label?: string; language?: string; enabled: boolean }>;
        }
      ).audioTracks;
      if (!nativeList || nativeList.length === 0) return;
      const mapped: AudioOption[] = [];
      let activeIdx = 0;
      for (let i = 0; i < nativeList.length; i++) {
        const t = nativeList[i];
        if (t.enabled) activeIdx = i;
        mapped.push({
          index: i,
          label: t.label || t.language || `Audio ${i + 1}`,
          lang: (t.language || 'und').toUpperCase(),
          kind: 'native',
        });
      }
      setAudioTracks(mapped);
      setSelectedAudioIndex(activeIdx);
    };

    if (streamIsHls && Hls.isSupported()) {
      const forbidden = new Set(['user-agent', 'referer', 'origin', 'host', 'cookie']);
      const hls = new Hls({
        maxBufferLength: prefs.bufferSec,
        maxMaxBufferLength: prefs.bufferSec * 2,
        lowLatencyMode: true,
        enableWorker: true,
        backBufferLength: 90,
        xhrSetup: (xhr, reqUrl) => {
          if (useProxyMode) {
            const proxied = pxUrl(reqUrl);
            xhr.open('GET', proxied, true);
          }
          if (headers) {
            for (const [k, v] of Object.entries(headers)) {
              if (!forbidden.has(k.toLowerCase())) {
                try {
                  xhr.setRequestHeader(k, v);
                } catch {
                  // ignore restricted headers
                }
              }
            }
          }
        },
      });

      hls.loadSource(effectiveSrc);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.volume = volume;
        video.muted = muted;
        video.playbackRate = playbackRate;

        if (hls.levels && hls.levels.length > 0) {
          setQualities(
            hls.levels.map((lvl, idx) => ({
              index: idx,
              label: lvl.height ? `${lvl.height}p` : `Level ${idx + 1}`,
            }))
          );
          setSelectedQuality(hls.currentLevel);
        }

        if (hls.audioTracks && hls.audioTracks.length > 0) {
          setAudioTracks(
            hls.audioTracks.map((t, idx) => ({
              index: idx,
              label: t.name || t.lang || `Audio ${idx + 1}`,
              lang: (t.lang || 'und').toUpperCase(),
              kind: 'hls',
            }))
          );
          setSelectedAudioIndex(Math.max(0, hls.audioTrack));
        }

        if (hls.subtitleTracks && hls.subtitleTracks.length > 0) {
          setHlsSubTracks(
            hls.subtitleTracks.map((t, idx) => ({
              id: `hls-sub:${idx}`,
              label: t.name || t.lang || `Subtitle ${idx + 1}`,
              kind: 'hls',
              hlsIndex: idx,
            }))
          );
        }

        setBuffering(false);
        void video.play().catch(() => {});
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        setAudioTracks(
          (hls.audioTracks || []).map((t, idx) => ({
            index: idx,
            label: t.name || t.lang || `Audio ${idx + 1}`,
            lang: (t.lang || 'und').toUpperCase(),
            kind: 'hls',
          }))
        );
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
        setSelectedQuality(hls.autoLevelEnabled ? -1 : data.level);
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          setBuffering(false);
          setFatalError(`Playback error (${data.details || data.type})`);
        }
      });

      hlsRef.current = hls;
    } else if (!streamIsHls || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = effectiveSrc;
      video.volume = volume;
      video.muted = muted;
      video.playbackRate = playbackRate;
      video.addEventListener('loadedmetadata', syncNativeAudio, { once: true });
      void video.play().catch(() => {});
    } else {
      setBuffering(false);
      setFatalError('HLS playback is not supported in this browser.');
    }

    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSrc, streamIsHls, prefs.bufferSec, useProxyMode]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Apply subtitle selection cleanly
  useEffect(() => {
    const hls = hlsRef.current;
    const v = videoRef.current;
    if (activeSubId === 'off') {
      if (hls) hls.subtitleTrack = -1;
      if (v) {
        Array.from(v.textTracks).forEach((t) => {
          t.mode = 'disabled';
        });
      }
      return;
    }
    if (activeSubId.startsWith('hls-sub:') && hls) {
      const idx = Number(activeSubId.split(':')[1]);
      if (Number.isFinite(idx)) hls.subtitleTrack = idx;
      if (v) {
        Array.from(v.textTracks).forEach((t) => {
          t.mode = 'disabled';
        });
      }
      return;
    }
    if (v) {
      if (hls) hls.subtitleTrack = -1;
      const targetIdx = vttSubtitleOptions.findIndex((s) => s.id === activeSubId);
      Array.from(v.textTracks).forEach((t, idx) => {
        t.mode = idx === targetIdx ? 'showing' : 'disabled';
      });
    }
  }, [activeSubId, vttSubtitleOptions]);

  const togglePlayPause = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    showControls();
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
      saveResumeSeconds(resumeKey, v.currentTime);
      onProgress?.(v.currentTime, v.duration || 0);
    }
  }, [onProgress, resumeKey, showControls]);

  const seekBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v) return;
      const maxDur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Number.MAX_SAFE_INTEGER;
      const next = Math.max(0, Math.min(maxDur, v.currentTime + delta));
      v.currentTime = next;
      setCurrentTime(next);
      showControls();
      flashNotice(`${delta > 0 ? '+' : ''}${delta}s`);
    },
    [flashNotice, showControls]
  );

  const cycleAspect = useCallback(() => {
    setAspect((prev) => {
      const idx = (ASPECT_CYCLE.indexOf(prev) + 1) % ASPECT_CYCLE.length;
      const next = ASPECT_CYCLE[idx];
      flashNotice(`Aspect: ${next}`);
      return next;
    });
  }, [flashNotice]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
        return;
      }
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
    } catch {
      // ignore fullscreen denial
    }
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (v?.webkitEnterFullscreen) {
      try {
        v.webkitEnterFullscreen();
      } catch {
        // ignore
      }
    }
  }, []);

  const togglePiP = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture().catch(() => {});
    } else {
      await v.requestPictureInPicture().catch(() => {});
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        if (activeMenu) {
          setActiveMenu(null);
        } else if (locked) {
          setLocked(false);
        } else if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        return;
      }

      if (locked) return;

      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekBy(-prefs.seekSec);
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekBy(prefs.seekSec);
          break;
        case 'ArrowUp':
          e.preventDefault();
          setVolume((prev) => {
            const next = Math.min(1, Math.round((prev + 0.1) * 10) / 10);
            if (videoRef.current) {
              videoRef.current.volume = next;
              videoRef.current.muted = false;
            }
            setMuted(false);
            flashNotice(`Volume ${Math.round(next * 100)}%`);
            return next;
          });
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume((prev) => {
            const next = Math.max(0, Math.round((prev - 0.1) * 10) / 10);
            if (videoRef.current) {
              videoRef.current.volume = next;
              videoRef.current.muted = next === 0;
            }
            setMuted(next === 0);
            flashNotice(`Volume ${Math.round(next * 100)}%`);
            return next;
          });
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          void toggleFullscreen();
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          setMuted((prev) => {
            const next = !prev;
            if (videoRef.current) videoRef.current.muted = next;
            flashNotice(next ? 'Muted' : 'Unmuted');
            return next;
          });
          break;
        case 'p':
        case 'P':
          e.preventDefault();
          void togglePiP();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeMenu,
    flashNotice,
    locked,
    prefs.seekSec,
    seekBy,
    toggleFullscreen,
    togglePiP,
    togglePlayPause,
  ]);

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const endLongPressSpeed = () => {
    clearHoldTimer();
    if (isHoldingSpeedRef.current) {
      isHoldingSpeedRef.current = false;
      setHoldingBadge(false);
      setPlaybackRate(preHoldRateRef.current);
      if (videoRef.current) {
        videoRef.current.playbackRate = preHoldRateRef.current;
      }
      suppressNextClickRef.current = true;
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (locked || activeMenu || e.button !== 0) return;

    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      mode: 'pending',
      baseBrightness: brightness,
      baseVolume: volume,
    };

    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      if (dragRef.current && dragRef.current.mode === 'pending') {
        preHoldRateRef.current = playbackRate;
        isHoldingSpeedRef.current = true;
        setHoldingBadge(true);
        setPlaybackRate(prefs.holdSpeed);
        if (videoRef.current) {
          videoRef.current.playbackRate = prefs.holdSpeed;
        }
        suppressNextClickRef.current = true;
      }
    }, 400);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || locked || isHoldingSpeedRef.current) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearHoldTimer();
    }

    const rect = e.currentTarget.getBoundingClientRect();
    if (d.mode === 'pending') {
      if (Math.abs(dy) < 16 || Math.abs(dx) > Math.abs(dy)) return;
      d.mode = e.clientX - rect.left < rect.width / 2 ? 'brightness' : 'volume';
      suppressNextClickRef.current = true;
    }

    if (d.mode === 'brightness') {
      const nextB = Math.max(
        0.35,
        Math.min(1.5, Math.round((d.baseBrightness + (-dy / Math.max(160, rect.height))) * 100) / 100)
      );
      setBrightness(nextB);
      setGestureBar({ kind: 'brightness', pct: Math.round(((nextB - 0.35) / (1.5 - 0.35)) * 100) });
      flashNotice(`Brightness ${Math.round(nextB * 100)}%`);
    } else if (d.mode === 'volume') {
      const nextV = Math.max(
        0,
        Math.min(1, Math.round((d.baseVolume + (-dy / Math.max(160, rect.height))) * 20) / 20)
      );
      setVolume(nextV);
      setMuted(nextV === 0);
      if (videoRef.current) {
        videoRef.current.volume = nextV;
        videoRef.current.muted = nextV === 0;
      }
      setGestureBar({ kind: 'volume', pct: Math.round(nextV * 100) });
      flashNotice(`Volume ${Math.round(nextV * 100)}%`);
    }
  };

  const handleStagePointerUp = () => {
    endLongPressSpeed();
    dragRef.current = null;
    setGestureBar(null);
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (locked) {
      showControls();
      return;
    }
    if (activeMenu) {
      setActiveMenu(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const zone: 'left' | 'center' | 'right' =
      relX < 0.33 ? 'left' : relX > 0.67 ? 'right' : 'center';
    const now = Date.now();

    if (
      lastTapRef.current &&
      lastTapRef.current.zone === zone &&
      now - lastTapRef.current.time < 280
    ) {
      lastTapRef.current = null;
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      if (zone === 'left') seekBy(-prefs.seekSec);
      else if (zone === 'right') seekBy(prefs.seekSec);
      else togglePlayPause();
      return;
    }

    lastTapRef.current = { time: now, zone };
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = window.setTimeout(() => {
      tapTimerRef.current = null;
      setControlsVisible((prev) => {
        const next = !prev;
        if (next) scheduleAutoHide();
        return next;
      });
    }, 220);
  };

  const handleSubtitleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rawText = await file.text();
    const isSrt = /\.srt$/i.test(file.name) || !/^WEBVTT\b/i.test(rawText.trim());
    const vttText = isSrt ? convertSrtToVtt(rawText) : rawText;
    const blob = new Blob([vttText], { type: 'text/vtt' });
    const blobUrl = URL.createObjectURL(blob);
    blobUrlsRef.current.push(blobUrl);

    const newId = `ext-file:${Date.now()}`;
    const nextTrack: SubOption = {
      id: newId,
      label: file.name,
      kind: 'vtt',
      src: blobUrl,
    };
    setUploadedSubs((prev) => [...prev, nextTrack]);
    setActiveSubId(newId);
    setActiveMenu(null);
    e.target.value = '';
  };

  const handleRetryViaProxy = async () => {
    if (retryingProxy) return;
    setRetryingProxy(true);
    setFatalError(null);
    try {
      await px(src, { method: 'GET' });
    } catch {
      // still proceed to switch stream to active proxy URL fallback
    } finally {
      setUseProxyMode(true);
      setRetryingProxy(false);
    }
  };

  const handleResumeAccept = () => {
    if (resumeOfferSec !== null && videoRef.current) {
      videoRef.current.currentTime = resumeOfferSec;
      setCurrentTime(resumeOfferSec);
    }
    setResumeOfferSec(null);
    void videoRef.current?.play().catch(() => {});
  };

  const handleStartOver = () => {
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      setCurrentTime(0);
    }
    saveResumeSeconds(resumeKey, 0);
    setResumeOfferSec(null);
    void videoRef.current?.play().catch(() => {});
  };

  const objectFitClass =
    aspect === 'cover'
      ? 'object-cover'
      : aspect === 'fill'
        ? 'object-fill'
        : 'object-contain';

  const displayedTime = scrubValue !== null ? scrubValue : currentTime;
  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (displayedTime / duration) * 100)) : 0;

  return (
    <div
      ref={stageRef}
      data-testid="spidy-player-stage"
      className={`relative w-full overflow-hidden bg-black select-none ${
        isFullscreen ? 'h-screen w-screen' : 'h-[100dvh] lg:h-auto lg:aspect-video lg:max-h-[calc(100dvh-2rem)] lg:rounded-xl lg:border lg:border-white/10'
      }`}
    >
      {/* Dynamic subtitle size styling for <track> cues */}
      <style>{`[data-testid="spidy-player-stage"] video::cue { font-size: ${prefs.subSize}px; line-height: 1.35; background: rgba(0,0,0,0.72); color: #FFFFFF; }`}</style>

      {/* Video Gesture Surface */}
      <div
        onClick={handleStageClick}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        className="relative flex h-full w-full items-center justify-center bg-black touch-none"
      >
        <video
          ref={videoRef}
          playsInline
          preload="metadata"
          style={{ filter: `brightness(${brightness})` }}
          onPlay={() => {
            setPlaying(true);
            setBuffering(false);
          }}
          onPlaying={() => setBuffering(false)}
          onWaiting={() => setBuffering(true)}
          onCanPlay={() => setBuffering(false)}
          onPause={() => {
            setPlaying(false);
            setControlsVisible(true);
            if (videoRef.current && videoRef.current.currentTime > 0) {
              saveResumeSeconds(resumeKey, videoRef.current.currentTime);
              onProgress?.(videoRef.current.currentTime, videoRef.current.duration || 0);
            }
          }}
          onTimeUpdate={(e) => {
            if (scrubValue === null) {
              setCurrentTime(e.currentTarget.currentTime);
            }
          }}
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration;
            setDuration(Number.isFinite(dur) ? dur : 0);
          }}
          onEnded={() => {
            setPlaying(false);
            saveResumeSeconds(resumeKey, 0);
            onEnded?.();
          }}
          onError={() => {
            if (!hlsRef.current) {
              setBuffering(false);
              setFatalError('Video stream failed to load directly.');
            }
          }}
          className={`h-full w-full ${objectFitClass}`}
        >
          {vttSubtitleOptions.map((sub) => (
            <track
              key={sub.id}
              kind="subtitles"
              label={sub.label}
              src={sub.src}
              default={sub.id === activeSubId}
            />
          ))}
        </video>

        {/* Monochrome Slim Edge Brightness / Volume Indicator */}
        {gestureBar && (
          <div
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-2 rounded-xl bg-black/80 px-2 py-3 backdrop-blur-sm border border-white/15 ${
              gestureBar.kind === 'brightness' ? 'left-4' : 'right-4'
            }`}
          >
            {gestureBar.kind === 'brightness' ? (
              <Sun className="h-4 w-4 text-white" />
            ) : (
              <Volume2 className="h-4 w-4 text-white" />
            )}
            <div className="h-24 w-1 overflow-hidden rounded-full bg-white/25 flex flex-col justify-end">
              <div
                className="w-full rounded-full bg-white transition-all duration-75"
                style={{ height: `${Math.max(4, Math.min(100, gestureBar.pct))}%` }}
              />
            </div>
            <span className="text-[10px] font-mono-tabular font-semibold text-white">
              {Math.max(0, Math.min(100, gestureBar.pct))}%
            </span>
          </div>
        )}

        {/* Long-Press Speed Badge (Monochrome) */}
        {holdingBadge && (
          <div
            data-testid="player-hold-speed-badge"
            className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 rounded-lg border border-white/30 bg-black/85 px-3.5 py-1 text-xs font-mono-tabular font-bold text-white"
          >
            {prefs.holdSpeed}x
          </div>
        )}

        {/* Gesture / Seek Notice */}
        {hudNotice && !holdingBadge && !gestureBar && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-white/20 bg-black/80 px-4 py-1.5 text-sm font-mono-tabular font-semibold text-white">
            {hudNotice}
          </div>
        )}

        {/* Buffering Spinner (Pure White) */}
        {buffering && !fatalError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-white" />
          </div>
        )}

        {/* Resume Prompt (Pure B&W) */}
        {resumeOfferSec !== null && !fatalError && (
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="player-resume-prompt"
            className="absolute top-14 left-1/2 z-30 -translate-x-1/2 flex items-center gap-2 rounded-xl border border-white/20 bg-[#111111]/95 px-3.5 py-2 text-xs text-white"
          >
            <span className="font-mono-tabular whitespace-nowrap">
              {formatClock(resumeOfferSec)}
            </span>
            <button
              type="button"
              onClick={handleResumeAccept}
              className="min-h-[30px] rounded-lg bg-white px-3 font-semibold text-black hover:bg-neutral-200 whitespace-nowrap"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={handleStartOver}
              className="min-h-[30px] rounded-lg border border-white/25 px-3 font-semibold text-white hover:bg-white/10 whitespace-nowrap"
            >
              Restart
            </button>
          </div>
        )}

        {/* Fatal Playback Error Overlay (Pure B&W) */}
        {fatalError && (
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="player-error-overlay"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/92 p-6 text-center"
          >
            <p className="max-w-md text-sm font-medium text-white">{fatalError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={retryingProxy}
                onClick={() => void handleRetryViaProxy()}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-white px-4 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${retryingProxy ? 'animate-spin' : ''}`} />
                <span>{retryingProxy ? 'Retrying...' : 'Retry via proxy'}</span>
              </button>
              {onOpenExternalPicker && (
                <button
                  type="button"
                  onClick={onOpenExternalPicker}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-white/25 bg-[#111111] px-4 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open External Player</span>
                </button>
              )}
              <button
                type="button"
                onClick={onBack}
                className="min-h-[42px] rounded-lg border border-white/20 px-4 text-xs font-semibold text-neutral-300 hover:bg-white/10"
              >
                Back
              </button>
            </div>
          </div>
        )}

        {/* Lock Mode Unlock Control */}
        {locked && controlsVisible && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-6 inset-x-0 z-20 flex justify-center"
          >
            <button
              type="button"
              onClick={() => {
                setLocked(false);
                showControls();
              }}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-white/25 bg-[#1C1C1C]/90 px-5 text-xs font-semibold text-white"
            >
              <Unlock className="h-4 w-4 text-white" />
              <span>Unlock</span>
            </button>
          </div>
        )}

        {/* Minimal Monochrome Controls Overlay matching Screenshot 1 */}
        {!locked && !fatalError && (
          <div
            className={`absolute inset-0 z-20 flex flex-col justify-between transition-opacity duration-200 ${
              controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {/* Top Bar: ← List  |  centered title  |  External · Mute · Fullscreen */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-3 pt-3 pb-6 pt-safe"
            >
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (v && v.currentTime > 0) {
                      saveResumeSeconds(resumeKey, v.currentTime);
                      onProgress?.(v.currentTime, v.duration || 0);
                    }
                    onBack();
                  }}
                  aria-label="Back"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                {(episodes.length > 1 || servers.length > 1) && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveMenu((m) => {
                        const target = episodes.length > 1 ? 'episodes' : 'servers';
                        return m === target ? null : target;
                      })
                    }
                    aria-label="Playlist and servers"
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
                  >
                    <ListVideo className="h-5 w-5" />
                  </button>
                )}
              </div>

              <div className="min-w-0 flex-1 px-2 text-center">
                <p className="truncate text-xs font-medium tracking-wide text-white/95">
                  {title}
                </p>
                {subtitle && (
                  <p className="truncate text-[10px] font-mono-tabular text-white/55">
                    {subtitle}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onOpenExternalPicker && (
                  <button
                    type="button"
                    onClick={onOpenExternalPicker}
                    aria-label="Open in MX Player or external player"
                    title="External player"
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMuted((m) => {
                      const next = !m;
                      if (videoRef.current) videoRef.current.muted = next;
                      return next;
                    });
                  }}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-5 w-5" />
                  ) : (
                    <Volume2 className="h-5 w-5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
                >
                  {isFullscreen ? (
                    <Minimize className="h-5 w-5" />
                  ) : (
                    <Maximize className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>

            {/* Bottom Controls Cluster matching Screenshot 1 */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-gradient-to-t from-black/88 via-black/45 to-transparent px-4 pt-6 pb-3 pb-safe space-y-2.5"
            >
              {/* Right-aligned minimal tool icons: Audio, CC, Aspect, Speed, Settings */}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveMenu((m) => (m === 'audio' ? null : 'audio'))}
                  aria-label="Audio tracks"
                  className={`flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-white/10 ${
                    activeMenu === 'audio' ? 'bg-white/15' : ''
                  }`}
                >
                  <Music className="h-[18px] w-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu((m) => (m === 'subtitles' ? null : 'subtitles'))}
                  aria-label="Subtitles"
                  className={`flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-white/10 ${
                    activeSubId !== 'off' || activeMenu === 'subtitles' ? 'bg-white/15' : ''
                  }`}
                >
                  <Subtitles className="h-[18px] w-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={cycleAspect}
                  aria-label={`Aspect ratio: ${aspect}`}
                  title={`Aspect: ${aspect}`}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-white/10"
                >
                  <Monitor className="h-[18px] w-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu((m) => (m === 'speed' ? null : 'speed'))}
                  aria-label="Playback speed"
                  title={`Speed: ${playbackRate}x`}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-white/10 ${
                    playbackRate !== 1 || activeMenu === 'speed' ? 'bg-white/15' : ''
                  }`}
                >
                  <Gauge className="h-[18px] w-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu((m) => (m === 'settings' ? null : 'settings'))}
                  aria-label="Player settings and servers"
                  className={`flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-white/10 ${
                    activeMenu === 'settings' || activeMenu === 'quality' || activeMenu === 'servers'
                      ? 'bg-white/15'
                      : ''
                  }`}
                >
                  <Settings className="h-[18px] w-[18px]" />
                </button>
              </div>

              {/* Full-width Crisp White Seek Slider */}
              <div className="space-y-1">
                <input
                  type="range"
                  aria-label="Seek progress"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.5}
                  value={duration > 0 ? Math.min(duration, displayedTime) : 0}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    setScrubValue(nextVal);
                    if (videoRef.current) {
                      videoRef.current.currentTime = nextVal;
                      setCurrentTime(nextVal);
                    }
                  }}
                  onMouseUp={() => setScrubValue(null)}
                  onTouchEnd={() => setScrubValue(null)}
                  style={{
                    background: `linear-gradient(to right, #FFFFFF ${progressPct}%, rgba(255,255,255,0.3) ${progressPct}%)`,
                  }}
                  className="bw-slider h-[3px] w-full rounded-full"
                />
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-white/90">
                  <span>{formatClock(displayedTime)}</span>
                  <span>{formatClock(duration)}</span>
                </div>
              </div>

              {/* Centered Translucent Dock Bar: Lock | ↺10 ⏮ ▶ ⏭ ↻10 | Scan */}
              <div className="flex justify-center pt-0.5">
                <div className="inline-flex items-center rounded-xl border border-white/10 bg-[#1C1C1C]/85 px-1 py-1 backdrop-blur-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setLocked(true);
                      setActiveMenu(null);
                    }}
                    aria-label="Lock controls"
                    className="flex h-10 w-11 items-center justify-center rounded-lg text-white hover:bg-white/10"
                  >
                    <Lock className="h-[18px] w-[18px]" />
                  </button>

                  <span className="mx-0.5 h-6 w-px bg-white/15" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={() => seekBy(-prefs.seekSec)}
                    aria-label={`Rewind ${prefs.seekSec} seconds`}
                    className="relative flex h-10 w-11 items-center justify-center rounded-lg text-white hover:bg-white/10"
                  >
                    <RotateCcw className="h-[19px] w-[19px]" />
                    <span className="absolute text-[7px] font-mono-tabular font-bold leading-none pt-0.5">
                      {prefs.seekSec}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!onPrevEpisode}
                    onClick={() => onPrevEpisode?.()}
                    aria-label="Previous episode"
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10 disabled:opacity-35"
                  >
                    <SkipBack className="h-[18px] w-[18px]" />
                  </button>

                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={playing ? 'Pause' : 'Play'}
                    className="flex h-10 w-12 items-center justify-center rounded-lg text-white hover:bg-white/10"
                  >
                    {playing ? (
                      <Pause className="h-6 w-6 fill-white text-white" />
                    ) : (
                      <Play className="h-6 w-6 fill-white text-white ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!onNextEpisode}
                    onClick={() => onNextEpisode?.()}
                    aria-label="Next episode"
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10 disabled:opacity-35"
                  >
                    <SkipForward className="h-[18px] w-[18px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => seekBy(prefs.seekSec)}
                    aria-label={`Forward ${prefs.seekSec} seconds`}
                    className="relative flex h-10 w-11 items-center justify-center rounded-lg text-white hover:bg-white/10"
                  >
                    <RotateCw className="h-[19px] w-[19px]" />
                    <span className="absolute text-[7px] font-mono-tabular font-bold leading-none pt-0.5">
                      {prefs.seekSec}
                    </span>
                  </button>

                  <span className="mx-0.5 h-6 w-px bg-white/15" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={cycleAspect}
                    aria-label={`Switch fit mode (${aspect})`}
                    title={`Fit: ${aspect}`}
                    className="flex h-10 w-11 items-center justify-center rounded-lg text-white hover:bg-white/10"
                  >
                    <Scan className="h-[18px] w-[18px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Popover Selector Sheets inside Player (Strict Monochrome) */}
        {activeMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-4 bottom-32 z-30 w-64 max-h-60 overflow-y-auto rounded-xl border border-white/15 bg-[#0A0A0A]/96 p-2 text-xs text-white space-y-1"
          >
            {activeMenu === 'speed' &&
              SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => {
                    setPlaybackRate(spd);
                    if (videoRef.current) videoRef.current.playbackRate = spd;
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                >
                  <span className="font-mono-tabular">{spd}x</span>
                  {playbackRate === spd && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
              ))}

            {activeMenu === 'settings' && (
              <>
                {qualities.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveMenu('quality')}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                  >
                    <span>Quality</span>
                    <span className="font-mono-tabular text-neutral-400">
                      {selectedQuality < 0
                        ? 'Auto'
                        : qualities.find((q) => q.index === selectedQuality)?.label || 'Auto'}
                    </span>
                  </button>
                )}
                {servers.length > 0 && onSelectServer && (
                  <button
                    type="button"
                    onClick={() => setActiveMenu('servers')}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                  >
                    <span>Servers</span>
                    <span className="font-mono-tabular text-neutral-400">
                      {activeServerIndex + 1} / {servers.length}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    cycleAspect();
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                >
                  <span>Aspect Ratio</span>
                  <span className="uppercase text-neutral-400">{aspect}</span>
                </button>
                {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      void togglePiP();
                      setActiveMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                  >
                    <span>Picture-in-Picture</span>
                    <PictureInPicture2 className="h-3.5 w-3.5 text-neutral-400" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void handleRetryViaProxy();
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                >
                  <span>{useProxyMode ? 'Proxy Mode Active' : 'Retry via Proxy'}</span>
                  <RefreshCw className="h-3.5 w-3.5 text-neutral-400" />
                </button>
              </>
            )}

            {activeMenu === 'quality' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (hlsRef.current) hlsRef.current.currentLevel = -1;
                    setSelectedQuality(-1);
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                >
                  <span>Auto</span>
                  {selectedQuality === -1 && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
                {qualities.map((q) => (
                  <button
                    key={q.index}
                    type="button"
                    onClick={() => {
                      if (hlsRef.current) hlsRef.current.currentLevel = q.index;
                      setSelectedQuality(q.index);
                      setActiveMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                  >
                    <span>{q.label}</span>
                    {selectedQuality === q.index && <Check className="h-3.5 w-3.5 text-white" />}
                  </button>
                ))}
              </>
            )}

            {activeMenu === 'audio' &&
              (audioTracks.length === 0 ? (
                <p className="px-3 py-2 text-neutral-400">Default audio track only</p>
              ) : (
                audioTracks.map((tr) => (
                  <button
                    key={`${tr.kind}-${tr.index}`}
                    type="button"
                    onClick={() => {
                      if (tr.kind === 'hls' && hlsRef.current) {
                        hlsRef.current.audioTrack = tr.index;
                      } else if (tr.kind === 'native' && videoRef.current) {
                        const nativeList = (
                          videoRef.current as HTMLVideoElement & {
                            audioTracks?: ArrayLike<{ enabled: boolean }>;
                          }
                        ).audioTracks;
                        if (nativeList) {
                          for (let i = 0; i < nativeList.length; i++) {
                            nativeList[i].enabled = i === tr.index;
                          }
                        }
                      }
                      setSelectedAudioIndex(tr.index);
                      setActiveMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                  >
                    <span className="truncate">
                      {tr.label} ({tr.lang})
                    </span>
                    {selectedAudioIndex === tr.index && (
                      <Check className="h-3.5 w-3.5 text-white" />
                    )}
                  </button>
                ))
              ))}

            {activeMenu === 'subtitles' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubId('off');
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                >
                  <span>Off</span>
                  {activeSubId === 'off' && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
                {allSubOptions.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setActiveSubId(sub.id);
                      setActiveMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                  >
                    <span className="truncate">{sub.label}</span>
                    {activeSubId === sub.id && <Check className="h-3.5 w-3.5 text-white" />}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center gap-2 rounded-lg border border-dashed border-white/30 px-3 py-2 text-white hover:bg-white/10"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Load .srt / .vtt file</span>
                </button>
              </>
            )}

            {activeMenu === 'servers' &&
              onSelectServer &&
              servers.map((srv, idx) => (
                <button
                  key={`${srv.url}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectServer(idx);
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                >
                  <span className="truncate">
                    {srv.name || srv.source || `Server ${idx + 1}`}{' '}
                    {srv.quality ? `(${srv.quality})` : ''}
                  </span>
                  {idx === activeServerIndex && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
              ))}

            {activeMenu === 'episodes' &&
              onSelectEpisode &&
              episodes.map((ep) => (
                <button
                  key={ep.url}
                  type="button"
                  onClick={() => {
                    onSelectEpisode(ep);
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10"
                >
                  <span className="truncate">{ep.title}</span>
                  {ep.url === currentEpisodeUrl && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Hidden File Input for local .srt / .vtt subtitles */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".srt,.vtt,text/vtt,application/x-subrip"
        className="hidden"
        onChange={(e) => void handleSubtitleFileUpload(e)}
      />
    </div>
  );
};
