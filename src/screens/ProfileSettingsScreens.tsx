import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Globe,
  HardDrive,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  Scale,
  Send,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import {
  addCustomProviderManifest,
  addRepositoryFromUrl,
  getBuiltinProviders,
  manifestToProvider,
  removeRepository,
  syncRepository,
  type Provider,
} from '@/services/streamingEngine';
import {
  geminiChat,
  geminiGenerateProviderManifest,
  geminiPersonalizedRecommendations,
  geminiSummarizePodcastOrSuggestTracks,
} from '@/services/geminiService';
import {
  signInWithGoogle,
  signOutUser,
  syncExtensionToCloud,
} from '@/services/firebase';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import type { MediaItem, ProviderManifest, RepositoryItem, TrackItem } from '@/types';

export const ProfileScreen: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const authUser = useAppStore((s) => s.authUser);
  const setLang = useAppStore((s) => s.setLang);
  const setTheme = useAppStore((s) => s.setTheme);
  const navigate = useAppStore((s) => s.navigate);
  const showToast = useAppStore((s) => s.showToast);
  const t = useStrings(settings.lang);

  const [dlCount, setDlCount] = useState(0);
  const [provCount, setProvCount] = useState(0);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([db.downloads.count(), db.providers.count()]).then(([d, p]) => {
      setDlCount(d);
      setProvCount(p);
    });
  }, []);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">SPIDY STREAM</h1>
          <p className="text-xs text-neutral-500">Tamil Entertainment & Creator Profile</p>
        </div>
        <PWAInstallButton />
      </div>

      {/* Google Account & Cloud Sync */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          {authUser ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#16A34A]/15 text-[#16A34A] flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{authUser.displayName}</p>
                  <p className="text-xs text-neutral-500 truncate">{authUser.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await signOutUser();
                  setAuthError(null);
                  showToast('Signed out', 'neutral');
                }}
                className="min-h-[40px] px-3 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <p className="text-sm font-bold">Cloud Sync & Live Watch Parties</p>
                <p className="text-xs text-neutral-500">Sign in with Google to sync extensions, watchlist & WebRTC live rooms</p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={async () => {
                  setAuthError(null);
                  setSigningIn(true);
                  try {
                    await signInWithGoogle();
                    showToast('Signed in with Google!', 'emerald');
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Sign-in cancelled or blocked';
                    setAuthError(msg);
                    showToast(msg, 'error');
                  } finally {
                    setSigningIn(false);
                  }
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#16A34A] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{signingIn ? 'Signing in...' : 'Sign in'}</span>
              </button>
            </>
          )}
        </div>
        {authError && !authUser && (
          <p className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-500 dark:text-red-400 break-words">
            {authError}
          </p>
        )}
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4">
          <p className="text-xs text-neutral-500">{t.library.downloads}</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#16A34A]">{dlCount}</p>
        </div>
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4">
          <p className="text-xs text-neutral-500">{t.settings.providers}</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#F59E0B]">{provCount}</p>
        </div>
      </div>

      {/* Language & Theme */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] divide-y divide-black/10 dark:divide-white/10">
        <div className="flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            <Globe className="w-5 h-5 text-[#16A34A]" />
            <span className="text-sm font-medium">{t.settings.language}</span>
          </div>
          <div className="flex gap-1.5">
            {(['ta-IN', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => void setLang(code)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold ${
                  settings.lang === code ? 'bg-[#16A34A] text-white' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                {code === 'ta-IN' ? 'தமிழ்' : 'EN'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            {settings.theme === 'dark' ? <Moon className="w-5 h-5 text-[#F59E0B]" /> : <Sun className="w-5 h-5 text-[#F59E0B]" />}
            <span className="text-sm font-medium">{t.settings.theme}</span>
          </div>
          <button
            type="button"
            onClick={() => void setTheme(settings.theme === 'dark' ? 'light' : 'dark')}
            className="min-h-[38px] px-4 rounded-lg bg-black/5 dark:bg-white/10 text-xs font-semibold"
          >
            {settings.theme === 'dark' ? 'Dark' : 'Light'}
          </button>
        </div>
      </div>

      {/* Menu Links */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] divide-y divide-black/10 dark:divide-white/10">
        {[
          { label: t.settings.title, icon: Settings, screen: { name: 'settings' as const } },
          { label: t.settings.extensions, icon: Server, screen: { name: 'extensions' as const } },
          { label: t.home.liveHub, icon: Radio, screen: { name: 'live-hub' as const } },
          { label: t.home.aiChat, icon: Sparkles, screen: { name: 'ai-tools' as const } },
          { label: t.common.legalNote, icon: Scale, screen: { name: 'legal' as const } },
        ].map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.label}
              type="button"
              onClick={() => navigate(row.screen)}
              className="w-full min-h-[56px] flex items-center justify-between px-4 text-left hover:bg-black/5 dark:hover:bg-white/5"
            >
              <span className="flex items-center gap-3 text-sm font-medium">
                <Icon className="w-4 h-4 text-[#16A34A]" />
                <span>{row.label}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-neutral-400" />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ProvidersScreen: React.FC = () => {
  const goBack = useAppStore((s) => s.goBack);
  const showToast = useAppStore((s) => s.showToast);
  const setSelectedExtensionId = useAppStore((s) => s.setSelectedExtensionId);
  const setTab = useAppStore((s) => s.setTab);
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);

  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [providers, setProviders] = useState<ProviderManifest[]>([]);
  const [showAddRepo, setShowAddRepo] = useState(false);
  const [repoInput, setRepoInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastAddedResult, setLastAddedResult] = useState<{
    repoName: string;
    count: number;
    providers: Array<{ id: string; name: string; safetyStatus: 'sfw' | 'unverified'; isCs3: boolean }>;
  } | null>(null);
  const [showContractRunner, setShowContractRunner] = useState(false);
  const [runnerProvId, setRunnerProvId] = useState('builtin-cinemeta');
  const [runnerQuery, setRunnerQuery] = useState('amaran');
  const [runnerUrl, setRunnerUrl] = useState('tt24169820');
  const [runnerPage, setRunnerPage] = useState(1);
  const [runnerBusy, setRunnerBusy] = useState(false);
  const [runnerOutput, setRunnerOutput] = useState('');

  const allProviderInstances = React.useMemo(() => {
    const builtins = getBuiltinProviders();
    const custom = providers.map((m) => ({ id: m.id, provider: manifestToProvider(m) }));
    return [...builtins, ...custom];
  }, [providers]);

  const activeRunnerProvider: Provider | undefined = React.useMemo(
    () => allProviderInstances.find((x) => x.id === runnerProvId)?.provider || allProviderInstances[0]?.provider,
    [allProviderInstances, runnerProvId]
  );

  const runProviderMethod = async (action: 'home' | 'search' | 'details' | 'links') => {
    if (!activeRunnerProvider || runnerBusy) return;
    setRunnerBusy(true);
    try {
      let result: unknown;
      if (action === 'home') {
        result = await activeRunnerProvider.home(runnerPage);
      } else if (action === 'search') {
        result = await activeRunnerProvider.search(runnerQuery, runnerPage);
      } else if (action === 'details') {
        result = await activeRunnerProvider.details(runnerUrl);
      } else {
        result = await activeRunnerProvider.links(runnerUrl);
      }
      setRunnerOutput(JSON.stringify(result, null, 2));
    } catch (err) {
      setRunnerOutput(err instanceof Error ? err.message : 'Provider call failed');
    } finally {
      setRunnerBusy(false);
    }
  };

  const load = async () => {
    const [r, p] = await Promise.all([
      db.repositories.reverse().sortBy('createdAt'),
      db.providers.toArray(),
    ]);
    setRepos(r);
    setProviders(p);
  };

  useEffect(() => {
    void load();
  }, []);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setRepoInput(text.trim());
    } catch {
      showToast('Paste URL into the box below (Ctrl+V / Long press)', 'amber');
    }
  };

  const handleAddRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoInput.trim()) return;
    setAdding(true);
    setErrorMsg('');
    setLastAddedResult(null);
    try {
      const res = await addRepositoryFromUrl(repoInput);
      setRepoInput('');
      setShowAddRepo(false);
      setLastAddedResult({
        repoName: res.repoName,
        count: res.installedProvidersCount,
        providers: res.installedProviders,
      });
      await load();
      showToast(`Added ${res.installedProvidersCount} providers from repo`, 'emerald');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fetch blocked: unable to load repository URL';
      setErrorMsg(msg);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={goBack}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold truncate">{t.settings.extensions}</h1>
            <p className="text-xs text-neutral-500 truncate">
              {repos.length} repos · {providers.filter((p) => p.enabled).length} active extensions
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowAddRepo((v) => !v);
            setErrorMsg('');
          }}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D] shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{t.settings.addRepository}</span>
        </button>
      </div>

      {/* Add Repository Panel */}
      {showAddRepo && (
        <form
          onSubmit={(e) => void handleAddRepository(e)}
          className="rounded-2xl border border-[#16A34A]/40 bg-white dark:bg-[#121816] p-4 space-y-3 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold">{t.settings.addRepository}</h2>
            <button
              type="button"
              onClick={() => void handlePasteFromClipboard()}
              className="min-h-[36px] px-2.5 rounded-lg bg-black/5 dark:bg-white/10 text-xs font-medium hover:bg-black/10"
            >
              Paste URL
            </button>
          </div>

          <label className="block text-xs text-neutral-500 dark:text-neutral-400">
            {t.settings.repoUrlLabel}
          </label>

          <textarea
            rows={2}
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="Paste CloudStream repo URL, Stremio addon manifest.json URL, SPIDY JSON manifest, or /providers/spidy-stream-repo.json"
            autoFocus
            className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-transparent p-3 text-xs font-mono-tabular focus:outline-none focus:border-[#16A34A]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setRepoInput('/providers/cnc-verse-repo.json')}
                className="text-xs font-semibold text-[#16A34A] hover:underline"
              >
                Try CNC Verse Web Repo (47 Extensions)
              </button>
              <button
                type="button"
                onClick={() => setRepoInput('/providers/spidy-stream-repo.json')}
                className="text-xs font-medium text-[#16A34A] hover:underline"
              >
                Try SPIDY STREAM Repo
              </button>
              <button
                type="button"
                onClick={() => setRepoInput('https://v3-cinemeta.strem.io/manifest.json')}
                className="text-xs font-medium text-[#16A34A] hover:underline"
              >
                Try Live Stremio Cinemeta Addon
              </button>
              <button
                type="button"
                onClick={() => setRepoInput('/providers/tamil-folk-repo.json')}
                className="text-xs font-medium text-[#F59E0B] hover:underline"
              >
                {t.settings.trySampleRepo}
              </button>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setShowAddRepo(false)}
                className="min-h-[40px] px-3.5 rounded-xl bg-black/5 dark:bg-white/10 text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={adding || !repoInput.trim()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{adding ? 'Installing...' : t.settings.addRepository}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-500">
              {errorMsg}
            </p>
          )}
        </form>
      )}

      {/* Success Summary: "Added N providers from repo" + Provider List */}
      {lastAddedResult && (
        <div className="rounded-2xl border border-[#16A34A]/40 bg-[#16A34A]/10 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#16A34A]">
              Added {lastAddedResult.count} providers from repo ({lastAddedResult.repoName})
            </p>
            <button
              type="button"
              onClick={() => setLastAddedResult(null)}
              className="text-xs text-neutral-500 hover:text-white"
            >
              {t.common.close}
            </button>
          </div>
          <ul className="space-y-1.5 text-xs">
            {lastAddedResult.providers.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 text-neutral-700 dark:text-neutral-200">
                <span className="truncate font-medium">• {item.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-mono-tabular text-neutral-500">
                    {item.safetyStatus}
                    {item.isCs3 ? ' · .cs3 metadata' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExtensionId(item.id);
                      setTab('home');
                    }}
                    className="px-2 py-1 rounded-lg bg-[#16A34A] text-white text-[10px] font-semibold"
                  >
                    Open on Home
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Installed Repositories */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-neutral-700 dark:text-neutral-200">
          {t.settings.installedRepos}
        </h2>
        <div className="space-y-2.5">
          {repos.map((repo) => (
            <div
              key={repo.id}
              className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">{repo.name}</h3>
                  <p className="text-[11px] font-mono-tabular text-neutral-500 truncate mt-0.5">
                    {repo.url}
                  </p>
                  {repo.description && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                      {repo.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={syncingId === repo.id}
                    onClick={async () => {
                      setSyncingId(repo.id);
                      try {
                        const count = await syncRepository(repo.id);
                        await load();
                        showToast(`Synced ${repo.name} (${count} providers)`, 'emerald');
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Sync failed', 'error');
                      } finally {
                        setSyncingId(null);
                      }
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg bg-black/5 dark:bg-white/10 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingId === repo.id ? 'animate-spin' : ''}`} />
                    <span>{t.settings.syncRepo}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await removeRepository(repo.id);
                      await load();
                      showToast(`Removed ${repo.name}`, 'amber');
                    }}
                    aria-label={`Remove ${repo.name}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-red-500 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-[11px] font-mono-tabular text-neutral-500">
                {repo.providerIds.length} extensions
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Installed Extensions / Providers */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-neutral-700 dark:text-neutral-200">
          {t.settings.installedExtensions}
        </h2>
        <div className="space-y-3">
          {providers.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex items-start gap-2.5">
                  {p.iconUrl ? (
                    <img
                      src={p.iconUrl}
                      alt=""
                      className="w-8 h-8 rounded-lg object-cover bg-black/10 dark:bg-white/10 shrink-0 mt-0.5"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0 mt-1" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold truncate">{p.name}</h3>
                      {p.safetyStatus === 'unverified' && (
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-amber-500/15 text-[#F59E0B]">
                          unverified
                        </span>
                      )}
                      {p.resolverType === 'stremio-addon' && (
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-[#16A34A]/15 text-[#16A34A]">
                          Live Stremio Addon
                        </span>
                      )}
                      {p.resolverType === 'cloudstream-web' && (
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-[#16A34A]/15 text-[#16A34A]">
                          Web Extension (Live)
                        </span>
                      )}
                      {p.isCs3Plugin && (
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-[#16A34A]/15 text-[#16A34A]">
                          CloudStream Web Bridge
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5">{p.description}</p>
                    <p className="text-[11px] text-neutral-500 font-mono-tabular mt-0.5 truncate">
                      v{p.version}
                      {p.languageCode ? ` · ${p.languageCode}` : ''}
                      {p.tvTypes?.length ? ` · ${p.tvTypes.join(', ')}` : ''}
                      {p.authors?.length ? ` · ${p.authors.join(', ')}` : ''}
                    </p>
                    {p.repoName && (
                      <p className="text-[11px] text-[#F59E0B] mt-0.5">Repo: {p.repoName}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const nextEnabled = !p.enabled;
                    await db.providers.update(p.id, { enabled: nextEnabled, consecutiveFailures: 0 });
                    const uid = useAppStore.getState().authUser?.uid;
                    if (uid) {
                      void syncExtensionToCloud(uid, { ...p, enabled: nextEnabled }).catch(() => {});
                    }
                    await load();
                  }}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold shrink-0 ${
                    p.enabled ? 'bg-[#16A34A] text-white' : 'bg-red-500/15 text-red-500'
                  }`}
                >
                  {p.enabled ? 'Enabled' : p.consecutiveFailures >= 3 ? 'Auto-Disabled' : 'Disabled'}
                </button>
              </div>

              {p.settings && p.settings.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-black/5 dark:border-white/5">
                  {p.settings.map((setting) => {
                    const choices = setting.options && setting.options.length > 0 ? setting.options : [setting.default];
                    const activeVal = setting.value || setting.default;
                    return (
                      <div key={setting.key} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-neutral-500 font-medium">{setting.name}:</span>
                        {choices.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={async () => {
                              const nextSettings = (p.settings || []).map((s) =>
                                s.key === setting.key ? { ...s, value: opt } : s
                              );
                              await db.providers.update(p.id, { settings: nextSettings });
                              await load();
                              showToast(`${p.name} · ${setting.name}: ${opt}`, 'emerald');
                            }}
                            className={`px-2 py-0.5 rounded font-mono-tabular ${
                              activeVal === opt
                                ? 'bg-[#16A34A] text-white font-semibold'
                                : 'bg-black/5 dark:bg-white/10 text-neutral-600 dark:text-neutral-300'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-tabular text-neutral-500">
                <span>Reliability: {p.reliability}%</span>
                <span>OK: {p.successCount}</span>
                <span>Fail: {p.failCount}</span>
                <span>Streak fails: {p.consecutiveFailures}/3</span>
                <div className="flex items-center gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExtensionId(p.id);
                      setTab('home');
                    }}
                    className="inline-flex items-center gap-1 text-[#16A34A] font-semibold hover:underline"
                  >
                    Open on Home
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await db.providers.update(p.id, { consecutiveFailures: 0, enabled: true });
                      await load();
                    }}
                    className="inline-flex items-center gap-1 text-[#16A34A]"
                  >
                    <RefreshCw className="w-3 h-3" /> Reset Health
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Provider Interface Runner (apiVersion, home, search, details, links) */}
      <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Provider Interface Runner</h2>
            <p className="text-xs text-neutral-500">
              Test live home(page), search(q, page), details(url), and links(url) on any Provider
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowContractRunner((v) => !v)}
            className="min-h-[40px] px-3.5 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {showContractRunner ? 'Hide Runner' : 'Test Provider'}
          </button>
        </div>

        {showContractRunner && activeRunnerProvider && (
          <div className="space-y-3 pt-2 border-t border-black/10 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
              <span>API v{activeRunnerProvider.apiVersion}</span>
              <span aria-hidden="true">·</span>
              <span>Lang: {activeRunnerProvider.lang}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate font-mono-tabular">{activeRunnerProvider.baseUrl}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={runnerProvId}
                onChange={(e) => setRunnerProvId(e.target.value)}
                aria-label="Select Provider"
                className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 text-xs"
              >
                {allProviderInstances.map((entry) => (
                  <option key={entry.id} value={entry.id} className="bg-[#121816] text-white">
                    {entry.provider.name} ({entry.provider.lang})
                  </option>
                ))}
              </select>

              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={runnerPage}
                  onChange={(e) => setRunnerPage(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Page number"
                  className="w-20 min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 text-xs font-mono-tabular"
                />
                <input
                  type="text"
                  value={runnerQuery}
                  onChange={(e) => setRunnerQuery(e.target.value)}
                  placeholder="Search query (q)"
                  aria-label="Search query"
                  className="flex-1 min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 text-xs"
                />
              </div>
            </div>

            <input
              type="text"
              value={runnerUrl}
              onChange={(e) => setRunnerUrl(e.target.value)}
              placeholder="Media URL or IMDb/Archive ID for details(url) & links(url)"
              aria-label="Media URL or ID"
              className="w-full min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 bg-transparent px-3 text-xs font-mono-tabular"
            />

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'home', label: `home(${runnerPage})` },
                  { id: 'search', label: `search("${runnerQuery || '...'}", ${runnerPage})` },
                  { id: 'details', label: 'details(url)' },
                  { id: 'links', label: 'links(url)' },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  disabled={runnerBusy}
                  onClick={() => void runProviderMethod(btn.id)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
                >
                  {runnerBusy ? '...' : btn.label}
                </button>
              ))}
            </div>

            {runnerOutput && (
              <pre className="max-h-72 overflow-auto rounded-xl bg-black/85 p-3 text-[11px] font-mono-tabular text-emerald-300">
                {runnerOutput}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export const AiToolsScreen: React.FC = () => {
  const goBack = useAppStore((s) => s.goBack);
  const navigate = useAppStore((s) => s.navigate);
  const showToast = useAppStore((s) => s.showToast);
  const lang = useAppStore((s) => s.settings.lang);

  const [nlQuery, setNlQuery] = useState('கமலின் 90s காமெடி படங்கள்');
  const [siteDesc, setSiteDesc] = useState('Public domain Tamil stage dramas and Thirukkural audiobooks archive');
  const [manifestOut, setManifestOut] = useState('');
  const [summaryOut, setSummaryOut] = useState('');
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState('trk-001');
  const [busy, setBusy] = useState(false);

  // SPIDY AI Chatbot state
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'model'; text: string }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  // Personalized Recommendations state
  const [moodInput, setMoodInput] = useState('Classic Tamil Mystery & Folk Beats');
  const [recHeadline, setRecHeadline] = useState('');
  const [recList, setRecList] = useState<Array<{ item: MediaItem; reason: string }>>([]);
  const [recBusy, setRecBusy] = useState(false);

  useEffect(() => {
    void db.tracks.limit(20).toArray().then(setTracks);
  }, []);

  const notifyGeminiError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'GEMINI_NOT_CONFIGURED') {
      showToast('Add GEMINI_API_KEY in Settings > Secrets to enable AI features', 'amber');
    } else if (msg === 'OFFLINE') {
      showToast('AI features require an internet connection', 'amber');
    } else {
      showToast(msg || 'AI request failed', 'error');
    }
  };

  const handleChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg || chatBusy) return;
    setChatInput('');
    const nextHistory = [...chatHistory, { role: 'user' as const, text: msg }];
    setChatHistory(nextHistory);
    setChatBusy(true);
    try {
      const reply = await geminiChat(msg, chatHistory, lang);
      setChatHistory([...nextHistory, { role: 'model', text: reply }]);
    } catch (err) {
      notifyGeminiError(err);
    } finally {
      setChatBusy(false);
    }
  };

  const handlePersonalRecommend = async () => {
    setRecBusy(true);
    try {
      const [hist, catalog] = await Promise.all([
        db.history.reverse().sortBy('updatedAt'),
        db.media.limit(45).toArray(),
      ]);
      const recentTitles = hist.slice(0, 8).map((h) => h.titleEn || h.titleTa);
      const catalogCandidates = catalog.map(
        (m) => `${m.id}::${m.titleEn}::${m.kind}::${m.genres.join(',')}`
      );
      const result = await geminiPersonalizedRecommendations({
        recentTitles,
        catalogCandidates,
        mood: moodInput,
        lang,
      });
      setRecHeadline(result.headlineTa);
      const matched = result.recommendations
        .map((r) => {
          const found = catalog.find((m) => m.id === r.mediaId);
          return found ? { item: found, reason: r.reason } : null;
        })
        .filter((x): x is { item: MediaItem; reason: string } => x !== null);
      setRecList(matched);
    } catch (err) {
      notifyGeminiError(err);
    } finally {
      setRecBusy(false);
    }
  };

  const handleGenerateProvider = async () => {
    setBusy(true);
    try {
      const { text } = await geminiGenerateProviderManifest(siteDesc);
      setManifestOut(text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim());
    } catch (err) {
      notifyGeminiError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleTrackOrPodcastAi = async (mode: 'podcast' | 'tracks') => {
    setBusy(true);
    try {
      const tr = tracks.find((t) => t.id === selectedTrackId) || tracks[0];
      const { text } = await geminiSummarizePodcastOrSuggestTracks(
        mode,
        tr ? `${tr.titleTa} (${tr.titleEn})` : 'தென்காசி கதைகள்',
        tr ? `${tr.artist} · ${tr.album}` : 'Tamil Storytelling'
      );
      setSummaryOut(text);
    } catch (err) {
      notifyGeminiError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center gap-2">
        <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold">SPIDY AI Hub & Chatbot</h1>
          <p className="text-xs text-neutral-500">Powered by Gemini AI backend · Cached locally for offline access</p>
        </div>
      </div>

      {/* 1. SPIDY AI Chatbot */}
      <section className="rounded-2xl border border-[#16A34A]/35 bg-white dark:bg-[#121816] p-4 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#16A34A]" />
          <span>SPIDY AI Cinema & Music Chatbot</span>
        </h2>
        <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
          {chatHistory.length === 0 ? (
            <p className="text-xs text-neutral-500 py-3">
              Ask in Tamil or English about Tamil cinema classics, indie music, podcasts, or CapCut-style editing tips!
            </p>
          ) : (
            chatHistory.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl px-3 py-2 text-xs whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#16A34A]/15 text-neutral-900 dark:text-white ml-6'
                    : 'bg-black/5 dark:bg-white/5 text-neutral-800 dark:text-neutral-200 mr-6'
                }`}
              >
                <span className="font-bold mr-1.5">{m.role === 'user' ? 'You:' : 'SPIDY AI:'}</span>
                {m.text}
              </div>
            ))
          )}
        </div>
        <form onSubmit={(e) => void handleChatSend(e)} className="flex gap-2">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="தமிழ் சினிமா அல்லது இசை பற்றி கேளுங்கள்..."
            className="flex-1 min-h-[42px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
          />
          <button
            type="submit"
            disabled={chatBusy || !chatInput.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-[#16A34A] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{chatBusy ? '...' : 'Ask'}</span>
          </button>
        </form>
      </section>

      {/* 2. Personalized Recommendations */}
      <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#F59E0B]" />
          <span>Personalized For You</span>
        </h2>
        <div className="flex gap-2">
          <input
            type="text"
            value={moodInput}
            onChange={(e) => setMoodInput(e.target.value)}
            placeholder="Mood or genre (e.g. 90s Mani Ratnam feel, Indie Folk)..."
            className="flex-1 min-h-[42px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
          />
          <button
            type="button"
            disabled={recBusy}
            onClick={() => void handlePersonalRecommend()}
            className="min-h-[42px] px-4 rounded-xl bg-[#F59E0B] text-black text-xs font-bold shrink-0"
          >
            {recBusy ? 'Curating...' : 'Pick For Me'}
          </button>
        </div>
        {recHeadline && <p className="text-xs font-semibold text-[#16A34A]">{recHeadline}</p>}
        {recList.length > 0 && (
          <div className="space-y-2">
            {recList.map(({ item, reason }) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate({ name: 'detail', mediaId: item.id })}
                className="w-full rounded-xl border border-black/10 dark:border-white/10 p-3 text-left hover:border-[#16A34A]/50 transition-colors"
              >
                <p className="text-xs font-bold">{item.titleTa} · {item.titleEn}</p>
                <p className="text-[11px] text-neutral-500 mt-0.5">{reason}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 3. Tamil Natural Search */}
      <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#16A34A]" />
          <span>Tamil Natural-Language Search</span>
        </h2>
        <div className="flex gap-2">
          <input
            type="text"
            value={nlQuery}
            onChange={(e) => setNlQuery(e.target.value)}
            className="flex-1 min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => navigate({ name: 'search', aiQuery: nlQuery })}
            className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] text-white text-xs font-semibold"
          >
            Search
          </button>
        </div>
      </section>

      {/* 4. Podcast Summary & Track Recommender */}
      <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
        <h2 className="text-sm font-bold">Podcast Summary & Similar Tamil Tracks</h2>
        <select
          value={selectedTrackId}
          onChange={(e) => setSelectedTrackId(e.target.value)}
          className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
        >
          {tracks.map((tr) => (
            <option key={tr.id} value={tr.id} className="bg-[#121816]">
              {tr.titleTa} — {tr.artist}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTrackOrPodcastAi('podcast')}
            className="flex-1 min-h-[44px] rounded-xl bg-[#16A34A] text-white text-xs font-semibold"
          >
            Summarise Podcast
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTrackOrPodcastAi('tracks')}
            className="flex-1 min-h-[44px] rounded-xl bg-[#F59E0B] text-black text-xs font-semibold"
          >
            Suggest Similar Tamil Tracks
          </button>
        </div>
        {summaryOut && (
          <div className="rounded-xl bg-black/5 dark:bg-white/5 p-3 text-xs whitespace-pre-wrap">
            {summaryOut}
          </div>
        )}
      </section>

      {/* 5. Provider JSON Generator */}
      <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
        <h2 className="text-sm font-bold">Provider Manifest JSON Generator</h2>
        <textarea
          rows={2}
          value={siteDesc}
          onChange={(e) => setSiteDesc(e.target.value)}
          className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-transparent p-3 text-xs"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGenerateProvider()}
          className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] text-white text-xs font-semibold"
        >
          {busy ? 'Generating...' : 'Generate Draft Manifest'}
        </button>
        {manifestOut && (
          <div className="space-y-2">
            <pre className="rounded-xl bg-black/80 text-emerald-300 p-3 text-[11px] overflow-x-auto">
              {manifestOut}
            </pre>
            <button
              type="button"
              onClick={async () => {
                try {
                  const { manifest: m } = await addCustomProviderManifest(manifestOut);
                  showToast(`Installed ${m.name}`, 'emerald');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Invalid JSON', 'error');
                }
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#F59E0B] text-black text-xs font-bold"
            >
              Install Generated Provider
            </button>
          </div>
        )}
      </section>
    </div>
  );
};

export const SettingsScreen: React.FC = () => {
  const goBack = useAppStore((s) => s.goBack);
  const navigate = useAppStore((s) => s.navigate);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);
  const t = useStrings(settings.lang);

  const [tmdbKey, setTmdbKey] = useState(settings.tmdbApiKey);

  const handleSaveKeys = async () => {
    await updateSettings({ tmdbApiKey: tmdbKey.trim() });
    showToast('Settings saved locally', 'emerald');
  };

  const handleClearCache = async () => {
    await Promise.all([db.aiCache.clear(), db.history.clear()]);
    showToast('AI & history cache cleared', 'emerald');
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center gap-2">
        <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold">{t.settings.title}</h1>
      </div>

      {/* Settings -> Extensions -> Add repository */}
      <button
        type="button"
        onClick={() => navigate({ name: 'extensions' })}
        className="w-full min-h-[64px] flex items-center justify-between rounded-2xl border border-[#16A34A]/35 bg-white dark:bg-[#121816] p-4 text-left hover:border-[#16A34A] transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#16A34A]/15 text-[#16A34A] flex items-center justify-center shrink-0">
            <Server className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold">{t.settings.extensions}</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              {t.settings.extensionsDesc}
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#16A34A] shrink-0" />
      </button>

      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold block">{t.settings.tmdbKey}</label>
          <input
            type="password"
            value={tmdbKey}
            onChange={(e) => setTmdbKey(e.target.value)}
            placeholder="Optional TMDB v3 API key"
            className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-sm font-mono-tabular"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSaveKeys()}
          className="min-h-[44px] px-5 rounded-xl bg-[#16A34A] text-white text-sm font-semibold"
        >
          {t.common.save}
        </button>
      </div>

      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] divide-y divide-black/10 dark:divide-white/10">
        <div className="flex items-center justify-between p-4">
          <span className="text-sm font-medium">{t.settings.offlineToggle}</span>
          <button
            type="button"
            onClick={() => void updateSettings({ offlineOnly: !settings.offlineOnly })}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold ${
              settings.offlineOnly ? 'bg-[#16A34A] text-white' : 'bg-black/5 dark:bg-white/10'
            }`}
          >
            {settings.offlineOnly ? 'ON' : 'OFF'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleClearCache()}
          className="w-full min-h-[52px] flex items-center justify-between px-4 text-sm text-red-500 font-medium"
        >
          <span className="flex items-center gap-2">
            <Trash2 className="w-4 h-4" />
            <span>{t.settings.clearCache}</span>
          </span>
          <HardDrive className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const LegalScreen: React.FC = () => {
  const goBack = useAppStore((s) => s.goBack);
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center gap-2">
        <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold">{t.settings.legalTitle}</h1>
      </div>

      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-5 space-y-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
        <p>{t.settings.legalBody}</p>
        <p>
          • Installed extension repositories (including the CNC Verse Web Repo or custom Stremio/JSON addons) can be synced, toggled, or removed anytime in Extensions and synced privately to your signed-in account.
        </p>
        <p>
          • Gemini AI features run securely through the SPIDY STREAM backend API using server-side credentials configured in project Secrets.
        </p>
      </div>
    </div>
  );
};
