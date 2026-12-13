export type LangCode = 'ta-IN' | 'en';
export type ThemeMode = 'dark' | 'light';

export type MediaKind = 'movie' | 'series' | 'short' | 'podcast' | 'audiobook';
export type StreamQuality = '1080p' | '720p' | '480p' | 'HLS';

export interface EpisodeItem {
  id: string;
  season: number;
  episode: number;
  titleTa: string;
  titleEn: string;
  durationSec: number;
  synopsisTa: string;
  thumbnail?: string;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: 'ta' | 'en';
  url?: string;
  content?: string; // inline SRT/VTT
}

export interface MediaItem {
  id: string;
  titleTa: string;
  titleEn: string;
  kind: MediaKind;
  year: number;
  durationSec: number;
  rating: number;
  ageRating?: 'U' | 'UA' | 'A';
  language: 'Tamil' | 'English' | 'Malayalam' | 'Telugu' | 'Hindi';
  genres: string[];
  cast: string[];
  director: string;
  synopsisTa: string;
  synopsisEn: string;
  posterUrl?: string;
  backdropUrl?: string;
  logoUrl?: string;
  accentColor: string;
  sourcesCount: number;
  qualities: StreamQuality[];
  featured?: boolean;
  recentlyAdded?: boolean;
  sourceBadge?: string;
  imdbId?: string;
  archiveId?: string;
  ytTrailerId?: string;
  streamUrl?: string;
  streamType?: 'hls' | 'mp4';
  episodes?: EpisodeItem[];
  tmdbId?: number;
  inWatchlist?: boolean;
}

export interface SourceStream {
  id: string;
  mediaId: string;
  providerId: string;
  providerName: string;
  url: string;
  type: 'hls' | 'mp4' | 'webm' | 'synthetic' | 'youtube';
  quality: StreamQuality;
  language: 'Tamil' | 'English';
  subtitles?: SubtitleTrack[];
  reliabilityScore: number;
  label: string;
  episodeId?: string;
}

export interface ProviderManifest {
  id: string;
  name: string;
  version: string;
  baseUrl: string;
  pluginUrl?: string;
  iconUrl?: string;
  language: string;
  languageCode?: string;
  sfw: boolean;
  safetyStatus?: 'sfw' | 'unverified';
  enabled: boolean;
  reliability: number; // 0..100
  consecutiveFailures: number;
  successCount: number;
  failCount: number;
  resolverType:
    | 'direct-json'
    | 'archive-ia'
    | 'rss-podcast'
    | 'custom-template'
    | 'cloudstream-cs3'
    | 'cloudstream-web'
    | 'stremio-addon';
  searchTemplate: string;
  fetchTemplate: string;
  description?: string;
  repoId?: string;
  repoName?: string;
  tvTypes?: string[];
  authors?: string[];
  apiVersion?: number;
  fileSize?: number;
  status?: number;
  isCs3Plugin?: boolean;
  stremioCatalogs?: Array<{ type: string; id: string; name?: string }>;
  stremioResources?: string[];
  sourceType?: string;
  categories?: string[];
  settings?: Array<{
    key: string;
    name: string;
    default: string;
    options?: string[];
    value?: string;
  }>;
  catalog?: Array<{
    mediaId: string;
    titleTa: string;
    titleEn: string;
    year: number;
    kind: MediaKind;
    language: 'Tamil' | 'English';
    quality: StreamQuality;
    url: string;
    streamType: 'hls' | 'mp4' | 'webm' | 'synthetic';
    label: string;
  }>;
}

export interface RepositoryItem {
  id: string;
  name: string;
  description?: string;
  url: string;
  pluginLists: string[];
  providerIds: string[];
  sfw: true;
  lastSyncedAt: number;
  createdAt: number;
}

export type TrackCategory =
  | 'cinema'
  | 'indie'
  | 'devotional'
  | 'folk'
  | 'podcast'
  | 'audiobook';

export interface TrackItem {
  id: string;
  titleTa: string;
  titleEn: string;
  artist: string;
  album: string;
  category: TrackCategory;
  year: number;
  durationSec: number;
  language: 'Tamil';
  coverUrl?: string;
  accentColor: string;
  streamUrl: string;
  bitrateKbps: number;
  sizeBytes: number;
  bpm: number;
  lrcLyrics?: string;
  synthScale?: 'carnatic' | 'folk' | 'indie' | 'devotional' | 'ambient';
}

export interface HistoryItem {
  id: string;
  itemId: string;
  itemType: 'media' | 'track';
  titleTa: string;
  titleEn: string;
  positionSec: number;
  durationSec: number;
  episodeId?: string;
  providerName?: string;
  updatedAt: number;
}

export interface DownloadItem {
  id: string;
  itemId: string;
  itemType: 'media' | 'track' | 'export';
  titleTa: string;
  titleEn: string;
  subtitle?: string;
  mimeType: string;
  sizeBytes: number;
  bitrateKbps?: number;
  quality?: string;
  blob: Blob;
  coverUrl?: string;
  accentColor?: string;
  createdAt: number;
}

export interface PlaylistItem {
  id: string;
  nameTa: string;
  nameEn: string;
  description: string;
  trackIds: string[];
  coverUrl?: string;
  accentColor: string;
  isSystem?: boolean;
  createdAt: number;
}

export interface LocalFileItem {
  id: string;
  titleTa: string;
  titleEn: string;
  artist: string;
  album: string;
  mediaType: 'audio' | 'video';
  durationSec: number;
  sizeBytes: number;
  mimeType: string;
  blob: Blob;
  createdAt: number;
}

export interface VideoClip {
  id: string;
  track: 'video' | 'overlay' | 'audio' | 'text' | 'sticker';
  name: string;
  startSec: number;
  durationSec: number;
  trimStartSec: number;
  sourceUrl?: string;
  textContent?: string;
  textStyle?: 'cinema' | 'amber' | 'emerald' | 'caption';
  fontFamily?: 'Noto Sans Tamil' | 'Plus Jakarta Sans';
  stickerGlyph?: string;
  speed: number;
  reversed?: boolean;
  muted?: boolean;
  volume: number;
  fadeInSec: number;
  fadeOutSec: number;
  filter: 'none' | 'monsoon' | 'madurai' | 'noir' | 'vivid' | 'warm';
  filterIntensity: number;
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  transitionIn?: string;
  rotateDeg: number;
  mirrorX?: boolean;
  blurBg?: boolean;
  chromaKey?: boolean;
  duckUnderVoice?: boolean;
  animationIn?: string;
  freezeFrame?: boolean;
  keyframes?: Array<{ timeSec: number; scale?: number; opacity?: number; y?: number; volume?: number }>;
}

export interface EditorProject {
  id: string;
  kind: 'video' | 'audio';
  name: string;
  durationSec: number;
  fps: 24 | 30 | 60;
  resolution: '480p' | '720p' | '1080p';
  aspectRatio?: '16:9' | '9:16' | '1:1' | '4:5';
  clips: VideoClip[];
  audioRegions?: {
    selectionStartSec: number;
    selectionEndSec: number;
    eqBands: number[];
    gainDb: number;
    noiseGateDb: number;
    compressorRatio: number;
    limiterCeilingDb: number;
    reverbMix: number;
    pitchSemitones: number;
    tempoRate: number;
    vocalRemove: boolean;
    normalized: boolean;
    bpm: number;
    metronomeOn: boolean;
  };
  updatedAt: number;
  createdAt: number;
}

export interface EditOperation {
  id: string;
  projectId: string;
  label: string;
  snapshot: string;
  createdAt: number;
}

export interface AppSettings {
  id: 'default';
  lang: LangCode;
  theme: ThemeMode;
  tmdbApiKey: string;
  offlineOnly: boolean;
  tamilOnlyMusic: boolean;
  crossfadeSec: number;
  gaplessPlayback: boolean;
  eqBands: number[]; // 10 bands (-12..+12 dB)
  eqPreset: string;
  defaultQuality: StreamQuality;
  subtitleFontSize: number;
  subtitleBgOpacity: number;
}

export interface AiCacheItem {
  id: string;
  task: string;
  promptHash: string;
  responseText: string;
  createdAt: number;
}

export type ActiveTab = 'home' | 'music' | 'library' | 'create' | 'profile';

export type ActiveScreen =
  | { name: 'tabs'; tab: ActiveTab }
  | { name: 'search'; initialQuery?: string; aiQuery?: string }
  | { name: 'detail'; mediaId: string }
  | { name: 'player'; mediaId: string; sourceId?: string; episodeId?: string; providerId?: string }
  | { name: 'playlist'; playlistId: string }
  | { name: 'artist'; artistName: string }
  | { name: 'album'; albumName: string }
  | { name: 'queue' }
  | { name: 'lyrics' }
  | { name: 'video-editor'; projectId: string }
  | { name: 'audio-editor'; projectId: string }
  | { name: 'providers' }
  | { name: 'extensions' }
  | { name: 'ai-tools' }
  | { name: 'settings' }
  | { name: 'legal' }
  | { name: 'live-hub'; roomId?: string; mediaId?: string };
