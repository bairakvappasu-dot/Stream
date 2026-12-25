import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTorrServerStreamUrl,
  decodeBencode,
  DEFAULT_WEBRTC_TRACKERS,
  enrichMagnetWithWebRtcTrackers,
  formatBytes,
  isTorrentOrMagnet,
  isVideoFileName,
  parseTorrentFileBytes,
  parseTorrentInput,
} from './torrent';
import { isDirectCorsFriendlyHost } from './proxy';

describe('torrent helpers', () => {
  it('detects magnet links and .torrent URLs', () => {
    assert.equal(
      isTorrentOrMagnet('magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Sample'),
      true
    );
    assert.equal(isTorrentOrMagnet('https://example.org/files/movie.torrent'), true);
    assert.equal(isTorrentOrMagnet('https://example.org/video.mp4'), false);
    assert.equal(isTorrentOrMagnet(''), false);
  });

  it('parses 40-char hex and 32-char base32 magnet links', () => {
    const hexMagnet =
      'magnet:?xt=urn:btih:0123456789ABCDEF0123456789ABCDEF01234567&dn=Big+Buck+Bunny&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce';
    const parsedHex = parseTorrentInput(hexMagnet);
    assert.equal(parsedHex.kind, 'magnet');
    assert.equal(parsedHex.infoHash, '0123456789abcdef0123456789abcdef01234567');
    assert.equal(parsedHex.displayName, 'Big Buck Bunny');
    assert.equal(parsedHex.trackers.length, 1);

    const b32Magnet = 'magnet:?xt=urn:btih:ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const parsedB32 = parseTorrentInput(b32Magnet);
    assert.equal(parsedB32.kind, 'magnet');
    assert.equal(parsedB32.infoHash, 'abcdefghijklmnopqrstuvwxyz234567');
  });

  it('enriches magnet links with WebRTC wss trackers without duplicates', () => {
    const base = 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Demo';
    const enriched = enrichMagnetWithWebRtcTrackers(base);
    for (const tr of DEFAULT_WEBRTC_TRACKERS) {
      assert.ok(enriched.includes(encodeURIComponent(tr)), `missing tracker ${tr}`);
    }
    const onceMore = enrichMagnetWithWebRtcTrackers(enriched);
    assert.equal(onceMore, enriched);
  });

  it('decodes bencoded .torrent bytes into infoHash, files, and magnet URI', async () => {
    const enc = new TextEncoder();
    const announce = 'wss://tracker.openwebtorrent.com';
    const torrentStr =
      `d8:announce${announce.length}:${announce}4:infod6:lengthi1048576e4:name10:sample.mp412:piece lengthi16384e6:pieces20:01234567890123456789ee`;
    const bytes = enc.encode(torrentStr);

    const decoded = decodeBencode(bytes);
    assert.ok(decoded.infoSlice && decoded.infoSlice.length > 0);

    const meta = await parseTorrentFileBytes(bytes);
    assert.match(meta.infoHash, /^[a-f0-9]{40}$/);
    assert.equal(meta.displayName, 'sample.mp4');
    assert.equal(meta.files.length, 1);
    assert.equal(meta.files[0].isVideo, true);
    assert.equal(meta.files[0].length, 1048576);
    assert.ok(meta.magnetUri.startsWith(`magnet:?xt=urn:btih:${meta.infoHash}`));
    assert.ok(meta.magnetUri.includes(encodeURIComponent('wss://tracker.openwebtorrent.com')));
  });

  it('parses .torrent URLs and rejects invalid links', () => {
    const t = parseTorrentInput('https://archive.org/download/demo/demo_archive.torrent');
    assert.equal(t.kind, 'torrent_url');
    assert.equal(t.displayName, 'demo_archive');

    assert.throws(() => parseTorrentInput('magnet:?xt=urn:btih:bad'), /Invalid magnet link/);
    assert.throws(() => parseTorrentInput('not a link'), /Invalid link/);
    assert.throws(() => parseTorrentInput('ftp://example.com/a.torrent'), /Only magnet:/);
  });

  it('builds TorrServer stream URLs and formats bytes', () => {
    const magnet = 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567';
    const url = buildTorrServerStreamUrl('http://127.0.0.1:8090/', magnet, 2, false);
    assert.equal(
      url,
      `http://127.0.0.1:8090/stream?link=${encodeURIComponent(magnet)}&index=2&play`
    );
    assert.equal(isVideoFileName('movie.1080p.mkv'), true);
    assert.equal(isVideoFileName('sample.txt'), false);
    assert.equal(formatBytes(1536 * 1024), '1.5 MB');
  });

  it('recognizes CORS-friendly repo hosts for fast direct loading', () => {
    assert.equal(isDirectCorsFriendlyHost('https://raw.githubusercontent.com/user/repo/main/repo.json'), true);
    assert.equal(isDirectCorsFriendlyHost('https://cdn.jsdelivr.net/gh/user/repo@main/plugins.json'), true);
    assert.equal(isDirectCorsFriendlyHost('https://unknown-scraper.example/api'), false);
  });
});
