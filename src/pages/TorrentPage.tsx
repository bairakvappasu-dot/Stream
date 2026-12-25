import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileUp,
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
  DEFAULT_WEBRTC_TRACKERS,
  enrichMagnetWithWebRtcTrackers,
  fetchAndParseTorrentUrl,
  formatBytes,
  getSavedTorrServerUrl,
  getTorrentHistory,
  isVideoFileName,
  openMagnetInExternalApp,
  parseTorrentFileBytes,
  parseTorrentInput,
  removeTorrentHistoryItem,
  resolveTorrServerFiles,
  saveTorrentHistoryItem,
  saveTorrServerUrl,
  testTorrServerConnection,
  type ParsedTorrentInput,
  type TorrentFileItem,
  type TorrentHistoryEntry,
  type TorrServerFile,
} from '@/lib/torrent';

interface WebTorrentFileLike {
  name: string;
  length: number;
  renderTo?: (
    elem: HTMLVideoElement,
    opts?: Record<string, unknown>,
    cb?: (err: Error | null) => void
  ) => void;
  getBlobURL?: (cb: (err: Error | null, url?: string) => void) => void;
}

interface WebTorrentInstanceLike {
  name: string;
  infoHash: string;
  files: WebTorrentFileLike[];
  numPeers: number;
  downloadSpeed: number;
  progress: number;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
}

interface WebTorrentClientLike {
  add: (
    torrentId: string,
    opts: { announce?: string[] },
    cb: (torrent: WebTorrentInstanceLike) => void
  ) => void;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  destroy: (cb?: () => void) => void;
}

type WebTorrentConstructor = new () => WebTorrentClientLike;

const WEBTORRENT_SCRIPT_URLS = [
  'https://cdn.jsdelivr.net/npm/webtorrent@2/webtorrent.min.js',
  'https://unpkg.com/webtorrent@2/webtorrent.min.js',
];

let webTorrentLoadPromise: Promise<WebTorrentConstructor> | null = null;

function loadWebTorrentScript(): Promise<WebTorrentConstructor> {
  const win = window as Window & { WebTorrent?: WebTorrentConstructor };
  if (typeof win.WebTorrent === 'function') {
    return Promise.resolve(win.WebTorrent);
  }
  if (webTorrentLoadPromise) return webTorrentLoadPromise;

  webTorrentLoadPromise = new Promise<WebTorrentConstructor>((resolve, reject) => {
    const tryIndex = (idx: number) => {
      if (idx >= WEBTORRENT_SCRIPT_URLS.length) {
        webTorrentLoadPromise = null;
        reject(new Error('Could not load WebTorrent engine from CDN.'));
        return;
      }
      const script = document.createElement('script');
      script.src = WEBTORRENT_SCRIPT_URLS[idx];
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        if (typeof win.WebTorrent === 'function') {
          resolve(win.WebTorrent);
        } else {
          script.remove();
          tryIndex(idx + 1);
        }
      };
      script.onerror = () => {
        script.remove();
        tryIndex(idx + 1);
      };
      document.head.appendChild(script);
    };
    tryIndex(0);
  });

  return webTorrentLoadPromise;
}

export const TorrentPage: React.FC<{
  initialInput?: string;
  onConsumeInitialInput?: () => void;
  onPlayStreamUrl: (url: string, title?: string) => void;
}> = ({ initialInput, onConsumeInitialInput, onPlayStreamUrl }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [linkInput, setLinkInput] = useState('');
  const [parsed, setParsed] = useState<ParsedTorrentInput | null>(null);
  const [parsedFiles, setParsedFiles] = useState<TorrentFileItem[]>([]);
  const [effectiveMagnet, setEffectiveMagnet] = useState<string | null>(null);
  const [parsingTorrent, setParsingTorrent] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [copiedMagnet, setCopiedMagnet] = useState(false);

  const [torrServerUrl, setTorrServerUrl] = useState(() => getSavedTorrServerUrl());
  const [serverPing, setServerPing] = useState<{
    ok: boolean;
    ms: number;
    version?: string;
    error?: string;
  } | null>(null);
  const [pinging, setPinging] = useState(false);
  const [checkingBeforeStream, setCheckingBeforeStream] = useState(false);
  const [torrOfflineNotice, setTorrOfflineNotice] = useState<string | null>(null);

  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolvedTitle, setResolvedTitle] = useState<string>('');
  const [resolvedFiles, setResolvedFiles] = useState<TorrServerFile[]>([]);

  const [history, setHistory] = useState<TorrentHistoryEntry[]>(() => getTorrentHistory());

  // WebTorrent in-browser WebRTC state
  const wtClientRef = useRef<WebTorrentClientLike | null>(null);
  const wtVideoRef = useRef<HTMLVideoElement | null>(null);
  const wtStatsTimerRef = useRef<number | null>(null);
  const wtTorrentRef = useRef<WebTorrentInstanceLike | null>(null);
  const [wtStatus, setWtStatus] = useState<string | null>(null);
  const [wtError, setWtError] = useState<string | null>(null);
  const [wtActive, setWtActive] = useState(false);
  const [wtFiles, setWtFiles] = useState<Array<{ idx: number; name: string; length: number }>>([]);
  const [wtActiveFileIdx, setWtActiveFileIdx] = useState<number>(0);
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
    wtTorrentRef.current = null;
    setWtActive(false);
    setWtFiles([]);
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

  const handleParse = async (rawValue: string) => {
    setParseError(null);
    setResolveError(null);
    setTorrOfflineNotice(null);
    setResolvedFiles([]);
    setResolvedTitle('');
    setParsedFiles([]);
    setEffectiveMagnet(null);
    setWtError(null);
    if (!rawValue.trim()) {
      setParsed(null);
      return;
    }
    try {
      const info = parseTorrentInput(rawValue);
      setParsed(info);
      setHistory(saveTorrentHistoryItem(info));

      if (info.kind === 'magnet') {
        setEffectiveMagnet(enrichMagnetWithWebRtcTrackers(info.raw));
      } else if (info.kind === 'torrent_url') {
        setParsingTorrent(true);
        try {
          const meta = await fetchAndParseTorrentUrl(info.raw);
          setParsed({
            kind: 'torrent_url',
            raw: info.raw,
            infoHash: meta.infoHash,
            displayName: meta.displayName,
            trackers: meta.trackers,
          });
          setParsedFiles(meta.files);
          setEffectiveMagnet(meta.magnetUri);
        } catch (err) {
          setParseError(
            `Could not decode .torrent metadata (${err instanceof Error ? err.message : String(err)}). You can still try TorrServer below or upload the .torrent file directly.`
          );
        } finally {
          setParsingTorrent(false);
        }
      }
    } catch (err) {
      setParsed(null);
      setParseError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleTorrentFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParseError(null);
    setResolveError(null);
    setTorrOfflineNotice(null);
    setResolvedFiles([]);
    setWtError(null);
    setParsingTorrent(true);
    try {
      const buf = await file.arrayBuffer();
      const meta = await parseTorrentFileBytes(new Uint8Array(buf), file.name.replace(/\.torrent$/i, ''));
      const entry: ParsedTorrentInput = {
        kind: 'torrent_file',
        raw: meta.magnetUri,
        infoHash: meta.infoHash,
        displayName: meta.displayName,
        trackers: meta.trackers,
      };
      setLinkInput(meta.magnetUri);
      setParsed(entry);
      setParsedFiles(meta.files);
      setEffectiveMagnet(meta.magnetUri);
      setHistory(saveTorrentHistoryItem(entry));
    } catch (err) {
      setParseError(
        `Invalid .torrent file: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setParsingTorrent(false);
    }
  };

  useEffect(() => {
    if (initialInput && initialInput.trim()) {
      setLinkInput(initialInput.trim());
      void handleParse(initialInput.trim());
      onConsumeInitialInput?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialInput]);

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard?.readText();
      if (text) {
        setLinkInput(text.trim());
        void handleParse(text.trim());
      }
    } catch {
      setParseError('Clipboard access denied. Long-press the input box to paste.');
    }
  };

  const handleCopyMagnet = async () => {
    const mag = effectiveMagnet || (parsed?.kind === 'magnet' ? parsed.raw : '');
    if (!mag) return;
    try {
      await navigator.clipboard?.writeText(mag);
      setCopiedMagnet(true);
      window.setTimeout(() => setCopiedMagnet(false), 1800);
    } catch {
      setParseError('Could not copy magnet link automatically.');
    }
  };

  const handlePingServer = async () => {
    setPinging(true);
    setTorrOfflineNotice(null);
    try {
      const saved = saveTorrServerUrl(torrServerUrl);
      setTorrServerUrl(saved);
      const res = await testTorrServerConnection(saved, 3000);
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
    setTorrOfflineNotice(null);
    setResolvedFiles([]);
    try {
      const saved = saveTorrServerUrl(torrServerUrl);
      setTorrServerUrl(saved);
      const ping = await testTorrServerConnection(saved, 2500);
      setServerPing(ping);
      if (!ping.ok) {
        setTorrOfflineNotice(
          `TorrServer is not running at ${saved}. Use "Play in Browser (WebTorrent)" or "Open Magnet App" instead, or start TorrServe MatriX on your phone.`
        );
        return;
      }
      const targetLink = effectiveMagnet || parsed.raw;
      const data = await resolveTorrServerFiles(saved, targetLink);
      setResolvedTitle(data.title || parsed.displayName);
      setResolvedFiles(data.files);
      if (data.files.length === 0) {
        setResolveError('TorrServer connected, but no files were listed yet.');
      }
    } catch (err) {
      setResolveError(err instanceof Error ? err.message : String(err));
    } finally {
      setResolving(false);
    }
  };

  /**
   * Probes TorrServer reachability BEFORE launching MX Player or Built-in player
   * so users never get sent to a dead http://127.0.0.1:8090 stream URL.
   */
  const handleTorrServerStream = async (
    target: 'builtin' | 'mx',
    fileIndex = 1,
    fileTitle?: string
  ) => {
    if (!parsed || checkingBeforeStream) return;
    setTorrOfflineNotice(null);
    setResolveError(null);
    setCheckingBeforeStream(true);
    try {
      const saved = saveTorrServerUrl(torrServerUrl);
      setTorrServerUrl(saved);
      const ping = await testTorrServerConnection(saved, 2500);
      setServerPing(ping);
      if (!ping.ok) {
        setTorrOfflineNotice(
          `TorrServer (${saved}) is offline. Start TorrServe MatriX to stream TCP torrents in MX Player, or tap "Play in Browser (WebTorrent)" / "Open Magnet App" below.`
        );
        return;
      }
      const linkToStream = effectiveMagnet || parsed.raw;
      const streamUrl = buildTorrServerStreamUrl(saved, linkToStream, fileIndex, false);
      if (target === 'mx') {
        launchExternalPlayer('mx', streamUrl);
      } else {
        onPlayStreamUrl(streamUrl, fileTitle || parsed.displayName);
      }
    } finally {
      setCheckingBeforeStream(false);
    }
  };

  const renderWebTorrentFile = (file: WebTorrentFileLike, idx: number) => {
    setWtActiveFileIdx(idx);
    setWtStatus(`Streaming: ${file.name}`);
    setWtError(null);
    const videoEl = wtVideoRef.current;
    if (!videoEl) return;

    if (file.renderTo) {
      file.renderTo(videoEl, { autoplay: true, controls: true }, (err) => {
        if (err) {
          setWtError(
            `Browser cannot decode this format directly (${err.message}). Try MP4/WebM or TorrServer + MX Player.`
          );
        }
      });
    } else if (file.getBlobURL) {
      file.getBlobURL((err, blobUrl) => {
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
  };

  const handleStartWebTorrent = async () => {
    const magnetToUse =
      effectiveMagnet || (parsed?.kind === 'magnet' ? enrichMagnetWithWebRtcTrackers(parsed.raw) : '');
    if (!magnetToUse) {
      setWtError('No magnet URI available. Paste a magnet:? link or upload a .torrent file.');
      return;
    }

    stopWebTorrent();
    setWtActive(true);
    setWtError(null);
    setTorrOfflineNotice(null);
    setWtStatus('Loading WebTorrent browser engine...');
    setWtStats({ peers: 0, speed: 0, progress: 0 });

    try {
      const WT = await loadWebTorrentScript();
      const client = new WT();
      client.on('error', (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        setWtError(`WebTorrent error: ${msg}`);
      });
      wtClientRef.current = client;
      setWtStatus('Connecting to WebRTC trackers & searching peers...');

      const peerTimeout = window.setTimeout(() => {
        setWtStatus((cur) =>
          cur && cur.includes('Connecting')
            ? 'No WebRTC peers found yet. Standard TCP torrents require TorrServe MatriX or an Android torrent app ("Open Magnet App").'
            : cur
        );
      }, 10000);

      client.add(magnetToUse, { announce: DEFAULT_WEBRTC_TRACKERS }, (torrent) => {
        window.clearTimeout(peerTimeout);
        wtTorrentRef.current = torrent;
        const listed = torrent.files.map((f, idx) => ({
          idx,
          name: f.name,
          length: f.length,
        }));
        setWtFiles(listed);

        const bestVideoIdx = torrent.files.findIndex((f) => /\.(mp4|webm|m4v|ogv)$/i.test(f.name));
        const fallbackVideoIdx = torrent.files.findIndex((f) => isVideoFileName(f.name));
        const targetIdx = bestVideoIdx >= 0 ? bestVideoIdx : fallbackVideoIdx >= 0 ? fallbackVideoIdx : 0;
        const videoFile = torrent.files[targetIdx];

        if (!videoFile) {
          setWtError('Torrent metadata loaded, but no playable files were found.');
          setWtStatus(null);
          return;
        }

        renderWebTorrentFile(videoFile, targetIdx);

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
          ? `WebTorrent failed: ${err.message}`
          : String(err)
      );
      setWtStatus(null);
      setWtActive(false);
    }
  };

  return (
    <div className="space-y-6 pb-10 max-w-4xl mx-auto">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-[#111111] text-black dark:text-white">
          <Magnet className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-black dark:text-white">
            Magnet &amp; Torrent
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Paste a magnet link, .torrent URL, or upload a .torrent file to stream.
          </p>
        </div>
      </div>

      {/* Paste Input & Local .torrent Upload Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleParse(linkInput);
        }}
        className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="magnet-input"
            className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
          >
            Magnet URI, .torrent URL, or Video Link
          </label>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-black px-2.5 py-1.5 text-[11px] font-semibold text-black dark:text-white hover:bg-neutral-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <FileUp className="h-3.5 w-3.5 shrink-0" />
            <span>Upload .torrent</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".torrent,application/x-bittorrent"
            className="hidden"
            onChange={(e) => void handleTorrentFileUpload(e)}
          />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="magnet-input"
            type="text"
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="magnet:?xt=urn:btih:... or https://.../movie.torrent"
            className="min-h-[46px] flex-1 rounded-xl border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-black px-3.5 text-xs font-mono-tabular text-black dark:text-white placeholder:text-neutral-500 focus:border-black dark:focus:border-white focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handlePasteClipboard()}
              aria-label="Paste from clipboard"
              className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-black px-3.5 text-xs font-semibold text-black dark:text-white hover:bg-neutral-200 dark:hover:bg-white/10 shrink-0"
            >
              <ClipboardPaste className="h-4 w-4" />
              <span>Paste</span>
            </button>
            <button
              type="submit"
              disabled={parsingTorrent}
              className="min-h-[46px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black px-5 text-xs font-bold hover:opacity-85 disabled:opacity-50 shrink-0"
            >
              {parsingTorrent ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              <span>{parsingTorrent ? 'Decoding...' : 'Load'}</span>
            </button>
          </div>
        </div>
        {parseError && (
          <p data-testid="torrent-parse-error" className="text-xs text-neutral-700 dark:text-neutral-300 border-l-2 border-black dark:border-white pl-2.5">
            {parseError}
          </p>
        )}
      </form>

      {/* Parsed Magnet / Torrent Details + Actions */}
      {parsed && (
        <section
          data-testid="torrent-parsed-card"
          className="rounded-2xl border border-black/25 dark:border-white/25 bg-white dark:bg-[#111111] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1 flex-1">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-black dark:text-white shrink-0" />
                <h2 className="truncate text-base font-bold text-black dark:text-white">
                  {parsed.displayName}
                </h2>
              </div>
              <p className="text-xs font-mono-tabular text-neutral-500 dark:text-neutral-400 break-all">
                {parsed.infoHash
                  ? `BTIH: ${parsed.infoHash} · ${parsed.trackers.length} tracker(s)`
                  : parsed.kind === 'torrent_url'
                    ? `Torrent URL · ${parsed.raw}`
                    : `Direct Video · ${parsed.raw}`}
              </p>
            </div>
            {effectiveMagnet && (
              <button
                type="button"
                onClick={() => void handleCopyMagnet()}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-black/15 dark:border-white/15 px-3 text-xs font-semibold text-black dark:text-white hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                {copiedMagnet ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedMagnet ? 'Copied' : 'Copy Magnet'}</span>
              </button>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {parsed.kind === 'direct_video' ? (
              <button
                type="button"
                onClick={() => onPlayStreamUrl(parsed.raw, parsed.displayName)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-black text-white dark:bg-white dark:text-black font-bold text-xs hover:opacity-85"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Now</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleStartWebTorrent()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-black text-white dark:bg-white dark:text-black px-3 text-xs font-bold hover:opacity-85"
                >
                  <Globe className="h-4 w-4" />
                  <span>Play in Browser</span>
                </button>

                <button
                  type="button"
                  disabled={checkingBeforeStream}
                  onClick={() => void handleTorrServerStream('mx', 1)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/20 dark:border-white/20 bg-neutral-100 dark:bg-black px-3 text-xs font-semibold text-black dark:text-white hover:bg-neutral-200 dark:hover:bg-white/10 disabled:opacity-50"
                >
                  {checkingBeforeStream ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                  <span>TorrServer → MX</span>
                </button>

                <button
                  type="button"
                  disabled={resolving}
                  onClick={() => void handleResolveTorrServer()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/20 dark:border-white/20 bg-neutral-100 dark:bg-black px-3 text-xs font-semibold text-black dark:text-white hover:bg-neutral-200 dark:hover:bg-white/10 disabled:opacity-50"
                >
                  {resolving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <HardDrive className="h-4 w-4" />
                  )}
                  <span>{resolving ? 'Loading...' : 'List Server Files'}</span>
                </button>

                {effectiveMagnet && (
                  <button
                    type="button"
                    onClick={() => openMagnetInExternalApp(effectiveMagnet)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/20 dark:border-white/20 bg-neutral-100 dark:bg-black px-3 text-xs font-semibold text-black dark:text-white hover:bg-neutral-200 dark:hover:bg-white/10"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open Magnet App</span>
                  </button>
                )}
              </>
            )}
          </div>

          {torrOfflineNotice && (
            <div
              data-testid="torrserver-offline-notice"
              className="rounded-xl border border-black/25 dark:border-white/25 bg-neutral-100 dark:bg-black p-3.5 text-xs text-black dark:text-neutral-200 space-y-2"
            >
              <p>{torrOfflineNotice}</p>
            </div>
          )}

          {resolveError && (
            <p className="rounded-xl border border-black/20 dark:border-white/20 bg-neutral-100 dark:bg-black p-3 text-xs text-neutral-800 dark:text-neutral-200">
              {resolveError}
            </p>
          )}

          {/* Decoded .torrent File Metadata List */}
          {parsedFiles.length > 0 && resolvedFiles.length === 0 && (
            <div className="space-y-2 pt-2 border-t border-black/10 dark:border-white/10">
              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Decoded .torrent files ({parsedFiles.length})
              </p>
              <div className="divide-y divide-black/10 dark:divide-white/10 rounded-xl border border-black/10 dark:border-white/10 bg-neutral-50 dark:bg-black max-h-56 overflow-y-auto">
                {parsedFiles.map((f) => (
                  <div
                    key={`${f.index}-${f.path}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-black dark:text-white">{f.path}</p>
                      <p className="font-mono-tabular text-[11px] text-neutral-500">
                        {formatBytes(f.length)} {f.isVideo ? '· Video' : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Resolved Files List from TorrServer */}
          {resolvedFiles.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-black/10 dark:border-white/10">
              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Files in {resolvedTitle || parsed.displayName} ({resolvedFiles.length})
              </p>
              <div className="divide-y divide-black/10 dark:divide-white/10 rounded-xl border border-black/10 dark:border-white/10 bg-neutral-50 dark:bg-black max-h-64 overflow-y-auto">
                {resolvedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-black dark:text-white">
                        {file.path}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-neutral-500">
                        #{file.id} · {formatBytes(file.length)} {file.isVideo ? '· Video' : ''}
                      </p>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleTorrServerStream('mx', file.id, file.path)}
                        className="min-h-[34px] rounded-lg bg-black text-white dark:bg-white dark:text-black px-3 text-[11px] font-bold"
                      >
                        MX
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTorrServerStream('builtin', file.id, file.path)}
                        className="min-h-[34px] rounded-lg border border-black/20 dark:border-white/20 text-black dark:text-white px-3 text-[11px] font-semibold"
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
            <div className="space-y-3 rounded-xl border border-white/15 bg-black p-3 text-white">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-300">
                <div className="flex items-center gap-2 min-w-0">
                  <Radio className="h-3.5 w-3.5 animate-pulse text-white shrink-0" />
                  <span className="truncate">{wtStatus || 'WebRTC active'}</span>
                </div>
                <div className="flex items-center gap-3 font-mono-tabular shrink-0">
                  <span>{wtStats.peers} peers</span>
                  <span>{formatBytes(wtStats.speed)}/s</span>
                  <span>{wtStats.progress}%</span>
                  <button
                    type="button"
                    onClick={stopWebTorrent}
                    className="text-white underline font-semibold"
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
              {wtFiles.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {wtFiles.map((f) => (
                    <button
                      key={`${f.idx}-${f.name}`}
                      type="button"
                      onClick={() => {
                        const tFile = wtTorrentRef.current?.files[f.idx];
                        if (tFile) renderWebTorrentFile(tFile, f.idx);
                      }}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium truncate max-w-full ${
                        wtActiveFileIdx === f.idx
                          ? 'bg-white text-black'
                          : 'border border-white/20 text-neutral-300 hover:text-white'
                      }`}
                    >
                      {f.name} ({formatBytes(f.length)})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {wtError && (
            <p className="text-xs text-neutral-700 dark:text-neutral-300 border-l-2 border-black dark:border-white pl-2.5">
              {wtError}
            </p>
          )}
        </section>
      )}

      {/* TorrServer Bridge Configuration */}
      <section className="rounded-2xl border border-black/15 dark:border-white/10 bg-white dark:bg-[#111111] p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-2.5">
          <Server className="h-4 w-4 shrink-0 mt-0.5 text-black dark:text-white" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-black dark:text-white">
              TorrServer Bridge (for TCP Torrents &amp; MX Player)
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Regular TCP torrents require TorrServe MatriX running on your device or LAN. Browser WebRTC works without a server for WebRTC-seeded magnets.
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
            className="min-h-[42px] flex-1 rounded-xl border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-black px-3 text-xs font-mono-tabular text-black dark:text-white focus:border-black dark:focus:border-white focus:outline-none"
          />
          <button
            type="button"
            disabled={pinging}
            onClick={() => void handlePingServer()}
            className="min-h-[42px] rounded-xl border border-black/15 dark:border-white/15 bg-neutral-100 dark:bg-black px-4 text-xs font-semibold text-black dark:text-white hover:bg-neutral-200 dark:hover:bg-white/10 whitespace-nowrap"
          >
            {pinging ? 'Checking...' : 'Test & Save'}
          </button>
        </div>
        {serverPing && (
          <div className="flex items-center gap-2 text-xs font-mono-tabular text-black dark:text-white">
            {serverPing.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-neutral-500" />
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
            <h2 className="text-sm font-semibold text-black dark:text-white">
              Recent Links ({history.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                clearTorrentHistory();
                setHistory([]);
              }}
              className="text-xs text-neutral-500 hover:text-black dark:hover:text-white"
            >
              Clear all
            </button>
          </div>
          <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#111111]">
            {history.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    setLinkInput(entry.raw);
                    void handleParse(entry.raw);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-medium text-black dark:text-white">
                    {entry.displayName}
                  </p>
                  <p className="truncate text-[11px] font-mono-tabular text-neutral-500">
                    {entry.infoHash ? `btih:${entry.infoHash}` : entry.raw}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setHistory(removeTorrentHistoryItem(entry.id))}
                  aria-label={`Remove ${entry.displayName}`}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-neutral-500 hover:text-black dark:hover:text-white"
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
