import React, { useCallback, useEffect, useState } from 'react';
import { Link2, Moon, Play, RefreshCw, Settings, Sun } from 'lucide-react';
import { getCachedHomeRows, getHistory, setCachedHomeRows } from '@/lib/db';
import { getStatusBadgeMeta } from '@/lib/health';
import type {
  HistoryEntry,
  InstalledPlugin,
  MediaItem,
  PluginHealth,
  PluginStatus,
  Provider,
} from '@/lib/types';
import { ErrorBanner, PosterCard, PosterGridSkeleton } from '@/components/PosterCard';

interface HomeRow {
  page: number;
  items: MediaItem[];
  error?: string;
}

export const HomePage: React.FC<{
  providers: Provider[];
  activeProvider: Provider | null;
  skippedPlugins?: Array<{ plugin: InstalledPlugin; health: PluginHealth }>;
  pluginErrors: Array<{
    internalName: string;
    name: string;
    status?: PluginStatus;
    error: string;
  }>;
  isDark: boolean;
  onToggleTheme: () => void;
  onSelectProvider: (internalName: string) => void;
  onOpenDetails: (provider: Provider, item: MediaItem) => void;
  onResumeHistory: (entry: HistoryEntry) => void;
  onPlayDirectStream: (url: string, title?: string) => void;
  onOpenSettings: () => void;
}> = ({
  providers,
  activeProvider,
  skippedPlugins = [],
  pluginErrors,
  isDark,
  onToggleTheme,
  onSelectProvider,
  onOpenDetails,
  onResumeHistory,
  onPlayDirectStream,
  onOpenSettings,
}) => {
  const [rows, setRows] = useState<HomeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [showNetworkInput, setShowNetworkInput] = useState(false);
  const [networkUrl, setNetworkUrl] = useState('');
  const [networkError, setNetworkError] = useState<string | null>(null);

  useEffect(() => {
    void getHistory().then((list) => setHistory(list.slice(0, 8)));
  }, []);

  const fetchHomeRows = useCallback(
    async (forceRefresh = false) => {
      if (!activeProvider) {
        setRows([]);
        setFatalError(null);
        return;
      }

      if (!forceRefresh) {
        const cached = getCachedHomeRows(activeProvider.internalName);
        if (cached) {
          setRows(cached);
          setFatalError(null);
          return;
        }
      }

      setLoading(true);
      setFatalError(null);
      try {
        const pages = [1, 2, 3];
        const settled = await Promise.allSettled(pages.map((p) => activeProvider.home(p)));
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
        } else {
          setCachedHomeRows(activeProvider.internalName, nextRows);
        }
      } catch (err) {
        setFatalError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [activeProvider]
  );

  useEffect(() => {
    void fetchHomeRows(false);
  }, [fetchHomeRows]);

  const handleOpenNetworkStream = (e: React.FormEvent) => {
    e.preventDefault();
    setNetworkError(null);
    try {
      onPlayDirectStream(networkUrl);
      setNetworkUrl('');
      setShowNetworkInput(false);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : String(err));
    }
  };

  const totalItems = rows.reduce((sum, r) => sum + r.items.length, 0);

  return (
    <div className="space-y-6 pb-8">
      {/* Home Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 min-w-[200px] items-center gap-2">
          <label
            htmlFor="home-provider-select"
            className="text-xs font-medium text-slate-600 dark:text-neutral-400 whitespace-nowrap"
          >
            Provider
          </label>
          <select
            id="home-provider-select"
            value={activeProvider?.internalName || ''}
            onChange={(e) => onSelectProvider(e.target.value)}
            disabled={providers.length === 0}
            className="min-h-[44px] flex-1 max-w-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3 text-sm font-medium text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none transition-colors"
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
            {skippedPlugins.map(({ plugin, health }) => {
              const badge = getStatusBadgeMeta(health.status);
              return (
                <option
                  key={`skipped-${plugin.internalName}`}
                  value={plugin.internalName}
                  disabled
                >
                  {badge.emoji} {plugin.name} ({badge.label})
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="home-network-stream-btn"
            onClick={() => setShowNetworkInput((v) => !v)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3.5 text-xs font-semibold text-slate-800 dark:text-white hover:border-[#16A34A]/60 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
            <span>Play URL</span>
          </button>

          <button
            type="button"
            onClick={() => void fetchHomeRows(true)}
            disabled={loading || !activeProvider}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3.5 text-xs font-semibold text-slate-800 dark:text-white hover:border-[#16A34A]/60 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Light Theme' : 'Dark Theme'}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3 text-xs font-semibold text-slate-800 dark:text-white hover:border-[#16A34A]/60 transition-colors whitespace-nowrap shrink-0"
          >
            {isDark ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-slate-700" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="home-settings-btn"
            onClick={onOpenSettings}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-4 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#16A34A]/60 hover:text-[#15803D] dark:hover:text-[#22C55E] transition-colors whitespace-nowrap shrink-0"
          >
            <Settings className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Greyed-out skipped plugins with badges */}
      {skippedPlugins.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {skippedPlugins.map(({ plugin, health }) => {
            const badge = getStatusBadgeMeta(health.status);
            return (
              <button
                key={plugin.internalName}
                type="button"
                onClick={onOpenSettings}
                title={health.detail || badge.label}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/5 px-2.5 py-1 text-xs text-slate-500 dark:text-neutral-400 opacity-65 hover:opacity-100 transition-opacity"
              >
                <span>{badge.emoji}</span>
                <span className="font-medium line-through">{plugin.name}</span>
                <span className="text-[10px]">({badge.label})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Direct Network Stream URL Launcher */}
      {showNetworkInput && (
        <form
          onSubmit={handleOpenNetworkStream}
          className="rounded-2xl border border-[#16A34A]/30 bg-white dark:bg-[#121816] p-4 space-y-3"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Open Network Stream URL
            </h2>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              Play any direct HLS (.m3u8), MP4, or WebM stream link with gestures, subtitles, and proxy fallback.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={networkUrl}
              onChange={(e) => setNetworkUrl(e.target.value)}
              placeholder="https://example.com/stream/master.m3u8"
              aria-label="Network Stream URL"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-3 text-xs font-mono-tabular text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-5 text-xs font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Play Stream</span>
            </button>
          </div>
          {networkError && <p className="text-xs text-red-500">{networkError}</p>}
        </form>
      )}

      {/* Inline Error Cards for Failing Providers */}
      {pluginErrors.length > 0 && (
        <div className="space-y-2">
          {pluginErrors.map((pe) => {
            const badge = pe.status ? getStatusBadgeMeta(pe.status) : null;
            return (
              <ErrorBanner
                key={pe.internalName}
                error={`${badge ? `${badge.emoji} ` : ''}${pe.name}: ${pe.error}`}
                onOpenSettings={onOpenSettings}
              />
            );
          })}
        </div>
      )}

      {/* Continue Watching */}
      {history.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            Continue Watching
          </h2>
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
                  className="w-52 shrink-0 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-3 text-left hover:border-[#16A34A]/60 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {entry.title}
                    </span>
                    <Play className="h-4 w-4 shrink-0 text-[#16A34A] dark:text-[#22C55E] fill-current" />
                  </div>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                    <div className="h-full bg-[#16A34A] transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs font-mono-tabular text-slate-500 dark:text-neutral-400">
                    {Math.floor(entry.positionSec / 60)}m {Math.floor(entry.positionSec % 60)}s ·{' '}
                    {entry.providerInternalName}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* No Active Provider Empty State */}
      {!activeProvider && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-8 text-center space-y-4 shadow-sm dark:shadow-none">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            No Active Extensions Enabled
          </h2>
          <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-neutral-400">
            Add your extension repository or play any direct network stream URL while configuring player preferences, subtitles, and proxy overrides in Settings.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap"
            >
              <Settings className="h-4 w-4" />
              <span>Open Settings &amp; Extensions</span>
            </button>
            <button
              type="button"
              onClick={() => setShowNetworkInput(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-[#EDF2EF] dark:bg-[#0B0F0E] px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-white hover:border-[#16A34A] transition-colors whitespace-nowrap"
            >
              <Link2 className="h-4 w-4 text-[#16A34A] dark:text-[#22C55E]" />
              <span>Open Stream URL</span>
            </button>
          </div>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading && (
        <div className="space-y-6">
          {[1, 2, 3].map((p) => (
            <section key={p} className="space-y-3">
              <div className="h-5 w-32 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
              <PosterGridSkeleton count={6} />
            </section>
          ))}
        </div>
      )}

      {/* Inline Provider Error Card */}
      {!loading && fatalError && activeProvider && (
        <ErrorBanner
          error={`${activeProvider.name}: ${fatalError}`}
          onRetry={() => void fetchHomeRows(true)}
          onOpenSettings={onOpenSettings}
        />
      )}

      {/* Empty State */}
      {!loading && !fatalError && activeProvider && totalItems === 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No titles returned by {activeProvider.name}
          </p>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            Try refreshing or selecting another provider.
          </p>
        </div>
      )}

      {/* Rows from home(1..3) */}
      {!loading &&
        !fatalError &&
        activeProvider &&
        rows.map((row) => (
          <section key={row.page} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                {activeProvider.name} · Page {row.page}
              </h2>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-neutral-400">
                {row.items.length} titles
              </span>
            </div>

            {row.error ? (
              <ErrorBanner
                error={`${activeProvider.name} (Page ${row.page}): ${row.error}`}
                onRetry={() => void fetchHomeRows(true)}
                onOpenSettings={onOpenSettings}
              />
            ) : row.items.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-neutral-500">
                No titles on page {row.page}.
              </p>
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
