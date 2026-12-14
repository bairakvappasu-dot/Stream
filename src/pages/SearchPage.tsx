import React, { useEffect, useState } from 'react';
import { Search as SearchIcon, X } from 'lucide-react';
import { getStatusBadgeMeta } from '@/lib/health';
import type { InstalledPlugin, MediaItem, PluginHealth, Provider } from '@/lib/types';
import { ErrorBanner, PosterCard, PosterGridSkeleton } from '@/components/PosterCard';

interface SearchResultGroup {
  provider: Provider;
  items: MediaItem[];
  error?: string;
}

export const SearchPage: React.FC<{
  providers: Provider[];
  skippedPlugins?: Array<{ plugin: InstalledPlugin; health: PluginHealth }>;
  onOpenDetails: (provider: Provider, item: MediaItem) => void;
  onOpenSettings: () => void;
}> = ({ providers, skippedPlugins = [], onOpenDetails, onOpenSettings }) => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<SearchResultGroup[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 500);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    const targetProviders =
      providerFilter === 'all'
        ? providers
        : providers.filter((p) => p.internalName === providerFilter);

    if (!debouncedQuery || targetProviders.length === 0) {
      setGroups([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    void Promise.allSettled(
      targetProviders.map(async (prov) => {
        const rawItems = await prov.search(debouncedQuery, 1);
        const qNorm = debouncedQuery.toLowerCase().replace(/[^a-z0-9]/g, '');
        const items = [...rawItems].sort((a, b) => {
          const aNorm = a.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          const bNorm = b.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          const aScore = aNorm === qNorm ? 0 : aNorm.startsWith(qNorm) ? 1 : aNorm.includes(qNorm) ? 2 : 3;
          const bScore = bNorm === qNorm ? 0 : bNorm.startsWith(qNorm) ? 1 : bNorm.includes(qNorm) ? 2 : 3;
          return aScore - bScore;
        });
        return { provider: prov, items };
      })
    ).then((settled) => {
      if (!active) return;
      const nextGroups: SearchResultGroup[] = settled.map((res, idx) => {
        const prov = targetProviders[idx];
        if (res.status === 'fulfilled') {
          return res.value;
        }
        return {
          provider: prov,
          items: [],
          error: res.reason instanceof Error ? res.reason.message : String(res.reason),
        };
      });
      setGroups(nextGroups);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [debouncedQuery, providerFilter, providers]);

  const totalResults = groups.reduce((acc, g) => acc + g.items.length, 0);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-neutral-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, series, channels..."
            aria-label="Search query"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] pl-10 pr-10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:border-[#16A34A] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 flex min-h-[36px] min-w-[36px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          aria-label="Filter by provider"
          className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] px-3 text-sm text-slate-900 dark:text-white focus:border-[#16A34A] focus:outline-none sm:w-64"
        >
          <option value="all">All Active Providers ({providers.length})</option>
          {providers.map((p) => (
            <option key={p.internalName} value={p.internalName}>
              {p.name}
            </option>
          ))}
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

      {/* Greyed skipped providers */}
      {skippedPlugins.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {skippedPlugins.map(({ plugin, health }) => {
            const badge = getStatusBadgeMeta(health.status);
            return (
              <button
                key={plugin.internalName}
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/5 px-2.5 py-1 text-xs text-slate-500 dark:text-neutral-400 opacity-65 hover:opacity-100"
              >
                <span>{badge.emoji}</span>
                <span className="line-through">{plugin.name}</span>
                <span className="text-[10px]">({badge.label})</span>
              </button>
            );
          })}
        </div>
      )}

      {!debouncedQuery ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-8 text-center">
          <p className="text-sm font-medium text-slate-600 dark:text-neutral-300">
            Type a title to search across enabled providers (500ms debounce).
          </p>
        </div>
      ) : loading ? (
        <PosterGridSkeleton count={6} />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.provider.internalName} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {g.provider.name}
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500 dark:text-neutral-400">
                  {g.items.length} results
                </span>
              </div>

              {g.error ? (
                <ErrorBanner
                  error={`${g.provider.name}: ${g.error}`}
                  onOpenSettings={onOpenSettings}
                />
              ) : g.items.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-neutral-500">
                  No matches from {g.provider.name}.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {g.items.map((item) => (
                    <PosterCard
                      key={`${g.provider.internalName}:${item.url}:${item.title}`}
                      item={item}
                      onClick={() => onOpenDetails(g.provider, item)}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}

          {groups.every((g) => !g.error) && totalResults === 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121816] p-8 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-neutral-300">
                No results found for &ldquo;{debouncedQuery}&rdquo;.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
