import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  AudioLines,
  Check,
  ExternalLink,
  Gauge,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Server,
  SlidersHorizontal,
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
import type { StreamLink, SubtitleTrack } from '@/lib/types';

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
    null | 'speed' | 'quality' | 'audio' | 'subtitles' | 'servers'
  >(null);

  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<number>(-1);
  const [audioTracks, setAudioTracks] = useState<AudioOption[]>([]);
  const [selectedAudioIndex, setSelectedAudioIndex] = useState<number>(0);
  const [hlsSubTracks, setHlsSubTracks] = useState<SubOption[]>([]);
  const [uploadedSubs, setUploadedSubs] = useState<SubOption[]>([]);
  const [activeSubId, setActiveSubId] = useState<string>('off');

  const blobUrlsRef = useRef<string[]>([]);
  const uploadedSubsRef = useRef<SubOption[]>([]);
  uploadedSubsRef.current = uploadedSubs;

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

  return (
    <div
      ref={stageRef}
      data-testid="spidy-player-stage"
      className={`relative w-full overflow-hidden rounded-2xl border border-white/10 bg-black select-none shadow-2xl ${
        isFullscreen ? 'h-screen rounded-none border-0' : 'aspect-video'
      }`}
    >
      {/* Dynamic subtitle size styling for <track> cues */}
      <style>{`[data-testid="spidy-player-stage"] video::cue { font-size: ${prefs.subSize}px; line-height: 1.35; background: rgba(0,0,0,0.68); color: #ffffff; }`}</style>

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

        {/* MX-Style Slim Edge Brightness / Volume Indicator */}
        {gestureBar && (
          <div
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-2 rounded-2xl bg-black/75 px-2 py-3 backdrop-blur-md border border-white/10 ${
              gestureBar.kind === 'brightness' ? 'left-4' : 'right-4'
            }`}
          >
            {gestureBar.kind === 'brightness' ? (
              <Sun className="h-4 w-4 text-amber-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#60A5FA]" />
            )}
            <div className="h-24 w-1.5 overflow-hidden rounded-full bg-white/20 flex flex-col justify-end">
              <div
                className={`w-full rounded-full transition-all duration-75 ${
                  gestureBar.kind === 'brightness' ? 'bg-amber-300' : 'bg-[#3B82F6]'
                }`}
                style={{ height: `${Math.max(4, Math.min(100, gestureBar.pct))}%` }}
              />
            </div>
            <span className="text-[10px] font-mono-tabular font-semibold text-white">
              {Math.max(0, Math.min(100, gestureBar.pct))}%
            </span>
          </div>
        )}

        {/* 2x Long-Press Speed Badge */}
        {holdingBadge && (
          <div
            data-testid="player-hold-speed-badge"
            className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 rounded-full border border-[#60A5FA]/50 bg-black/85 px-4 py-1.5 text-xs font-mono-tabular font-bold text-[#60A5FA] backdrop-blur-md"
          >
            {prefs.holdSpeed}x Speed
          </div>
        )}

        {/* Gesture / Volume / Brightness / Seek Badge */}
        {hudNotice && !holdingBadge && !gestureBar && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/20 bg-black/80 px-4 py-2 text-sm font-mono-tabular font-bold text-white">
            {hudNotice}
          </div>
        )}

        {/* Buffering Spinner */}
        {buffering && !fatalError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-full bg-black/65 p-3 backdrop-blur-sm">
              <Loader2 className="h-7 w-7 animate-spin text-[#60A5FA]" />
            </div>
          </div>
        )}

        {/* Resume Prompt */}
        {resumeOfferSec !== null && !fatalError && (
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="player-resume-prompt"
            className="absolute top-14 left-1/2 z-30 -translate-x-1/2 flex items-center gap-2 rounded-2xl border border-[#22C55E]/50 bg-black/90 px-3.5 py-2 text-xs text-white shadow-xl backdrop-blur-md"
          >
            <span className="font-medium whitespace-nowrap">
              Resume {formatClock(resumeOfferSec)}
            </span>
            <button
              type="button"
              onClick={handleResumeAccept}
              className="min-h-[32px] rounded-xl bg-[#16A34A] px-3 font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={handleStartOver}
              className="min-h-[32px] rounded-xl border border-white/20 px-3 font-semibold text-neutral-200 hover:bg-white/10 whitespace-nowrap"
            >
              Start over
            </button>
          </div>
        )}

        {/* Fatal Playback Error Overlay + Retry via Proxy */}
        {fatalError && (
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="player-error-overlay"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/88 p-6 text-center backdrop-blur-sm"
          >
            <p className="max-w-md text-sm font-semibold text-red-300">{fatalError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={retryingProxy}
                onClick={() => void handleRetryViaProxy()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${retryingProxy ? 'animate-spin' : ''}`} />
                <span>{retryingProxy ? 'Retrying...' : 'Retry via proxy'}</span>
              </button>
              {onOpenExternalPicker && (
                <button
                  type="button"
                  onClick={onOpenExternalPicker}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open External Player</span>
                </button>
              )}
              <button
                type="button"
                onClick={onBack}
                className="min-h-[44px] rounded-xl border border-white/20 px-4 text-xs font-semibold text-neutral-200 hover:bg-white/10"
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
            className="absolute bottom-5 inset-x-0 z-20 flex justify-center"
          >
            <button
              type="button"
              onClick={() => {
                setLocked(false);
                showControls();
              }}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-full border border-[#22C55E]/50 bg-black/85 px-5 text-xs font-semibold text-white"
            >
              <Unlock className="h-4 w-4 text-[#22C55E]" />
              <span>Unlock Controls</span>
            </button>
          </div>
        )}

        {/* Controls Overlay */}
        {!locked && (
          <div
            className={`absolute inset-0 z-20 flex flex-col justify-between transition-opacity duration-200 ${
              controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {/* Top Bar */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/40 to-transparent px-2.5 sm:px-4 pt-2 pb-2 sm:pt-3 sm:pb-6"
            >
              <div className="flex items-center gap-2 min-w-0">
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
                  className="min-h-[32px] min-w-[32px] sm:min-h-[40px] sm:min-w-[40px] inline-flex items-center justify-center rounded-xl bg-black/60 border border-white/15 text-white hover:border-[#60A5FA] shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <p className="truncate text-xs sm:text-sm font-semibold text-white">{title}</p>
                  <p className="truncate text-[10px] sm:text-[11px] font-mono-tabular text-[#60A5FA]">
                    {subtitle || (useProxyMode ? 'Via Proxy' : 'HW / Direct')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                {servers.length > 0 && onSelectServer && (
                  <button
                    type="button"
                    onClick={() => setActiveMenu((m) => (m === 'servers' ? null : 'servers'))}
                    aria-label="Servers"
                    className="min-h-[32px] sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-black/60 border border-white/15 px-2 sm:px-2.5 text-xs font-semibold text-white hover:border-[#60A5FA]"
                  >
                    <Server className="h-3.5 w-3.5 text-[#60A5FA]" />
                    <span className="hidden sm:inline">Servers ({servers.length})</span>
                  </button>
                )}

                {onOpenExternalPicker && (
                  <button
                    type="button"
                    onClick={onOpenExternalPicker}
                    aria-label="Open in MX Player or external app"
                    title="Open in MX Player / External"
                    className="min-h-[32px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#2563EB]/90 border border-[#60A5FA]/40 px-2 sm:px-2.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">MX</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setLocked(true);
                    setActiveMenu(null);
                  }}
                  aria-label="Lock"
                  title="Lock Screen"
                  className="min-h-[32px] min-w-[32px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-xl bg-black/60 border border-white/15 text-white hover:border-[#60A5FA]"
                >
                  <Lock className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Center Play/Pause Button */}
            {!fatalError && !buffering && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex items-center justify-center"
              >
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={playing ? 'Pause' : 'Play'}
                  className="flex h-12 w-12 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-white/90 text-black hover:bg-white shadow-xl transition-transform active:scale-95"
                >
                  {playing ? (
                    <Pause className="h-5 w-5 sm:h-7 sm:w-7 fill-current" />
                  ) : (
                    <Play className="h-5 w-5 sm:h-7 sm:w-7 fill-current ml-0.5" />
                  )}
                </button>
              </div>
            )}

            {/* Bottom Progress & Toolbar */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-gradient-to-t from-black/92 via-black/65 to-transparent px-2.5 sm:px-4 pt-2 pb-1.5 sm:pt-6 sm:pb-3 space-y-1 sm:space-y-2"
            >
              {/* Scrub Progress Bar */}
              <div className="flex items-center gap-2 text-[11px] sm:text-xs font-mono-tabular text-neutral-200">
                <span className="w-10 sm:w-11 text-right shrink-0">{formatClock(displayedTime)}</span>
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
                  className="h-1.5 flex-1 cursor-pointer accent-[#3B82F6]"
                />
                <span className="w-10 sm:w-11 shrink-0">{formatClock(duration)}</span>
              </div>

              {/* Action Buttons Row */}
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-white overflow-x-auto no-scrollbar">
                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={playing ? 'Pause video' : 'Play video'}
                    className="min-h-[30px] min-w-[30px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-white/10"
                  >
                    {playing ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                  </button>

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
                    className="min-h-[30px] min-w-[30px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-white/10"
                  >
                    {muted || volume === 0 ? (
                      <VolumeX className="h-4 w-4 text-red-400" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  {/* Speed */}
                  <button
                    type="button"
                    onClick={() => setActiveMenu((m) => (m === 'speed' ? null : 'speed'))}
                    aria-label="Playback speed"
                    className="min-h-[30px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg px-1.5 sm:px-2 font-mono-tabular font-semibold hover:bg-white/10 whitespace-nowrap"
                  >
                    <Gauge className="h-3.5 w-3.5 text-[#22C55E]" />
                    <span>{playbackRate}x</span>
                  </button>

                  {/* Quality */}
                  {qualities.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveMenu((m) => (m === 'quality' ? null : 'quality'))}
                      aria-label="Video quality"
                      className="min-h-[30px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg px-1.5 sm:px-2 font-semibold hover:bg-white/10 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#22C55E]" />
                      <span>
                        {selectedQuality < 0
                          ? 'Auto'
                          : qualities.find((q) => q.index === selectedQuality)?.label || 'Quality'}
                      </span>
                    </button>
                  )}

                  {/* Audio Tracks */}
                  {audioTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveMenu((m) => (m === 'audio' ? null : 'audio'))}
                      aria-label="Audio tracks"
                      className="min-h-[30px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg px-1.5 sm:px-2 font-semibold hover:bg-white/10 whitespace-nowrap"
                    >
                      <AudioLines className="h-3.5 w-3.5 text-[#22C55E]" />
                      <span className="hidden sm:inline">Audio</span>
                    </button>
                  )}

                  {/* Subtitles */}
                  <button
                    type="button"
                    onClick={() => setActiveMenu((m) => (m === 'subtitles' ? null : 'subtitles'))}
                    aria-label="Subtitles"
                    className="min-h-[30px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg px-1.5 sm:px-2 font-semibold hover:bg-white/10 whitespace-nowrap"
                  >
                    <Subtitles
                      className={`h-3.5 w-3.5 ${
                        activeSubId !== 'off' ? 'text-[#22C55E]' : 'text-neutral-300'
                      }`}
                    />
                    <span className="hidden sm:inline">Subs</span>
                  </button>

                  {/* Aspect */}
                  <button
                    type="button"
                    onClick={() => {
                      setAspect((prev) => {
                        const idx = (ASPECT_CYCLE.indexOf(prev) + 1) % ASPECT_CYCLE.length;
                        const next = ASPECT_CYCLE[idx];
                        flashNotice(`Aspect: ${next}`);
                        return next;
                      });
                    }}
                    aria-label="Aspect ratio"
                    className="min-h-[30px] sm:min-h-[36px] rounded-lg px-1.5 sm:px-2 font-semibold uppercase hover:bg-white/10 whitespace-nowrap"
                  >
                    {aspect}
                  </button>

                  {/* PiP */}
                  {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                    <button
                      type="button"
                      onClick={() => void togglePiP()}
                      aria-label="Picture in Picture"
                      className="min-h-[30px] min-w-[30px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-white/10"
                    >
                      <PictureInPicture2 className="h-4 w-4" />
                    </button>
                  )}

                  {/* Fullscreen */}
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    className="min-h-[30px] min-w-[30px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-white/10"
                  >
                    {isFullscreen ? (
                      <Minimize className="h-4 w-4" />
                    ) : (
                      <Maximize className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Popover Selector Sheets inside Player */}
        {activeMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 bottom-14 sm:bottom-20 z-30 w-64 max-h-40 sm:max-h-64 overflow-y-auto rounded-2xl border border-white/15 bg-[#121816]/95 p-2 text-xs text-white shadow-2xl backdrop-blur-md space-y-1"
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
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 hover:bg-white/10"
                >
                  <span className="font-mono-tabular">{spd}x</span>
                  {playbackRate === spd && <Check className="h-3.5 w-3.5 text-[#22C55E]" />}
                </button>
              ))}

            {activeMenu === 'quality' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (hlsRef.current) hlsRef.current.currentLevel = -1;
                    setSelectedQuality(-1);
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 hover:bg-white/10"
                >
                  <span>Auto</span>
                  {selectedQuality === -1 && <Check className="h-3.5 w-3.5 text-[#22C55E]" />}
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
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 hover:bg-white/10"
                  >
                    <span>{q.label}</span>
                    {selectedQuality === q.index && (
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                    )}
                  </button>
                ))}
              </>
            )}

            {activeMenu === 'audio' &&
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
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 hover:bg-white/10"
                >
                  <span className="truncate">
                    {tr.label} ({tr.lang})
                  </span>
                  {selectedAudioIndex === tr.index && (
                    <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                  )}
                </button>
              ))}

            {activeMenu === 'subtitles' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubId('off');
                    setActiveMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 hover:bg-white/10"
                >
                  <span>Off</span>
                  {activeSubId === 'off' && <Check className="h-3.5 w-3.5 text-[#22C55E]" />}
                </button>
                {allSubOptions.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setActiveSubId(sub.id);
                      setActiveMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 hover:bg-white/10"
                  >
                    <span className="truncate">{sub.label}</span>
                    {activeSubId === sub.id && (
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center gap-2 rounded-xl border border-dashed border-[#22C55E]/40 px-3 py-2 text-[#22C55E] hover:bg-[#16A34A]/15"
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
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 hover:bg-white/10"
                >
                  <span className="truncate">
                    {srv.name || srv.source || `Server ${idx + 1}`}{' '}
                    {srv.quality ? `(${srv.quality})` : ''}
                  </span>
                  {idx === activeServerIndex && (
                    <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                  )}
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
