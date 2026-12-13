import React, { useEffect, useState } from 'react';
import { Film, Mic, Plus, Trash2, Upload } from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import { EmptyState } from '@/components/Skeletons';
import type { EditorProject } from '@/types';

export const CreateScreen: React.FC = () => {
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);
  const navigate = useAppStore((s) => s.navigate);
  const showToast = useAppStore((s) => s.showToast);

  const [projects, setProjects] = useState<EditorProject[]>([]);

  const loadProjects = async () => {
    const list = await db.projects.reverse().sortBy('updatedAt');
    setProjects(list);
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  const createNewProject = async (kind: 'video' | 'audio', customName?: string, sourceUrl?: string) => {
    const now = Date.now();
    const id = `proj-${kind}-${now}`;
    const project: EditorProject =
      kind === 'video'
        ? {
            id,
            kind: 'video',
            name: customName || `புதிய வீடியோ (${new Date().toLocaleTimeString()})`,
            durationSec: 30,
            fps: 30,
            resolution: '720p',
            updatedAt: now,
            createdAt: now,
            clips: [
              {
                id: `clip-${now}`,
                track: 'video',
                name: customName || 'Tamil Clip 30s.mp4',
                startSec: 0,
                durationSec: 30,
                trimStartSec: 0,
                sourceUrl: sourceUrl || '/images/hero_tamil_cinema.jpg',
                speed: 1,
                volume: 0.9,
                fadeInSec: 0.3,
                fadeOutSec: 0.3,
                filter: 'none',
                filterIntensity: 0.5,
                exposure: 0,
                contrast: 0,
                saturation: 0,
                temperature: 0,
                rotateDeg: 0,
              },
            ],
          }
        : {
            id,
            kind: 'audio',
            name: customName || `புதிய ஆடியோ (${new Date().toLocaleTimeString()})`,
            durationSec: 24,
            fps: 30,
            resolution: '720p',
            updatedAt: now,
            createdAt: now,
            clips: [
              {
                id: `aclip-${now}`,
                track: 'audio',
                name: customName || 'Tamil Audio Take.wav',
                startSec: 0,
                durationSec: 24,
                trimStartSec: 0,
                sourceUrl,
                speed: 1,
                volume: 0.9,
                fadeInSec: 0.2,
                fadeOutSec: 0.2,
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
              selectionStartSec: 0,
              selectionEndSec: 12,
              eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              gainDb: 0,
              noiseGateDb: -50,
              compressorRatio: 2.5,
              limiterCeilingDb: -1,
              reverbMix: 0.1,
              pitchSemitones: 0,
              tempoRate: 1,
              vocalRemove: false,
              normalized: false,
              bpm: 92,
              metronomeOn: false,
            },
          };

    await db.projects.put(project);
    navigate({ name: kind === 'video' ? 'video-editor' : 'audio-editor', projectId: id });
  };

  const handleImportMediaToEditor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/') || file.type.startsWith('image/');
    const url = URL.createObjectURL(file);
    showToast(`Opening ${file.name}...`, 'emerald');
    await createNewProject(isVideo ? 'video' : 'audio', file.name.replace(/\.[^.]+$/, ''), url);
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{t.create.title}</h1>
          <p className="text-xs text-neutral-500">Watermark-free · Offline Export · CapCut & BandLab Studio</p>
        </div>
        <label className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 px-3.5 text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5">
          <Upload className="w-4 h-4 text-[#16A34A]" />
          <span>Import Clip</span>
          <input type="file" accept="video/*,audio/*,image/*" onChange={(e) => void handleImportMediaToEditor(e)} className="hidden" />
        </label>
      </div>

      {/* Primary Studio Launchers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => void createNewProject('video')}
          className="min-h-[104px] flex items-center gap-4 rounded-2xl border border-[#16A34A]/30 bg-[#16A34A]/10 p-4 text-left hover:bg-[#16A34A]/15 transition-colors"
        >
          <span className="w-12 h-12 rounded-2xl bg-[#16A34A] text-white flex items-center justify-center shrink-0">
            <Film className="w-6 h-6" />
          </span>
          <div>
            <p className="text-base font-bold">{t.create.newVideo}</p>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5">
              Multi-track timeline, Tamil text, 12+ transitions, LUTs & 1080p export
            </p>
          </div>
          <Plus className="w-5 h-5 ml-auto text-[#16A34A] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => void createNewProject('audio')}
          className="min-h-[104px] flex items-center gap-4 rounded-2xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-4 text-left hover:bg-[#F59E0B]/15 transition-colors"
        >
          <span className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-black flex items-center justify-center shrink-0">
            <Mic className="w-6 h-6" />
          </span>
          <div>
            <p className="text-base font-bold">{t.create.newAudio}</p>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5">
              Waveform DSP, 10-band EQ, noise gate, vocal remover & MP3/WAV export
            </p>
          </div>
          <Plus className="w-5 h-5 ml-auto text-[#F59E0B] shrink-0" />
        </button>
      </div>

      {/* Recent Autosaved Projects */}
      <section className="space-y-3">
        <h2 className="text-base font-bold">{t.create.recentProjects}</h2>
        {projects.length === 0 ? (
          <EmptyState title={t.common.emptyTitle} description="Create a new video or audio project above." />
        ) : (
          <div className="divide-y divide-black/10 dark:divide-white/10 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816]">
            {projects.map((p) => (
              <div key={p.id} className="flex items-center gap-3 p-3.5">
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      name: p.kind === 'video' ? 'video-editor' : 'audio-editor',
                      projectId: p.id,
                    })
                  }
                  className="flex-1 min-w-0 text-left min-h-[44px] flex items-center gap-3"
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      p.kind === 'video' ? 'bg-[#16A34A]/15 text-[#16A34A]' : 'bg-[#F59E0B]/15 text-[#F59E0B]'
                    }`}
                  >
                    {p.kind === 'video' ? <Film className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{p.name}</p>
                    <p className="text-xs text-neutral-500 font-mono-tabular">
                      {p.kind.toUpperCase()} · {p.durationSec.toFixed(0)}s · {p.resolution} · {p.clips.length} clips
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await db.projects.delete(p.id);
                    await loadProjects();
                  }}
                  aria-label="Delete project"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-red-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
