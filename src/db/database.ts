import Dexie, { type Table } from 'dexie';
import type {
  AiCacheItem,
  AppSettings,
  DownloadItem,
  EditOperation,
  EditorProject,
  HistoryItem,
  LocalFileItem,
  MediaItem,
  PlaylistItem,
  ProviderManifest,
  RepositoryItem,
  SourceStream,
  TrackItem,
} from '@/types';
import {
  SEED_MEDIA,
  SEED_PLAYLISTS,
  SEED_SOURCES,
  SEED_TRACKS,
} from '@/data/seedCatalog';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  lang: 'ta-IN',
  theme: 'dark',
  tmdbApiKey: '',
  offlineOnly: false,
  tamilOnlyMusic: true,
  crossfadeSec: 2,
  gaplessPlayback: true,
  eqBands: [0, 1, 2, 1, 0, 0, 1, 2, 2, 1],
  eqPreset: 'Tamil Cinema Warm',
  defaultQuality: '720p',
  subtitleFontSize: 16,
  subtitleBgOpacity: 0.72,
};

export class SpidyStreamDB extends Dexie {
  media!: Table<MediaItem, string>;
  sources!: Table<SourceStream, string>;
  providers!: Table<ProviderManifest, string>;
  repositories!: Table<RepositoryItem, string>;
  history!: Table<HistoryItem, string>;
  downloads!: Table<DownloadItem, string>;
  playlists!: Table<PlaylistItem, string>;
  tracks!: Table<TrackItem, string>;
  localFiles!: Table<LocalFileItem, string>;
  projects!: Table<EditorProject, string>;
  edits!: Table<EditOperation, string>;
  settings!: Table<AppSettings, string>;
  aiCache!: Table<AiCacheItem, string>;

  constructor() {
    super('spidy_stream_db');

    this.version(1).stores({
      media: 'id, kind, year, language, rating, featured, inWatchlist',
      sources: 'id, mediaId, providerId, quality, language',
      providers: 'id, name, enabled, reliability',
      history: 'id, itemId, itemType, updatedAt',
      downloads: 'id, itemId, itemType, createdAt',
      playlists: 'id, nameEn, isSystem, createdAt',
      tracks: 'id, category, artist, album, year, language',
      localFiles: 'id, mediaType, artist, createdAt',
      projects: 'id, kind, updatedAt',
      edits: 'id, projectId, createdAt',
      settings: 'id',
      aiCache: 'id, task, promptHash, createdAt',
    });

    this.version(2)
      .stores({
        media: 'id, kind, year, language, rating, featured, inWatchlist, *genres',
      })
      .upgrade(async (tx) => {
        const settings = await tx.table('settings').get('default');
        if (settings && settings.subtitleFontSize === undefined) {
          await tx.table('settings').update('default', {
            subtitleFontSize: 16,
            subtitleBgOpacity: 0.72,
          });
        }
      });

    this.version(3).stores({
      repositories: 'id, url, name, createdAt',
    });

    this.version(4)
      .stores({
        media: 'id, kind, year, language, rating, featured, inWatchlist, *genres',
        sources: 'id, mediaId, providerId, quality, language',
        providers: 'id, name, enabled, reliability',
        repositories: 'id, url, name, createdAt',
      })
      .upgrade(async (tx) => {
        const builtinIds = ['prov-tamil-archive', 'prov-kural-indie', 'prov-sangam-audio'];
        await tx.table('providers').bulkDelete(builtinIds);
        await tx.table('repositories').delete('repo-spidy-official');
        await tx.table('sources').clear();
      });
  }
}

export const db = new SpidyStreamDB();

let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      const BUILTIN_EXTENSION_IDS = ['prov-tamil-archive', 'prov-kural-indie', 'prov-sangam-audio'];

      const [mediaCount, trackCount, settingsRow] = await Promise.all([
        db.media.count(),
        db.tracks.count(),
        db.settings.get('default'),
      ]);

      if (mediaCount === 0) {
        await db.media.bulkPut(SEED_MEDIA);
      }
      if (trackCount === 0) {
        await db.tracks.bulkPut(SEED_TRACKS);
      }

      // Remove the 3 built-in sample extensions & official sample repo if present from earlier sessions
      await Promise.all([
        db.providers.bulkDelete(BUILTIN_EXTENSION_IDS),
        db.repositories.delete('repo-spidy-official'),
      ]);

      // Purge any legacy Big Buck Bunny / ForBigger test URLs from cached IndexedDB sources
      const allSources = await db.sources.toArray();
      const hasStaleDemo = allSources.some(
        (s) =>
          s.url.includes('x36xhzz') ||
          s.url.includes('BigBuckBunny') ||
          s.url.includes('ForBigger') ||
          BUILTIN_EXTENSION_IDS.includes(s.providerId)
      );
      if (hasStaleDemo || allSources.length === 0) {
        await db.sources.clear();
        await db.sources.bulkPut(SEED_SOURCES);
      }
      const playlistCount = await db.playlists.count();
      if (playlistCount === 0) {
        await db.playlists.bulkPut(SEED_PLAYLISTS);
      }
      if (!settingsRow) {
        const savedTmdb = typeof localStorage !== 'undefined' ? localStorage.getItem('spidy_tmdb_key') || '' : '';
        await db.settings.put({
          ...DEFAULT_SETTINGS,
          tmdbApiKey: savedTmdb,
        });
      }

      const [repoCount, provCount] = await Promise.all([db.repositories.count(), db.providers.count()]);
      const alreadySeededCnc =
        typeof localStorage !== 'undefined' && localStorage.getItem('spidy_cnc_repo_seeded_v1') === '1';
      if (repoCount === 0 && provCount === 0 && !alreadySeededCnc) {
        try {
          const { addRepositoryFromUrl } = await import('@/services/streamingEngine');
          await addRepositoryFromUrl('/providers/cnc-verse-repo.json');
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('spidy_cnc_repo_seeded_v1', '1');
          }
        } catch {
          // Offline or public JSON unavailable; user can add anytime from Extensions
        }
      }

      // Seed one sample video & audio editor project so Create tab opens ready
      const projCount = await db.projects.count();
      if (projCount === 0) {
        const now = Date.now();
        await db.projects.bulkPut([
          {
            id: 'proj-video-demo',
            kind: 'video',
            name: 'மழைக் காட்சி ரீல் (Monsoon Reel)',
            durationSec: 30,
            fps: 30,
            resolution: '720p',
            updatedAt: now,
            createdAt: now,
            clips: [
              {
                id: 'clip-v1',
                track: 'video',
                name: 'Chennai Monsoon Clip.mp4',
                startSec: 0,
                durationSec: 18,
                trimStartSec: 0,
                sourceUrl: '/images/hero_tamil_cinema.jpg',
                speed: 1,
                volume: 0.85,
                fadeInSec: 0.5,
                fadeOutSec: 0.5,
                filter: 'monsoon',
                filterIntensity: 0.65,
                exposure: 0,
                contrast: 10,
                saturation: 12,
                temperature: -5,
                rotateDeg: 0,
                transitionIn: 'Cross Dissolve',
              },
              {
                id: 'clip-v2',
                track: 'video',
                name: 'Kaveri Dusk Shot.mp4',
                startSec: 18,
                durationSec: 12,
                trimStartSec: 0,
                sourceUrl: '/images/poster_thriller_kaveri.jpg',
                speed: 1,
                volume: 0.8,
                fadeInSec: 0.4,
                fadeOutSec: 0.8,
                filter: 'madurai',
                filterIntensity: 0.5,
                exposure: 5,
                contrast: 8,
                saturation: 5,
                temperature: 8,
                rotateDeg: 0,
                transitionIn: 'Whip Pan',
              },
              {
                id: 'clip-t1',
                track: 'text',
                name: 'தமிழ் தலைப்பு',
                startSec: 1,
                durationSec: 8,
                trimStartSec: 0,
                textContent: 'சென்னை மழை இரவு',
                textStyle: 'cinema',
                fontFamily: 'Noto Sans Tamil',
                speed: 1,
                volume: 1,
                fadeInSec: 0.3,
                fadeOutSec: 0.3,
                filter: 'none',
                filterIntensity: 0,
                exposure: 0,
                contrast: 0,
                saturation: 0,
                temperature: 0,
                rotateDeg: 0,
              },
              {
                id: 'clip-a1',
                track: 'audio',
                name: 'Thendral Lo-Fi Beat',
                startSec: 0,
                durationSec: 30,
                trimStartSec: 0,
                speed: 1,
                volume: 0.7,
                fadeInSec: 1,
                fadeOutSec: 1.5,
                filter: 'none',
                filterIntensity: 0,
                exposure: 0,
                contrast: 0,
                saturation: 0,
                temperature: 0,
                rotateDeg: 0,
                duckUnderVoice: true,
              },
            ],
          },
          {
            id: 'proj-audio-demo',
            kind: 'audio',
            name: 'தென்காசி பாட்காஸ்ட் மாஸ்டர்',
            durationSec: 24,
            fps: 30,
            resolution: '720p',
            updatedAt: now - 3600000,
            createdAt: now - 3600000,
            clips: [
              {
                id: 'aclip-1',
                track: 'audio',
                name: 'Tamil Voiceover Take 1.wav',
                startSec: 0,
                durationSec: 24,
                trimStartSec: 0,
                speed: 1,
                volume: 0.9,
                fadeInSec: 0.3,
                fadeOutSec: 0.5,
                filter: 'none',
                filterIntensity: 0,
                exposure: 0,
                contrast: 0,
                saturation: 0,
                temperature: 0,
                rotateDeg: 0,
              },
            ],
            audioRegions: {
              selectionStartSec: 2,
              selectionEndSec: 14,
              eqBands: [0, 1, 2, 1, 0, 1, 2, 2, 1, 0],
              gainDb: 1.5,
              noiseGateDb: -48,
              compressorRatio: 3,
              limiterCeilingDb: -1,
              reverbMix: 0.15,
              pitchSemitones: 0,
              tempoRate: 1,
              vocalRemove: false,
              normalized: true,
              bpm: 96,
              metronomeOn: false,
            },
          },
        ]);
      }
    } catch (err) {
      console.error('Database seed failed:', err);
    }
  })();
  return seedPromise;
}
