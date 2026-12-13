import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Maximize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getHistoryEntry, saveHistoryEntry } from '@/lib/db';
import { getProxyBase, isDirectMode, px } from '@/lib/proxy';
import type { Provider, StreamLink } from '@/lib/types';
import { ErrorBanner } from '@/components/PosterCard';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PlayerPage: React.FC<{
  provider: Provider;
  episodeUrl: string;
  mediaUrl: string;
  title: string;
  poster?: string;
  onBack: () => void;
  onOpenSettings: () => void;
}> = ({ provider, episodeUrl, mediaUrl, title, poster, onBack, onOpenSettings }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const pendingResumeRef = useRef<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<StreamLink[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [resumedFromSec, setResumedFromSec] = useState<number | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [usingProxyFallback, setUsingProxyFallback] = useState(false);

  const activeLink = links[selectedIndex] || null;
  const proxyConfigured = !isDirectMode(getProxyBase());
  const effectiveStreamUrl = activeLink
    ? usingProxyFallback && proxyConfigured && !activeLink.url.startsWith(getProxyBase())
      ? px(activeLink.url)
      : activeLink.url
    : '';

  const persistProgress = useCallback(
    (pos: number, dur: number) => {
      if (!Number.isFinite(pos) || pos <= 0) return;
      void saveHistoryEntry({
        url: episodeUrl,
        mediaUrl,
        title,
        poster,
        providerInternalName: provider.internalName,
        positionSec: Math.round(pos),
        durationSec: Math.round(dur || 0),
        updatedAt: Date.now(),
      });
    },
    [episodeUrl, mediaUrl, title, poster, provider.internalName]
  );

  const fetchLinks = useCallback(async () => {
    setLoading(true);
    setError(null);
    setPlaybackError(null);
    try {
      const [fetchedLinks, savedHistory] = await Promise.all([
        provider.links(episodeUrl),
        getHistoryEntry(episodeUrl),
      ]);
      setLinks(fetchedLinks);
      setSelectedIndex(0);
      setUsingProxyFallback(false);
      if (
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
  }, [provider, episodeUrl]);

  useEffect(() => {
    void fetchLinks();
  }, [fetchLinks]);

  // Attach hls.js when isHls, else plain <video>; auto-fallback to px(link.url) if direct fails
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeLink || !effectiveStreamUrl) return;

    hlsRef.current?.destroy();
    hlsRef.current = null;
    setPlaybackError(null);

    const isHlsStream = Boolean(activeLink.isHls) || activeLink.url.toLowerCase().includes('.m3u8');

    const canTryProxyFallback =
      !usingProxyFallback && proxyConfigured && !activeLink.url.startsWith(getProxyBase());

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
                    // Ignore browser-restricted header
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
          void video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            if (canTryProxyFallback) {
              setUsingProxyFallback(true);
            } else {
              setPlaybackError(`HLS playback error: ${data.details || data.type}`);
            }
          }
        });
        hlsRef.current = hls;
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = effectiveStreamUrl;
        video.volume = volume;
        video.muted = muted;
        void video.play().catch(() => {});
      } else {
        setPlaybackError('HLS is not supported in this browser.');
      }
    } else {
      video.src = effectiveStreamUrl;
      video.volume = volume;
      video.muted = muted;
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

  // Periodic history save while playing + flush on unmount
  useEffect(() => {
    const id = window.setInterval(() => {
      const v = videoRef.current;
      if (v && !v.paused && v.currentTime > 0) {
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

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
      persistProgress(v.currentTime, v.duration);
    }
  };

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    const next = Math.max(0, Math.min(v.duration || duration || 0, v.currentTime + delta));
    v.currentTime = next;
    setCurrentTime(next);
  };

  const handleQualityChange = (idx: number) => {
    if (videoRef.current && videoRef.current.currentTime > 0) {
      pendingResumeRef.current = videoRef.current.currentTime;
    }
    setUsingProxyFallback(false);
    setSelectedIndex(idx);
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
      // Fallback to native mobile video fullscreen
    }
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (v?.webkitEnterFullscreen) {
      try {
        v.webkitEnterFullscreen();
      } catch {
        // Ignore if unsupported
      }
    }
  };

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              if (v && v.currentTime > 0) persistProgress(v.currentTime, v.duration);
              onBack();
            }}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-[#121816] text-white shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-white">{title}</h1>
            <p className="truncate text-xs text-neutral-400">
              {provider.name}
              {usingProxyFallback ? ' · Via Proxy' : ''}
              {resumedFromSec !== null ? ` · Resumed at ${formatClock(resumedFromSec)}` : ''}
            </p>
          </div>
        </div>

        {/* Quality Dropdown */}
        {links.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="player-quality-select" className="text-xs text-neutral-400 whitespace-nowrap">
              Quality
            </label>
            <select
              id="player-quality-select"
              value={selectedIndex}
              onChange={(e) => handleQualityChange(Number(e.target.value))}
              className="min-h-[44px] rounded-xl border border-white/10 bg-[#121816] px-3 text-xs font-semibold text-white focus:border-[#16A34A] focus:outline-none"
            >
              {links.map((lnk, idx) => (
                <option key={`${lnk.url}:${idx}`} value={idx}>
                  {lnk.quality || `Stream ${idx + 1}`} {lnk.isHls ? '(HLS)' : '(Video)'}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="aspect-video w-full animate-pulse rounded-2xl border border-white/10 bg-[#121816] flex items-center justify-center">
          <span className="text-sm text-neutral-400">Resolving stream links...</span>
        </div>
      ) : error ? (
        <ErrorBanner
          error={error}
          onRetry={() => void fetchLinks()}
          onOpenSettings={onOpenSettings}
        />
      ) : links.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#121816] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-white">No stream links found</p>
          <p className="text-xs text-neutral-400">
            {provider.name} returned 0 playable links for this URL.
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
          className="overflow-hidden rounded-2xl border border-white/10 bg-black"
        >
          <div className="relative aspect-video w-full bg-black">
            <video
              ref={videoRef}
              playsInline
              onClick={togglePlayPause}
              onPlay={() => setPlaying(true)}
              onPause={() => {
                setPlaying(false);
                if (videoRef.current) {
                  persistProgress(videoRef.current.currentTime, videoRef.current.duration);
                }
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                setDuration(Number.isFinite(dur) ? dur : 0);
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
                setPlaybackError(
                  `Video stream failed to load (${effectiveStreamUrl || 'unknown URL'}). Note: browsers cannot set custom Referer/Cookie headers on <video> streams.`
                );
              }}
              className="h-full w-full object-contain"
            />

            {playbackError && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-5 text-center">
                <div className="max-w-md space-y-3">
                  <p className="text-sm text-red-300">{playbackError}</p>
                  <button
                    type="button"
                    onClick={() => void fetchLinks()}
                    className="min-h-[44px] rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Reload Links
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Player Controls Bar (Play/Pause, Seek, Volume, PiP, Fullscreen) */}
          <div className="space-y-2.5 bg-[#121816] px-4 py-3 border-t border-white/10">
            <div className="flex items-center gap-3">
              <span className="w-12 text-xs font-mono-tabular text-neutral-300">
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
                }}
                aria-label="Seek timeline"
                className="h-5 flex-1 cursor-pointer accent-[#16A34A]"
              />
              <span className="w-12 text-right text-xs font-mono-tabular text-neutral-400">
                {formatClock(duration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  aria-label="Rewind 10 seconds"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={playing ? 'Pause' : 'Play'}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-[#16A34A] text-white hover:bg-[#15803D]"
                >
                  {playing ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  aria-label="Forward 10 seconds"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !muted;
                    setMuted(nextMuted);
                    if (videoRef.current) videoRef.current.muted = nextMuted;
                  }}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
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
                  className="w-20 cursor-pointer accent-[#16A34A]"
                />
                {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                  <button
                    type="button"
                    onClick={() => void togglePiP()}
                    aria-label="Picture in Picture"
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
                  >
                    <PictureInPicture2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label="Fullscreen"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white/10 text-white"
                >
                  <Maximize className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
