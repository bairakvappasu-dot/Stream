import React, { useEffect, useState } from 'react';
import { Search as SearchIcon, X } from 'lucide-react';
import type { MediaItem, Provider } from '@/lib/types';
import { ErrorBanner, PosterCard, PosterGridSkeleton } from '@/components/PosterCard';

interface SearchResultGroup {
  provider: Provider;
  items: MediaItem[];
  error?: string;
}

export const SearchPage: React.FC<{
  providers: Provider[];
  onOpenDetails: (provider: Provider, item: MediaItem) => void;
  onOpenSettings: () => void;
}> = ({ providers, onOpenDetails, onOpenSettings }) => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<SearchResultGroup[]>([]);

  // 500ms debounce on search query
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
        const items = await prov.search(debouncedQuery, 1);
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
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, series, channels..."
            aria-label="Search query"
            className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#121816] pl-10 pr-10 text-sm text-white placeholder:text-neutral-500 focus:border-[#16A34A] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 flex min-h-[36px] min-w-[36px] -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          aria-label="Filter by provider"
          className="min-h-[44px] rounded-xl border border-white/10 bg-[#121816] px-3 text-sm text-white focus:border-[#16A34A] focus:outline-none sm:w-64"
        >
          <option value="all">All Active Providers ({providers.length})</option>
          {providers.map((p) => (
            <option key={p.internalName} value={p.internalName}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {!debouncedQuery ? (
        <div className="rounded-2xl border border-white/10 bg-[#121816] p-8 text-center">
          <p className="text-sm font-medium text-neutral-300">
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
                <h2 className="text-base font-semibold text-white">{g.provider.name}</h2>
                <span className="text-xs font-mono-tabular text-neutral-400">
                  {g.items.length} results
                </span>
              </div>

              {g.error ? (
                <ErrorBanner error={g.error} onOpenSettings={onOpenSettings} />
              ) : g.items.length === 0 ? (
                <p className="text-xs text-neutral-500">No matches from {g.provider.name}.</p>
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
            <div className="rounded-2xl border border-white/10 bg-[#121816] p-8 text-center">
              <p className="text-sm font-medium text-neutral-300">
                No results found for &ldquo;{debouncedQuery}&rdquo;.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
