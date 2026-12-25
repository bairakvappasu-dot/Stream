import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Info,
  Link2,
  ListFilter,
  Magnet,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import {
  getCachedHomeRows,
  getHistory,
  getWatchlist,
  setCachedHomeRows,
  toggleWatchlistItem,
} from '@/lib/db';
import { getStatusBadgeMeta } from '@/lib/health';
import { isTorrentOrMagnet } from '@/lib/torrent';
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
  onOpenSearch: () => void;
  onOpenTorrent: (prefillUrl?: string) => void;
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
  onOpenSearch,
  onOpenTorrent,
  onOpenSettings,
}) => {
  const [rows, setRows] = useState<HomeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [watchlistUrls, setWatchlistUrls] = useState<Set<string>>(new Set());

  const [providerSheetOpen, setProviderSheetOpen] = useState(false);
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [networkUrl, setNetworkUrl] = useState('');
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    void getHistory().then((list) => setHistory(list.slice(0, 12)));
    void getWatchlist().then((list) => setWatchlistUrls(new Set(list.map((w) => w.url))));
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
    setHeroImgFailed(false);
    void fetchHomeRows(false);
  }, [fetchHomeRows]);

  const featuredItem = useMemo<MediaItem | null>(() => {
    for (const r of rows) {
      const withPoster = r.items.find((i) => Boolean(i.poster));
      if (withPoster) return withPoster;
      if (r.items.length > 0) return r.items[0];
    }
    return null;
  }, [rows]);

  const isFeaturedSaved = featuredItem ? watchlistUrls.has(featuredItem.url) : false;

  const handleToggleFeaturedSave = async () => {
    if (!featuredItem || !activeProvider) return;
    const res = await toggleWatchlistItem(featuredItem, activeProvider.internalName);
    setWatchlistUrls(new Set(res.list.map((w) => w.url)));
  };

  const handleOpenNetworkStream = (e: React.FormEvent) => {
    e.preventDefault();
    setNetworkError(null);
    const val = networkUrl.trim();
    if (!val) {
      setNetworkError('Paste a stream URL, magnet:? link, or .torrent URL.');
      return;
    }
    if (isTorrentOrMagnet(val)) {
      setNetworkUrl('');
      setShowUrlModal(false);
      onOpenTorrent(val);
      return;
    }
    try {
      onPlayDirectStream(val);
      setNetworkUrl('');
      setShowUrlModal(false);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : String(err));
    }
  };

  const totalItems = rows.reduce((sum, r) => sum + r.items.length, 0);

  return (
    <div className="relative pb-24 md:pb-12">
      {/* FULL-BLEED CINEMA HERO BANNER (matching attached screenshot) */}
      <section className="relative w-full overflow-hidden bg-slate-950 min-h-[390px] sm:min-h-[440px] md:min-h-[480px] flex flex-col justify-between">
        {/* Hero Background Image or Atmospheric Cinema Backdrop */}
        {featuredItem?.poster && !heroImgFailed ? (
          <img
            src={featuredItem.poster}
            alt={featuredItem.title}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-top opacity-90"
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(59,130,246,0.22),transparent_60%),linear-gradient(180deg,#0f172a_0%,#05070c_65%,#000000_100%)]" />
        )}

        {/* Smooth Scrims fading top icons and bottom seamlessly into canvas */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-[#F6F8F7] via-[#F6F8F7]/65 dark:from-[#000000] dark:via-[#000000]/75 to-transparent" />

        {/* Mobile Floating Top Bar inside Hero (matching Search left, Theme/Profile right) */}
        <div className="relative z-10 flex items-center justify-between px-4 pt-3 md:hidden">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm hover:bg-black/60 transition-colors"
          >
            <Search className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white backdrop-blur-sm"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {/* Hero Spacer on desktop where global header exists */}
        <div className="hidden md:block h-10" />

        {/* Centered Hero Title, Metadata & Action Row */}
        <div className="relative z-10 mx-auto w-full max-w-2xl px-5 pb-6 pt-24 text-center flex flex-col items-center">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] line-clamp-2">
            {featuredItem ? featuredItem.title : 'SPIDY STREAM'}
          </h1>

          <p className="mt-1.5 max-w-lg text-xs sm:text-sm text-slate-700 dark:text-neutral-300 line-clamp-2">
            {featuredItem && activeProvider
              ? `${activeProvider.name} · ${activeProvider.lang?.toUpperCase() || 'HD'} · MX Player Ready`
              : activeProvider
                ? `${activeProvider.name} · Pull or refresh catalog · MX Player default`
                : 'Add an extension repo or paste a magnet / stream URL to start watching'}
          </p>

          {/* 3-Action Bar: + Save  |  [▶ Play]  |  ⓘ Info */}
          <div className="mt-5 flex items-center justify-center gap-7 sm:gap-10">
            {featuredItem && activeProvider ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleToggleFeaturedSave()}
                  className="flex min-w-[52px] flex-col items-center gap-1 text-slate-900 dark:text-white hover:opacity-80 transition-opacity"
                >
                  {isFeaturedSaved ? (
                    <Check className="h-5 w-5 text-[#3B82F6]" />
                  ) : (
                    <Plus className="h-5 w-5" />
                  )}
                  <span className="text-[11px] font-medium">
                    {isFeaturedSaved ? 'Saved' : 'Save'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDetails(activeProvider, featuredItem)}
                  className="inline-flex h-11 min-w-[116px] items-center justify-center gap-2 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-black px-6 text-sm font-bold shadow-lg hover:opacity-90 active:scale-[0.98] transition-all"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Play</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDetails(activeProvider, featuredItem)}
                  className="flex min-w-[52px] flex-col items-center gap-1 text-slate-900 dark:text-white hover:opacity-80 transition-opacity"
                >
                  <Info className="h-5 w-5" />
                  <span className="text-[11px] font-medium">Info</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenTorrent()}
                  className="flex min-w-[52px] flex-col items-center gap-1 text-slate-900 dark:text-white hover:opacity-80 transition-opacity"
                >
                  <Magnet className="h-5 w-5" />
                  <span className="text-[11px] font-medium">Magnet</span>
                </button>

                <button
                  type="button"
                  data-testid="home-settings-btn"
                  onClick={onOpenSettings}
                  className="inline-flex h-11 min-w-[132px] items-center justify-center gap-2 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-black px-6 text-sm font-bold shadow-lg hover:opacity-90 active:scale-[0.98] transition-all"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Repo</span>
                </button>

                <button
                  type="button"
                  data-testid="home-network-stream-btn"
                  onClick={() => setShowUrlModal(true)}
                  className="flex min-w-[52px] flex-col items-center gap-1 text-slate-900 dark:text-white hover:opacity-80 transition-opacity"
                >
                  <Link2 className="h-5 w-5" />
                  <span className="text-[11px] font-medium">Play URL</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Main Content Rows Container */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-6 mt-2">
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

        {/* Continue Watching Horizontal Carousel (matching screenshot) */}
        {history.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                Continue Watching
              </h2>
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label="See more"
                className="p-1 text-slate-600 dark:text-neutral-300 hover:text-black dark:hover:text-white"
              >
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1">
              {history.map((entry) => {
                const pct =
                  entry.durationSec > 0
                    ? Math.min(100, Math.round((entry.positionSec / entry.durationSec) * 100))
                    : 15;
                return (
                  <button
                    key={entry.url}
                    type="button"
                    onClick={() => onResumeHistory(entry)}
                    className="group w-[122px] sm:w-[144px] md:w-[158px] shrink-0 text-left"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#141414]">
                      {entry.poster ? (
                        <img
                          src={entry.poster}
                          alt={entry.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover opacity-90 group-hover:scale-[1.03] transition-transform"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1f2937] to-[#09090b] p-3 text-center text-[11px] text-neutral-400">
                          {entry.title}
                        </div>
                      )}

                      {/* Centered Circular Translucent Play Overlay */}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/85 bg-black/45 text-white backdrop-blur-[2px] group-hover:scale-105 transition-transform">
                          <Play className="h-5 w-5 fill-current ml-0.5" />
                        </div>
                      </div>

                      {/* Thin Progress Bar */}
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                        <div
                          className="h-full bg-[#3B82F6]"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>

                    <p className="mt-1.5 line-clamp-2 text-xs font-medium text-slate-900 dark:text-neutral-200">
                      {entry.title}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Loading Skeletons */}
        {loading && (
          <div className="space-y-6">
            {[1, 2].map((p) => (
              <section key={p} className="space-y-3">
                <div className="h-5 w-36 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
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

        {/* Empty State if active provider returned 0 titles */}
        {!loading && !fatalError && activeProvider && totalItems === 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121212] p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No titles returned by {activeProvider.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              Try refreshing or switching providers using the button below.
            </p>
          </div>
        )}

        {/* Horizontal Catalog Rows from home(1..3) */}
        {!loading &&
          !fatalError &&
          activeProvider &&
          rows.map((row) => {
            if (!row.error && row.items.length === 0) return null;
            const heading =
              row.page === 1
                ? `${activeProvider.name} Highlights`
                : row.page === 2
                  ? `Popular on ${activeProvider.name}`
                  : `More from ${activeProvider.name}`;

            return (
              <section key={row.page} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                    {heading}
                  </h2>
                  <button
                    type="button"
                    onClick={() => void fetchHomeRows(true)}
                    aria-label="Refresh row"
                    className="p-1 text-slate-600 dark:text-neutral-300 hover:text-black dark:hover:text-white"
                  >
                    <ArrowRight className="h-5 w-5" />
                  </button>
                </div>

                {row.error ? (
                  <ErrorBanner
                    error={`${activeProvider.name} (Page ${row.page}): ${row.error}`}
                    onRetry={() => void fetchHomeRows(true)}
                    onOpenSettings={onOpenSettings}
                  />
                ) : (
                  <div className="flex gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1">
                    {row.items.map((item) => (
                      <PosterCard
                        key={`${row.page}:${item.url}:${item.title}`}
                        item={item}
                        compact
                        onClick={() => onOpenDetails(activeProvider, item)}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
      </div>

      {/* Floating Bottom-Right Provider Switcher Pill (matching ≡ Netflix button in screenshot) */}
      <button
        type="button"
        data-testid="floating-provider-btn"
        onClick={() => setProviderSheetOpen(true)}
        className="fixed right-4 bottom-20 md:bottom-6 z-30 inline-flex h-12 items-center gap-2.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#1C1C1E]/95 px-4 text-sm font-semibold text-slate-900 dark:text-white shadow-2xl backdrop-blur-md hover:border-[#3B82F6]/60 active:scale-[0.98] transition-all"
      >
        <ListFilter className="h-4 w-4 text-slate-700 dark:text-neutral-200" />
        <span className="max-w-[140px] truncate">
          {activeProvider ? activeProvider.name : 'Providers'}
        </span>
      </button>

      {/* Provider Switcher Bottom Sheet / Modal */}
      {providerSheetOpen && (
        <div
          onClick={() => setProviderSheetOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141414] p-5 space-y-4 max-h-[80vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Select Provider
              </h2>
              <button
                type="button"
                onClick={() => setProviderSheetOpen(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-slate-600 dark:text-neutral-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setProviderSheetOpen(false);
                  setShowUrlModal(true);
                }}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-black text-xs font-bold"
              >
                <Link2 className="h-4 w-4" />
                <span>Play URL / Magnet</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProviderSheetOpen(false);
                  void fetchHomeRows(true);
                }}
                disabled={!activeProvider || loading}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3.5 text-xs font-semibold text-slate-800 dark:text-white disabled:opacity-40"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            <div className="overflow-y-auto space-y-1.5 pr-1">
              {providers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-5 text-center space-y-3">
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    No active providers installed yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setProviderSheetOpen(false);
                      onOpenSettings();
                    }}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white"
                  >
                    <Settings className="h-4 w-4" />
                    <span>Add Repo in Settings</span>
                  </button>
                </div>
              ) : (
                providers.map((p) => {
                  const isActive = p.internalName === activeProvider?.internalName;
                  return (
                    <button
                      key={p.internalName}
                      type="button"
                      onClick={() => {
                        onSelectProvider(p.internalName);
                        setProviderSheetOpen(false);
                      }}
                      className={`w-full min-h-[48px] flex items-center justify-between rounded-xl px-3.5 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA] border border-[#3B82F6]/40'
                          : 'hover:bg-black/5 dark:hover:bg-white/5 text-slate-900 dark:text-neutral-200 border border-transparent'
                      }`}
                    >
                      <span className="truncate">
                        {p.name} <span className="text-xs opacity-60">({p.lang})</span>
                      </span>
                      {isActive && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })
              )}

              {skippedPlugins.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-neutral-500 px-1">
                    Skipped / Disabled
                  </p>
                  {skippedPlugins.map(({ plugin, health }) => {
                    const badge = getStatusBadgeMeta(health.status);
                    return (
                      <button
                        key={plugin.internalName}
                        type="button"
                        onClick={() => {
                          setProviderSheetOpen(false);
                          onOpenSettings();
                        }}
                        className="w-full min-h-[42px] flex items-center justify-between rounded-xl px-3 text-xs text-slate-500 dark:text-neutral-400 opacity-70 hover:opacity-100"
                      >
                        <span className="truncate line-through">
                          {badge.emoji} {plugin.name}
                        </span>
                        <span className="text-[10px] shrink-0">{badge.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Play Direct URL / Magnet Modal */}
      {showUrlModal && (
        <div
          onClick={() => setShowUrlModal(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleOpenNetworkStream}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141414] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Play URL or Magnet
              </h2>
              <button
                type="button"
                onClick={() => setShowUrlModal(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-slate-600 dark:text-neutral-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              value={networkUrl}
              onChange={(e) => setNetworkUrl(e.target.value)}
              placeholder="https://.../master.m3u8, .mp4, or magnet:?xt=..."
              aria-label="Stream URL or magnet link"
              className="min-h-[46px] w-full rounded-xl border border-slate-200 dark:border-white/15 bg-[#EDF2EF] dark:bg-[#0A0A0A] px-3.5 text-xs font-mono-tabular text-slate-900 dark:text-white focus:border-[#3B82F6] focus:outline-none"
            />
            {networkError && <p className="text-xs text-red-500">{networkError}</p>}
            <button
              type="submit"
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-black text-sm font-bold"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Open Stream</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
