import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Search, Sparkles, XCircle } from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import {
  ensureMediaPersisted,
  searchAcrossProviders,
  type MergedSearchResult,
  type ProviderSearchReport,
} from '@/services/streamingEngine';
import { geminiTamilNaturalSearch } from '@/services/geminiService';
import { MediaCard } from '@/components/MediaCard';
import { CardRailSkeleton, EmptyState, ErrorState } from '@/components/Skeletons';

export const SearchScreen: React.FC<{ initialQuery?: string; aiQuery?: string }> = ({
  initialQuery = '',
  aiQuery,
}) => {
  const settings = useAppStore((s) => s.settings);
  const goBack = useAppStore((s) => s.goBack);
  const navigate = useAppStore((s) => s.navigate);
  const t = useStrings(settings.lang);

  const [query, setQuery] = useState(aiQuery || initialQuery);
  const [kind, setKind] = useState<string>('all');
  const [decade, setDecade] = useState<string>('all');
  const [tamilOnly, setTamilOnly] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [aiBanner, setAiBanner] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [results, setResults] = useState<MergedSearchResult[]>([]);
  const [reports, setReports] = useState<ProviderSearchReport[]>([]);

  const executeSearch = async (q: string, overrideKind = kind, overrideDecade = decade) => {
    setLoading(true);
    setError('');
    try {
      const res = await searchAcrossProviders(q, {
        kind: overrideKind,
        yearDecade: overrideDecade,
        tamilOnly,
        offlineOnly: settings.offlineOnly,
        tmdbApiKey: settings.tmdbApiKey,
      });
      setResults(res.results);
      setReports(res.reports);
    } catch {
      setError(t.errors.noNetwork);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void executeSearch(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, decade, tamilOnly]);

  const handleAiSearch = async () => {
    if (!query.trim()) return;
    setAiBusy(true);
    setAiBanner('');
    try {
      const allMedia = await db.media.toArray();
      const parsed = await geminiTamilNaturalSearch(
        query,
        allMedia.map((m) => `${m.titleTa} (${m.titleEn}, ${m.year}, ${m.cast.join(', ')})`)
      );
      setAiBanner(parsed.tamilSummary);
      const nextKind = parsed.kind || 'all';
      const nextDecade = parsed.decade || 'all';
      setKind(nextKind);
      setDecade(nextDecade);
      const kw = parsed.keywords?.[0] || '';
      await executeSearch(kw, nextKind, nextDecade);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'GEMINI_NOT_CONFIGURED') {
        setAiBanner('Settings > Secrets-ல் GEMINI_API_KEY சேர்க்கவும். உள்ளூர் தேடல் முடிவுகள் காட்டப்படுகின்றன.');
      } else {
        setAiBanner('AI தேடல் இப்போது கிடைக்கவில்லை. உள்ளூர் தேடல் முடிவுகள் காட்டப்படுகின்றன.');
      }
      await executeSearch(query);
    } finally {
      setAiBusy(false);
    }
  };

  const kinds = [
    { id: 'all', label: t.common.all },
    { id: 'movie', label: t.common.movies },
    { id: 'series', label: t.common.series },
    { id: 'short', label: t.common.shorts },
    { id: 'podcast', label: t.common.podcasts },
    { id: 'audiobook', label: t.common.audiobooks },
  ];

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSearch(query);
          }}
          className="flex-1 flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.common.searchPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] pl-10 pr-3 text-sm focus:outline-none focus:border-[#16A34A]"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleAiSearch()}
            disabled={aiBusy}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>{aiBusy ? '...' : 'AI'}</span>
          </button>
        </form>
      </div>

      {/* Interactive filter controls */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {kinds.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => setKind(k.id)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              kind === k.id
                ? 'bg-[#16A34A] text-white'
                : 'bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 hover:bg-black/10 dark:hover:bg-white/10'
            }`}
          >
            {k.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setDecade(decade === '90s' ? 'all' : '90s')}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            decade === '90s'
              ? 'bg-[#F59E0B] text-black'
              : 'bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300'
          }`}
        >
          90s Classics
        </button>
        <button
          type="button"
          onClick={() => setTamilOnly((v) => !v)}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            tamilOnly
              ? 'bg-emerald-950/60 text-[#22C55E] border border-[#16A34A]/40'
              : 'bg-black/5 dark:bg-white/5 text-neutral-600 dark:text-neutral-300'
          }`}
        >
          {t.common.tamilOnly}
        </button>
      </div>

      {aiBanner && (
        <div className="rounded-xl border border-[#16A34A]/30 bg-[#16A34A]/10 px-4 py-3 text-xs text-neutral-800 dark:text-neutral-100">
          <span className="font-semibold text-[#16A34A]">Gemini: </span>
          {aiBanner}
        </div>
      )}

      {/* Multi-provider parallel fan-out status */}
      {reports.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
          <span>{t.search.providerSearchNote}:</span>
          {reports.map((r) => (
            <span key={r.providerId} className="inline-flex items-center gap-1 font-mono-tabular">
              {r.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-red-500" />
              )}
              <span>{r.providerName}</span>
              <span>({r.count})</span>
            </span>
          ))}
        </div>
      )}

      {loading ? (
        <CardRailSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void executeSearch(query)} />
      ) : results.length === 0 ? (
        <EmptyState
          title={t.search.noResults}
          description={t.search.tryDifferent}
          actionLabel={t.common.all}
          onAction={() => {
            setQuery('');
            setKind('all');
            setDecade('all');
            void executeSearch('', 'all', 'all');
          }}
        />
      ) : (
        <div className="space-y-3">
          <p className="text-xs font-mono-tabular text-neutral-500">
            {results.length} {t.search.resultsCount}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {results.map(({ item, matchedProviders }) => (
              <div key={item.id} className="space-y-1">
                <MediaCard
                  item={item}
                  onSelect={(it) => {
                    void ensureMediaPersisted(it).then(() => {
                      navigate({ name: 'detail', mediaId: it.id });
                    });
                  }}
                />
                {matchedProviders.length > 0 && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate px-0.5">
                    {matchedProviders.map((p) => `${p.name} · ${p.quality}`).join(' / ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
