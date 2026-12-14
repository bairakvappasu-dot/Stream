import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampBrightness,
  clampSeek,
  computeNextEpisodeIndex,
  DEFAULT_APP_SETTINGS,
  formatClock,
  formatServerInfo,
  normalizeAppSettings,
  pickPreferredLinkIndex,
} from './playerPreferences';

describe('playerPreferences', () => {
  it('normalizes valid and invalid settings back to safe defaults', () => {
    assert.deepEqual(normalizeAppSettings(null), DEFAULT_APP_SETTINGS);
    assert.deepEqual(
      normalizeAppSettings({
        defaultPlaybackSpeed: 1.5,
        seekStepSec: 15,
        autoPlayNext: false,
        rememberPosition: false,
        defaultAspectMode: 'cover',
        preferredQuality: '720p',
        enableGestures: false,
        defaultSubtitlesEnabled: false,
      }),
      {
        defaultPlaybackSpeed: 1.5,
        seekStepSec: 15,
        autoPlayNext: false,
        rememberPosition: false,
        defaultAspectMode: 'cover',
        preferredQuality: '720p',
        enableGestures: false,
        defaultSubtitlesEnabled: false,
      }
    );

    const invalid = normalizeAppSettings({
      defaultPlaybackSpeed: 99,
      seekStepSec: 7,
      defaultAspectMode: 'stretch',
      preferredQuality: '8k',
    });
    assert.equal(invalid.defaultPlaybackSpeed, 1);
    assert.equal(invalid.seekStepSec, 10);
    assert.equal(invalid.defaultAspectMode, 'contain');
    assert.equal(invalid.preferredQuality, 'auto');
  });

  it('formats playback clocks accurately for short and multi-hour streams', () => {
    assert.equal(formatClock(-5), '00:00');
    assert.equal(formatClock(NaN), '00:00');
    assert.equal(formatClock(65), '01:05');
    assert.equal(formatClock(3661), '1:01:01');
  });

  it('clamps seek position and brightness safely', () => {
    assert.equal(clampSeek(5, -10, 100), 0);
    assert.equal(clampSeek(95, 10, 100), 100);
    assert.equal(clampSeek(30, 10, 100), 40);
    assert.equal(clampBrightness(0.1), 0.4);
    assert.equal(clampBrightness(2.5), 1.4);
    assert.equal(clampBrightness(1.15), 1.15);
  });

  it('formats server metadata and selects preferred stream quality', () => {
    const links = [
      { url: 'https://cdn1.example.org/video_480p.mp4', quality: '480p', name: 'Mirror A' },
      { url: 'https://cdn2.example.net/master.m3u8', quality: '1080p', name: 'Primary HLS', isHls: true },
      { url: 'https://cdn3.example.com/720.mp4', quality: '720p', source: 'FastCDN' },
    ];

    const formatted = formatServerInfo(links[1], 1);
    assert.equal(formatted.serverName, 'Primary HLS');
    assert.equal(formatted.qualityLabel, '1080p');
    assert.equal(formatted.formatLabel, 'HLS');
    assert.equal(formatted.host, 'cdn2.example.net');

    const fallbackName = formatServerInfo(links[2], 2);
    assert.equal(fallbackName.serverName, 'FastCDN');
    assert.equal(fallbackName.formatLabel, 'MP4');

    assert.equal(pickPreferredLinkIndex(links, '1080p'), 1);
    assert.equal(pickPreferredLinkIndex(links, '720p'), 2);
    assert.equal(pickPreferredLinkIndex(links, 'auto'), 0);
  });

  it('computes next episode index cleanly', () => {
    const eps = [
      { title: 'Ep 1', url: 'https://a/1' },
      { title: 'Ep 2', url: 'https://a/2' },
      { title: 'Ep 3', url: 'https://a/3' },
    ];
    assert.equal(computeNextEpisodeIndex(eps, 'https://a/1'), 1);
    assert.equal(computeNextEpisodeIndex(eps, 'https://a/3'), -1);
    assert.equal(computeNextEpisodeIndex(eps, 'https://a/missing'), -1);
  });
});
