import React, { useCallback, useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { getHistory } from '@/lib/db';
import type { HistoryEntry, MediaItem, Provider } from '@/lib/types';
import { ErrorBanner, PosterCard, PosterGridSkeleton } from '@/components/PosterCard';

interface HomeRow {
  page: number;
  items: MediaItem[];
  error?: string;
}

export const HomePage: React.FC<{
  providers: Provider[];
  activeProvider: Provider | null;
  pluginErrors: Array<{ internalName: string; name: string; error: string }>;
  onSelectProvider: (internalName: string) => void;
  onOpenDetails: (provider: Provider, item: MediaItem) => void;
  onResumeHistory: (entry: HistoryEntry) => void;
  onOpenSettings: () => void;
}> = ({
  providers,
  activeProvider,
  pluginErrors,
  onSelectProvider,
  onOpenDetails,
  onResumeHistory,
  onOpenSettings,
}) => {
  const [rows, setRows] = useState<HomeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    void getHistory().then((list) => setHistory(list.slice(0, 8)));
  }, []);

  const fetchHomeRows = useCallback(async () => {
    if (!activeProvider) {
      setRows([]);
      setFatalError(null);
      return;
    }
    setLoading(true);
    setFatalError(null);
    try {
      const pages = [1, 2, 3];
      const settled = await Promise.allSettled(
        pages.map((p) => activeProvider.home(p))
      );
      const nextRows: HomeRow[] = settled.map((res, idx) => {
        if (res.status === 'fulfilled') {
          return { page: pages[idx], items: res.value };
        }
        return {
          page: pages[idx],
          items: [],
          error: res.reason instanceof Error ? res.reason.message : String(res.reason),
        };
      });
      setRows(nextRows);
      const allFailed = nextRows.every((r) => r.error);
      if (allFailed && nextRows[0]?.error) {
        setFatalError(nextRows[0].error);
      }
    } catch (err) {
      setFatalError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProvider]);

  useEffect(() => {
    void fetchHomeRows();
  }, [fetchHomeRows]);

  const totalItems = rows.reduce((sum, r) => sum + r.items.length, 0);

  return (
    <div className="space-y-6 pb-8">
      {/* Provider Dropdown Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 min-w-[220px] items-center gap-2">
          <label htmlFor="home-provider-select" className="text-xs font-medium text-neutral-400 whitespace-nowrap">
            Provider
          </label>
          <select
            id="home-provider-select"
            value={activeProvider?.internalName || ''}
            onChange={(e) => onSelectProvider(e.target.value)}
            disabled={providers.length === 0}
            className="min-h-[44px] flex-1 max-w-xs rounded-xl border border-white/10 bg-[#121816] px-3 text-sm font-medium text-white focus:border-[#16A34A] focus:outline-none"
          >
            {providers.length === 0 ? (
              <option value="">No enabled providers</option>
            ) : (
              providers.map((p) => (
                <option key={p.internalName} value={p.internalName}>
                  {p.name} ({p.lang})
                </option>
              ))
            )}
          </select>
        </div>

        <button
          type="button"
          onClick={() => void fetchHomeRows()}
          disabled={loading || !activeProvider}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121816] px-4 text-xs font-semibold text-white hover:border-[#16A34A]/60 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Surface any plugin load errors cleanly without breaking UI */}
      {pluginErrors.length > 0 && (
        <div className="space-y-2">
          {pluginErrors.map((pe) => (
            <ErrorBanner
              key={pe.internalName}
              error={`${pe.name}: ${pe.error}`}
              onOpenSettings={onOpenSettings}
            />
          ))}
        </div>
      )}

      {/* Continue Watching (from IndexedDB history) */}
      {history.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold tracking-tight text-white">Continue Watching</h2>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {history.map((entry) => {
              const pct =
                entry.durationSec > 0
                  ? Math.min(100, Math.round((entry.positionSec / entry.durationSec) * 100))
                  : 0;
              return (
                <button
                  key={entry.url}
                  type="button"
                  onClick={() => onResumeHistory(entry)}
                  className="w-48 shrink-0 rounded-2xl border border-white/10 bg-[#121816] p-3 text-left hover:border-[#16A34A]/60 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-white">{entry.title}</span>
                    <Play className="h-4 w-4 shrink-0 text-[#22C55E] fill-current" />
                  </div>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-[#16A34A]" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs font-mono-tabular text-neutral-400">
                    {Math.floor(entry.positionSec / 60)}m {Math.floor(entry.positionSec % 60)}s · {entry.providerInternalName}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* No Active Provider Empty State */}
      {!activeProvider && (
        <div className="rounded-2xl border border-white/10 bg-[#121816] p-8 text-center space-y-3">
          <h2 className="text-base font-semibold text-white">No Active Extensions Enabled</h2>
          <p className="text-sm text-neutral-400">
            Add a repository or enable an installed plugin in Settings &gt; Extensions.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D]"
          >
            Open Extensions
          </button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading && (
        <div className="space-y-6">
          {[1, 2, 3].map((p) => (
            <section key={p} className="space-y-3">
              <div className="h-5 w-32 animate-pulse rounded bg-white/10" />
              <PosterGridSkeleton count={6} />
            </section>
          ))}
        </div>
      )}

      {/* Fatal Error State */}
      {!loading && fatalError && (
        <ErrorBanner
          error={fatalError}
          onRetry={() => void fetchHomeRows()}
          onOpenSettings={onOpenSettings}
        />
      )}

      {/* Empty State when provider returned 0 items across pages 1..3 */}
      {!loading && !fatalError && activeProvider && totalItems === 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#121816] p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-white">No titles returned by {activeProvider.name}</p>
          <p className="text-xs text-neutral-400">Try refreshing or selecting another provider.</p>
        </div>
      )}

      {/* Rows from home(1..3) */}
      {!loading &&
        !fatalError &&
        activeProvider &&
        rows.map((row) => (
          <section key={row.page} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight text-white">
                {activeProvider.name} · Page {row.page}
              </h2>
              <span className="text-xs font-mono-tabular text-neutral-400">
                {row.items.length} titles
              </span>
            </div>

            {row.error ? (
              <ErrorBanner
                error={row.error}
                onRetry={() => void fetchHomeRows()}
                onOpenSettings={onOpenSettings}
              />
            ) : row.items.length === 0 ? (
              <p className="text-xs text-neutral-500">No titles on page {row.page}.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {row.items.map((item) => (
                  <PosterCard
                    key={`${row.page}:${item.url}:${item.title}`}
                    item={item}
                    onClick={() => onOpenDetails(activeProvider, item)}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
    </div>
  );
};
