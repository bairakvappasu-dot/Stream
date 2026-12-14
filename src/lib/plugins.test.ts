import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPluginError,
  clearAutoDisableToastMemory,
  normalizeLoadedModule,
  onPluginAutoDisabled,
  PluginFailureError,
  resolveEnabledProviders,
  safeCall,
  wrapProviderSafe,
} from './plugins';
import { clearAllPluginHealth, getPluginHealth, setPluginHealth } from './health';
import {
  DEFAULT_PLAYER_PREFS,
  normalizePlayerPrefs,
} from './playerPrefs';
import {
  buildExternalIntentUrl,
  isMobileBrowser,
} from './externalPlayer';
import { parseProxyListText, PROXIES, px } from './proxy';
import { convertSrtToVtt } from '../components/Player';
import type { InstalledPlugin } from './types';

describe('Part A: proxy & plugin hardening', () => {
  it('defines 3 ordered default proxies and parses custom {url} proxy lines', () => {
    assert.equal(PROXIES.length, 3);
    assert.ok(PROXIES[0]('https://a.com/x?y=1').includes('corsproxy.io'));
    assert.ok(PROXIES[1]('https://a.com/x?y=1').includes('allorigins'));
    assert.ok(PROXIES[2]('https://a.com/x?y=1').includes('codetabs'));

    const parsed = parseProxyListText(
      'https://myproxy.example/fetch?target={url}\n# comment\nhttps://other.example/?q='
    );
    assert.equal(parsed.length, 2);
    assert.equal(
      parsed[0]('https://site.test/a'),
      'https://myproxy.example/fetch?target=https%3A%2F%2Fsite.test%2Fa'
    );
    assert.equal(
      parsed[1]('https://site.test/a'),
      'https://other.example/?q=https%3A%2F%2Fsite.test%2Fa'
    );
  });

  it('px() retries proxies and throws ALL_PROXIES_FAILED when all fail', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return new Response('nope', { status: 502 });
    }) as typeof fetch;

    try {
      await assert.rejects(() => px('https://target.example/feed'), /ALL_PROXIES_FAILED/);
      assert.equal(calls, 3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('classifies import, proxy, api_too_new, and crash errors accurately', () => {
    assert.equal(
      classifyPluginError(new SyntaxError('Unexpected token')).status,
      'import_fail'
    );
    assert.equal(
      classifyPluginError(new Error('Failed to fetch dynamically imported module: https://x.js'))
        .status,
      'import_fail'
    );
    assert.equal(classifyPluginError(new Error('ALL_PROXIES_FAILED')).status, 'proxy');
    assert.equal(classifyPluginError(new TypeError('Cannot read x')).status, 'crash');
    assert.equal(
      classifyPluginError(new PluginFailureError('api_too_new', 'v3 > v1')).status,
      'api_too_new'
    );
    assert.equal(
      classifyPluginError(new Error('random failure'), { fromMethod: true }).status,
      'crash'
    );
  });

  it('compat normalizer handles mod.default, mod.Provider, plain object, and method aliases', async () => {
    const plainPlugin = {
      internalName: 'plain',
      name: 'Plain',
      className: 'default',
      lang: 'ta',
    };

    const normalized = normalizeLoadedModule(
      {
        Provider: {
          home: async (page: number) => [{ title: `Item ${page}`, url: 'https://x/1' }],
          load: async (url: string) => ({ title: 'Loaded', episodes: [{ title: 'E1', url }] }),
          loadLinks: async (url: string) => [{ url: `${url}/stream.m3u8`, isHls: true }],
        },
      },
      plainPlugin
    );

    const homeItems = await normalized.home(1);
    assert.equal(homeItems[0].title, 'Item 1');
    const searchFallback = await normalized.search('anything', 2);
    assert.equal(searchFallback[0].title, 'Item 2');
    const det = await normalized.details('https://x/ep');
    assert.equal(det.title, 'Loaded');
    const lnks = await normalized.links('https://x/ep');
    assert.equal(lnks[0].isHls, true);

    assert.throws(
      () => normalizeLoadedModule({ default: { search: async () => [] } }, plainPlugin),
      (err: unknown) =>
        err instanceof PluginFailureError &&
        err.status === 'import_fail' &&
        err.detail === 'no methods'
    );
  });

  it('safeCall retries once after failure and succeeds on retry', async () => {
    let attempts = 0;
    const out = await safeCall(
      async () => {
        attempts++;
        if (attempts === 1) throw new Error('transient');
        return 'ok-value';
      },
      2000,
      10
    );
    assert.equal(out, 'ok-value');
    assert.equal(attempts, 2);
  });

  it('auto-disables provider on 3 consecutive crashes and emits toast once', async () => {
    await clearAllPluginHealth();
    clearAutoDisableToastMemory('crasher');
    let toastCount = 0;
    const unsub = onPluginAutoDisabled((ev) => {
      if (ev.internalName === 'crasher') toastCount++;
    });

    const wrapped = wrapProviderSafe(
      {
        internalName: 'crasher',
        name: 'Crasher',
        lang: 'en',
        baseUrl: 'https://example.com',
        home: async () => {
          throw new TypeError('boom');
        },
        search: async () => [],
        details: async () => ({ title: 'x', episodes: [] }),
        links: async () => [],
      },
      { internalName: 'crasher', name: 'Crasher' }
    );

    await assert.rejects(() => wrapped.home(1));
    assert.equal(getPluginHealth('crasher').status, 'crash');
    assert.equal(getPluginHealth('crasher').fails, 1);

    await assert.rejects(() => wrapped.home(1));
    assert.equal(getPluginHealth('crasher').fails, 2);

    await assert.rejects(() => wrapped.home(1));
    assert.equal(getPluginHealth('crasher').status, 'disabled');
    assert.equal(getPluginHealth('crasher').fails, 3);
    assert.equal(toastCount, 1);
    unsub();
  });

  it('skips api_too_new and disabled plugins in resolveEnabledProviders without throwing', async () => {
    await clearAllPluginHealth();
    await setPluginHealth('disabled_one', { status: 'disabled', fails: 3 });

    const list: InstalledPlugin[] = [
      {
        internalName: 'too_new',
        name: 'Too New',
        url: 'https://cdn.jsdelivr.net/gh/a/b@main/c.js',
        className: 'TooNew',
        version: 1,
        apiVersion: 3,
        repoUrl: 'https://example.com/repo.json',
        enabled: true,
        installedAt: 1,
      },
      {
        internalName: 'disabled_one',
        name: 'Disabled One',
        url: 'https://cdn.jsdelivr.net/gh/a/b@main/d.js',
        className: 'DisabledOne',
        version: 1,
        apiVersion: 1,
        repoUrl: 'https://example.com/repo.json',
        enabled: true,
        installedAt: 1,
      },
    ];

    const res = await resolveEnabledProviders(list);
    assert.equal(res.providers.length, 0);
    assert.equal(res.skipped.length, 2);
    assert.equal(getPluginHealth('too_new').status, 'api_too_new');
    assert.equal(getPluginHealth('too_new').detail, 'v3 > v1');
  });
});

describe('Part B: playerPrefs, externalPlayer, and SRT->VTT', () => {
  it('normalizes playerPrefs defaults and bounds cleanly', () => {
    assert.deepEqual(normalizePlayerPrefs(null), DEFAULT_PLAYER_PREFS);
    const custom = normalizePlayerPrefs({
      playerType: 'mpv',
      seekSec: 20,
      holdSpeed: 2.5,
      bufferSec: 45,
      autoResume: false,
      aspect: 'cover',
      subSize: 22,
    });
    assert.equal(custom.playerType, 'mpv');
    assert.equal(custom.seekSec, 20);
    assert.equal(custom.holdSpeed, 2.5);
    assert.equal(custom.bufferSec, 45);
    assert.equal(custom.autoResume, false);
    assert.equal(custom.aspect, 'cover');
    assert.equal(custom.subSize, 22);
  });

  it('builds exact Android intent URIs for VLC, MX, MPV, and Just Player', () => {
    const stream = 'https://cdn.example.com/live/master.m3u8?token=a&b=1';
    assert.equal(
      buildExternalIntentUrl('vlc', stream),
      `intent://${encodeURIComponent(stream)}#Intent;scheme=https;package=org.videolan.vlc;type=video/*;end`
    );
    assert.equal(
      buildExternalIntentUrl('mx', stream),
      `intent://${encodeURIComponent(stream)}#Intent;scheme=https;package=com.mxtech.videoplayer.ad;type=video/*;end`
    );
    assert.equal(
      buildExternalIntentUrl('mpv', stream),
      `intent://${encodeURIComponent(stream)}#Intent;scheme=https;package=is.xyz.mpv;type=video/*;end`
    );
    assert.equal(
      buildExternalIntentUrl('just', stream),
      `intent://${encodeURIComponent(stream)}#Intent;scheme=https;package=com.brouken.player;type=video/*;end`
    );
    assert.equal(isMobileBrowser('Mozilla/5.0 (Linux; Android 14)'), true);
    assert.equal(isMobileBrowser('Mozilla/5.0 (X11; Linux x86_64)'), false);
  });

  it('converts SRT subtitles to WebVTT accurately', () => {
    const srt = `1\r\n00:01:02,345 --> 00:01:05,678\r\nHello Tamil Cinema\r\n`;
    const vtt = convertSrtToVtt(srt);
    assert.ok(vtt.startsWith('WEBVTT\n\n'));
    assert.ok(vtt.includes('00:01:02.345 --> 00:01:05.678'));
    assert.ok(vtt.includes('Hello Tamil Cinema'));
  });
});
