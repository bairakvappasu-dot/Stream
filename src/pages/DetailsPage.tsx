import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Film,
  Loader2,
  Play,
  Server,
} from 'lucide-react';
import {
  getCachedDetails,
  getWatchlist,
  setCachedDetails,
  toggleWatchlistItem,
} from '@/lib/db';
import { formatServerInfo } from '@/lib/playerPreferences';
import type { MediaItem, Provider, StreamLink } from '@/lib/types';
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
  onOpenSettings: () => void;
}> = ({ provider, item, onBack, onPlayEpisode, onOpenSettings }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<{
    title: string;
    plot?: string;
    episodes: MediaItem[];
  } | null>(null);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  const [serverTargetEpisode, setServerTargetEpisode] = useState<MediaItem | null>(null);
  const [serverLinks, setServerLinks] = useState<StreamLink[] | null>(null);
  const [loadingServers, setLoadingServers] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    void getWatchlist().then((list) => {
      setInWatchlist(list.some((w) => w.url === item.url));
    });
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

  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] text-slate-900 dark:text-white hover:border-[#16A34A]/60 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => void handleToggleWatchlist()}
          className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-4 text-xs font-semibold whitespace-nowrap transition-colors ${
            inWatchlist
              ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#15803D] dark:text-[#22C55E]'
              : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] text-slate-900 dark:text-white hover:border-slate-300 dark:hover:border-white/25'
          }`}
        >
          {inWatchlist ? (
            <BookmarkCheck className="h-4 w-4" />
          ) : (
            <Bookmark className="h-4 w-4" />
          )}
          <span>{inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}</span>
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col gap-5 sm:flex-row">
          <div className="aspect-[2/3] w-40 shrink-0 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/10" />
          <div className="flex-1 space-y-3">
            <div className="h-7 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
            <div className="h-4 w-full animate-pulse rounded bg-slate-200 dark:bg-white/10" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
          </div>
        </div>
      ) : error ? (
        <ErrorBanner
          error={error}
          onRetry={() => void loadDetails(true)}
          onOpenSettings={onOpenSettings}
        />
      ) : (
        <>
          <div className="flex flex-col gap-5 sm:flex-row">
            <div className="aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816]">
              {item.poster && !posterFailed ? (
                <img
                  src={item.poster}
                  alt={parentTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setPosterFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Film className="h-8 w-8 text-slate-400 dark:text-neutral-500" />
                </div>
              )}
            </div>

            <div className="flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
                <span>{provider.name}</span>
                <span aria-hidden="true">·</span>
                <span>{provider.lang}</span>
              </div>
              <h1 className="text-2xl font-bold leading-tight text-slate-900 dark:text-white">
                {parentTitle}
              </h1>
              {details?.plot ? (
                <p className="max-w-2xl text-sm leading-relaxed text-slate-700 dark:text-neutral-300">
                  {details.plot}
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-neutral-500">
                  No plot synopsis provided.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const firstEp = episodesList[0] || item;
                    onPlayEpisode(
                      provider,
                      firstEp,
                      firstEp.url !== item.url ? `${parentTitle} — ${firstEp.title}` : parentTitle,
                      firstEp.poster || item.poster,
                      episodesList,
                      parentTitle
                    );
                  }}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Play</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const firstEp = episodesList[0] || item;
                    void handleFetchServersFor(firstEp);
                  }}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#121816] px-4 py-2.5 text-sm font-semibold text-slate-900 dark:text-white hover:border-[#16A34A]/60 transition-colors whitespace-nowrap"
                >
                  <Server className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
                  <span>Choose Server</span>
                </button>
              </div>
            </div>
          </div>

          {serverTargetEpisode && (
            <section className="rounded-2xl border border-[#16A34A]/30 bg-white dark:bg-[#121816] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Servers · {serverTargetEpisode.title || parentTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Pick a server to launch playback directly, or switch servers anytime inside the player.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setServerTargetEpisode(null)}
                  className="min-h-[36px] rounded-lg px-3 text-xs text-slate-500 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white"
                >
                  Close
                </button>
              </div>

              {loadingServers ? (
                <div className="flex items-center gap-2 py-3 text-xs text-slate-600 dark:text-neutral-300">
                  <Loader2 className="h-4 w-4 animate-spin text-[#16A34A] dark:text-[#22C55E]" />
                  <span>Extracting servers from {provider.name}...</span>
                </div>
              ) : serverError ? (
                <ErrorBanner
                  error={serverError}
                  onRetry={() => void handleFetchServersFor(serverTargetEpisode)}
                  onOpenSettings={onOpenSettings}
                />
              ) : !serverLinks || serverLinks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  No playable servers returned.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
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
                        className="flex min-h-[54px] items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3.5 py-2.5 text-left hover:border-[#16A34A] transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {info.serverName}
                          </p>
                          <p className="truncate text-[11px] font-mono-tabular text-slate-500 dark:text-neutral-400">
                            {info.qualityLabel} · {info.formatLabel} · {info.host}
                          </p>
                        </div>
                        <Play className="h-4 w-4 shrink-0 text-[#16A34A] dark:text-[#22C55E]" />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Episodes ({episodesList.length})
              </h2>
            </div>

            {episodesList.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
                No episodes returned. Use Play or Choose Server above to fetch links directly.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816]">
                {episodesList.map((ep, idx) => (
                  <div
                    key={`${ep.url}:${idx}`}
                    className="flex min-h-[56px] items-center justify-between gap-2 px-4 py-2 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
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
                      className="flex min-h-[44px] flex-1 items-center gap-3 min-w-0 text-left"
                    >
                      <span className="w-7 text-xs font-mono-tabular text-slate-400 dark:text-neutral-500 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#22C55E]">
                        {ep.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleFetchServersFor(ep)}
                        title="Choose Server"
                        className="min-h-[38px] rounded-lg border border-slate-200 dark:border-white/10 px-2.5 text-[11px] font-medium text-slate-600 dark:text-neutral-300 hover:border-[#16A34A]/60 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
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
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-[#16A34A] dark:text-[#22C55E] hover:bg-slate-100 dark:hover:bg-white/10"
                      >
                        <Play className="h-4 w-4 fill-current" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
