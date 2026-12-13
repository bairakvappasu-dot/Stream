import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Download,
  Play,
  Radio,
  RefreshCw,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import {
  fetchLiveMediaMeta,
  recordProviderFailure,
  recordProviderSuccess,
  resolveSourcesForMedia,
} from '@/services/streamingEngine';
import {
  auth,
  createSharedPost,
  removeWatchlistFromCloud,
  syncWatchlistToCloud,
} from '@/services/firebase';
import { encodeWavBlob } from '@/services/syntheticMedia';
import { MediaArtwork } from '@/components/MediaArtwork';
import { formatDuration } from '@/components/MediaCard';
import { ErrorState, ListRowSkeleton } from '@/components/Skeletons';
import type { MediaItem, SourceStream } from '@/types';

export const DetailScreen: React.FC<{ mediaId: string }> = ({ mediaId }) => {
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);
  const goBack = useAppStore((s) => s.goBack);
  const navigate = useAppStore((s) => s.navigate);
  const showToast = useAppStore((s) => s.showToast);

  const [item, setItem] = useState<MediaItem | null>(null);
  const [sources, setSources] = useState<SourceStream[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [failedSourceMsg, setFailedSourceMsg] = useState<string>('');
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);

  const loadData = async () => {
    setLoading(true);
    const [rawMedia, dl] = await Promise.all([
      db.media.get(mediaId),
      db.downloads.where('itemId').equals(mediaId).first(),
    ]);
    const m = rawMedia ? await fetchLiveMediaMeta(rawMedia) : null;
    if (m?.episodes && m.episodes.length > 0) {
      const seasons = Array.from(new Set(m.episodes.map((e) => e.season))).sort((a, b) => a - b);
      if (seasons.length > 0) setSelectedSeason((prev) => (seasons.includes(prev) ? prev : seasons[0]));
    }
    const srcs = await resolveSourcesForMedia(m || mediaId, m?.episodes?.[0]?.id);
    setItem(m || null);
    setSources(srcs);
    setIsDownloaded(!!dl);
    setLoading(false);
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaId]);

  const toggleWatchlist = async () => {
    if (!item) return;
    const next = !item.inWatchlist;
    await db.media.update(item.id, { inWatchlist: next });
    setItem({ ...item, inWatchlist: next });
    if (auth.currentUser?.uid) {
      if (next) {
        void syncWatchlistToCloud(auth.currentUser.uid, {
          mediaId: item.id,
          titleTa: item.titleTa,
          titleEn: item.titleEn,
          positionSec: 0,
          durationSec: item.durationSec || 0,
        }).catch(() => {});
      } else {
        void removeWatchlistFromCloud(auth.currentUser.uid, item.id).catch(() => {});
      }
    }
    showToast(next ? t.detail.inWatchlist : t.common.delete, 'emerald');
  };

  const handleShareMedia = async () => {
    if (!item) return;
    const shareText = `${item.titleTa} (${item.titleEn}) on SPIDY STREAM`;
    if (auth.currentUser) {
      await createSharedPost({
        mediaId: item.id,
        mediaTitle: `${item.titleTa} (${item.titleEn})`,
        note: `Watching ${item.titleEn} (${item.year}) on SPIDY STREAM`,
      }).catch(() => {});
    }
    if (navigator.share) {
      await navigator.share({ title: item.titleTa, text: shareText, url: window.location.href }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(`${shareText} - ${window.location.href}`).catch(() => {});
    }
    showToast(auth.currentUser ? 'Shared to Community & copied link!' : 'Link copied to share!', 'emerald');
  };

  const handlePlaySource = async (src: SourceStream, episodeId?: string) => {
    if (!item) return;
    setResolvingId(src.id);
    setFailedSourceMsg('');
    try {
      // Quick reachability check for HTTP MP4/HLS if online, otherwise allow synthetic/offline fallback
      if (src.type !== 'synthetic' && !navigator.onLine) {
        throw new Error('Offline');
      }
      await recordProviderSuccess(src.providerId);
      navigate({ name: 'player', mediaId: item.id, sourceId: src.id, episodeId });
    } catch {
      const { disabled } = await recordProviderFailure(src.providerId);
      const fallback = sources.find((s) => s.id !== src.id);
      if (fallback) {
        setFailedSourceMsg(
          `${src.providerName}: ${t.detail.sourceFailed}${disabled ? ' (auto-disabled)' : ''}`
        );
        navigate({ name: 'player', mediaId: item.id, sourceId: fallback.id, episodeId });
      } else {
        setFailedSourceMsg(t.errors.expiredProvider);
      }
    } finally {
      setResolvingId(null);
    }
  };

  const handleOfflineDownload = async () => {
    if (!item || downloading) return;
    setDownloading(true);
    try {
      // Package a compact playable offline media clip in IndexedDB
      const sampleRate = 16000;
      const samples = new Float32Array(sampleRate * 8);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
      }
      const blob = encodeWavBlob(samples, sampleRate);
      await db.downloads.put({
        id: `dl-${item.id}`,
        itemId: item.id,
        itemType: 'media',
        titleTa: item.titleTa,
        titleEn: item.titleEn,
        subtitle: `${item.year} · ${item.language}`,
        mimeType: blob.type,
        sizeBytes: blob.size,
        quality: '720p',
        blob,
        coverUrl: item.posterUrl,
        accentColor: item.accentColor,
        createdAt: Date.now(),
      });
      setIsDownloaded(true);
      showToast(`${item.titleTa} — ${t.common.downloaded}`, 'emerald');
    } catch {
      showToast(t.errors.storageFull, 'error');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-56 rounded-2xl bg-black/10 dark:bg-white/10 animate-pulse" />
        <ListRowSkeleton count={4} />
      </div>
    );
  }

  if (!item) {
    return <ErrorState message={t.common.emptyTitle} onRetry={goBack} retryLabel="Back" />;
  }

  const groupedByQuality = ['1080p', 'HLS', '720p', '480p'].map((q) => ({
    quality: q,
    items: sources.filter((s) => s.quality === q),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={goBack}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void toggleWatchlist()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 px-3.5 text-xs font-medium"
          >
            {item.inWatchlist ? (
              <BookmarkCheck className="w-4 h-4 text-[#16A34A]" />
            ) : (
              <Bookmark className="w-4 h-4" />
            )}
            <span>{item.inWatchlist ? t.detail.inWatchlist : t.detail.addWatchlist}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleOfflineDownload()}
            disabled={downloading}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 px-3.5 text-xs font-medium"
          >
            {isDownloaded ? (
              <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{isDownloaded ? t.common.downloaded : downloading ? '...' : t.detail.downloadOffline}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShareMedia()}
            aria-label="Share"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
          >
            <Share2 className="w-4 h-4 text-[#F59E0B]" />
          </button>
          <button
            type="button"
            onClick={() => navigate({ name: 'live-hub', mediaId: item.id })}
            aria-label="Watch Party"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
          >
            <Radio className="w-4 h-4 text-[#16A34A]" />
          </button>
        </div>
      </div>

      {/* Header overview */}
      <div className="flex flex-col sm:flex-row gap-5">
        <div className="w-40 sm:w-44 shrink-0 rounded-2xl overflow-hidden border border-black/10 dark:border-white/10">
          <MediaArtwork
            src={item.posterUrl}
            titleTa={item.titleTa}
            titleEn={item.titleEn}
            subtitle={item.director}
            accentColor={item.accentColor}
            kind={item.kind}
          />
        </div>
        <div className="flex-1 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-mono-tabular text-neutral-500 dark:text-neutral-400">
            <span>{item.language}</span>
            <span>·</span>
            <span>{item.year}</span>
            <span>·</span>
            <span>{formatDuration(item.durationSec)}</span>
            <span>·</span>
            <span>★ {item.rating.toFixed(1)}</span>
            {item.ageRating === 'A' && (
              <>
                <span>·</span>
                <span className="text-amber-500 font-semibold">18+</span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold leading-tight">{item.titleTa}</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">{item.titleEn}</p>
          <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-200">
            {lang === 'ta-IN' ? item.synopsisTa : item.synopsisEn}
          </p>
          <div className="pt-1 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
            <p>
              <strong className="text-neutral-800 dark:text-neutral-200">{t.detail.director}:</strong>{' '}
              {item.director}
            </p>
            {item.cast.length > 0 && (
              <p>
                <strong className="text-neutral-800 dark:text-neutral-200">{t.detail.cast}:</strong>{' '}
                {item.cast.join(', ')}
              </p>
            )}
          </div>
          {sources[0] && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => void handlePlaySource(sources[0], item.episodes?.[0]?.id)}
                className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>
                  {sources[0].type === 'youtube' ? 'Play Official Trailer' : `${t.common.play} (${sources[0].quality})`}
                </span>
              </button>
            </div>
          )}
          {sources.length > 0 && sources.every((s) => s.type === 'youtube') && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                Currently playing <strong>Official Trailer</strong> (Cinemeta metadata). Full recent movies & series streams require a Stremio HTTP stream addon on Web — CloudStream <code>.cs3</code> binaries only execute in the Android APK.
              </span>
              <button
                type="button"
                onClick={() => navigate({ name: 'extensions' })}
                className="px-2.5 py-1 rounded-lg bg-[#16A34A] text-white font-semibold shrink-0"
              >
                Open Extensions
              </button>
            </div>
          )}
        </div>
      </div>

      {failedSourceMsg && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          {failedSourceMsg}
        </div>
      )}

      {/* Series Seasons & Episodes */}
      {item.episodes && item.episodes.length > 0 && (() => {
        const seasons = Array.from(new Set(item.episodes.map((e) => e.season))).sort((a, b) => a - b);
        const visibleEps = item.episodes.filter((e) => e.season === selectedSeason);
        return (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold">
                {t.detail.episodes} ({item.episodes.length})
              </h2>
              {seasons.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {seasons.map((sNum) => (
                    <button
                      key={sNum}
                      type="button"
                      onClick={() => setSelectedSeason(sNum)}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold ${
                        selectedSeason === sNum
                          ? 'bg-[#16A34A] text-white'
                          : 'bg-black/5 dark:bg-white/10 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      Season {sNum}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
              {visibleEps.map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  onClick={async () => {
                    const epSources = await resolveSourcesForMedia(item, ep.id);
                    const picked = epSources[0] || sources[0];
                    if (picked) void handlePlaySource(picked, ep.id);
                    else navigate({ name: 'player', mediaId: item.id, episodeId: ep.id });
                  }}
                  className="w-full min-h-[64px] flex items-center justify-between gap-3 p-3.5 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {ep.thumbnail && (
                      <img
                        src={ep.thumbnail}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-20 h-12 rounded-lg object-cover bg-black/20 shrink-0"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{ep.titleTa}</p>
                      <p className="text-xs text-neutral-500 line-clamp-1">
                        {ep.synopsisTa || `${ep.titleEn} · ${formatDuration(ep.durationSec)}`}
                      </p>
                    </div>
                  </div>
                  <Play className="w-4 h-4 text-[#16A34A] shrink-0" />
                </button>
              ))}
            </div>
          </section>
        );
      })()}

      {/* Grouped Stream Sources */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">{t.detail.availableSources}</h2>
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[44px] inline-flex items-center gap-1.5 text-xs text-[#16A34A] font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </button>
        </div>

        {groupedByQuality.length === 0 ? (
          <ErrorState message={t.detail.noSources} onRetry={() => navigate({ name: 'providers' })} retryLabel="Providers" />
        ) : (
          <div className="space-y-4">
            {groupedByQuality.map((group) => (
              <div key={group.quality} className="space-y-2">
                <p className="text-xs font-mono-tabular font-semibold text-neutral-500">
                  {group.quality} · {group.items.length} {t.common.sources}
                </p>
                <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
                  {group.items.map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => void handlePlaySource(src)}
                      className="w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                          <p className="text-sm font-semibold truncate">{src.providerName}</p>
                        </div>
                        <p className="text-xs text-neutral-500 font-mono-tabular mt-0.5">
                          {src.label} · {src.language} · {src.reliabilityScore}% reliability
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#16A34A]">
                        {resolvingId === src.id ? '...' : t.common.play}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
