import type { PlayerType } from '@/lib/playerPrefs';

export type ExternalPlayerId = Exclude<PlayerType, 'builtin'>;

export interface ExternalPlayerApp {
  id: ExternalPlayerId;
  name: string;
  pkg: string;
  tagline: string;
}

export const EXTERNAL_PLAYERS: ExternalPlayerApp[] = [
  {
    id: 'vlc',
    name: 'VLC Media Player',
    pkg: 'org.videolan.vlc',
    tagline: 'Open source, all codecs & network streams',
  },
  {
    id: 'mx',
    name: 'MX Player',
    pkg: 'com.mxtech.videoplayer.ad',
    tagline: 'HW+ decoding, gestures & audio sync',
  },
  {
    id: 'mpv',
    name: 'mpv-android',
    pkg: 'is.xyz.mpv',
    tagline: 'High-quality scaling & ASS/SSA subtitles',
  },
  {
    id: 'just',
    name: 'Just (Video) Player',
    pkg: 'com.brouken.player',
    tagline: 'ExoPlayer HDR10+ & auto frame rate',
  },
];

export function isMobileBrowser(ua?: string): boolean {
  const agent =
    ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(
    agent
  );
}

export function getExternalPlayerPackage(id: ExternalPlayerId): string {
  const found = EXTERNAL_PLAYERS.find((p) => p.id === id);
  return found ? found.pkg : 'org.videolan.vlc';
}

export function buildExternalIntentUrl(player: ExternalPlayerId, url: string): string {
  const pkg = getExternalPlayerPackage(player);
  return `intent://${encodeURIComponent(url)}#Intent;scheme=https;package=${pkg};type=video/*;end`;
}

export function launchExternalPlayer(player: ExternalPlayerId, url: string): string {
  const intentUrl = buildExternalIntentUrl(player, url);
  if (typeof window !== 'undefined') {
    window.location.href = intentUrl;
  }
  return intentUrl;
}
