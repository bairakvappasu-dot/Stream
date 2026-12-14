export const API_VERSION = 1;

export type PluginStatus =
  | 'ok'
  | 'import_fail'
  | 'api_too_new'
  | 'proxy'
  | 'crash'
  | 'disabled'
  | 'untested'
  | 'unknown';

export interface PluginHealth {
  status: PluginStatus;
  detail?: string;
  fails: number;
  lastTested?: number;
  itemCount?: number;
}

export interface MediaItem {
  title: string;
  url: string;
  poster?: string;
}

export interface SubtitleTrack {
  lang: string;
  url: string;
  label?: string;
}

export interface StreamLink {
  url: string;
  quality?: string;
  name?: string;
  source?: string;
  headers?: Record<string, string>;
  isHls?: boolean;
  subtitles?: SubtitleTrack[];
}

export interface Provider {
  internalName: string;
  name: string;
  lang: string;
  baseUrl: string;
  home(page: number): Promise<MediaItem[]>;
  search(q: string, page: number): Promise<MediaItem[]>;
  details(url: string): Promise<{ title: string; plot?: string; episodes: MediaItem[] }>;
  links(url: string): Promise<StreamLink[]>;
}

export interface RepoPlugin {
  internalName: string;
  name: string;
  url: string;
  className: string;
  version: number;
  apiVersion: number;
  lang?: string;
  health?: PluginHealth;
}

export interface Repo {
  name: string;
  description?: string;
  manifestVersion: number;
  plugins: RepoPlugin[];
}

export interface StoredRepo extends Repo {
  url: string;
  addedAt: number;
}

export interface InstalledPlugin extends RepoPlugin {
  repoUrl: string;
  enabled: boolean;
  installedAt: number;
  builtIn?: boolean;
}

export interface WatchlistEntry extends MediaItem {
  providerInternalName: string;
  addedAt: number;
}

export interface HistoryEntry {
  url: string;
  title: string;
  poster?: string;
  providerInternalName: string;
  mediaUrl: string;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}
