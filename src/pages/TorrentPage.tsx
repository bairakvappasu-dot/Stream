import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Film,
  Globe,
  HardDrive,
  Loader2,
  Magnet,
  Play,
  Radio,
  Server,
  Trash2,
  XCircle,
} from 'lucide-react';
import { launchExternalPlayer } from '@/lib/externalPlayer';
import {
  buildTorrServerStreamUrl,
  clearTorrentHistory,
  formatBytes,
  getSavedTorrServerUrl,
  getTorrentHistory,
  openMagnetInExternalApp,
  parseTorrentInput,
  removeTorrentHistoryItem,
  resolveTorrServerFiles,
  saveTorrentHistoryItem,
  saveTorrServerUrl,
  testTorrServerConnection,
  type ParsedTorrentInput,
  type TorrentHistoryEntry,
  type TorrServerFile,
} from '@/lib/torrent';

interface WebTorrentFileLike {
  name: string;
  length: number;
  renderTo?: (elem: HTMLVideoElement, opts?: Record<string, unknown>, cb?: (err: Error | null) => void) => void;
  getBlobURL?: (cb: (err: Error | null, url?: string) => void) => void;
}

interface WebTorrentClientLike {
  add: (
    torrentId: string,
    cb: (torrent: {
      name: string;
      files: WebTorrentFileLike[];
      numPeers: number;
      downloadSpeed: number;
      progress: number;
      on: (event: string, listener: (...args: unknown[]) => void) => void;
    }) => void
  ) => void;
  destroy: (cb?: () => void) => void;
}

export const TorrentPage: React.FC<{
  initialInput?: string;
  onConsumeInitialInput?: () => void;
  onPlayStreamUrl: (url: string, title?: string) => void;
}> = ({ initialInput, onConsumeInitialInput, onPlayStreamUrl }) => {
  const [linkInput, setLinkInput] = useState('');
  const [parsed, setParsed] = useState<ParsedTorrentInput | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const [torrServerUrl, setTorrServerUrl] = useState(() => getSavedTorrServerUrl());
  const [serverPing, setServerPing] = useState<{
    ok: boolean;
    ms: number;
    version?: string;
    error?: string;
  } | null>(null);
  const [pinging, setPinging] = useState(false);

  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolvedTitle, setResolvedTitle] = useState<string>('');
  const [resolvedFiles, setResolvedFiles] = useState<TorrServerFile[]>([]);

  const [history, setHistory] = useState<TorrentHistoryEntry[]>(() => getTorrentHistory());

  // WebTorrent in-browser WebRTC state
  const wtClientRef = useRef<WebTorrentClientLike | null>(null);
  const wtVideoRef = useRef<HTMLVideoElement | null>(null);
  const wtStatsTimerRef = useRef<number | null>(null);
  const [wtStatus, setWtStatus] = useState<string | null>(null);
  const [wtError, setWtError] = useState<string | null>(null);
  const [wtActive, setWtActive] = useState(false);
  const [wtStats, setWtStats] = useState<{ peers: number; speed: number; progress: number }>({
    peers: 0,
    speed: 0,
    progress: 0,
  });

  const stopWebTorrent = () => {
    if (wtStatsTimerRef.current) {
      window.clearInterval(wtStatsTimerRef.current);
      wtStatsTimerRef.current = null;
    }
    if (wtClientRef.current) {
      try {
        wtClientRef.current.destroy();
      } catch {
        // ignore cleanup error
      }
      wtClientRef.current = null;
    }
    setWtActive(false);
  };

  useEffect(() => {
    return () => stopWebTorrent();
  }, []);

  // Keep screen awake during in-browser WebTorrent video playback
  useEffect(() => {
    const v = wtVideoRef.current;
    if (!v) return;
    type WakeNav = Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    let sentinel: { release: () => Promise<void> } | null = null;
    const onPlay = async () => {
      try {
        sentinel = (await (navigator as WakeNav).wakeLock?.request('screen')) || null;
      } catch {
        // ignore unsupported
      }
    };
    const onStop = () => {
      if (sentinel) {
        void sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onStop);
    v.addEventListener('ended', onStop);
    return () => {
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onStop);
      v.removeEventListener('ended', onStop);
      onStop();
    };
  }, [wtActive]);

  const handleParse = (rawValue: string) => {
    setParseError(null);
    setResolveError(null);
    setResolvedFiles([]);
    setResolvedTitle('');
    setWtError(null);
    if (!rawValue.trim()) {
      setParsed(null);
      return;
    }
    try {
      const info = parseTorrentInput(rawValue);
      setParsed(info);
      setHistory(saveTorrentHistoryItem(info));
    } catch (err) {
      setParsed(null);
      setParseError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (initialInput && initialInput.trim()) {
      setLinkInput(initialInput.trim());
      handleParse(initialInput.trim());
      onConsumeInitialInput?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialInput]);

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard?.readText();
      if (text) {
        setLinkInput(text.trim());
        handleParse(text.trim());
      }
    } catch {
      setParseError('Clipboard access denied. Long-press the input box to paste.');
    }
  };

  const handlePingServer = async () => {
    setPinging(true);
    try {
      const saved = saveTorrServerUrl(torrServerUrl);
      setTorrServerUrl(saved);
      const res = await testTorrServerConnection(saved);
      setServerPing(res);
    } catch (err) {
      setServerPing({
        ok: false,
        ms: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setPinging(false);
    }
  };

  const handleResolveTorrServer = async () => {
    if (!parsed) return;
    if (parsed.kind === 'direct_video') {
      onPlayStreamUrl(parsed.raw, parsed.displayName);
      return;
    }
    setResolving(true);
    setResolveError(null);
    setResolvedFiles([]);
    try {
      const saved = saveTorrServerUrl(torrServerUrl);
      setTorrServerUrl(saved);
      const data = await resolveTorrServerFiles(saved, parsed.raw);
      setResolvedTitle(data.title || parsed.displayName);
      setResolvedFiles(data.files);
      if (data.files.length === 0) {
        setResolveError('TorrServer connected, but no files were listed yet. Try Quick Stream below.');
      }
    } catch (err) {
      setResolveError(
        err instanceof Error
          ? `${err.message} — Make sure TorrServer is running at ${torrServerUrl} (e.g. Android TorrServe MatriX app).`
          : String(err)
      );
    } finally {
      setResolving(false);
    }
  };

  const handleQuickTorrServerStream = (target: 'builtin' | 'mx', fileIndex = 1, fileTitle?: string) => {
    if (!parsed) return;
    const saved = saveTorrServerUrl(torrServerUrl);
    setTorrServerUrl(saved);
    const streamUrl = buildTorrServerStreamUrl(saved, parsed.raw, fileIndex, false);
    if (target === 'mx') {
      launchExternalPlayer('mx', streamUrl);
    } else {
      onPlayStreamUrl(streamUrl, fileTitle || parsed.displayName);
    }
  };

  const handleStartWebTorrent = async () => {
    if (!parsed || parsed.kind !== 'magnet') {
      setWtError('In-browser WebRTC streaming requires a magnet:? link.');
      return;
    }
    stopWebTorrent();
    setWtActive(true);
    setWtError(null);
    setWtStatus('Loading WebTorrent browser engine...');
    setWtStats({ peers: 0, speed: 0, progress: 0 });

    try {
      const modUrl = 'https://esm.sh/webtorrent@2.5.10/dist/webtorrent.min.js';
      const mod = (await import(/* @vite-ignore */ modUrl)) as {
        default?: new () => WebTorrentClientLike;
        WebTorrent?: new () => WebTorrentClientLike;
      };
      const WT = mod.default || mod.WebTorrent;
      if (typeof WT !== 'function') {
        throw new Error('Could not initialize WebTorrent browser module.');
      }

      const client = new WT();
      wtClientRef.current = client;
      setWtStatus('Searching WebRTC peers for metadata...');

      const peerTimeout = window.setTimeout(() => {
        setWtStatus((cur) =>
          cur && cur.includes('Searching')
            ? 'Still looking for WebRTC peers. Note: regular TCP BitTorrent torrents require TorrServer above or an Android torrent app.'
            : cur
        );
      }, 9000);

      client.add(parsed.raw, (torrent) => {
        window.clearTimeout(peerTimeout);
        const videoFile =
          torrent.files.find((f) => /\.(mp4|webm|m4v|ogv)$/i.test(f.name)) ||
          torrent.files.find((f) => /\.(mkv|mov|avi)$/i.test(f.name)) ||
          torrent.files[0];

        if (!videoFile) {
          setWtError('Torrent metadata loaded, but no files were found.');
          setWtStatus(null);
          return;
        }

        setWtStatus(`Streaming: ${videoFile.name}`);
        if (wtVideoRef.current && videoFile.renderTo) {
          videoFile.renderTo(wtVideoRef.current, { autoplay: true, controls: true }, (err) => {
            if (err) setWtError(err.message);
          });
        } else if (wtVideoRef.current && videoFile.getBlobURL) {
          videoFile.getBlobURL((err, blobUrl) => {
            if (err || !blobUrl) {
              setWtError(err?.message || 'Could not generate playable stream.');
              return;
            }
            if (wtVideoRef.current) {
              wtVideoRef.current.src = blobUrl;
              void wtVideoRef.current.play().catch(() => {});
            }
          });
        }

        wtStatsTimerRef.current = window.setInterval(() => {
          setWtStats({
            peers: torrent.numPeers || 0,
            speed: torrent.downloadSpeed || 0,
            progress: Math.round((torrent.progress || 0) * 100),
          });
        }, 1000);
      });
    } catch (err) {
      setWtError(
        err instanceof Error
          ? `WebTorrent failed: ${err.message}. Use TorrServer bridge or Open External App for standard magnets.`
          : String(err)
      );
      setWtStatus(null);
      setWtActive(false);
    }
  };

  return (
    <div className="space-y-6 pb-10 max-w-4xl mx-auto">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/15 text-[#60A5FA]">
            <Magnet className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Magnet &amp; Torrent Stream
            </h1>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              Paste any magnet:? link or .torrent URL to stream in MX Player, TorrServer, or browser WebRTC.
            </p>
          </div>
        </div>
      </div>

      {/* Paste Input Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleParse(linkInput);
        }}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121212] p-4 sm:p-5 space-y-3"
      >
        <label
          htmlFor="magnet-input"
          className="block text-xs font-semibold text-slate-700 dark:text-neutral-300"
        >
          Magnet URI or .torrent URL
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="magnet-input"
            type="text"
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="magnet:?xt=urn:btih:... or https://.../movie.torrent"
            className="min-h-[46px] flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0A0A0A] px-3.5 text-xs font-mono-tabular text-slate-900 dark:text-white focus:border-[#3B82F6] focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handlePasteClipboard()}
              aria-label="Paste from clipboard"
              className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-[#EDF2EF] dark:bg-[#1C1C1E] px-3.5 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#3B82F6] shrink-0"
            >
              <ClipboardPaste className="h-4 w-4" />
              <span>Paste</span>
            </button>
            <button
              type="submit"
              className="min-h-[46px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-white text-black px-5 text-xs font-bold hover:bg-neutral-200 transition-colors shrink-0 border border-slate-300 dark:border-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Load</span>
            </button>
          </div>
        </div>
        {parseError && (
          <p data-testid="torrent-parse-error" className="text-xs text-red-500 dark:text-red-400">
            {parseError}
          </p>
        )}
      </form>

      {/* Parsed Magnet / Torrent Details + Actions */}
      {parsed && (
        <section
          data-testid="torrent-parsed-card"
          className="rounded-2xl border border-[#3B82F6]/35 bg-white dark:bg-[#121212] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-[#60A5FA] shrink-0" />
                <h2 className="truncate text-base font-bold text-slate-900 dark:text-white">
                  {parsed.displayName}
                </h2>
              </div>
              <p className="text-xs font-mono-tabular text-slate-500 dark:text-neutral-400 break-all">
                {parsed.kind === 'magnet'
                  ? `BTIH: ${parsed.infoHash} · ${parsed.trackers.length} tracker(s)`
                  : parsed.kind === 'torrent_url'
                    ? `Torrent file · ${parsed.raw}`
                    : `Direct Video · ${parsed.raw}`}
              </p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {parsed.kind === 'direct_video' ? (
              <button
                type="button"
                onClick={() => onPlayStreamUrl(parsed.raw, parsed.displayName)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white text-black font-bold text-xs border border-slate-300 dark:border-0"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Now</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleQuickTorrServerStream('mx', 1)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white text-black px-3 text-xs font-bold hover:bg-neutral-200 border border-slate-300 dark:border-0"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Stream in MX Player</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleQuickTorrServerStream('builtin', 1)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <Server className="h-4 w-4" />
                  <span>Play via TorrServer</span>
                </button>

                <button
                  type="button"
                  disabled={resolving}
                  onClick={() => void handleResolveTorrServer()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-[#EDF2EF] dark:bg-[#1C1C1E] px-3 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#3B82F6]"
                >
                  {resolving ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#60A5FA]" />
                  ) : (
                    <HardDrive className="h-4 w-4 text-[#60A5FA]" />
                  )}
                  <span>{resolving ? 'Loading Files...' : 'List Video Files'}</span>
                </button>

                {parsed.kind === 'magnet' && (
                  <button
                    type="button"
                    onClick={() => openMagnetInExternalApp(parsed.raw)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-[#EDF2EF] dark:bg-[#1C1C1E] px-3 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#3B82F6]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open Magnet App</span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* Browser WebRTC fallback button */}
          {parsed.kind === 'magnet' && (
            <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-neutral-400">
                No TorrServer? Try direct in-browser WebRTC streaming (works only for WebRTC-seeded magnets).
              </div>
              <button
                type="button"
                onClick={() => void handleStartWebTorrent()}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#3B82F6]/40 bg-[#1E3A8A]/20 px-3.5 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#1E3A8A]/35"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Try Browser WebRTC</span>
              </button>
            </div>
          )}

          {resolveError && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              {resolveError}
            </p>
          )}

          {/* Resolved Files List from TorrServer */}
          {resolvedFiles.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                Files in {resolvedTitle || parsed.displayName} ({resolvedFiles.length})
              </p>
              <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0A0A0A] max-h-64 overflow-y-auto">
                {resolvedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900 dark:text-white">
                        {file.path}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-neutral-400">
                        #{file.id} · {formatBytes(file.length)} {file.isVideo ? '· Video' : ''}
                      </p>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleQuickTorrServerStream('mx', file.id, file.path)}
                        className="min-h-[34px] rounded-lg bg-white text-black px-3 text-[11px] font-bold border border-slate-300 dark:border-0"
                      >
                        MX
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickTorrServerStream('builtin', file.id, file.path)}
                        className="min-h-[34px] rounded-lg bg-[#2563EB] text-white px-3 text-[11px] font-semibold"
                      >
                        Play
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Active Browser WebRTC Video Element */}
          {wtActive && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-300">
                <div className="flex items-center gap-2">
                  <Radio className="h-3.5 w-3.5 animate-pulse text-[#60A5FA]" />
                  <span>{wtStatus || 'WebRTC active'}</span>
                </div>
                <div className="flex items-center gap-3 font-mono-tabular">
                  <span>{wtStats.peers} peers</span>
                  <span>{formatBytes(wtStats.speed)}/s</span>
                  <span>{wtStats.progress}%</span>
                  <button
                    type="button"
                    onClick={stopWebTorrent}
                    className="text-red-400 hover:underline font-semibold"
                  >
                    Stop
                  </button>
                </div>
              </div>
              <video
                ref={wtVideoRef}
                playsInline
                controls
                className="aspect-video w-full rounded-lg bg-black"
              />
            </div>
          )}
          {wtError && (
            <p className="text-xs text-red-500 dark:text-red-400">{wtError}</p>
          )}
        </section>
      )}

      {/* TorrServer Bridge Configuration */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121212] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <Server className="h-4 w-4 text-[#60A5FA]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              TorrServer / HTTP Stream Bridge
            </h2>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              Recommended for Android &amp; desktop TCP BitTorrent magnets. Enter your local TorrServe MatriX URL.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={torrServerUrl}
            onChange={(e) => setTorrServerUrl(e.target.value)}
            placeholder="http://127.0.0.1:8090"
            aria-label="TorrServer URL"
            className="min-h-[42px] flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-[#EDF2EF] dark:bg-[#0A0A0A] px-3 text-xs font-mono-tabular text-slate-900 dark:text-white focus:border-[#3B82F6] focus:outline-none"
          />
          <button
            type="button"
            disabled={pinging}
            onClick={() => void handlePingServer()}
            className="min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-[#EDF2EF] dark:bg-[#1C1C1E] px-4 text-xs font-semibold text-slate-900 dark:text-white hover:border-[#3B82F6] whitespace-nowrap"
          >
            {pinging ? 'Checking...' : 'Test & Save'}
          </button>
        </div>
        {serverPing && (
          <div
            className={`flex items-center gap-2 text-xs font-mono-tabular ${
              serverPing.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'
            }`}
          >
            {serverPing.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>
              {serverPing.ok
                ? `Connected (${serverPing.version}) in ${serverPing.ms} ms`
                : `Unreachable (${serverPing.ms} ms): ${serverPing.error}`}
            </span>
          </div>
        )}
      </section>

      {/* Recent Magnet / Torrent History */}
      {history.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent Links ({history.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                clearTorrentHistory();
                setHistory([]);
              }}
              className="text-xs text-slate-500 dark:text-neutral-400 hover:text-red-500 dark:hover:text-red-400"
            >
              Clear all
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121212]">
            {history.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    setLinkInput(entry.raw);
                    handleParse(entry.raw);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                    {entry.displayName}
                  </p>
                  <p className="truncate text-[11px] font-mono-tabular text-slate-500 dark:text-neutral-400">
                    {entry.infoHash ? `btih:${entry.infoHash}` : entry.raw}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setHistory(removeTorrentHistoryItem(entry.id))}
                  aria-label={`Remove ${entry.displayName}`}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
