import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, BookmarkCheck, Film, Play } from 'lucide-react';
import { getWatchlist, toggleWatchlistItem } from '@/lib/db';
import type { MediaItem, Provider } from '@/lib/types';
import { ErrorBanner } from '@/components/PosterCard';

export const DetailsPage: React.FC<{
  provider: Provider;
  item: MediaItem;
  onBack: () => void;
  onPlayEpisode: (provider: Provider, episode: MediaItem, parentTitle: string, parentPoster?: string) => void;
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

  useEffect(() => {
    void getWatchlist().then((list) => {
      setInWatchlist(list.some((w) => w.url === item.url));
    });
  }, [item.url]);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await provider.details(item.url);
      setDetails(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [provider, item.url]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  const handleToggleWatchlist = async () => {
    const { added } = await toggleWatchlistItem(
      { ...item, title: details?.title || item.title },
      provider.internalName
    );
    setInWatchlist(added);
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-[#121816] text-white hover:border-[#16A34A]/60"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => void handleToggleWatchlist()}
          className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-4 text-xs font-semibold whitespace-nowrap ${
            inWatchlist
              ? 'border-[#16A34A] bg-[#16A34A]/15 text-[#22C55E]'
              : 'border-white/10 bg-[#121816] text-white'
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
          <div className="aspect-[2/3] w-40 shrink-0 animate-pulse rounded-2xl bg-white/10" />
          <div className="flex-1 space-y-3">
            <div className="h-7 w-2/3 animate-pulse rounded bg-white/10" />
            <div className="h-4 w-full animate-pulse rounded bg-white/10" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-white/10" />
          </div>
        </div>
      ) : error ? (
        <ErrorBanner
          error={error}
          onRetry={() => void loadDetails()}
          onOpenSettings={onOpenSettings}
        />
      ) : (
        <>
          <div className="flex flex-col gap-5 sm:flex-row">
            <div className="aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-[#121816]">
              {item.poster && !posterFailed ? (
                <img
                  src={item.poster}
                  alt={details?.title || item.title}
                  referrerPolicy="no-referrer"
                  onError={() => setPosterFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Film className="h-8 w-8 text-neutral-500" />
                </div>
              )}
            </div>

            <div className="flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                <span>{provider.name}</span>
                <span aria-hidden="true">·</span>
                <span>{provider.lang}</span>
              </div>
              <h1 className="text-2xl font-bold leading-tight text-white">
                {details?.title || item.title}
              </h1>
              {details?.plot ? (
                <p className="max-w-2xl text-sm leading-relaxed text-neutral-300">
                  {details.plot}
                </p>
              ) : (
                <p className="text-xs text-neutral-500">No plot synopsis provided.</p>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const firstEp = details?.episodes?.[0] || item;
                    onPlayEpisode(
                      provider,
                      firstEp,
                      details?.title || item.title,
                      item.poster
                    );
                  }}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Play</span>
                </button>
              </div>
            </div>
          </div>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                Episodes ({details?.episodes.length || 0})
              </h2>
            </div>

            {!details?.episodes || details.episodes.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#121816] p-6 text-center text-xs text-neutral-400">
                No episodes returned. Use Play above to fetch links directly.
              </div>
            ) : (
              <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#121816]">
                {details.episodes.map((ep, idx) => (
                  <button
                    key={`${ep.url}:${idx}`}
                    type="button"
                    onClick={() =>
                      onPlayEpisode(
                        provider,
                        ep,
                        `${details.title} — ${ep.title}`,
                        ep.poster || item.poster
                      )
                    }
                    className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 text-xs font-mono-tabular text-neutral-500 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate text-sm font-medium text-white">
                        {ep.title}
                      </span>
                    </div>
                    <Play className="h-4 w-4 shrink-0 text-[#22C55E]" />
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
