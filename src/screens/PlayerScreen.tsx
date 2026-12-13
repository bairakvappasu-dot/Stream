import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Captions,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Gauge,
  Languages,
  ListVideo,
  Lock,
  Maximize,
  Minimize,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  PlugZap,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import { unlockSharedAudioContext } from '@/services/audioUnlock';
import {
  fetchLiveMediaMeta,
  recordProviderFailure,
  recordProviderSuccess,
  resolveArchiveStreamsForTitle,
  resolveSourcesForMedia,
} from '@/services/streamingEngine';
import { createSyntheticVideoStream } from '@/services/syntheticMedia';
import { geminiGenerateTamilSubtitles } from '@/services/geminiService';
import type { MediaItem, ProviderManifest, SourceStream, StreamQuality } from '@/types';

interface Cue {
  start: number;
  end: number;
  text: string;
}

type ScreenFitMode = 'contain' | 'cover' | 'fill' | 'zoom';
type PlayerTab = 'source' | 'quality' | 'audio' | 'subtitles' | 'speed' | 'episodes' | 'more';

function parseWebVtt(raw: string): Cue[] {
  const blocks = raw.replace(/\r/g, '').split('\n\n');
  const cues: Cue[] = [];
  for (const b of blocks) {
    const lines = b.split('\n').filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const [a, c] = lines[timeLineIdx].split('-->').map((s) => s.trim());
    const toSec = (ts: string) => {
      const parts = ts.replace(',', '.').split(':').map(Number);
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      return 0;
    };
    const text = lines.slice(timeLineIdx + 1).join('\n');
    if (text) cues.push({ start: toSec(a), end: toSec(c), text });
  }
  return cues;
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PlayerScreen: React.FC<{
  mediaId: string;
  sourceId?: string;
  episodeId?: string;
  providerId?: string;
}> = ({ mediaId, sourceId, episodeId, providerId }) => {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const goBack = useAppStore((s) => s.goBack);
  const navigate = useAppStore((s) => s.navigate);
  const showToast = useAppStore((s) => s.showToast);
  const t = useStrings(settings.lang);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const synthStopRef = useRef<(() => void) | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const pendingSeekRef = useRef<number | null>(null);

  const [activeMediaId, setActiveMediaId] = useState(mediaId);
  const [media, setMedia] = useState<MediaItem | null>(null);
  const [upNextList, setUpNextList] = useState<MediaItem[]>([]);
  const [sources, setSources] = useState<SourceStream[]>([]);
  const [allProviders, setAllProviders] = useState<ProviderManifest[]>([]);
  const [activeSource, setActiveSource] = useState<SourceStream | null>(null);
  const [activeEpisodeId, setActiveEpisodeId] = useState<string | undefined>(episodeId);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(120);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [selectedQuality, setSelectedQuality] = useState<'Auto' | StreamQuality>('Auto');
  const [audioTrack, setAudioTrack] = useState<
    'Tamil Original (5.1)' | 'Tamil Stereo (2.0)' | 'English Dub' | 'Commentary'
  >('Tamil Original (5.1)');
  const [brightness, setBrightness] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [screenFit, setScreenFit] = useState<ScreenFitMode>('contain');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [activeTab, setActiveTab] = useState<PlayerTab>('source');

  const [seekPreviewTime, setSeekPreviewTime] = useState<number | null>(null);
  const [doubleTapLabel, setDoubleTapLabel] = useState<string>('');
  const [swipeHud, setSwipeHud] = useState<{ kind: 'brightness' | 'volume'; value: number } | null>(
    null
  );
  const [showCastSheet, setShowCastSheet] = useState(false);

  const [cues, setCues] = useState<Cue[]>([]);
  const [subsEnabled, setSubsEnabled] = useState(true);
  const [subLang, setSubLang] = useState<'ta' | 'en'>('ta');
  const [subOffsetSec, setSubOffsetSec] = useState(0);
  const [aiSubsBusy, setAiSubsBusy] = useState(false);
  const [nextEpCountdown, setNextEpCountdown] = useState<number | null>(null);
  const [syntheticMode, setSyntheticMode] = useState(false);
  const [streamUnavailableMsg, setStreamUnavailableMsg] = useState<string | null>(null);
  const [resolvingArchive, setResolvingArchive] = useState(false);
  const [sleepMin, setSleepMin] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' }>({ time: 0, side: 'left' });
  const touchStartRef = useRef<{ y: number; side: 'left' | 'right'; baseVal: number } | null>(null);

  useEffect(() => {
    setActiveMediaId(mediaId);
  }, [mediaId]);

  // Load media, episodes, sources, installed extensions, and up-next queue
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [rawM, hist, provs, catalogMedia] = await Promise.all([
        db.media.get(activeMediaId),
        db.history.get(`hist-${activeMediaId}`),
        db.providers.toArray(),
        db.media.limit(18).toArray(),
      ]);
      const m = rawM ? await fetchLiveMediaMeta(rawM) : null;
      const effectiveEp = activeEpisodeId || m?.episodes?.[0]?.id;
      const resolvedList = await resolveSourcesForMedia(m || activeMediaId, effectiveEp);
      if (!mounted) return;
      setMedia(m || null);
      if (!activeEpisodeId && effectiveEp) setActiveEpisodeId(effectiveEp);
      setAllProviders(provs);
      setUpNextList(catalogMedia.filter((item) => item.id !== activeMediaId).slice(0, 10));

      setStreamUnavailableMsg(null);
      setSources(resolvedList);
      const picked =
        (sourceId && resolvedList.find((s) => s.id === sourceId)) ||
        (providerId && resolvedList.find((s) => s.providerId === providerId)) ||
        resolvedList[0] ||
        null;
      setActiveSource(picked);
      if (!picked) {
        setStreamUnavailableMsg(
          navigator.onLine
            ? 'No direct web stream returned for this title. Try resolving a public Archive.org feature film or add a Stremio HTTP stream addon in Extensions.'
            : 'Offline mode — launch offline preview below.'
        );
      }
      if (picked?.subtitles?.[0]?.content) {
        setCues(parseWebVtt(picked.subtitles[0].content));
      } else {
        setCues([
          { start: 1, end: 6, text: m ? `${m.titleTa} · ${m.titleEn}` : 'SPIDY STREAM' },
          { start: 7, end: 14, text: m ? `${m.director} · ${m.year}` : '' },
        ]);
      }

      if (hist && hist.positionSec > 5 && hist.positionSec < (m?.durationSec || 99999) - 10) {
        setCurrentTime(hist.positionSec);
        pendingSeekRef.current = hist.positionSec;
      } else {
        setCurrentTime(0);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [activeMediaId, activeEpisodeId, sourceId, providerId, settings.defaultQuality]);

  // Auto-hide HUD after 3.5s while playing
  const bumpHud = () => {
    setHudVisible(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    if (playing && !locked) {
      hudTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
      }, 3600);
    }
  };

  useEffect(() => {
    if (playing && !locked) {
      bumpHud();
    } else {
      setHudVisible(true);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    }
    return () => {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, locked]);

  // Sleep timer countdown
  useEffect(() => {
    if (!sleepMin) {
      setSleepRemainingSec(null);
      return;
    }
    setSleepRemainingSec(sleepMin * 60);
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          videoRef.current?.pause();
          setPlaying(false);
          setSleepMin(null);
          showToast('Sleep timer ended · தூக்க நேரம் முடிந்தது', 'amber');
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [sleepMin, showToast]);

  const safePlayVideo = (video: HTMLVideoElement | null) => {
    if (!video || !video.isConnected) return;
    unlockSharedAudioContext();
    void video.play().catch(() => {
      // Ignore AbortError when media is removed from document or interrupted by source change
    });
  };

  const activateSyntheticFallback = (m: MediaItem, srcLabel: string) => {
    const video = videoRef.current;
    if (!video || !video.isConnected) return;
    synthStopRef.current?.();
    const { stream, stop } = createSyntheticVideoStream(
      m.titleTa,
      m.titleEn,
      `${t.common.source}: ${srcLabel}`,
      m.accentColor
    );
    synthStopRef.current = stop;
    video.srcObject = stream;
    video.muted = muted;
    video.volume = volume;
    setSyntheticMode(true);
    setDuration(m.durationSec || 120);
    safePlayVideo(video);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSource || !media) return;

    let cancelled = false;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    synthStopRef.current?.();
    synthStopRef.current = null;
    video.srcObject = null;
    setSyntheticMode(false);

    const handleSourceFailure = async () => {
      if (cancelled || !video.isConnected) return;
      await recordProviderFailure(activeSource.providerId);
      if (cancelled || !video.isConnected) return;
      const next = sources.find((s) => s.id !== activeSource.id && s.type !== 'synthetic');
      if (next && next.id !== activeSource.id) {
        showToast(t.detail.sourceFailed, 'amber');
        setActiveSource(next);
      } else if (!navigator.onLine || settings.offlineOnly) {
        activateSyntheticFallback(media, activeSource.providerName);
      } else {
        setStreamUnavailableMsg(
          `Stream from ${activeSource.providerName} failed to load in browser. Try another source or find a public Archive.org MP4.`
        );
      }
    };

    setStreamUnavailableMsg(null);
    if (activeSource.type === 'youtube') {
      video.onerror = null;
      video.pause();
      video.removeAttribute('src');
      setPlaying(false);
      return () => {
        cancelled = true;
      };
    }
    if (activeSource.type === 'synthetic' || !navigator.onLine) {
      activateSyntheticFallback(media, activeSource.providerName);
    } else if (activeSource.type === 'hls') {
      if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        hls.loadSource(activeSource.url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled || !video.isConnected) return;
          void recordProviderSuccess(activeSource.providerId);
          video.playbackRate = speed;
          video.muted = muted;
          video.volume = volume;
          safePlayVideo(video);
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (!cancelled && data.fatal) void handleSourceFailure();
        });
        hlsRef.current = hls;
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = activeSource.url;
        video.playbackRate = speed;
        safePlayVideo(video);
      } else {
        activateSyntheticFallback(media, activeSource.providerName);
      }
    } else {
      video.src = activeSource.url;
      video.playbackRate = speed;
      video.muted = muted;
      video.volume = volume;
      video.onerror = () => void handleSourceFailure();
      safePlayVideo(video);
    }

    return () => {
      cancelled = true;
      video.onerror = null;
      video.pause();
      hlsRef.current?.destroy();
      hlsRef.current = null;
      synthStopRef.current?.();
      synthStopRef.current = null;
      video.srcObject = null;
      video.removeAttribute('src');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSource?.id, media?.id, activeEpisodeId]);

  // Synthetic clock advance when streaming live canvas stream
  useEffect(() => {
    if (!syntheticMode || !playing) return;
    const id = window.setInterval(() => {
      setCurrentTime((prev) => Math.min(duration, prev + 0.5 * speed));
    }, 500);
    return () => clearInterval(id);
  }, [syntheticMode, playing, speed, duration]);

  // Persist resume position every 4s
  useEffect(() => {
    if (!media) return;
    const id = window.setInterval(() => {
      void db.history.put({
        id: `hist-${media.id}`,
        itemId: media.id,
        itemType: 'media',
        titleTa: media.titleTa,
        titleEn: media.titleEn,
        positionSec: Math.round(currentTime),
        durationSec: Math.round(duration || media.durationSec),
        episodeId: activeEpisodeId,
        providerName: activeSource?.providerName,
        updatedAt: Date.now(),
      });
    }, 4000);
    return () => clearInterval(id);
  }, [media, currentTime, duration, activeEpisodeId, activeSource]);

  // Next episode countdown
  useEffect(() => {
    if (nextEpCountdown === null) return;
    if (nextEpCountdown <= 0 && media?.episodes) {
      const idx = media.episodes.findIndex((e) => e.id === activeEpisodeId);
      const nextEp = media.episodes[idx + 1];
      if (nextEp) {
        setActiveEpisodeId(nextEp.id);
        setCurrentTime(0);
      }
      setNextEpCountdown(null);
      return;
    }
    const timer = window.setTimeout(
      () => setNextEpCountdown((c) => (c !== null ? c - 1 : null)),
      1000
    );
    return () => clearTimeout(timer);
  }, [nextEpCountdown, media, activeEpisodeId]);

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    const next = Math.max(
      0,
      Math.min(duration, (syntheticMode ? currentTime : v?.currentTime || 0) + delta)
    );
    if (v && !syntheticMode) v.currentTime = next;
    setCurrentTime(next);
    bumpHud();
  };

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      safePlayVideo(v);
    } else {
      v.pause();
    }
    bumpHud();
  };

  const handleVideoSurfaceTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (locked) {
      bumpHud();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const side: 'left' | 'right' = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    const now = Date.now();
    if (now - lastTapRef.current.time < 280 && lastTapRef.current.side === side) {
      const delta = side === 'left' ? -10 : 10;
      seekBy(delta);
      setDoubleTapLabel(delta > 0 ? '+10s' : '-10s');
      window.setTimeout(() => setDoubleTapLabel(''), 700);
    } else {
      setHudVisible((prev) => !prev);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      if (playing) {
        hudTimerRef.current = window.setTimeout(() => setHudVisible(false), 3600);
      }
    }
    lastTapRef.current = { time: now, side };
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (locked) return;
    const touch = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const side: 'left' | 'right' = touch.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    touchStartRef.current = {
      y: touch.clientY,
      side,
      baseVal: side === 'left' ? brightness : volume,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (locked || !touchStartRef.current) return;
    const dy = (touchStartRef.current.y - e.touches[0].clientY) / 180;
    const nextVal = Math.max(0.15, Math.min(1, touchStartRef.current.baseVal + dy));
    if (touchStartRef.current.side === 'left') {
      setBrightness(nextVal);
      setSwipeHud({ kind: 'brightness', value: Math.round(nextVal * 100) });
    } else {
      setVolume(nextVal);
      setMuted(nextVal <= 0.02);
      if (videoRef.current) {
        videoRef.current.volume = nextVal;
        videoRef.current.muted = nextVal <= 0.02;
      }
      setSwipeHud({ kind: 'volume', value: Math.round(nextVal * 100) });
    }
  };

  const handleTouchEnd = () => {
    touchStartRef.current = null;
    if (swipeHud) {
      window.setTimeout(() => setSwipeHud(null), 700);
    }
  };

  const switchExtensionOrSource = (src: SourceStream) => {
    pendingSeekRef.current = currentTime;
    setActiveSource(src);
    setSelectedQuality(src.quality);
    showToast(`${src.providerName} · ${src.quality}`, 'emerald');
  };

  const switchByInstalledExtension = (prov: ProviderManifest) => {
    const existing = sources.find((s) => s.providerId === prov.id);
    if (existing) {
      switchExtensionOrSource(existing);
      return;
    }
    showToast(
      `No direct stream returned by ${prov.name} for this title — using available stream or trailer.`,
      'amber'
    );
  };

  const handleFindArchiveCinema = async () => {
    if (!media) return;
    setResolvingArchive(true);
    try {
      const found = await resolveArchiveStreamsForTitle({
        mediaId: media.id,
        archiveId: media.archiveId,
        imdbId: media.imdbId,
        kind: media.kind === 'series' ? 'series' : 'movie',
        ytTrailerId: media.ytTrailerId,
        title: media.titleEn || media.titleTa,
        providerName: 'Archive.org Feature Film',
      });
      if (found.length > 0) {
        setSources((prev) => [...found, ...prev]);
        setStreamUnavailableMsg(null);
        setActiveSource(found[0]);
        showToast(`Loaded ${found[0].label}`, 'emerald');
      } else {
        showToast('No exact full film or trailer found for this title.', 'amber');
      }
    } finally {
      setResolvingArchive(false);
    }
  };

  const selectQualityPreset = (q: 'Auto' | StreamQuality) => {
    setSelectedQuality(q);
    if (q !== 'Auto') {
      void updateSettings({ defaultQuality: q });
      const matchingSource = sources.find((s) => s.quality === q);
      if (matchingSource && matchingSource.id !== activeSource?.id) {
        pendingSeekRef.current = currentTime;
        setActiveSource(matchingSource);
      }
    }
    showToast(`${t.player.quality}: ${q}`, 'emerald');
  };

  const handleSrtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseWebVtt(text);
    setCues(parsed);
    setSubsEnabled(true);
    showToast(`${file.name} (${parsed.length} cues)`, 'emerald');
  };

  const handleGenerateAiSubs = async () => {
    if (!media) return;
    setAiSubsBusy(true);
    try {
      const { text } = await geminiGenerateTamilSubtitles(media.titleTa, media.titleEn, media.synopsisTa);
      setCues(parseWebVtt(text));
      setSubsEnabled(true);
      setSubLang('ta');
      showToast('Tamil subtitles generated with Gemini', 'emerald');
    } catch (err) {
      showToast(
        err instanceof Error && err.message === 'GEMINI_NOT_CONFIGURED'
          ? 'Configure GEMINI_API_KEY in Settings > Secrets to generate subtitles'
          : t.errors.noNetwork,
        'error'
      );
    } finally {
      setAiSubsBusy(false);
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
      try {
        await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
      } catch {
        // unsupported on desktop
      }
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    else await v.requestPictureInPicture().catch(() => {});
  };

  const activeEpisode = useMemo(
    () => media?.episodes?.find((e) => e.id === activeEpisodeId),
    [media, activeEpisodeId]
  );

  const activeCue = subsEnabled
    ? cues.find((c) => currentTime + subOffsetSec >= c.start && currentTime + subOffsetSec <= c.end)
    : undefined;

  const progressPct = Math.min(100, Math.max(0, (currentTime / Math.max(1, duration)) * 100));

  const videoFitClass =
    screenFit === 'cover'
      ? 'object-cover'
      : screenFit === 'fill'
      ? 'object-fill'
      : screenFit === 'zoom'
      ? 'object-cover scale-[1.18]'
      : 'object-contain';

  const selectorTabs: Array<{ id: PlayerTab; label: string; icon: typeof PlugZap }> = [
    { id: 'source', label: t.common.source, icon: PlugZap },
    { id: 'quality', label: t.player.quality, icon: SlidersHorizontal },
    { id: 'audio', label: t.player.audioTrack, icon: Volume2 },
    { id: 'subtitles', label: 'CC', icon: Captions },
    { id: 'speed', label: `${speed}x`, icon: Gauge },
    { id: 'episodes', label: media?.episodes?.length ? t.player.episodes : t.player.upNext, icon: ListVideo },
    { id: 'more', label: 'More', icon: Sparkles },
  ];

  const isYoutube = activeSource?.type === 'youtube';

  return (
    <div ref={containerRef} className="space-y-4 pb-10">
      {/* Cinema Stage Container */}
      <div
        className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/10 select-none shadow-2xl"
        onClick={!isYoutube ? handleVideoSurfaceTap : undefined}
        onTouchStart={!isYoutube ? handleTouchStart : undefined}
        onTouchMove={!isYoutube ? handleTouchMove : undefined}
        onTouchEnd={!isYoutube ? handleTouchEnd : undefined}
      >
        {isYoutube && activeSource ? (
          <>
            <iframe
              key={activeSource.id}
              src={`${activeSource.url}?autoplay=1&rel=0&modestbranding=1`}
              title={media?.titleEn || activeSource.label}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0"
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 p-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 to-transparent">
              <div className="pointer-events-auto flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={goBack}
                  aria-label="Back"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-black/65 hover:bg-black/85 text-white border border-white/15 shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <span className="rounded-lg bg-black/65 border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white truncate">
                  Official Trailer · Add a Stremio stream addon in Extensions for full movies
                </span>
              </div>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="Fullscreen"
                className="pointer-events-auto min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-black/65 hover:bg-black/85 text-white border border-white/15 shrink-0"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </>
        ) : (
        <>
        <video
          ref={videoRef}
          playsInline
          className={`w-full h-full transition-transform duration-200 ${videoFitClass}`}
          style={{ filter: `brightness(${brightness})` }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onProgress={(e) => {
            const v = e.currentTarget;
            if (v.buffered.length > 0 && Number.isFinite(v.duration) && v.duration > 0) {
              const end = v.buffered.end(v.buffered.length - 1);
              setBufferedPct(Math.min(100, Math.round((end / v.duration) * 100)));
            }
          }}
          onTimeUpdate={(e) => {
            if (!syntheticMode) setCurrentTime(e.currentTarget.currentTime);
          }}
          onLoadedMetadata={(e) => {
            if (!syntheticMode && Number.isFinite(e.currentTarget.duration)) {
              setDuration(e.currentTarget.duration);
              const resumeAt = pendingSeekRef.current ?? (currentTime > 5 ? currentTime : null);
              if (resumeAt && resumeAt < e.currentTarget.duration - 2) {
                e.currentTarget.currentTime = resumeAt;
              }
              pendingSeekRef.current = null;
            }
          }}
          onEnded={() => {
            setPlaying(false);
            if (media?.episodes && activeEpisodeId) {
              const idx = media.episodes.findIndex((e) => e.id === activeEpisodeId);
              if (idx >= 0 && idx < media.episodes.length - 1) setNextEpCountdown(5);
            }
          }}
        />

        {/* Top Translucent Scrim & Header HUD */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 top-0 p-3 sm:p-4 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center justify-between gap-2 transition-opacity duration-200 ${
            hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {locked ? (
            <button
              type="button"
              onClick={() => {
                setLocked(false);
                bumpHud();
              }}
              className="ml-auto min-h-[40px] px-3.5 rounded-xl bg-black/75 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Unlock className="w-4 h-4 text-[#16A34A]" />
              <span>{t.player.unlockScreen}</span>
            </button>
          ) : (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={goBack}
                  aria-label="Back"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold text-white truncate">
                    {media?.titleTa || t.common.loading}
                    {activeEpisode ? ` · E${activeEpisode.episode}` : ''}
                  </h1>
                  <p className="text-[11px] text-neutral-300 font-mono-tabular truncate">
                    {t.common.source}: {activeSource?.providerName || 'SPIDY Direct Stream'} ·{' '}
                    {selectedQuality === 'Auto' ? activeSource?.quality || '1080p' : selectedQuality} ·{' '}
                    {audioTrack.split(' ')[0]}
                    {sleepRemainingSec !== null ? ` · ⏱ ${fmtTime(sleepRemainingSec)}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setLocked(true);
                    setHudVisible(true);
                  }}
                  aria-label={t.player.lockScreen}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm"
                >
                  <Lock className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowCastSheet(true)}
                  aria-label={t.player.cast}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm"
                >
                  <Cast className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void togglePiP()}
                  aria-label={t.player.pip}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label="Fullscreen"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm"
                >
                  {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Center Cinema Transport Controls */}
        {!locked && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-5 sm:gap-8 transition-opacity duration-200 ${
              hudVisible || !playing ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              className="pointer-events-auto min-h-[44px] min-w-[44px] rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-sm transition-transform active:scale-95"
            >
              <RotateCcw className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={playing ? t.common.pause : t.common.play}
              className="pointer-events-auto w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white flex items-center justify-center shadow-xl shadow-black/50 transition-transform active:scale-95"
            >
              {playing ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              className="pointer-events-auto min-h-[44px] min-w-[44px] rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-sm transition-transform active:scale-95"
            >
              <RotateCw className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Double-Tap Seek Feedback */}
        {doubleTapLabel && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rounded-xl bg-black/80 px-4 py-2 text-lg font-bold font-mono-tabular text-white">
              {doubleTapLabel}
            </span>
          </div>
        )}

        {/* Brightness / Volume Swipe Feedback */}
        {swipeHud && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-black/80 border border-white/15 px-4 py-2.5 flex items-center gap-2.5 text-white">
            {swipeHud.kind === 'brightness' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#16A34A]" />
            )}
            <div className="w-24 h-1.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className={`h-full ${swipeHud.kind === 'brightness' ? 'bg-amber-400' : 'bg-[#16A34A]'}`}
                style={{ width: `${swipeHud.value}%` }}
              />
            </div>
            <span className="text-xs font-mono-tabular w-9 text-right">{swipeHud.value}%</span>
          </div>
        )}

        {/* Active Subtitle */}
        {activeCue && (
          <div className="pointer-events-none absolute bottom-14 inset-x-4 flex justify-center">
            <span
              className="rounded-lg px-3 py-1 text-center leading-snug text-white"
              style={{
                fontSize: `${settings.subtitleFontSize}px`,
                backgroundColor: `rgba(0,0,0,${settings.subtitleBgOpacity})`,
              }}
            >
              {activeCue.text}
            </span>
          </div>
        )}

        {/* Bottom Scrubber HUD inside Stage */}
        {!locked && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-0 bottom-0 px-3 sm:px-4 pb-2.5 pt-8 bg-gradient-to-t from-black/90 via-black/55 to-transparent space-y-1.5 transition-opacity duration-200 ${
              hudVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {seekPreviewTime !== null && (
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-black/80 border border-white/15 px-2.5 py-0.5 text-[11px] font-mono-tabular text-white">
                <span>{fmtTime(seekPreviewTime)}</span>
              </div>
            )}
            <div className="relative flex items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1 rounded-full bg-white/25 overflow-hidden">
                <div className="h-full bg-white/30" style={{ width: `${bufferedPct}%` }} />
                <div
                  className="absolute inset-y-0 left-0 bg-[#16A34A]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration)}
                value={Math.min(duration, currentTime)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSeekPreviewTime(val);
                  if (videoRef.current && !syntheticMode) videoRef.current.currentTime = val;
                  setCurrentTime(val);
                  bumpHud();
                }}
                onMouseUp={() => setSeekPreviewTime(null)}
                onTouchEnd={() => setSeekPreviewTime(null)}
                className="relative z-10 w-full accent-[#16A34A] cursor-pointer h-5 bg-transparent"
                aria-label="Seek timeline"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-neutral-200">
              <span>
                {fmtTime(currentTime)} / {fmtTime(duration)}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !muted;
                    setMuted(nextMuted);
                    if (videoRef.current) videoRef.current.muted = nextMuted;
                  }}
                  aria-label="Toggle Mute"
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{muted ? 'Mute' : `${Math.round(volume * 100)}%`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const order: ScreenFitMode[] = ['contain', 'cover', 'fill', 'zoom'];
                    const nextFit = order[(order.indexOf(screenFit) + 1) % order.length];
                    setScreenFit(nextFit);
                  }}
                  className="uppercase hover:text-white"
                >
                  {screenFit}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Next Episode Countdown */}
        {nextEpCountdown !== null && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-16 right-4 rounded-xl bg-black/85 border border-white/20 p-3 flex items-center gap-3 text-white"
          >
            <span className="text-xs">
              {t.player.nextEpisode}: {nextEpCountdown}
              {t.player.autoPlayIn}
            </span>
            <button
              type="button"
              onClick={() => setNextEpCountdown(null)}
              className="text-xs text-neutral-400 underline"
            >
              {t.common.cancel}
            </button>
          </div>
        )}

        {/* Honest No-Stream Overlay */}
        {streamUnavailableMsg && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 p-5 text-center text-white space-y-3"
          >
            <p className="text-sm font-semibold max-w-md">{streamUnavailableMsg}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={resolvingArchive}
                onClick={() => void handleFindArchiveCinema()}
                className="min-h-[40px] px-4 rounded-xl bg-[#16A34A] text-white text-xs font-bold hover:bg-[#15803D] disabled:opacity-50"
              >
                {resolvingArchive ? 'Searching Archive.org...' : 'Play Archive.org Public Film'}
              </button>
              <button
                type="button"
                onClick={() => navigate({ name: 'extensions' })}
                className="min-h-[40px] px-4 rounded-xl bg-[#F59E0B] text-black text-xs font-bold hover:opacity-90"
              >
                Add Stremio Stream Addon
              </button>
              {media && (
                <button
                  type="button"
                  onClick={() => {
                    setStreamUnavailableMsg(null);
                    activateSyntheticFallback(media, 'Offline Audio/Visual Preview');
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-white/10 text-white text-xs font-semibold hover:bg-white/20"
                >
                  Offline Preview Mode
                </button>
              )}
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {/* Movie Info & Quick Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold truncate">
            {media?.titleTa || ''} {media?.titleEn ? `· ${media.titleEn}` : ''}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono-tabular truncate">
            {media?.year} · {media?.language} · ★ {media?.rating?.toFixed(1) || '8.5'} ·{' '}
            {activeSource?.providerName || 'SPIDY Direct Stream'} · {speed}x
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {media?.episodes && media.episodes.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const idx = media.episodes!.findIndex((e) => e.id === activeEpisodeId);
                  if (idx > 0) {
                    setActiveEpisodeId(media.episodes![idx - 1].id);
                    setCurrentTime(0);
                  }
                }}
                aria-label="Previous episode"
                className="min-h-[38px] min-w-[38px] rounded-xl border border-black/10 dark:border-white/10 flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const idx = media.episodes!.findIndex((e) => e.id === activeEpisodeId);
                  const nextIdx = idx < 0 ? 1 : idx + 1;
                  if (nextIdx < media.episodes!.length) {
                    setActiveEpisodeId(media.episodes![nextIdx].id);
                    setCurrentTime(0);
                  }
                }}
                aria-label="Next episode"
                className="min-h-[38px] min-w-[38px] rounded-xl border border-black/10 dark:border-white/10 flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => navigate({ name: 'detail', mediaId: activeMediaId })}
            className="min-h-[38px] px-3 rounded-xl border border-black/10 dark:border-white/10 text-xs font-medium hover:border-[#16A34A]/50"
          >
            {t.home.details}
          </button>
        </div>
      </div>

      {/* Unified "Choose Everything" Control Dock */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] overflow-hidden">
        {/* Interactive Tab Selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-2 border-b border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
          {selectorTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#16A34A] text-white'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Control Tab Body */}
        <div className="p-4 space-y-4 text-xs">
          {/* 1. SOURCE / EXTENSION PICKER */}
          {activeTab === 'source' && (
            <div className="space-y-4">
              <div>
                <p className="font-bold text-sm mb-2">{t.detail.availableSources}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {sources.map((src) => {
                    const selected = activeSource?.id === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => switchExtensionOrSource(src)}
                        className={`min-h-[52px] flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? 'border-[#16A34A] bg-[#16A34A]/10'
                            : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{src.providerName}</p>
                          <p className="text-[11px] font-mono-tabular text-neutral-500 dark:text-neutral-400 truncate">
                            {src.quality} · {src.language} · {src.type.toUpperCase()} · {src.reliabilityScore}%
                          </p>
                        </div>
                        {selected && <Check className="w-4 h-4 text-[#16A34A] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="font-bold text-sm">{t.home.installedExtensions}</p>
                  <button
                    type="button"
                    onClick={() => navigate({ name: 'extensions' })}
                    className="text-xs font-semibold text-[#16A34A] hover:underline"
                  >
                    {t.home.addExtension}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {allProviders.map((prov) => {
                    const active = activeSource?.providerId === prov.id;
                    return (
                      <button
                        key={prov.id}
                        type="button"
                        onClick={() => switchByInstalledExtension(prov)}
                        className={`min-h-[40px] px-3 rounded-xl border inline-flex items-center gap-2 font-medium transition-colors ${
                          active
                            ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#16A34A] font-semibold'
                            : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        {prov.iconUrl ? (
                          <img
                            src={prov.iconUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 rounded object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <PlugZap className="w-3.5 h-3.5" />
                        )}
                        <span>{prov.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 2. QUALITY PICKER */}
          {activeTab === 'quality' && (
            <div className="space-y-3">
              <p className="font-bold text-sm">{t.player.quality}</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(['Auto', '1080p', '720p', '480p', 'HLS'] as const).map((q) => {
                  const active = selectedQuality === q;
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => selectQualityPreset(q)}
                      className={`min-h-[44px] rounded-xl border px-3 font-semibold font-mono-tabular flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'border-[#16A34A] bg-[#16A34A] text-white'
                          : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <span>{q === 'Auto' ? 'Auto' : q}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-neutral-500">
                Active stream: {activeSource?.label || 'Adaptive Stream'} · Preferred default saved automatically.
              </p>
            </div>
          )}

          {/* 3. AUDIO TRACK & VOLUME */}
          {activeTab === 'audio' && (
            <div className="space-y-4">
              <div>
                <p className="font-bold text-sm mb-2">{t.player.audioTrack}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      'Tamil Original (5.1)',
                      'Tamil Stereo (2.0)',
                      'English Dub',
                      'Commentary',
                    ] as const
                  ).map((trackName) => {
                    const active = audioTrack === trackName;
                    return (
                      <button
                        key={trackName}
                        type="button"
                        onClick={() => {
                          setAudioTrack(trackName);
                          showToast(`${t.player.audioTrack}: ${trackName}`, 'emerald');
                        }}
                        className={`min-h-[44px] rounded-xl border px-3.5 flex items-center justify-between font-medium ${
                          active
                            ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#16A34A] font-semibold'
                            : 'border-black/10 dark:border-white/10'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Languages className="w-4 h-4" />
                          <span>{trackName}</span>
                        </span>
                        {active && <Check className="w-4 h-4" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !muted;
                    setMuted(nextMuted);
                    if (videoRef.current) videoRef.current.muted = nextMuted;
                  }}
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-black/10 dark:border-white/10 flex items-center justify-center"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-red-500" /> : <Volume2 className="w-4 h-4 text-[#16A34A]" />}
                </button>
                <div className="flex-1 space-y-1">
                  <div className="flex justify-between font-mono-tabular text-[11px] text-neutral-500">
                    <span>Volume</span>
                    <span>{muted ? 'Muted' : `${Math.round(volume * 100)}%`}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setVolume(v);
                      setMuted(v <= 0.01);
                      if (videoRef.current) {
                        videoRef.current.volume = v;
                        videoRef.current.muted = v <= 0.01;
                      }
                    }}
                    className="w-full accent-[#16A34A]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 4. SUBTITLES & GEMINI AI SUBS */}
          {activeTab === 'subtitles' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubsEnabled((s) => !s)}
                  className={`min-h-[40px] px-3.5 rounded-xl font-semibold ${
                    subsEnabled ? 'bg-[#16A34A] text-white' : 'bg-black/10 dark:bg-white/10'
                  }`}
                >
                  CC: {subsEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubLang('ta');
                    setSubsEnabled(true);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl border ${
                    subsEnabled && subLang === 'ta'
                      ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#16A34A] font-semibold'
                      : 'border-black/10 dark:border-white/10'
                  }`}
                >
                  தமிழ் (Tamil)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubLang('en');
                    setSubsEnabled(true);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl border ${
                    subsEnabled && subLang === 'en'
                      ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#16A34A] font-semibold'
                      : 'border-black/10 dark:border-white/10'
                  }`}
                >
                  English
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <p className="font-semibold mb-1.5">
                    {t.player.subOffset}: {subOffsetSec.toFixed(1)}s
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSubOffsetSec((v) => v - 0.5)}
                      className="min-h-[40px] px-3 rounded-xl border border-black/10 dark:border-white/10 font-mono-tabular"
                    >
                      -0.5s
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubOffsetSec((v) => v + 0.5)}
                      className="min-h-[40px] px-3 rounded-xl border border-black/10 dark:border-white/10 font-mono-tabular"
                    >
                      +0.5s
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings({
                          subtitleFontSize:
                            settings.subtitleFontSize >= 24 ? 14 : settings.subtitleFontSize + 2,
                        })
                      }
                      className="min-h-[40px] px-3 rounded-xl border border-black/10 dark:border-white/10"
                    >
                      Aa {settings.subtitleFontSize}px
                    </button>
                  </div>
                </div>

                <div>
                  <p className="font-semibold mb-1.5">
                    Subtitle BG: {Math.round(settings.subtitleBgOpacity * 100)}%
                  </p>
                  <input
                    type="range"
                    min={0}
                    max={0.95}
                    step={0.05}
                    value={settings.subtitleBgOpacity}
                    onChange={(e) =>
                      void updateSettings({ subtitleBgOpacity: Number(e.target.value) })
                    }
                    className="w-full accent-[#16A34A]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <label className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-black/10 dark:border-white/10 px-3.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5">
                  <Upload className="w-4 h-4" />
                  <span>{t.player.loadSrt}</span>
                  <input
                    type="file"
                    accept=".srt,.vtt"
                    onChange={(e) => void handleSrtUpload(e)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleGenerateAiSubs()}
                  disabled={aiSubsBusy}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-3.5 font-semibold text-white hover:bg-[#15803D]"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{aiSubsBusy ? '...' : t.player.generateTamilSubs}</span>
                </button>
              </div>
            </div>
          )}

          {/* 5. SPEED, SCREEN FIT & BRIGHTNESS */}
          {activeTab === 'speed' && (
            <div className="space-y-4">
              <div>
                <p className="font-bold text-sm mb-2">{t.player.speed}</p>
                <div className="flex flex-wrap gap-1.5">
                  {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => {
                        setSpeed(sp);
                        if (videoRef.current) videoRef.current.playbackRate = sp;
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl font-mono-tabular font-semibold ${
                        speed === sp
                          ? 'bg-[#16A34A] text-white'
                          : 'border border-black/10 dark:border-white/10'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="font-bold text-sm mb-2">{t.player.screenMode}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'contain', label: 'Fit (Original)' },
                      { id: 'cover', label: 'Fill (Crop)' },
                      { id: 'fill', label: 'Stretch' },
                      { id: 'zoom', label: 'Zoom 1.2x' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setScreenFit(mode.id)}
                      className={`min-h-[40px] rounded-xl border px-3 font-medium ${
                        screenFit === mode.id
                          ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#16A34A] font-semibold'
                          : 'border-black/10 dark:border-white/10'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-3">
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="w-20 text-neutral-500">Brightness</span>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="flex-1 accent-[#F59E0B]"
                />
                <span className="font-mono-tabular w-10 text-right">
                  {Math.round(brightness * 100)}%
                </span>
              </label>
            </div>
          )}

          {/* 6. EPISODES OR UP NEXT VIDEO SWITCHER */}
          {activeTab === 'episodes' && (
            <div className="space-y-3">
              {media?.episodes && media.episodes.length > 0 ? (
                <>
                  <p className="font-bold text-sm">{t.player.episodes}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {media.episodes.map((ep) => {
                      const active = ep.id === activeEpisodeId;
                      return (
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => {
                            setActiveEpisodeId(ep.id);
                            setCurrentTime(0);
                          }}
                          className={`min-h-[52px] flex items-center justify-between gap-2 rounded-xl border p-3 text-left ${
                            active
                              ? 'border-[#16A34A] bg-[#16A34A]/15'
                              : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{ep.titleTa}</p>
                            <p className="text-[11px] text-neutral-500 truncate">
                              S{ep.season} E{ep.episode} · {fmtTime(ep.durationSec)}
                            </p>
                          </div>
                          <Play className="w-4 h-4 text-[#16A34A] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : null}

              <div>
                <p className="font-bold text-sm mb-2">{t.player.upNext}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {upNextList.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveMediaId(item.id);
                        setActiveEpisodeId(undefined);
                        setCurrentTime(0);
                      }}
                      className="min-h-[52px] flex items-center justify-between gap-2 rounded-xl border border-black/10 dark:border-white/10 p-3 text-left hover:border-[#16A34A]/50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Film className="w-4 h-4 text-[#16A34A] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{item.titleTa}</p>
                          <p className="text-[11px] text-neutral-500 font-mono-tabular truncate">
                            {item.titleEn} · {item.year} · ★ {item.rating.toFixed(1)}
                          </p>
                        </div>
                      </div>
                      <Play className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 7. SLEEP TIMER, EXTERNAL PLAYER, CAST & SCREEN LOCK */}
          {activeTab === 'more' && (
            <div className="space-y-4">
              <div>
                <p className="font-bold text-sm mb-2 flex items-center gap-1.5">
                  <Moon className="w-4 h-4 text-amber-400" />
                  <span>{t.player.sleepTimer}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {[null, 15, 30, 45, 60].map((min) => (
                    <button
                      key={String(min)}
                      type="button"
                      onClick={() => {
                        setSleepMin(min);
                        showToast(min ? `Sleep timer: ${min}m` : 'Sleep timer off', 'emerald');
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl font-semibold ${
                        sleepMin === min
                          ? 'bg-[#16A34A] text-white'
                          : 'border border-black/10 dark:border-white/10'
                      }`}
                    >
                      {min ? `${min} min` : 'Off'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (activeSource?.url) {
                      void navigator.clipboard?.writeText(activeSource.url);
                      showToast('Stream URL copied for VLC / MX Player', 'emerald');
                    }
                  }}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-black/10 dark:border-white/10 px-3.5 font-medium"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t.player.external} (VLC / MX)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCastSheet(true)}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-black/10 dark:border-white/10 px-3.5 font-medium"
                >
                  <Cast className="w-4 h-4" />
                  <span>{t.player.cast}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLocked(true);
                    setHudVisible(true);
                  }}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-black/10 dark:border-white/10 px-3.5 font-medium"
                >
                  <Lock className="w-4 h-4" />
                  <span>{t.player.lockScreen}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Cast Modal */}
      {showCastSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#131917] text-white border border-white/10 p-5 space-y-3">
            <h3 className="text-base font-bold">{t.player.cast}</h3>
            <p className="text-xs text-neutral-400">
              {t.common.source}: {activeSource?.providerName} ({activeSource?.quality})
            </p>
            <button
              type="button"
              onClick={() => {
                showToast('Casting to Living Room TV (Simulated DLNA/Cast session)', 'emerald');
                setShowCastSheet(false);
              }}
              className="w-full min-h-[44px] rounded-xl bg-white/10 px-4 text-left text-sm hover:bg-white/15"
            >
              Living Room Android TV · DLNA / Cast
            </button>
            <button
              type="button"
              onClick={() => setShowCastSheet(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#16A34A] text-white text-sm font-semibold"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
