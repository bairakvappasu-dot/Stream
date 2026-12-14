import React, { useEffect, useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import {
  clearHistory,
  getHistory,
  getWatchlist,
  toggleWatchlistItem,
} from '@/lib/db';
import type { HistoryEntry, MediaItem, Provider, WatchlistEntry } from '@/lib/types';
import { PosterCard } from '@/components/PosterCard';

export const LibraryPage: React.FC<{
  providers: Provider[];
  onOpenDetails: (provider: Provider, item: MediaItem) => void;
  onResumeHistory: (entry: HistoryEntry) => void;
}> = ({ providers, onOpenDetails, onResumeHistory }) => {
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const load = async () => {
    const [w, h] = await Promise.all([getWatchlist(), getHistory()]);
    setWatchlist(w);
    setHistory(h);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-8 pb-8">
      {/* Watchlist */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Watchlist ({watchlist.length})
          </h2>
        </div>

        {watchlist.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
            No saved items in your watchlist yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {watchlist.map((w) => {
              const prov =
                providers.find((p) => p.internalName === w.providerInternalName) || providers[0];
              return (
                <div key={w.url} className="space-y-1.5">
                  <PosterCard
                    item={w}
                    subtitle={w.providerInternalName}
                    onClick={() => {
                      if (prov) onOpenDetails(prov, w);
                    }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleWatchlistItem(w, w.providerInternalName);
                      await load();
                    }}
                    className="min-h-[36px] w-full rounded-lg border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-neutral-400 hover:text-red-500 dark:hover:text-red-400"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Watch History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Watch History ({history.length})
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await clearHistory();
                await load();
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 px-3 text-xs text-red-500 dark:text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
            No playback history recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816]">
            {history.map((h) => (
              <button
                key={h.url}
                type="button"
                onClick={() => onResumeHistory(h)}
                className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                    {h.title}
                  </p>
                  <p className="mt-0.5 text-xs font-mono-tabular text-slate-500 dark:text-neutral-400">
                    {Math.floor(h.positionSec / 60)}m {Math.floor(h.positionSec % 60)}s · {h.providerInternalName}
                  </p>
                </div>
                <Play className="h-4 w-4 shrink-0 text-[#16A34A] dark:text-[#22C55E]" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
