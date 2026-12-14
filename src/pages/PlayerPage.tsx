import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Activity,
  ArrowLeft,
  AudioLines,
  Check,
  Expand,
  Gauge,
  ListVideo,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Server,
  SkipForward,
  Subtitles,
  Sun,
  Timer,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getHistoryEntry, saveHistoryEntry } from '@/lib/db';
import {
  clampBrightness,
  clampSeek,
  computeNextEpisodeIndex,
  formatClock,
  formatServerInfo,
  pickPreferredLinkIndex,
  PLAYBACK_SPEEDS,
  SLEEP_TIMER_MINUTES,
  type AppSettings,
  type AspectMode,
} from '@/lib/playerPreferences';
import { getProxyBase, isDirectMode, px } from '@/lib/proxy';
import type { MediaItem, Provider, StreamLink } from '@/lib/types';
import { ErrorBanner } from '@/components/PosterCard';

interface SubtitleOption {
  id: string;
  label: string;
  kind: 'hls' | 'vtt';
  hlsIndex?: number;
  url?: string;
}

interface AudioTrackOption {
  id: string;
  label: string;
  lang: string;
  kind: 'hls' | 'native';
  index: number;
  codec?: string;
  channels?: string;
}

const ASPECT_ORDER: AspectMode[] = ['contain', 'cover', 'fill', '16:9', '4:3'];

export const PlayerPage: React.FC<{
  provider: Provider | null;
  directStreamUrl?: string;
  episodeUrl: string;
  mediaUrl: string;
  title: string;
  poster?: string;
  episodes?: MediaItem[];
  initialServerIndex?: number;
  appSettings: AppSettings;
  onBack: () => void;
  onOpenSettings: () => void;
  onSwitchEpisode?: (episode: MediaItem) => void;
}> = ({
  provider,
  directStreamUrl,
  episodeUrl,
  mediaUrl,
  title,
  poster,
  episodes = [],
  initialServerIndex,
  appSettings,
  onBack,
  onOpenSettings,
  onSwitchEpisode,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const pendingResumeRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' } | null>(null);

  // Web Audio boost & delay pipeline (only wired when same-origin/proxy to avoid CORS muting)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const delayNodeRef = useRef<DelayNode | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);

  // Pointer drag gesture tracking
  const dragRef = useRef<{
    startX: number;
    startY: number;
    mode: 'pending' | 'horizontal' | 'brightness' | 'volume';
    baseTime: number;
    baseBrightness: number;
    baseVolume: number;
    scrubSec: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<StreamLink[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedAheadSec, setBufferedAheadSec] = useState(0);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(appSettings.defaultPlaybackSpeed);
  const [aspectMode, setAspectMode] = useState<AspectMode>(appSettings.defaultAspectMode);
  const [brightness, setBrightness] = useState(1);
  const [audioBoostPercent, setAudioBoostPercent] = useState(appSettings.audioBoostPercent);
  const [audioDelayMs, setAudioDelayMs] = useState(appSettings.audioDelayMs);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [showStats, setShowStats] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [resumedFromSec, setResumedFromSec] = useState<number | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [usingProxyFallback, setUsingProxyFallback] = useState(false);

  const [gestureBadge, setGestureBadge] = useState<{
    label: string;
    side: 'left' | 'right' | 'center';
  } | null>(null);
  const [activePanel, setActivePanel] = useState<
    null | 'servers' | 'audio' | 'speed' | 'subtitles' | 'brightness' | 'sleep' | 'episodes'
  >(null);

  const [hlsSubtitles, setHlsSubtitles] = useState<SubtitleOption[]>([]);
  const [activeSubtitleId, setActiveSubtitleId] = useState<string>(
    appSettings.defaultSubtitlesEnabled ? 'auto' : 'off'
  );
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [activeAudioTrackId, setActiveAudioTrackId] = useState<string>('default');

  const activeLink = links[selectedIndex] || null;
  const proxyConfigured = !isDirectMode(getProxyBase());
  const effectiveStreamUrl = activeLink
    ? usingProxyFallback && proxyConfigured && !activeLink.url.startsWith(getProxyBase())
      ? px(activeLink.url)
      : activeLink.url
    : '';

  const isSameOriginAudioCapable = useMemo(() => {
    if (!effectiveStreamUrl || typeof window === 'undefined') return false;
    if (effectiveStreamUrl.startsWith('/')) return true;
    try {
      return new URL(effectiveStreamUrl, window.location.origin).origin === window.location.origin;
    } catch {
      return false;
    }
  }, [effectiveStreamUrl]);

  const formattedServers = useMemo(
    () => links.map((lnk, idx) => formatServerInfo(lnk, idx)),
    [links]
  );
  const activeServerInfo = formattedServers[selectedIndex] || null;

  const nextEpisodeIdx = useMemo(
    () => computeNextEpisodeIndex(episodes, episodeUrl),
    [episodes, episodeUrl]
  );
  const nextEpisode = nextEpisodeIdx >= 0 ? episodes[nextEpisodeIdx] : null;

  const vttSubtitleOptions: SubtitleOption[] = useMemo(() => {
    const subs = activeLink?.subtitles || [];
    return subs.map((s, idx) => ({
      id: `vtt:${idx}`,
      label: s.label || s.lang || `Subtitle ${idx + 1}`,
      kind: 'vtt',
      url: s.url,
    }));
  }, [activeLink]);

  const allSubtitleOptions = useMemo(
    () => [...hlsSubtitles, ...vttSubtitleOptions],
    [hlsSubtitles, vttSubtitleOptions]
  );

  const sourceLabel = provider?.name || 'Network Stream';
  const providerHistoryId = provider?.internalName || 'network-stream';

  const resetHudTimer = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !activePanel) {
        setHudVisible(false);
      }
    }, 3500);
  }, [activePanel]);

  useEffect(() => {
    resetHudTimer();
    return () => {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [resetHudTimer]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          videoRef.current?.pause();
          setGestureBadge({ label: 'Sleep Timer Paused', side: 'center' });
          window.setTimeout(() => setGestureBadge(null), 1600);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec > 0]);

  const persistProgress = useCallback(
    (pos: number, dur: number) => {
      if (!appSettings.rememberPosition || !Number.isFinite(pos) || pos <= 0) return;
      void saveHistoryEntry({
        url: episodeUrl,
        mediaUrl,
        title,
        poster,
        providerInternalName: providerHistoryId,
        positionSec: Math.round(pos),
        durationSec: Math.round(dur || 0),
        updatedAt: Date.now(),
      });
    },
    [appSettings.rememberPosition, episodeUrl, mediaUrl, title, poster, providerHistoryId]
  );

  const fetchLinks = useCallback(async () => {
    setLoading(true);
    setError(null);
    setPlaybackError(null);

    if (directStreamUrl) {
      const isHls = /\.m3u8(\?|$)/i.test(directStreamUrl);
      const directLink: StreamLink = {
        name: title || 'Direct Stream',
        url: directStreamUrl,
        quality: 'Direct',
        isHls,
        source: 'Network URL',
      };
      setLinks([directLink]);
      setSelectedIndex(0);
      setUsingProxyFallback(false);
      if (appSettings.rememberPosition) {
        const saved = await getHistoryEntry(episodeUrl).catch(() => undefined);
        if (saved && saved.positionSec > 5 && (!saved.durationSec || saved.positionSec < saved.durationSec - 10)) {
          pendingResumeRef.current = saved.positionSec;
          setResumedFromSec(saved.positionSec);
        } else {
          pendingResumeRef.current = null;
          setResumedFromSec(null);
        }
      }
      setLoading(false);
      return;
    }

    if (!provider) {
      setError('No active extension plugin or stream URL was provided.');
      setLoading(false);
      return;
    }

    try {
      const [fetchedLinks, savedHistory] = await Promise.all([
        provider.links(episodeUrl),
        appSettings.rememberPosition ? getHistoryEntry(episodeUrl) : Promise.resolve(undefined),
      ]);
      setLinks(fetchedLinks);
      const chosenIdx =
        typeof initialServerIndex === 'number' &&
        initialServerIndex >= 0 &&
        initialServerIndex < fetchedLinks.length
          ? initialServerIndex
          : pickPreferredLinkIndex(fetchedLinks, appSettings.preferredQuality);
      setSelectedIndex(chosenIdx);
      setUsingProxyFallback(false);

      if (
        appSettings.rememberPosition &&
        savedHistory &&
        savedHistory.positionSec > 5 &&
        (!savedHistory.durationSec || savedHistory.positionSec < savedHistory.durationSec - 10)
      ) {
        pendingResumeRef.current = savedHistory.positionSec;
        setResumedFromSec(savedHistory.positionSec);
      } else {
        pendingResumeRef.current = null;
        setResumedFromSec(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [
    directStreamUrl,
    provider,
    title,
    episodeUrl,
    initialServerIndex,
    appSettings.preferredQuality,
    appSettings.rememberPosition,
  ]);

  useEffect(() => {
    void fetchLinks();
  }, [fetchLinks]);

  // Wire GainNode & DelayNode safely ONLY on same-origin / proxy URLs so cross-origin audio never mutes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isSameOriginAudioCapable) return;
    if (audioBoostPercent === 100 && audioDelayMs === 0 && !audioCtxRef.current) return;

    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const src = ctx.createMediaElementSource(video);
        const delay = ctx.createDelay(1.0);
        const gain = ctx.createGain();
        src.connect(delay);
        delay.connect(gain);
        gain.connect(ctx.destination);
        audioCtxRef.current = ctx;
        mediaSourceRef.current = src;
        delayNodeRef.current = delay;
        gainNodeRef.current = gain;
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = Math.max(0.5, Math.min(2.0, audioBoostPercent / 100));
      }
      if (delayNodeRef.current) {
        delayNodeRef.current.delayTime.value = Math.max(0, audioDelayMs / 1000);
      }
    } catch {
      // Non-fatal fallback to native audio
    }
  }, [audioBoostPercent, audioDelayMs, isSameOriginAudioCapable]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        mediaSourceRef.current = null;
        delayNodeRef.current = null;
        gainNodeRef.current = null;
      }
    };
  }, []);

  // Attach hls.js or native video
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeLink || !effectiveStreamUrl) return;

    hlsRef.current?.destroy();
    hlsRef.current = null;
    setPlaybackError(null);
    setHlsSubtitles([]);
    setAudioTracks([]);
    setActiveAudioTrackId('default');
    setVideoDims({ w: 0, h: 0 });
    setBuffering(true);

    const isHlsStream =
      Boolean(activeLink.isHls) || activeLink.url.toLowerCase().includes('.m3u8');
    const canTryProxyFallback =
      !usingProxyFallback && proxyConfigured && !activeLink.url.startsWith(getProxyBase());

    const syncHlsAudioTracks = (hls: Hls) => {
      const tracks = hls.audioTracks || [];
      if (tracks.length === 0) {
        setAudioTracks([]);
        return;
      }
      const mapped: AudioTrackOption[] = tracks.map((t, idx) => ({
        id: `hls-audio:${idx}`,
        label: t.name || t.lang || `Audio Track ${idx + 1}`,
        lang: (t.lang || 'und').toUpperCase(),
        kind: 'hls',
        index: idx,
        codec: t.audioCodec || undefined,
        channels: t.attrs?.CHANNELS ? `${t.attrs.CHANNELS}ch` : undefined,
      }));
      setAudioTracks(mapped);
      if (hls.audioTrack >= 0) {
        setActiveAudioTrackId(`hls-audio:${hls.audioTrack}`);
      }
    };

    const syncNativeAudioTracks = () => {
      const nativeTracks = (
        video as HTMLVideoElement & {
          audioTracks?: ArrayLike<{ id?: string; label?: string; language?: string; enabled: boolean }>;
        }
      ).audioTracks;
      if (!nativeTracks || nativeTracks.length <= 1) return;
      const mapped: AudioTrackOption[] = [];
      let enabledId = 'native-audio:0';
      for (let i = 0; i < nativeTracks.length; i++) {
        const t = nativeTracks[i];
        const id = `native-audio:${i}`;
        if (t.enabled) enabledId = id;
        mapped.push({
          id,
          label: t.label || t.language || `Track ${i + 1}`,
          lang: (t.language || 'und').toUpperCase(),
          kind: 'native',
          index: i,
        });
      }
      setAudioTracks(mapped);
      setActiveAudioTrackId(enabledId);
    };

    if (isHlsStream) {
      if (Hls.isSupported()) {
        const forbiddenHeaders = new Set(['user-agent', 'referer', 'origin', 'host', 'cookie']);
        const proxyPrefix = getProxyBase();
        const hls = new Hls({
          enableWorker: true,
          xhrSetup: (xhr, reqUrl) => {
            if (usingProxyFallback && proxyConfigured && !reqUrl.startsWith(proxyPrefix)) {
              xhr.open('GET', px(reqUrl), true);
            }
            if (activeLink.headers) {
              for (const [k, v] of Object.entries(activeLink.headers)) {
                if (!forbiddenHeaders.has(k.toLowerCase())) {
                  try {
                    xhr.setRequestHeader(k, v);
                  } catch {
                    // Ignore restricted header
                  }
                }
              }
            }
          },
        });
        hls.loadSource(effectiveStreamUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          video.volume = volume;
          video.muted = muted;
          video.playbackRate = playbackRate;
          if (hls.subtitleTracks && hls.subtitleTracks.length > 0) {
            const mapped: SubtitleOption[] = hls.subtitleTracks.map((t, idx) => ({
              id: `hls:${idx}`,
              label: t.name || t.lang || `Track ${idx + 1}`,
              kind: 'hls',
              hlsIndex: idx,
            }));
            setHlsSubtitles(mapped);
            if (!appSettings.defaultSubtitlesEnabled) {
              hls.subtitleTrack = -1;
            }
          }
          syncHlsAudioTracks(hls);
          void video.play().catch(() => {});
        });
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => syncHlsAudioTracks(hls));
        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_, data) => {
          setActiveAudioTrackId(`hls-audio:${data.id}`);
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            if (canTryProxyFallback) {
              setUsingProxyFallback(true);
            } else {
              setBuffering(false);
              setPlaybackError(`HLS playback error: ${data.details || data.type}`);
            }
          }
        });
        hlsRef.current = hls;
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = effectiveStreamUrl;
        video.volume = volume;
        video.muted = muted;
        video.playbackRate = playbackRate;
        video.addEventListener('loadedmetadata', syncNativeAudioTracks, { once: true });
        void video.play().catch(() => {});
      } else {
        setBuffering(false);
        setPlaybackError('HLS is not supported in this browser.');
      }
    } else {
      video.src = effectiveStreamUrl;
      video.volume = volume;
      video.muted = muted;
      video.playbackRate = playbackRate;
      video.addEventListener('loadedmetadata', syncNativeAudioTracks, { once: true });
      void video.play().catch(() => {});
    }

    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveStreamUrl, selectedIndex, usingProxyFallback]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    const hls = hlsRef.current;
    const v = videoRef.current;
    if (activeSubtitleId === 'off') {
      if (hls) hls.subtitleTrack = -1;
      if (v) {
        Array.from(v.textTracks).forEach((t) => {
          t.mode = 'disabled';
        });
      }
      return;
    }
    if (activeSubtitleId.startsWith('hls:') && hls) {
      const idx = Number(activeSubtitleId.split(':')[1]);
      if (Number.isFinite(idx)) hls.subtitleTrack = idx;
    } else if (activeSubtitleId.startsWith('vtt:') && v) {
      const targetIdx = Number(activeSubtitleId.split(':')[1]);
      Array.from(v.textTracks).forEach((t, idx) => {
        t.mode = idx === targetIdx ? 'showing' : 'disabled';
      });
    } else if (activeSubtitleId === 'auto' && v && v.textTracks.length > 0) {
      Array.from(v.textTracks).forEach((t, idx) => {
        t.mode = idx === 0 && appSettings.defaultSubtitlesEnabled ? 'showing' : 'disabled';
      });
    }
  }, [activeSubtitleId, appSettings.defaultSubtitlesEnabled, allSubtitleOptions]);

  // Periodic history save + buffer telemetry
  useEffect(() => {
    const id = window.setInterval(() => {
      const v = videoRef.current;
      if (!v) return;
      if (v.buffered && v.buffered.length > 0) {
        const end = v.buffered.end(v.buffered.length - 1);
        setBufferedAheadSec(Math.max(0, Math.round(end - v.currentTime)));
      }
      if (!v.paused && v.currentTime > 0) {
        persistProgress(v.currentTime, v.duration);
      }
    }, 3000);
    return () => {
      window.clearInterval(id);
      const v = videoRef.current;
      if (v && v.currentTime > 0) {
        persistProgress(v.currentTime, v.duration);
      }
    };
  }, [persistProgress]);

  const togglePlayPause = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    resetHudTimer();
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
      persistProgress(v.currentTime, v.duration);
    }
  }, [persistProgress, resetHudTimer]);

  const seekBy = useCallback(
    (delta: number, showFeedback = true) => {
      const v = videoRef.current;
      if (!v) return;
      const next = clampSeek(v.currentTime, delta, v.duration || duration || 0);
      v.currentTime = next;
      setCurrentTime(next);
      resetHudTimer();
      if (showFeedback) {
        setGestureBadge({
          label: `${delta > 0 ? '+' : ''}${delta}s`,
          side: delta < 0 ? 'left' : 'right',
        });
        window.setTimeout(() => setGestureBadge(null), 650);
      }
    },
    [duration, resetHudTimer]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (locked) {
        if (e.key === 'Escape') setLocked(false);
        return;
      }
      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowLeft':
        case 'j':
        case 'J':
          e.preventDefault();
          seekBy(-appSettings.seekStepSec);
          break;
        case 'ArrowRight':
        case 'l':
        case 'L':
          e.preventDefault();
          seekBy(appSettings.seekStepSec);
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
            return next;
          });
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          setMuted((prev) => {
            const next = !prev;
            if (videoRef.current) videoRef.current.muted = next;
            return next;
          });
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          void toggleFullscreen();
          break;
        case 'Escape':
          setActivePanel(null);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appSettings.seekStepSec, locked, seekBy, togglePlayPause]);

  const handleServerSwitch = (idx: number) => {
    if (videoRef.current && videoRef.current.currentTime > 0) {
      pendingResumeRef.current = videoRef.current.currentTime;
    }
    setUsingProxyFallback(false);
    setPlaybackError(null);
    setSelectedIndex(idx);
    setActivePanel(null);
  };

  const handleSelectAudioTrack = (track: AudioTrackOption) => {
    if (track.kind === 'hls' && hlsRef.current) {
      hlsRef.current.audioTrack = track.index;
      setActiveAudioTrackId(track.id);
    } else if (track.kind === 'native' && videoRef.current) {
      const nativeTracks = (
        videoRef.current as HTMLVideoElement & {
          audioTracks?: ArrayLike<{ enabled: boolean }>;
        }
      ).audioTracks;
      if (nativeTracks) {
        for (let i = 0; i < nativeTracks.length; i++) {
          nativeTracks[i].enabled = i === track.index;
        }
        setActiveAudioTrackId(track.id);
      }
    }
  };

  const cycleAspectMode = () => {
    setAspectMode((prev) => {
      const nextIdx = (ASPECT_ORDER.indexOf(prev) + 1) % ASPECT_ORDER.length;
      return ASPECT_ORDER[nextIdx];
    });
    resetHudTimer();
  };

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture().catch(() => {});
    } else {
      await v.requestPictureInPicture().catch(() => {});
    }
  };

  const toggleFullscreen = async () => {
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
      // Fallback
    }
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (v?.webkitEnterFullscreen) {
      try {
        v.webkitEnterFullscreen();
      } catch {
        // Ignore
      }
    }
  };

  // MX / VLC style pointer swipe gestures (Horizontal seek, Left vertical brightness, Right vertical volume)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (locked || !appSettings.enableGestures || activePanel || e.button !== 0) return;
    const v = videoRef.current;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      mode: 'pending',
      baseTime: v?.currentTime || currentTime,
      baseBrightness: brightness,
      baseVolume: volume,
      scrubSec: v?.currentTime || currentTime,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || locked || !appSettings.enableGestures) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const rect = e.currentTarget.getBoundingClientRect();

    if (d.mode === 'pending') {
      if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        d.mode = 'horizontal';
      } else {
        d.mode = e.clientX - rect.left < rect.width / 2 ? 'brightness' : 'volume';
      }
      suppressClickRef.current = true;
    }

    if (d.mode === 'horizontal') {
      const deltaSec = Math.round((dx / Math.max(240, rect.width)) * 90);
      const next = clampSeek(d.baseTime, deltaSec, duration || 0);
      d.scrubSec = next;
      const sign = deltaSec >= 0 ? '+' : '';
      setGestureBadge({
        label: `${sign}${deltaSec}s (${formatClock(next)})`,
        side: 'center',
      });
    } else if (d.mode === 'brightness') {
      const deltaB = (-dy / Math.max(180, rect.height)) * 0.9;
      const nextB = clampBrightness(d.baseBrightness + deltaB);
      setBrightness(nextB);
      setGestureBadge({ label: `Brightness ${Math.round(nextB * 100)}%`, side: 'left' });
    } else if (d.mode === 'volume') {
      const deltaV = -dy / Math.max(180, rect.height);
      const nextV = Math.max(0, Math.min(1, Math.round((d.baseVolume + deltaV) * 20) / 20));
      setVolume(nextV);
      setMuted(nextV === 0);
      if (videoRef.current) {
        videoRef.current.volume = nextV;
        videoRef.current.muted = nextV === 0;
      }
      setGestureBadge({ label: `Volume ${Math.round(nextV * 100)}%`, side: 'right' });
    }
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.mode === 'horizontal' && videoRef.current) {
      videoRef.current.currentTime = d.scrubSec;
      setCurrentTime(d.scrubSec);
      resetHudTimer();
    }
    if (d.mode !== 'pending') {
      window.setTimeout(() => {
        setGestureBadge(null);
        suppressClickRef.current = false;
      }, 350);
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (locked) {
      resetHudTimer();
      return;
    }
    if (activePanel) {
      setActivePanel(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const side: 'left' | 'right' = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    const now = Date.now();
    if (
      appSettings.enableGestures &&
      lastTapRef.current &&
      lastTapRef.current.side === side &&
      now - lastTapRef.current.time < 280
    ) {
      lastTapRef.current = null;
      seekBy(side === 'left' ? -appSettings.seekStepSec : appSettings.seekStepSec);
      return;
    }
    lastTapRef.current = { time: now, side };
    setHudVisible((prev) => {
      const next = !prev;
      if (next) resetHudTimer();
      return next;
    });
  };

  const videoObjectFitClass =
    aspectMode === 'cover'
      ? 'object-cover'
      : aspectMode === 'fill' || aspectMode === '16:9' || aspectMode === '4:3'
        ? 'object-fill'
        : 'object-contain';

  const videoAspectWrapperClass =
    aspectMode === '16:9'
      ? 'aspect-video max-h-full max-w-full'
      : aspectMode === '4:3'
        ? 'aspect-[4/3] max-h-full max-w-full'
        : 'h-full w-full';

  const aspectLabel =
    aspectMode === 'cover'
      ? 'Zoom'
      : aspectMode === 'fill'
        ? 'Fill'
        : aspectMode === '16:9'
          ? '16:9'
          : aspectMode === '4:3'
            ? '4:3'
            : 'Fit';

  return (
    <div className="space-y-4 pb-10">
      {/* Page Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              if (v && v.currentTime > 0) persistProgress(v.currentTime, v.duration);
              onBack();
            }}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] text-slate-900 dark:text-white hover:border-[#16A34A]/60 shrink-0 shadow-xs"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-slate-900 dark:text-white">{title}</h1>
            <p className="truncate text-xs text-slate-500 dark:text-neutral-400">
              {sourceLabel}
              {activeServerInfo ? ` · ${activeServerInfo.serverName} (${activeServerInfo.qualityLabel})` : ''}
              {usingProxyFallback ? ' · Via Proxy' : ''}
              {resumedFromSec !== null ? ` · Resumed ${formatClock(resumedFromSec)}` : ''}
            </p>
          </div>
        </div>

        {/* Quick Server Button & Next Episode outside stage */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowStats((s) => !s)}
            className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              showStats
                ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#15803D] dark:text-[#22C55E]'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] text-slate-700 dark:text-neutral-200 hover:border-[#16A34A]/60'
            }`}
          >
            <Activity className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
            <span>Stats</span>
          </button>

          {links.length > 0 && (
            <button
              type="button"
              data-testid="player-servers-btn"
              onClick={() =>
                setActivePanel((p) => (p === 'servers' ? null : 'servers'))
              }
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3.5 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#16A34A]/60 whitespace-nowrap"
            >
              <Server className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
              <span>Servers ({links.length})</span>
            </button>
          )}
          {nextEpisode && onSwitchEpisode && (
            <button
              type="button"
              onClick={() => onSwitchEpisode(nextEpisode)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
            >
              <span>Next Ep</span>
              <SkipForward className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="aspect-video w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] flex flex-col items-center justify-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-[#16A34A] dark:text-[#22C55E]" />
          <span className="text-sm text-slate-600 dark:text-neutral-300">Resolving servers &amp; stream links...</span>
        </div>
      ) : error ? (
        <ErrorBanner
          error={error}
          onRetry={() => void fetchLinks()}
          onOpenSettings={onOpenSettings}
        />
      ) : links.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">No stream links found</p>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            {sourceLabel} returned 0 playable links for this URL.
          </p>
          <button
            type="button"
            onClick={() => void fetchLinks()}
            className="min-h-[44px] rounded-xl bg-[#16A34A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#15803D]"
          >
            Retry
          </button>
        </div>
      ) : (
        <div
          ref={stageRef}
          onMouseMove={resetHudTimer}
          data-testid="player-stage"
          className="relative overflow-hidden rounded-2xl border border-slate-300 dark:border-white/10 bg-black select-none shadow-lg"
        >
          {/* Video Canvas */}
          <div
            onClick={handleStageClick}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative flex w-full items-center justify-center bg-black touch-none ${
              isFullscreen ? 'h-screen' : 'aspect-video'
            }`}
          >
            <div className={`flex items-center justify-center overflow-hidden ${videoAspectWrapperClass}`}>
              <video
                ref={videoRef}
                playsInline
                crossOrigin={isSameOriginAudioCapable ? 'anonymous' : undefined}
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
                  setHudVisible(true);
                  if (videoRef.current) {
                    persistProgress(videoRef.current.currentTime, videoRef.current.duration);
                  }
                }}
                onEnded={() => {
                  if (appSettings.autoPlayNext && nextEpisode && onSwitchEpisode) {
                    onSwitchEpisode(nextEpisode);
                  }
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  setDuration(Number.isFinite(dur) ? dur : 0);
                  setVideoDims({
                    w: e.currentTarget.videoWidth || 0,
                    h: e.currentTarget.videoHeight || 0,
                  });
                  if (
                    pendingResumeRef.current !== null &&
                    (!Number.isFinite(dur) || pendingResumeRef.current < dur - 5)
                  ) {
                    e.currentTarget.currentTime = pendingResumeRef.current;
                    setCurrentTime(pendingResumeRef.current);
                    pendingResumeRef.current = null;
                  }
                }}
                onError={() => {
                  if (
                    activeLink &&
                    !usingProxyFallback &&
                    proxyConfigured &&
                    !activeLink.url.startsWith(getProxyBase())
                  ) {
                    setUsingProxyFallback(true);
                    return;
                  }
                  setBuffering(false);
                  setPlaybackError(
                    `Stream failed on "${activeServerInfo?.serverName || 'Server'}". Try switching to another server or check CORS proxy.`
                  );
                }}
                className={`h-full w-full ${videoObjectFitClass} transition-opacity duration-200`}
              >
                {vttSubtitleOptions.map((sub) => (
                  <track
                    key={sub.id}
                    kind="subtitles"
                    label={sub.label}
                    src={sub.url}
                  />
                ))}
              </video>
            </div>

            {/* Codec / Stream Stats HUD (MPV / Just Player style) */}
            {showStats && (
              <div
                onClick={(e) => e.stopPropagation()}
                data-testid="player-stats-hud"
                className="pointer-events-auto absolute top-14 left-4 z-10 rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-[11px] font-mono-tabular text-neutral-200 backdrop-blur-md space-y-0.5"
              >
                <p className="font-bold text-[#22C55E]">
                  Stream Stats · {activeServerInfo?.formatLabel || 'VIDEO'}
                </p>
                <p>
                  Resolution: {videoDims.w > 0 ? `${videoDims.w}×${videoDims.h}` : 'Probing'} · Fit: {aspectLabel}
                </p>
                <p>
                  Speed: {playbackRate}x · Buffer: +{bufferedAheadSec}s
                </p>
                <p>
                  Audio: Boost {audioBoostPercent}% · Sync {audioDelayMs >= 0 ? `+${audioDelayMs}` : audioDelayMs}ms · Tracks {Math.max(1, audioTracks.length)}
                </p>
                <p>
                  Host: {activeServerInfo?.host || 'stream'}
                </p>
              </div>
            )}

            {/* Double-Tap / Gesture Feedback Badge */}
            {gestureBadge && (
              <div
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-2xl bg-black/80 border border-[#22C55E]/40 px-4 py-2 text-sm font-mono-tabular font-bold text-[#22C55E] ${
                  gestureBadge.side === 'left'
                    ? 'left-8'
                    : gestureBadge.side === 'right'
                      ? 'right-8'
                      : 'left-1/2 -translate-x-1/2'
                }`}
              >
                {gestureBadge.label}
              </div>
            )}

            {/* Buffering Spinner */}
            {buffering && !playbackError && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="rounded-full bg-black/60 p-3 backdrop-blur-sm">
                  <Loader2 className="h-7 w-7 animate-spin text-[#22C55E]" />
                </div>
              </div>
            )}

            {/* Kids / Screen Lock Mode Overlay */}
            {locked && hudVisible && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-5 flex justify-center"
              >
                <button
                  type="button"
                  onClick={() => {
                    setLocked(false);
                    resetHudTimer();
                  }}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-full border border-[#22C55E]/50 bg-black/80 px-5 text-xs font-semibold text-white backdrop-blur-md"
                >
                  <Unlock className="h-4 w-4 text-[#22C55E]" />
                  <span>Unlock Controls</span>
                </button>
              </div>
            )}

            {/* Unlocked Pro Cinema HUD Overlay */}
            {!locked && (
              <div
                className={`absolute inset-0 flex flex-col justify-between transition-opacity duration-200 ${
                  hudVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                {/* Top Overlay Gradient */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/40 to-transparent px-4 pt-3 pb-6"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{title}</p>
                    {activeServerInfo && (
                      <p className="truncate text-[11px] font-mono-tabular text-[#22C55E]">
                        {activeServerInfo.serverName} · {activeServerInfo.qualityLabel} · {activeServerInfo.formatLabel}
                        {sleepRemainingSec > 0 ? ` · Sleep ${formatClock(sleepRemainingSec)}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActivePanel((p) => (p === 'servers' ? null : 'servers'))}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-semibold text-white hover:border-[#22C55E]"
                    >
                      <Server className="h-3.5 w-3.5 text-[#22C55E]" />
                      <span className="hidden sm:inline">Servers</span>
                    </button>

                    {episodes.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActivePanel((p) => (p === 'episodes' ? null : 'episodes'))
                        }
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-semibold text-white hover:border-[#22C55E]"
                      >
                        <ListVideo className="h-3.5 w-3.5 text-[#22C55E]" />
                        <span className="hidden sm:inline">Episodes</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowStats((s) => !s)}
                      aria-label="Stream stats"
                      title="Stream Stats"
                      className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border text-white ${
                        showStats
                          ? 'bg-[#16A34A]/30 border-[#22C55E]'
                          : 'bg-black/60 border-white/15 hover:border-[#22C55E]'
                      }`}
                    >
                      <Activity className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setLocked(true);
                        setActivePanel(null);
                      }}
                      aria-label="Lock player controls"
                      title="Kids / Screen Lock"
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl bg-black/60 border border-white/15 text-white hover:border-[#22C55E]"
                    >
                      <Lock className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Center Transport Controls */}
                {!playbackError && !buffering && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center justify-center gap-6"
                  >
                    <button
                      type="button"
                      onClick={() => seekBy(-appSettings.seekStepSec)}
                      aria-label={`Rewind ${appSettings.seekStepSec} seconds`}
                      className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 border border-white/15 text-white hover:border-[#22C55E] backdrop-blur-sm"
                    >
                      <RotateCcw className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={playing ? 'Pause' : 'Play'}
                      className="flex h-16 w-16 items-center justify-center rounded-full bg-[#16A34A] text-white hover:bg-[#15803D] shadow-lg"
                    >
                      {playing ? (
                        <Pause className="h-7 w-7 fill-current" />
                      ) : (
                        <Play className="h-7 w-7 fill-current ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => seekBy(appSettings.seekStepSec)}
                      aria-label={`Forward ${appSettings.seekStepSec} seconds`}
                      className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 border border-white/15 text-white hover:border-[#22C55E] backdrop-blur-sm"
                    >
                      <RotateCw className="h-5 w-5" />
                    </button>
                  </div>
                )}

                {/* Bottom Gradient & Scrubber */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pt-6 pb-3 space-y-2"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-12 text-xs font-mono-tabular text-white">
                      {formatClock(currentTime)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      value={Math.min(duration || 1, currentTime)}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (videoRef.current) videoRef.current.currentTime = val;
                        setCurrentTime(val);
                        resetHudTimer();
                      }}
                      aria-label="Seek timeline"
                      className="h-5 flex-1 cursor-pointer accent-[#22C55E]"
                    />
                    <span className="w-12 text-right text-xs font-mono-tabular text-neutral-300">
                      {formatClock(duration)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {/* Left: Volume */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextMuted = !muted;
                          setMuted(nextMuted);
                          if (videoRef.current) videoRef.current.muted = nextMuted;
                        }}
                        aria-label={muted ? 'Unmute' : 'Mute'}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
                      >
                        {muted || volume === 0 ? (
                          <VolumeX className="h-4 w-4 text-red-400" />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setVolume(val);
                          setMuted(val === 0);
                          if (videoRef.current) {
                            videoRef.current.volume = val;
                            videoRef.current.muted = val === 0;
                          }
                        }}
                        aria-label="Volume"
                        className="hidden sm:block w-20 cursor-pointer accent-[#22C55E]"
                      />
                    </div>

                    {/* Right: Audio Tracks & Boost, Speed, Captions, Sleep Timer, Brightness, Aspect, PiP, Fullscreen */}
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        data-testid="player-audio-btn"
                        onClick={() =>
                          setActivePanel((p) => (p === 'audio' ? null : 'audio'))
                        }
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-white hover:bg-white/10"
                        title="Audio Tracks, Boost & Sync"
                      >
                        <AudioLines className="h-4 w-4 text-[#22C55E]" />
                        <span className="hidden sm:inline">Audio</span>
                        {audioBoostPercent > 100 && (
                          <span className="text-[10px] font-mono-tabular text-[#22C55E]">
                            {audioBoostPercent}%
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActivePanel((p) => (p === 'speed' ? null : 'speed'))
                        }
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl px-2.5 text-xs font-mono-tabular font-semibold text-white hover:bg-white/10"
                        title="Playback Speed"
                      >
                        <Gauge className="h-3.5 w-3.5 text-[#22C55E]" />
                        <span>{playbackRate}x</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActivePanel((p) => (p === 'subtitles' ? null : 'subtitles'))
                        }
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-white hover:bg-white/10"
                        title="Subtitles / Captions"
                      >
                        <Subtitles className="h-4 w-4" />
                        <span className="hidden sm:inline">CC</span>
                      </button>

                      <button
                        type="button"
                        data-testid="player-sleep-btn"
                        onClick={() =>
                          setActivePanel((p) => (p === 'sleep' ? null : 'sleep'))
                        }
                        aria-label="Sleep Timer"
                        title="Sleep Timer"
                        className={`min-h-[40px] inline-flex items-center gap-1 rounded-xl px-2 text-xs font-mono-tabular hover:bg-white/10 ${
                          sleepRemainingSec > 0 ? 'text-[#22C55E]' : 'text-white'
                        }`}
                      >
                        <Timer className="h-4 w-4" />
                        {sleepRemainingSec > 0 && (
                          <span>{Math.ceil(sleepRemainingSec / 60)}m</span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActivePanel((p) => (p === 'brightness' ? null : 'brightness'))
                        }
                        aria-label="Screen Brightness"
                        title="Brightness"
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-white hover:bg-white/10"
                      >
                        <Sun className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={cycleAspectMode}
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-white hover:bg-white/10"
                        title="Aspect Ratio & Scaling"
                      >
                        <Expand className="h-3.5 w-3.5" />
                        <span>{aspectLabel}</span>
                      </button>

                      {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                        <button
                          type="button"
                          onClick={() => void togglePiP()}
                          aria-label="Picture in Picture"
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
                        >
                          <PictureInPicture2 className="h-4 w-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void toggleFullscreen()}
                        aria-label="Fullscreen"
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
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

            {/* Playback Error Overlay */}
            {playbackError && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-0 flex items-center justify-center bg-black/85 p-5 text-center"
              >
                <div className="max-w-md space-y-3">
                  <p className="text-sm text-red-300">{playbackError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {links.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setActivePanel('servers')}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white"
                      >
                        <Server className="h-4 w-4" />
                        <span>Switch Server</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void fetchLinks()}
                      className="min-h-[44px] rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white"
                    >
                      Reload Links
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Slide-Over Panel Inside Stage for Servers / Audio / Speed / CC / Sleep / Brightness / Episodes */}
          {activePanel && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-y-0 right-0 z-20 w-full max-w-xs border-l border-white/10 bg-[#0B0F0E]/95 p-4 backdrop-blur-md flex flex-col"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h2 className="text-sm font-bold text-white">
                  {activePanel === 'servers'
                    ? `Select Server (${links.length})`
                    : activePanel === 'audio'
                      ? 'Audio Tracks, Boost & Sync'
                      : activePanel === 'speed'
                        ? 'Playback Speed'
                        : activePanel === 'subtitles'
                          ? 'Subtitles / Captions'
                          : activePanel === 'sleep'
                            ? 'Sleep Timer'
                            : activePanel === 'brightness'
                              ? 'Screen Brightness'
                              : `Episodes (${episodes.length})`}
                </h2>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  aria-label="Close panel"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                {activePanel === 'servers' &&
                  formattedServers.map((srv) => {
                    const active = srv.index === selectedIndex;
                    return (
                      <button
                        key={`${srv.index}:${srv.host}`}
                        type="button"
                        onClick={() => handleServerSwitch(srv.index)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                          active
                            ? 'border-[#16A34A] bg-[#16A34A]/15'
                            : 'border-white/10 bg-[#121816] hover:border-white/25'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {srv.serverName}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-neutral-400">
                            {srv.qualityLabel} · {srv.formatLabel} · {srv.host}
                          </p>
                        </div>
                        {active && <Check className="h-4 w-4 shrink-0 text-[#22C55E]" />}
                      </button>
                    );
                  })}

                {activePanel === 'audio' && (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                        Audio Tracks ({Math.max(1, audioTracks.length)})
                      </p>
                      {audioTracks.length === 0 ? (
                        <div className="rounded-xl border border-[#16A34A] bg-[#16A34A]/15 px-3 py-2.5 flex items-center justify-between text-xs text-white">
                          <span>Default Audio Track</span>
                          <Check className="h-4 w-4 text-[#22C55E]" />
                        </div>
                      ) : (
                        audioTracks.map((trk) => {
                          const active = activeAudioTrackId === trk.id;
                          return (
                            <button
                              key={trk.id}
                              type="button"
                              onClick={() => handleSelectAudioTrack(trk)}
                              className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs ${
                                active
                                  ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#22C55E]'
                                  : 'border-white/10 bg-[#121816] text-white'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold">{trk.label}</p>
                                <p className="text-[10px] font-mono-tabular text-neutral-400">
                                  {[trk.lang, trk.channels, trk.codec].filter(Boolean).join(' · ')}
                                </p>
                              </div>
                              {active && <Check className="h-4 w-4 shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#121816] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs text-white">
                        <span>Software Volume Boost</span>
                        <span className="font-mono-tabular text-[#22C55E]">{audioBoostPercent}%</span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={200}
                        step={10}
                        value={audioBoostPercent}
                        onChange={(e) => setAudioBoostPercent(Number(e.target.value))}
                        aria-label="Player volume boost"
                        className="w-full cursor-pointer accent-[#22C55E]"
                      />
                      {!isSameOriginAudioCapable && (
                        <p className="text-[10px] text-neutral-400">
                          Web Gain/Sync applies to same-origin or Proxy streams; native Android APK boosts all streams via LoudnessEnhancer.
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#121816] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs text-white">
                        <span>Audio Sync Delay</span>
                        <span className="font-mono-tabular text-[#22C55E]">
                          {audioDelayMs >= 0 ? `+${audioDelayMs}` : audioDelayMs} ms
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={500}
                        step={50}
                        value={Math.max(0, audioDelayMs)}
                        onChange={(e) => setAudioDelayMs(Number(e.target.value))}
                        aria-label="Audio sync delay"
                        className="w-full cursor-pointer accent-[#22C55E]"
                      />
                    </div>
                  </div>
                )}

                {activePanel === 'speed' &&
                  PLAYBACK_SPEEDS.map((spd) => {
                    const active = playbackRate === spd;
                    return (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => {
                          setPlaybackRate(spd);
                          setActivePanel(null);
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 text-xs font-mono-tabular font-semibold ${
                          active
                            ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#22C55E]'
                            : 'border-white/10 bg-[#121816] text-white'
                        }`}
                      >
                        <span>{spd === 1 ? '1.0x (Normal)' : `${spd}x`}</span>
                        {active && <Check className="h-4 w-4" />}
                      </button>
                    );
                  })}

                {activePanel === 'subtitles' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSubtitleId('off');
                        setActivePanel(null);
                      }}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 text-xs font-semibold ${
                        activeSubtitleId === 'off'
                          ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#22C55E]'
                          : 'border-white/10 bg-[#121816] text-white'
                      }`}
                    >
                      <span>Off</span>
                      {activeSubtitleId === 'off' && <Check className="h-4 w-4" />}
                    </button>
                    {allSubtitleOptions.length === 0 ? (
                      <p className="p-2 text-xs text-neutral-400">
                        No external or embedded subtitle tracks reported for this server.
                      </p>
                    ) : (
                      allSubtitleOptions.map((sub) => {
                        const active = activeSubtitleId === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => {
                              setActiveSubtitleId(sub.id);
                              setActivePanel(null);
                            }}
                            className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 text-xs font-semibold ${
                              active
                                ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#22C55E]'
                                : 'border-white/10 bg-[#121816] text-white'
                            }`}
                          >
                            <span className="truncate">{sub.label}</span>
                            {active && <Check className="h-4 w-4 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </>
                )}

                {activePanel === 'sleep' &&
                  SLEEP_TIMER_MINUTES.map((mins) => {
                    const active =
                      mins === 0
                        ? sleepRemainingSec === 0
                        : sleepRemainingSec > (mins - 15) * 60 && sleepRemainingSec <= mins * 60;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          setSleepRemainingSec(mins * 60);
                          setActivePanel(null);
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 text-xs font-semibold ${
                          active
                            ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#22C55E]'
                            : 'border-white/10 bg-[#121816] text-white'
                        }`}
                      >
                        <span>{mins === 0 ? 'Off (No Timer)' : `Stop after ${mins} minutes`}</span>
                        {active && <Check className="h-4 w-4" />}
                      </button>
                    );
                  })}

                {activePanel === 'brightness' && (
                  <div className="space-y-3 rounded-xl border border-white/10 bg-[#121816] p-3">
                    <div className="flex items-center justify-between text-xs text-white">
                      <span>Screen Brightness</span>
                      <span className="font-mono-tabular text-[#22C55E]">
                        {Math.round(brightness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={1.4}
                      step={0.05}
                      value={brightness}
                      onChange={(e) => setBrightness(clampBrightness(Number(e.target.value)))}
                      aria-label="Brightness slider"
                      className="w-full cursor-pointer accent-[#22C55E]"
                    />
                    <button
                      type="button"
                      onClick={() => setBrightness(1)}
                      className="min-h-[36px] w-full rounded-lg border border-white/10 text-xs text-neutral-300 hover:text-white"
                    >
                      Reset to 100%
                    </button>
                  </div>
                )}

                {activePanel === 'episodes' &&
                  episodes.map((ep, idx) => {
                    const current = ep.url === episodeUrl;
                    return (
                      <button
                        key={`${ep.url}:${idx}`}
                        type="button"
                        onClick={() => {
                          if (onSwitchEpisode) onSwitchEpisode(ep);
                          setActivePanel(null);
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs ${
                          current
                            ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#22C55E] font-semibold'
                            : 'border-white/10 bg-[#121816] text-white hover:border-white/25'
                        }`}
                      >
                        <span className="truncate">
                          {idx + 1}. {ep.title}
                        </span>
                        {current && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Below-player Quick Server Strip for one-tap switching */}
      {links.length > 1 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
              Available Servers ({links.length})
            </h2>
            <span className="text-[11px] text-slate-400 dark:text-neutral-500">
              Switching keeps your exact timestamp
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {formattedServers.map((srv) => {
              const active = srv.index === selectedIndex;
              return (
                <button
                  key={`${srv.index}:${srv.host}`}
                  type="button"
                  onClick={() => handleServerSwitch(srv.index)}
                  className={`min-h-[44px] shrink-0 rounded-xl border px-3.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-[#16A34A] bg-[#16A34A]/15 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] text-slate-700 dark:text-neutral-300 hover:border-[#16A34A]/40'
                  }`}
                >
                  <p className="text-xs font-semibold whitespace-nowrap">{srv.serverName}</p>
                  <p className="text-[10px] font-mono-tabular text-slate-500 dark:text-neutral-400 whitespace-nowrap">
                    {srv.qualityLabel} · {srv.formatLabel}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
