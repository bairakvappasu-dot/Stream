import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Cast,
  Film,
  Heart,
  Loader2,
  Play,
  Search,
  Server,
  Share2,
} from 'lucide-react';
import {
  getCachedDetails,
  getHistoryEntry,
  getWatchlist,
  setCachedDetails,
  toggleWatchlistItem,
} from '@/lib/db';
import { formatClock, formatServerInfo } from '@/lib/playerPreferences';
import type { HistoryEntry, MediaItem, Provider, StreamLink } from '@/lib/types';
import { ErrorBanner } from '@/components/PosterCard';

export const DetailsPage: React.FC<{
  provider: Provider;
  item: MediaItem;
  onBack: () => void;
  onPlayEpisode: (
    provider: Provider,
    episode: MediaItem,
    title: string,
    poster?: string,
    episodes?: MediaItem[],
    parentTitle?: string,
    initialServerIndex?: number
  ) => void;
  onOpenSearch?: () => void;
  onOpenSettings: () => void;
}> = ({ provider, item, onBack, onPlayEpisode, onOpenSearch, onOpenSettings }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<{
    title: string;
    plot?: string;
    episodes: MediaItem[];
  } | null>(null);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [historyEntry, setHistoryEntry] = useState<HistoryEntry | null>(null);
  const [shareNotice, setShareNotice] = useState(false);

  const [serverTargetEpisode, setServerTargetEpisode] = useState<MediaItem | null>(null);
  const [serverLinks, setServerLinks] = useState<StreamLink[] | null>(null);
  const [loadingServers, setLoadingServers] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    void getWatchlist().then((list) => {
      setInWatchlist(list.some((w) => w.url === item.url));
    });
    void getHistoryEntry(item.url).then((hit) => setHistoryEntry(hit || null));
  }, [item.url]);

  const loadDetails = useCallback(
    async (forceRefresh = false) => {
      const cacheKey = `${provider.internalName}:${item.url}`;
      if (!forceRefresh) {
        const cached = getCachedDetails(cacheKey);
        if (cached) {
          setDetails(cached);
          setLoading(false);
          setError(null);
          return;
        }
      }

      setLoading(true);
      setError(null);
      try {
        const res = await provider.details(item.url);
        setDetails(res);
        setCachedDetails(cacheKey, res);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [provider, item.url]
  );

  useEffect(() => {
    void loadDetails(false);
  }, [loadDetails]);

  const handleToggleWatchlist = async () => {
    const { added } = await toggleWatchlistItem(
      { ...item, title: details?.title || item.title },
      provider.internalName
    );
    setInWatchlist(added);
  };

  const handleShare = async () => {
    const shareText = `${details?.title || item.title}\n${item.url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: details?.title || item.title, url: item.url });
        return;
      }
      await navigator.clipboard?.writeText(shareText);
    } catch {
      // ignore cancelled share
    }
    setShareNotice(true);
    window.setTimeout(() => setShareNotice(false), 1800);
  };

  const handleFetchServersFor = async (ep: MediaItem) => {
    setServerTargetEpisode(ep);
    setLoadingServers(true);
    setServerError(null);
    setServerLinks(null);
    try {
      const links = await provider.links(ep.url);
      setServerLinks(links);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingServers(false);
    }
  };

  const parentTitle = details?.title || item.title;
  const episodesList = details?.episodes || [];
  const firstEp = episodesList[0] || item;

  const resumeLabel =
    historyEntry && historyEntry.positionSec > 10
      ? historyEntry.durationSec > historyEntry.positionSec
        ? `${Math.max(1, Math.round((historyEntry.durationSec - historyEntry.positionSec) / 60))}m remaining`
        : `Resume ${formatClock(historyEntry.positionSec)}`
      : 'Play';

  return (
    <div className="min-h-screen bg-white dark:bg-[#000000] text-black dark:text-white pb-24">
      {/* FULL-BLEED BACKDROP HERO (matching Image 2) */}
      <div className="relative w-full aspect-[16/10] sm:aspect-[21/9] max-h-[380px] overflow-hidden bg-neutral-900">
        {item.poster && !posterFailed ? (
          <img
            src={item.poster}
            alt={parentTitle}
            referrerPolicy="no-referrer"
            onError={() => setPosterFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#141414]">
            <Film className="h-12 w-12 text-neutral-600" />
          </div>
        )}

        {/* Top & Bottom Dark Scrims */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/80 via-black/35 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white via-white/40 dark:from-[#000000] dark:via-[#000000]/55 to-transparent" />

        {/* Floating Top Action Row */}
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-3 sm:px-6 pt-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => void handleFetchServersFor(firstEp)}
              aria-label="Servers"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70"
            >
              <Cast className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleToggleWatchlist()}
              aria-label={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70"
            >
              <Heart className={`h-4 w-4 ${inWatchlist ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Share"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70"
            >
              <Share2 className="h-4 w-4" />
            </button>
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label="Search"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70"
              >
                <Search className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Details Stack (pure B&W matching Image 2) */}
      <div className="mx-auto max-w-4xl px-4 sm:px-6 pt-3 space-y-5">
        {shareNotice && (
          <p className="text-xs font-mono-tabular text-neutral-500">Link copied.</p>
        )}

        {loading ? (
          <div className="space-y-4 py-4">
            <div className="h-6 w-2/3 animate-pulse rounded bg-neutral-200 dark:bg-white/10" />
            <div className="h-4 w-full animate-pulse rounded bg-neutral-200 dark:bg-white/10" />
            <div className="h-12 w-full animate-pulse rounded-lg bg-neutral-200 dark:bg-white/10" />
          </div>
        ) : error ? (
          <ErrorBanner
            error={error}
            onRetry={() => void loadDetails(true)}
            onOpenSettings={onOpenSettings}
          />
        ) : (
          <>
            {/* Source badge + title + quiet metadata */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="rounded-md border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-[#1A1A1A] px-2.5 py-1 font-semibold text-black dark:text-white">
                  {provider.name}
                </span>
                <span className="text-neutral-500 dark:text-neutral-400">
                  {episodesList.length > 1 ? `Series · ${episodesList.length} eps` : 'Movie'}
                </span>
                {provider.lang && (
                  <span className="text-neutral-500 dark:text-neutral-400 uppercase">
                    {provider.lang}
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-black dark:text-white">
                {parentTitle}
              </h1>

              {details?.plot && (
                <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  {details.plot}
                </p>
              )}
            </div>

            {/* Full-Width Stacked Buttons (matching Image 2 exactly!) */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  onPlayEpisode(
                    provider,
                    firstEp,
                    firstEp.url !== item.url ? `${parentTitle} — ${firstEp.title}` : parentTitle,
                    firstEp.poster || item.poster,
                    episodesList,
                    parentTitle
                  )
                }
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-black text-white dark:bg-white dark:text-black text-sm font-bold hover:opacity-90 active:scale-[0.99] transition-all"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{resumeLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleFetchServersFor(firstEp)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-[#141414] text-black dark:text-white text-sm font-semibold hover:opacity-85 active:scale-[0.99] transition-all"
              >
                <Server className="h-4 w-4" />
                <span>Servers</span>
              </button>
            </div>

            {/* Servers List Panel */}
            {serverTargetEpisode && (
              <section className="rounded-xl border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-[#111111] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold">
                    Servers · {serverTargetEpisode.title || parentTitle}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setServerTargetEpisode(null)}
                    className="text-xs text-neutral-500 hover:text-black dark:hover:text-white"
                  >
                    Close
                  </button>
                </div>

                {loadingServers ? (
                  <div className="flex items-center gap-2 py-2 text-xs text-neutral-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading servers...</span>
                  </div>
                ) : serverError ? (
                  <ErrorBanner
                    error={serverError}
                    onRetry={() => void handleFetchServersFor(serverTargetEpisode)}
                    onOpenSettings={onOpenSettings}
                  />
                ) : !serverLinks || serverLinks.length === 0 ? (
                  <p className="text-xs text-neutral-500 text-center py-2">No Links Found</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {serverLinks.map((lnk, idx) => {
                      const info = formatServerInfo(lnk, idx);
                      return (
                        <button
                          key={`${lnk.url}:${idx}`}
                          type="button"
                          onClick={() =>
                            onPlayEpisode(
                              provider,
                              serverTargetEpisode,
                              serverTargetEpisode.url !== item.url
                                ? `${parentTitle} — ${serverTargetEpisode.title}`
                                : parentTitle,
                              serverTargetEpisode.poster || item.poster,
                              episodesList,
                              parentTitle,
                              idx
                            )
                          }
                          className="flex min-h-[52px] items-center justify-between gap-3 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#1A1A1A] px-3.5 py-2 text-left hover:border-black dark:hover:border-white transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{info.serverName}</p>
                            <p className="truncate text-[11px] font-mono-tabular text-neutral-500">
                              {info.qualityLabel} · {info.formatLabel}
                            </p>
                          </div>
                          <Play className="h-4 w-4 shrink-0 fill-current" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Episodes List */}
            {episodesList.length > 0 && (
              <section className="space-y-2.5 pt-2">
                <h2 className="text-sm font-bold text-black dark:text-white">
                  Episodes ({episodesList.length})
                </h2>
                <div className="divide-y divide-black/10 dark:divide-white/10 rounded-xl border border-black/10 dark:border-white/10 bg-neutral-50 dark:bg-[#0E0E0E]">
                  {episodesList.map((ep, idx) => (
                    <div
                      key={`${ep.url}:${idx}`}
                      className="flex min-h-[54px] items-center justify-between gap-2 px-3.5 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onPlayEpisode(
                            provider,
                            ep,
                            `${parentTitle} — ${ep.title}`,
                            ep.poster || item.poster,
                            episodesList,
                            parentTitle
                          )
                        }
                        className="flex flex-1 items-center gap-3 min-w-0 text-left min-h-[42px]"
                      >
                        <span className="w-7 text-xs font-mono-tabular text-neutral-500 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate text-sm font-medium">{ep.title}</span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleFetchServersFor(ep)}
                          className="min-h-[34px] rounded-lg border border-black/15 dark:border-white/15 px-2.5 text-[11px] font-medium hover:border-black dark:hover:border-white"
                        >
                          Servers
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPlayEpisode(
                              provider,
                              ep,
                              `${parentTitle} — ${ep.title}`,
                              ep.poster || item.poster,
                              episodesList,
                              parentTitle
                            )
                          }
                          aria-label={`Play ${ep.title}`}
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                        >
                          <Play className="h-4 w-4 fill-current" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {/* Bottom-Right Floating Bookmark Toggle Button (matching Image 2) */}
      <button
        type="button"
        onClick={() => void handleToggleWatchlist()}
        aria-label={inWatchlist ? 'Remove bookmark' : 'Bookmark'}
        className="fixed right-4 bottom-5 z-30 flex h-12 w-12 items-center justify-center rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#1A1A1A] text-black dark:text-white shadow-xl active:scale-95 transition-transform"
      >
        <Bookmark className={`h-5 w-5 ${inWatchlist ? 'fill-current' : ''}`} />
      </button>
    </div>
  );
};
