import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  Copy,
  Download,
  Film,
  FlipHorizontal,
  Gauge,
  ImagePlus,
  Layers,
  Maximize2,
  Mic,
  Music2,
  Pause,
  Play,
  Plus,
  Ratio,
  Redo2,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Sticker,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { db } from '@/db/database';
import { SEED_TRACKS } from '@/data/seedCatalog';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import { unlockSharedAudioContext } from '@/services/audioUnlock';
import { exportVideoProjectFile } from '@/services/mediaExporter';
import { synthesizeTrackWavBlob } from '@/services/syntheticMedia';
import { geminiGenerateExportMetadata, geminiGenerateTamilSubtitles } from '@/services/geminiService';
import type { EditorProject, TrackItem, VideoClip } from '@/types';

const TRANSITIONS = [
  'Cross Dissolve',
  'Whip Pan',
  'Monsoon Wipe',
  'Zoom Burst',
  'Slide Left',
  'Film Burn',
  'Iris',
  'Glitch',
  'Flash White',
  'Spin',
  'Blur Fade',
  'Hard Cut',
];

const ANIMATIONS = ['None', 'Fade In', 'Zoom In', 'Slide Up', 'Pop', 'Swing'];

const FILTERS: Array<{ id: VideoClip['filter']; label: string }> = [
  { id: 'none', label: 'Original' },
  { id: 'monsoon', label: 'Chennai Monsoon' },
  { id: 'madurai', label: 'Madurai Gold' },
  { id: 'noir', label: 'Kaveri Noir' },
  { id: 'vivid', label: 'Kollywood Vivid' },
  { id: 'warm', label: 'Warm Sunset' },
];

const RATIOS: Array<{ id: NonNullable<EditorProject['aspectRatio']>; label: string }> = [
  { id: '9:16', label: '9:16 Reels' },
  { id: '16:9', label: '16:9 Cinema' },
  { id: '1:1', label: '1:1 Square' },
  { id: '4:5', label: '4:5 Portrait' },
];

type DockTool = 'root' | 'edit' | 'audio' | 'text' | 'stickers' | 'filters' | 'adjust' | 'effects' | 'ratio';

function fmtTC(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenths = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

export const VideoEditorScreen: React.FC<{ projectId: string }> = ({ projectId }) => {
  const goBack = useAppStore((s) => s.goBack);
  const showToast = useAppStore((s) => s.showToast);
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const voiceRecRef = useRef<MediaRecorder | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoElCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioElCacheRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const demoBeatUrlRef = useRef<string | null>(null);

  const [project, setProject] = useState<EditorProject | null>(null);
  const [undoStack, setUndoStack] = useState<VideoClip[][]>([]);
  const [redoStack, setRedoStack] = useState<VideoClip[][]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string>('');
  const [playheadSec, setPlayheadSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [dockTool, setDockTool] = useState<DockTool>('root');
  const [recordingVoice, setRecordingVoice] = useState(false);

  // Tamil Music picker modal
  const [showSoundPicker, setShowSoundPicker] = useState(false);
  const [musicLibrary, setMusicLibrary] = useState<TrackItem[]>([]);

  // Text state
  const [newTamilText, setNewTamilText] = useState('தமிழ் சினிமா');
  const [textPreset, setTextPreset] = useState<VideoClip['textStyle']>('cinema');
  const [textFont, setTextFont] = useState<VideoClip['fontFamily']>('Noto Sans Tamil');

  // Export sheet
  const [showExport, setShowExport] = useState(false);
  const [resolution, setResolution] = useState<'480p' | '720p' | '1080p'>('720p');
  const [fps, setFps] = useState<24 | 30 | 60>(30);
  const [aspectRatio, setAspectRatio] = useState<NonNullable<EditorProject['aspectRatio']>>('16:9');
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [aiCaptionMeta, setAiCaptionMeta] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const [p, tracks] = await Promise.all([db.projects.get(projectId), db.tracks.limit(30).toArray()]);
      if (p) {
        setProject(p);
        setResolution(p.resolution);
        setFps(p.fps);
        setAspectRatio(p.aspectRatio || '16:9');
        if (p.clips[0]) setSelectedClipId(p.clips[0].id);
      }
      setMusicLibrary(tracks.length > 0 ? tracks : SEED_TRACKS.slice(0, 20));
    })();

    return () => {
      // Stop any playing editor audio elements on unmount
      audioElCacheRef.current.forEach((a) => {
        a.pause();
      });
      videoElCacheRef.current.forEach((v) => {
        v.pause();
      });
      if (demoBeatUrlRef.current) {
        URL.revokeObjectURL(demoBeatUrlRef.current);
        demoBeatUrlRef.current = null;
      }
    };
  }, [projectId]);

  // Ensure demo audio beat WAV URL is synthesized once so bundled audio clips play real sound
  const getAudioUrlForClip = (clip: VideoClip): string => {
    if (clip.sourceUrl) return clip.sourceUrl;
    if (!demoBeatUrlRef.current) {
      const wav = synthesizeTrackWavBlob(SEED_TRACKS[0], 30);
      demoBeatUrlRef.current = URL.createObjectURL(wav);
    }
    return demoBeatUrlRef.current;
  };

  // Preload visual media elements for clips
  useEffect(() => {
    if (!project) return;
    for (const c of project.clips) {
      if (!c.sourceUrl) continue;
      const isImg = /\.(jpg|jpeg|png|webp|svg)|^data:image/i.test(c.sourceUrl);
      if (isImg) {
        if (!imageCacheRef.current.has(c.sourceUrl)) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.src = c.sourceUrl;
          imageCacheRef.current.set(c.sourceUrl, img);
        }
      } else if (c.track === 'video' || c.track === 'overlay') {
        // Might be blob video or image; create both fallback checks cleanly
        if (!imageCacheRef.current.has(c.sourceUrl) && c.sourceUrl.startsWith('blob:')) {
          const v = document.createElement('video');
          v.src = c.sourceUrl;
          v.muted = true;
          v.playsInline = true;
          v.preload = 'auto';
          videoElCacheRef.current.set(c.sourceUrl, v);

          const img = new Image();
          img.src = c.sourceUrl;
          imageCacheRef.current.set(c.sourceUrl, img);
        }
      }
    }
  }, [project]);

  // Autosave to Dexie
  useEffect(() => {
    if (!project) return;
    const maxEnd = Math.max(5, ...project.clips.map((c) => c.startSec + c.durationSec));
    const updated: EditorProject = {
      ...project,
      durationSec: maxEnd,
      resolution,
      fps,
      aspectRatio,
      updatedAt: Date.now(),
    };
    void db.projects.put(updated);
  }, [project, resolution, fps, aspectRatio]);

  // Synchronized Timeline Playback & Real Audio Output
  useEffect(() => {
    if (!project) return;

    if (!playing) {
      audioElCacheRef.current.forEach((a) => a.pause());
      videoElCacheRef.current.forEach((v) => v.pause());
      return;
    }

    const activeVoiceover = project.clips.some(
      (c) =>
        c.track === 'audio' &&
        !c.muted &&
        c.name.toLowerCase().includes('voiceover') &&
        playheadSec >= c.startSec &&
        playheadSec <= c.startSec + c.durationSec
    );

    const activeAudioClips = project.clips.filter(
      (c) =>
        c.track === 'audio' &&
        !c.muted &&
        playheadSec >= c.startSec &&
        playheadSec <= c.startSec + c.durationSec
    );

    const activeIds = new Set(activeAudioClips.map((c) => c.id));

    // Pause audio clips no longer under playhead
    audioElCacheRef.current.forEach((el, clipId) => {
      if (!activeIds.has(clipId)) {
        el.pause();
      }
    });

    // Play active audio clips synced to playhead
    for (const ac of activeAudioClips) {
      const url = getAudioUrlForClip(ac);
      let el = audioElCacheRef.current.get(ac.id);
      if (!el || el.dataset.srcUrl !== url) {
        el = new Audio(url);
        el.preload = 'auto';
        el.dataset.srcUrl = url;
        audioElCacheRef.current.set(ac.id, el);
      }

      const localPos = Math.max(0, playheadSec - ac.startSec + ac.trimStartSec);
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 30;
      const targetTime = localPos % Math.max(0.5, dur);
      if (Math.abs(el.currentTime - targetTime) > 0.45) {
        el.currentTime = targetTime;
      }

      const baseVol = Math.max(0, Math.min(1, ac.volume));
      const duckedVol = ac.duckUnderVoice && activeVoiceover ? Math.min(baseVol, 0.3) : baseVol;
      el.volume = duckedVol;
      el.playbackRate = Math.max(0.25, Math.min(4, ac.speed || 1));
      if (el.paused) {
        void el.play().catch(() => {});
      }
    }

    // Advance playhead
    const id = window.setInterval(() => {
      setPlayheadSec((prev) => {
        const next = prev + 0.05;
        if (next >= project.durationSec) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
    }, 50);

    return () => clearInterval(id);
  }, [playing, project, playheadSec]);

  // Live Preview Canvas Renderer (honors Aspect Ratio, real image/video frames, color grading, PiP, Tamil text, stickers)
  const canvasDimensions = useMemo(() => {
    if (aspectRatio === '9:16') return { w: 360, h: 640 };
    if (aspectRatio === '1:1') return { w: 480, h: 480 };
    if (aspectRatio === '4:5') return { w: 400, h: 500 };
    return { w: 640, h: 360 };
  }, [aspectRatio]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !project) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;

    const videoClips = project.clips.filter((c) => c.track === 'video');
    const activeVid =
      videoClips.find((c) => playheadSec >= c.startSec && playheadSec <= c.startSec + c.durationSec) ||
      videoClips[0];

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Filter background backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    if (activeVid?.filter === 'madurai') {
      bgGrad.addColorStop(0, '#45240D');
      bgGrad.addColorStop(1, '#1A1109');
    } else if (activeVid?.filter === 'noir') {
      bgGrad.addColorStop(0, '#1C1C20');
      bgGrad.addColorStop(1, '#09090B');
    } else if (activeVid?.filter === 'warm') {
      bgGrad.addColorStop(0, '#3F1D14');
      bgGrad.addColorStop(1, '#120D0B');
    } else {
      bgGrad.addColorStop(0, '#0E241A');
      bgGrad.addColorStop(1, '#0B0F0E');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    if (activeVid) {
      const localProgress = Math.max(
        0,
        Math.min(1, (playheadSec - activeVid.startSec) / Math.max(0.1, activeVid.durationSec))
      );

      // Entrance animation transform
      let animScale = 1;
      let animAlpha = 1;
      let animOffsetY = 0;
      if (activeVid.animationIn === 'Fade In' && localProgress < 0.2) {
        animAlpha = localProgress / 0.2;
      } else if (activeVid.animationIn === 'Zoom In' && localProgress < 0.25) {
        animScale = 0.85 + 0.15 * (localProgress / 0.25);
      } else if (activeVid.animationIn === 'Slide Up' && localProgress < 0.2) {
        animOffsetY = (1 - localProgress / 0.2) * 32;
      }

      ctx.globalAlpha = animAlpha;
      ctx.translate(w / 2, h / 2 + animOffsetY);
      ctx.scale(animScale, animScale);
      ctx.rotate(((activeVid.rotateDeg || 0) * Math.PI) / 180);
      if (activeVid.mirrorX) ctx.scale(-1, 1);
      ctx.translate(-w / 2, -h / 2);

      // Build color filter string
      const bright = 100 + (activeVid.exposure || 0);
      const cont = 100 + (activeVid.contrast || 0);
      const sat =
        100 +
        (activeVid.saturation || 0) +
        (activeVid.filter === 'vivid' ? 35 : activeVid.filter === 'noir' ? -95 : 0);
      const sepia =
        activeVid.filter === 'madurai'
          ? 40
          : activeVid.filter === 'warm'
          ? 28
          : Math.max(0, activeVid.temperature || 0);
      const hue = activeVid.filter === 'monsoon' ? -10 : 0;
      ctx.filter = `brightness(${bright}%) contrast(${cont}%) saturate(${Math.max(0, sat)}%) sepia(${sepia}%) hue-rotate(${hue}deg)`;

      // Render real image or video element frame if loaded
      const img = activeVid.sourceUrl ? imageCacheRef.current.get(activeVid.sourceUrl) : undefined;
      const vidEl = activeVid.sourceUrl ? videoElCacheRef.current.get(activeVid.sourceUrl) : undefined;

      if (vidEl && vidEl.readyState >= 2) {
        if (!activeVid.freezeFrame) {
          const targetT = Math.max(0, (playheadSec - activeVid.startSec) * (activeVid.speed || 1));
          if (Number.isFinite(vidEl.duration) && vidEl.duration > 0) {
            const clampedT = targetT % vidEl.duration;
            if (Math.abs(vidEl.currentTime - clampedT) > 0.25) vidEl.currentTime = clampedT;
          }
        }
        const scale = Math.max(w / vidEl.videoWidth, h / vidEl.videoHeight);
        const dw = vidEl.videoWidth * scale;
        const dh = vidEl.videoHeight * scale;
        ctx.drawImage(vidEl, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else if (img && img.complete && img.naturalWidth > 0) {
        if (activeVid.blurBg) {
          ctx.save();
          ctx.filter = `blur(14px) brightness(55%)`;
          const coverScale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
          ctx.drawImage(
            img,
            (w - img.naturalWidth * coverScale) / 2,
            (h - img.naturalHeight * coverScale) / 2,
            img.naturalWidth * coverScale,
            img.naturalHeight * coverScale
          );
          ctx.restore();
        }
        const fitScale = activeVid.blurBg
          ? Math.min(w / img.naturalWidth, h / img.naturalHeight) * 0.92
          : Math.max(w / img.naturalWidth, h / img.naturalHeight);
        const dw = img.naturalWidth * fitScale;
        const dh = img.naturalHeight * fitScale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(24, 24, w - 48, h - 48);
      }

      ctx.filter = 'none';
      ctx.globalAlpha = 1;

      // Subtle HUD pill for clip filter/speed/transition status
      if (activeVid.transitionIn || activeVid.speed !== 1 || activeVid.reversed) {
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        ctx.fillRect(12, 12, Math.min(w - 24, 230), 24);
        ctx.fillStyle = '#22C55E';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(
          `${activeVid.speed}x${activeVid.reversed ? ' REV' : ''}${activeVid.transitionIn ? ` · ${activeVid.transitionIn}` : ''}`,
          18,
          28
        );
      }
    }
    ctx.restore();

    // Render PiP Overlay Clips
    for (const ov of project.clips.filter((c) => c.track === 'overlay')) {
      if (playheadSec >= ov.startSec && playheadSec <= ov.startSec + ov.durationSec) {
        const pipW = Math.round(w * 0.28);
        const pipH = Math.round(pipW * 0.62);
        const pipX = w - pipW - 14;
        const pipY = 14;
        ctx.save();
        ctx.fillStyle = ov.chromaKey ? 'rgba(22, 163, 74, 0.28)' : 'rgba(245, 158, 11, 0.28)';
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.fillRect(pipX, pipY, pipW, pipH);
        const ovImg = ov.sourceUrl ? imageCacheRef.current.get(ov.sourceUrl) : undefined;
        if (ovImg && ovImg.complete && ovImg.naturalWidth > 0) {
          ctx.drawImage(ovImg, pipX, pipY, pipW, pipH);
        } else {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(ov.chromaKey ? 'PiP (Keyed)' : 'PiP Overlay', pipX + 8, pipY + pipH / 2 + 4);
        }
        ctx.strokeRect(pipX, pipY, pipW, pipH);
        ctx.restore();
      }
    }

    // Render Text & Sticker Tracks
    for (const tc of project.clips.filter((c) => c.track === 'text' || c.track === 'sticker')) {
      if (playheadSec >= tc.startSec && playheadSec <= tc.startSec + tc.durationSec) {
        const localProgress = (playheadSec - tc.startSec) / Math.max(0.1, tc.durationSec);
        const yOffset = Math.sin(localProgress * Math.PI) * -5;
        ctx.save();
        ctx.textAlign = 'center';
        if (tc.track === 'sticker') {
          ctx.font = `${Math.round(Math.min(w, h) * 0.11)}px sans-serif`;
          ctx.fillText(tc.stickerGlyph || '🎬', w * 0.8, h * 0.78 + yOffset);
        } else {
          const textSize = Math.round(Math.min(w, h) * 0.075);
          ctx.font = `700 ${textSize}px "${tc.fontFamily || 'Noto Sans Tamil'}", sans-serif`;
          if (tc.textStyle === 'caption') {
            const metrics = ctx.measureText(tc.textContent || '');
            ctx.fillStyle = 'rgba(0,0,0,0.72)';
            ctx.fillRect(w / 2 - metrics.width / 2 - 12, h * 0.72 - textSize + yOffset, metrics.width + 24, textSize + 14);
          }
          ctx.fillStyle =
            tc.textStyle === 'amber'
              ? '#F59E0B'
              : tc.textStyle === 'emerald'
              ? '#22C55E'
              : '#FFFFFF';
          ctx.shadowColor = 'rgba(0,0,0,0.85)';
          ctx.shadowBlur = 8;
          ctx.fillText(
            tc.textContent || '',
            w / 2,
            (tc.textStyle === 'caption' ? h * 0.72 : h * 0.62) + yOffset
          );
        }
        ctx.restore();
      }
    }
  }, [project, playheadSec, canvasDimensions]);

  if (!project) return null;

  const commitClips = (nextClips: VideoClip[]) => {
    setUndoStack((u) => [...u.slice(-15), project.clips]);
    setRedoStack([]);
    setProject({ ...project, clips: nextClips });
  };

  const handleUndo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setRedoStack((r) => [...r, project.clips]);
    setUndoStack((u) => u.slice(0, -1));
    setProject({ ...project, clips: prev });
  };

  const handleRedo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setUndoStack((u) => [...u, project.clips]);
    setRedoStack((r) => r.slice(0, -1));
    setProject({ ...project, clips: next });
  };

  const selectedClip = project.clips.find((c) => c.id === selectedClipId) || project.clips[0];

  const updateSelectedClip = (patch: Partial<VideoClip>) => {
    if (!selectedClip) return;
    commitClips(project.clips.map((c) => (c.id === selectedClip.id ? { ...c, ...patch } : c)));
  };

  const splitAtPlayhead = () => {
    if (!selectedClip) return;
    if (
      playheadSec <= selectedClip.startSec + 0.3 ||
      playheadSec >= selectedClip.startSec + selectedClip.durationSec - 0.3
    ) {
      showToast('Move playhead inside selected clip to split', 'amber');
      return;
    }
    const leftDur = Number((playheadSec - selectedClip.startSec).toFixed(2));
    const rightDur = Number((selectedClip.durationSec - leftDur).toFixed(2));
    const leftClip = { ...selectedClip, durationSec: leftDur };
    const rightClip: VideoClip = {
      ...selectedClip,
      id: `clip-${Date.now()}`,
      startSec: Number(playheadSec.toFixed(2)),
      durationSec: rightDur,
      trimStartSec: selectedClip.trimStartSec + leftDur,
    };
    const next = project.clips.flatMap((c) => (c.id === selectedClip.id ? [leftClip, rightClip] : [c]));
    commitClips(next);
    showToast('Clip split at playhead', 'emerald');
  };

  const duplicateSelected = () => {
    if (!selectedClip) return;
    const dup: VideoClip = {
      ...selectedClip,
      id: `dup-${Date.now()}`,
      name: `${selectedClip.name} (Copy)`,
      startSec: Number((selectedClip.startSec + selectedClip.durationSec).toFixed(2)),
    };
    commitClips([...project.clips, dup]);
    setSelectedClipId(dup.id);
    showToast('Clip duplicated', 'emerald');
  };

  const freezeFrameSelected = () => {
    if (!selectedClip) return;
    const freeze: VideoClip = {
      ...selectedClip,
      id: `frz-${Date.now()}`,
      name: `${selectedClip.name} (Freeze 3s)`,
      startSec: Number(playheadSec.toFixed(1)),
      durationSec: 3,
      freezeFrame: true,
      speed: 1,
    };
    commitClips([...project.clips, freeze]);
    setSelectedClipId(freeze.id);
    showToast('3s Freeze Frame inserted', 'emerald');
  };

  const rippleDeleteSelected = () => {
    if (!selectedClip) return;
    const removedDur = selectedClip.durationSec;
    const removedStart = selectedClip.startSec;
    const next = project.clips
      .filter((c) => c.id !== selectedClip.id)
      .map((c) =>
        c.track === selectedClip.track && c.startSec > removedStart
          ? { ...c, startSec: Math.max(0, Number((c.startSec - removedDur).toFixed(2))) }
          : c
      );
    commitClips(next);
    setSelectedClipId(next[0]?.id || '');
  };

  const handleImportVisualClip = (track: 'video' | 'overlay', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const sameTrack = project.clips.filter((c) => c.track === track);
    const tailEnd = sameTrack.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
    const id = `${track}-${Date.now()}`;
    const clip: VideoClip = {
      id,
      track,
      name: file.name.replace(/\.[^.]+$/, ''),
      startSec: track === 'video' ? tailEnd : Number(playheadSec.toFixed(1)),
      durationSec: 8,
      trimStartSec: 0,
      sourceUrl: url,
      speed: 1,
      volume: 1,
      fadeInSec: 0.2,
      fadeOutSec: 0.2,
      filter: 'none',
      filterIntensity: 0.5,
      exposure: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      rotateDeg: 0,
    };
    commitClips([...project.clips, clip]);
    setSelectedClipId(id);
    showToast(`Added ${clip.name} to ${track} track`, 'emerald');
  };

  const handleImportAudioClip = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const id = `aud-${Date.now()}`;
    const clip: VideoClip = {
      id,
      track: 'audio',
      name: file.name.replace(/\.[^.]+$/, ''),
      startSec: Number(playheadSec.toFixed(1)),
      durationSec: 15,
      trimStartSec: 0,
      sourceUrl: url,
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
    };
    commitClips([...project.clips, clip]);
    setSelectedClipId(id);
    showToast(`Added audio: ${clip.name}`, 'amber');
  };

  const addLibraryTrackClip = (tr: TrackItem) => {
    const wavBlob = synthesizeTrackWavBlob(tr, 24);
    const url = URL.createObjectURL(wavBlob);
    const id = `snd-${Date.now()}`;
    const clip: VideoClip = {
      id,
      track: 'audio',
      name: tr.titleTa,
      startSec: Number(playheadSec.toFixed(1)),
      durationSec: 20,
      trimStartSec: 0,
      sourceUrl: url,
      speed: 1,
      volume: 0.85,
      fadeInSec: 0.4,
      fadeOutSec: 0.8,
      filter: 'none',
      filterIntensity: 0,
      exposure: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      rotateDeg: 0,
      duckUnderVoice: true,
    };
    commitClips([...project.clips, clip]);
    setSelectedClipId(id);
    setShowSoundPicker(false);
    showToast(`Added ${tr.titleTa} to Audio track`, 'amber');
  };

  const addTextOverlay = () => {
    const id = `txt-${Date.now()}`;
    const clip: VideoClip = {
      id,
      track: 'text',
      name: newTamilText.slice(0, 14),
      startSec: Number(playheadSec.toFixed(1)),
      durationSec: 6,
      trimStartSec: 0,
      textContent: newTamilText,
      textStyle: textPreset,
      fontFamily: textFont,
      speed: 1,
      volume: 1,
      fadeInSec: 0.2,
      fadeOutSec: 0.2,
      filter: 'none',
      filterIntensity: 0,
      exposure: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      rotateDeg: 0,
    };
    commitClips([...project.clips, clip]);
    setSelectedClipId(id);
    showToast('Tamil text overlay added', 'emerald');
  };

  const addStickerOrPip = (kind: 'sticker' | 'overlay', glyph?: string) => {
    const id = `${kind}-${Date.now()}`;
    const clip: VideoClip = {
      id,
      track: kind,
      name: kind === 'sticker' ? `Sticker ${glyph}` : 'PiP Overlay',
      startSec: Number(playheadSec.toFixed(1)),
      durationSec: 5,
      trimStartSec: 0,
      stickerGlyph: glyph,
      speed: 1,
      volume: 1,
      fadeInSec: 0.2,
      fadeOutSec: 0.2,
      filter: 'none',
      filterIntensity: 0,
      exposure: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      rotateDeg: 0,
    };
    commitClips([...project.clips, clip]);
    setSelectedClipId(id);
  };

  const toggleVoiceoverRecord = async () => {
    if (recordingVoice) {
      voiceRecRef.current?.stop();
      setRecordingVoice(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const blobUrl = URL.createObjectURL(blob);
        const voClip: VideoClip = {
          id: `vo-${Date.now()}`,
          track: 'audio',
          name: 'Tamil Voiceover.wav',
          startSec: Number(playheadSec.toFixed(1)),
          durationSec: 8,
          trimStartSec: 0,
          sourceUrl: blobUrl,
          speed: 1,
          volume: 1,
          fadeInSec: 0.15,
          fadeOutSec: 0.2,
          filter: 'none',
          filterIntensity: 0,
          exposure: 0,
          contrast: 0,
          saturation: 0,
          temperature: 0,
          rotateDeg: 0,
        };
        const ducked = project.clips.map((c) =>
          c.track === 'audio' ? { ...c, duckUnderVoice: true, volume: Math.min(c.volume, 0.35) } : c
        );
        commitClips([...ducked, voClip]);
        setSelectedClipId(voClip.id);
        showToast('Voiceover saved & music auto-ducked', 'emerald');
      };
      rec.start();
      voiceRecRef.current = rec;
      setRecordingVoice(true);
    } catch {
      showToast(t.errors.permissionDenied, 'error');
    }
  };

  const handleGeminiCaptions = async () => {
    setAiBusy(true);
    try {
      const { text } = await geminiGenerateTamilSubtitles(project.name, project.name, newTamilText);
      const firstCue = text.split('\n').find((l) => !l.includes('-->') && l !== 'WEBVTT' && l.trim()) || 'தமிழ் காட்சி';
      setNewTamilText(firstCue);
      showToast('Tamil auto-caption ready', 'emerald');
    } catch {
      showToast('Set Gemini key in Settings for AI captions', 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const handleGeminiExportTags = async () => {
    setAiBusy(true);
    try {
      const { text } = await geminiGenerateExportMetadata(
        project.name,
        project.clips.map((c) => c.name),
        Math.round(project.durationSec)
      );
      setAiCaptionMeta(text);
    } catch {
      setAiCaptionMeta('Set Gemini key in Settings to auto-generate Tamil title & hashtags.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleExportVideo = async () => {
    setExporting(true);
    setExportProgress(5);
    abortRef.current = new AbortController();
    try {
      const { blob, mimeType } = await exportVideoProjectFile(
        { ...project, resolution, fps, aspectRatio },
        setExportProgress,
        abortRef.current.signal
      );

      await db.downloads.put({
        id: `exp-vid-${Date.now()}`,
        itemId: project.id,
        itemType: 'export',
        titleTa: project.name,
        titleEn: project.name.replace(/\s+/g, '-'),
        subtitle: `${resolution} · ${aspectRatio} · ${fps}fps · Watermark-free`,
        mimeType,
        sizeBytes: blob.size,
        quality: resolution,
        blob,
        accentColor: '#16A34A',
        createdAt: Date.now(),
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.replace(/\s+/g, '_')}_${resolution}.webm`;
      a.click();

      setShowExport(false);
      showToast(t.create.exportSuccess, 'emerald');
    } catch (err) {
      if ((err as Error).message !== 'CANCELLED') showToast('Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const trackRows: Array<{ id: VideoClip['track']; label: string; color: string }> = [
    { id: 'video', label: 'Video', color: 'bg-[#16A34A]' },
    { id: 'overlay', label: 'Overlay', color: 'bg-teal-600' },
    { id: 'text', label: 'Text', color: 'bg-sky-600' },
    { id: 'sticker', label: 'Sticker', color: 'bg-purple-600' },
    { id: 'audio', label: 'Audio', color: 'bg-[#F59E0B]' },
  ];

  const allVideoMuted = project.clips.filter((c) => c.track === 'video').every((c) => c.muted);
  const playheadPct = Math.min(100, Math.max(0, (playheadSec / Math.max(0.1, project.durationSec)) * 100));

  return (
    <div className="space-y-3 pb-10">
      {/* CapCut Top Studio Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              goBack();
            }}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-bold truncate">{project.name}</h1>
            <p className="text-[10px] text-neutral-500 font-mono-tabular">
              {aspectRatio} · {resolution} · {fps}fps
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setResolution((r) => (r === '720p' ? '1080p' : r === '1080p' ? '480p' : '720p'))
            }
            className="min-h-[36px] px-2.5 rounded-lg border border-black/10 dark:border-white/10 text-[11px] font-mono-tabular font-semibold"
            title="Cycle resolution"
          >
            {resolution.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#16A34A] px-3.5 text-xs font-bold text-white hover:bg-[#15803D]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.create.exportProject}</span>
          </button>
        </div>
      </div>

      {/* CapCut Preview Stage */}
      <div ref={stageWrapRef} className="rounded-2xl overflow-hidden border border-white/10 bg-[#070A09]">
        <div className="flex items-center justify-center bg-[#070A09] p-2">
          <canvas
            ref={previewCanvasRef}
            width={canvasDimensions.w}
            height={canvasDimensions.h}
            onClick={() => {
              unlockSharedAudioContext();
              setPlaying((p) => !p);
            }}
            className={`rounded-lg cursor-pointer max-h-[300px] w-auto max-w-full ${
              aspectRatio === '9:16'
                ? 'aspect-[9/16]'
                : aspectRatio === '1:1'
                ? 'aspect-square'
                : aspectRatio === '4:5'
                ? 'aspect-[4/5]'
                : 'aspect-video w-full'
            }`}
          />
        </div>

        {/* CapCut Center Transport Row */}
        <div className="flex items-center justify-between px-3 py-2 bg-[#121816] border-t border-white/10">
          <span className="text-[11px] font-mono-tabular text-neutral-300">
            {fmtTC(playheadSec)} <span className="text-neutral-500">/ {fmtTC(project.durationSec)}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              unlockSharedAudioContext();
              setPlaying((p) => !p);
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-white text-black hover:scale-105 transition-transform"
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="Undo"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-300 disabled:opacity-30"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-300 disabled:opacity-30"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void stageWrapRef.current?.requestFullscreen?.().catch(() => {})}
              aria-label="Fullscreen preview"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-300"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* CapCut Multi-Track Timeline with Time Ruler & White Playhead Needle */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3 space-y-2">
        {/* Time Ruler + Scrub */}
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-neutral-500">
          <span>Timeline</span>
          <div className="flex items-center gap-1.5">
            <span>Zoom</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.5}
              value={timelineZoom}
              onChange={(e) => setTimelineZoom(Number(e.target.value))}
              className="w-16 accent-[#16A34A]"
            />
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(1, project.durationSec)}
          step={0.1}
          value={playheadSec}
          onChange={(e) => setPlayheadSec(Number(e.target.value))}
          className="w-full accent-white cursor-pointer"
          aria-label="Timeline playhead"
        />

        <div className="overflow-x-auto pb-1">
          <div className="relative space-y-1.5 min-w-[460px]" style={{ width: `${100 * timelineZoom}%` }}>
            {/* Vertical White CapCut Playhead Line */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
              style={{ left: `calc(56px + (100% - 56px) * ${playheadPct / 100})` }}
            />

            {trackRows.map((row) => {
              const rowClips = project.clips.filter((c) => c.track === row.id);
              return (
                <div key={row.id} className="flex items-center gap-1.5">
                  <div className="w-12 shrink-0 flex items-center justify-between gap-0.5 text-[10px] font-mono-tabular text-neutral-500">
                    <span className="truncate">{row.label}</span>
                    {row.id === 'video' && (
                      <button
                        type="button"
                        onClick={() =>
                          commitClips(
                            project.clips.map((c) => (c.track === 'video' ? { ...c, muted: !allVideoMuted } : c))
                          )
                        }
                        title="Mute clip audio"
                        className="p-0.5 rounded hover:bg-white/10 text-neutral-400"
                      >
                        {allVideoMuted ? <VolumeX className="w-3 h-3 text-red-400" /> : <Volume2 className="w-3 h-3" />}
                      </button>
                    )}
                  </div>

                  <div className="relative flex-1 h-9 rounded-lg bg-black/5 dark:bg-white/5 overflow-hidden">
                    {row.id === 'audio' &&
                      Array.from({ length: 14 }).map((_, bi) => (
                        <span
                          key={bi}
                          className="absolute top-0 bottom-0 w-px bg-amber-400/25"
                          style={{ left: `${(bi / 14) * 100}%` }}
                        />
                      ))}

                    {rowClips.map((c) => {
                      const leftPct = (c.startSec / Math.max(1, project.durationSec)) * 100;
                      const widthPct = Math.max(7, (c.durationSec / Math.max(1, project.durationSec)) * 100);
                      const isSel = selectedClip?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedClipId(c.id);
                            if (c.track === 'text') setDockTool('text');
                            else if (c.track === 'audio') setDockTool('audio');
                            else setDockTool('edit');
                          }}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          className={`absolute top-1 bottom-1 rounded-md px-2 text-left text-[11px] font-medium text-white truncate flex items-center justify-between gap-1 ${row.color} ${
                            isSel ? 'ring-2 ring-white border-x-4 border-white/90' : 'opacity-85'
                          }`}
                        >
                          <span className="truncate">{c.name}</span>
                          {c.speed !== 1 && (
                            <span className="text-[9px] font-mono-tabular bg-black/35 px-1 rounded">{c.speed}x</span>
                          )}
                        </button>
                      );
                    })}

                    {/* CapCut + Add Video/Photo button at end of Video track */}
                    {row.id === 'video' && (
                      <label
                        title="Add clip to timeline"
                        className="absolute right-1 top-1 bottom-1 w-7 rounded bg-white/90 text-black flex items-center justify-center cursor-pointer hover:bg-white z-10"
                      >
                        <Plus className="w-4 h-4" />
                        <input
                          type="file"
                          accept="video/*,image/*"
                          onChange={(e) => handleImportVisualClip('video', e)}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* CapCut Bottom Icon Dock (Root Mode) */}
      {dockTool === 'root' && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                ['edit', 'Edit', Scissors],
                ['audio', 'Audio', Music2],
                ['text', 'Text', TypeIcon],
                ['stickers', 'Stickers', Sticker],
                ['filters', 'Filters', Sparkles],
                ['adjust', 'Adjust', SlidersHorizontal],
                ['effects', 'Transitions', Wand2],
                ['ratio', 'Ratio', Ratio],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDockTool(id)}
                className="min-w-[66px] min-h-[56px] flex flex-col items-center justify-center gap-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 px-2 shrink-0"
              >
                <Icon className="w-5 h-5 text-[#16A34A]" />
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: EDIT */}
      {dockTool === 'edit' && selectedClip && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDockTool('root')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
            >
              <ChevronLeft className="w-4 h-4" /> Edit ({selectedClip.name})
            </button>
            <span className="text-[11px] font-mono-tabular text-[#16A34A]">
              {selectedClip.startSec.toFixed(1)}s · {selectedClip.durationSec.toFixed(1)}s
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {[
              { label: 'Split', icon: Scissors, fn: splitAtPlayhead },
              { label: 'Duplicate', icon: Copy, fn: duplicateSelected },
              { label: 'Freeze', icon: Snowflake, fn: freezeFrameSelected },
              { label: 'Rotate', icon: RotateCw, fn: () => updateSelectedClip({ rotateDeg: (selectedClip.rotateDeg + 90) % 360 }) },
              { label: 'Mirror', icon: FlipHorizontal, fn: () => updateSelectedClip({ mirrorX: !selectedClip.mirrorX }) },
              { label: 'BG Blur', icon: ImagePlus, fn: () => updateSelectedClip({ blurBg: !selectedClip.blurBg }) },
              { label: 'Delete', icon: Trash2, fn: rippleDeleteSelected, danger: true },
            ].map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.label}
                  type="button"
                  onClick={act.fn}
                  className={`min-w-[64px] min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl px-2.5 shrink-0 ${
                    act.danger ? 'bg-red-500/15 text-red-500' : 'bg-black/5 dark:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium">{act.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => updateSelectedClip({ reversed: !selectedClip.reversed })}
              className={`min-w-[68px] min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl px-2.5 shrink-0 ${
                selectedClip.reversed ? 'bg-[#16A34A] text-white' : 'bg-black/5 dark:bg-white/10'
              }`}
            >
              <Gauge className="w-4 h-4" />
              <span className="text-[10px] font-medium">Reverse</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-black/10 dark:border-white/10">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Trim Duration</span>
                <span className="font-mono-tabular">{selectedClip.durationSec.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={30}
                step={0.5}
                value={selectedClip.durationSec}
                onChange={(e) => updateSelectedClip({ durationSec: Number(e.target.value) })}
                className="w-full accent-[#16A34A]"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Speed</span>
                <span className="font-mono-tabular">{selectedClip.speed}x</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.25}
                value={selectedClip.speed}
                onChange={(e) => updateSelectedClip({ speed: Number(e.target.value) })}
                className="w-full accent-[#16A34A]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-neutral-400 mr-1">Animation:</span>
            {ANIMATIONS.map((an) => (
              <button
                key={an}
                type="button"
                onClick={() => updateSelectedClip({ animationIn: an === 'None' ? undefined : an })}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] ${
                  (selectedClip.animationIn || 'None') === an ? 'bg-[#16A34A] text-white font-semibold' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                {an}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: AUDIO & VOICEOVER */}
      {dockTool === 'audio' && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDockTool('root')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
            >
              <ChevronLeft className="w-4 h-4" /> Audio Studio
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSoundPicker(true)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] text-white px-3.5 font-semibold"
            >
              <Music2 className="w-4 h-4" />
              <span>Sounds (Tamil Library)</span>
            </button>

            <label className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-black/5 dark:bg-white/10 px-3.5 font-medium cursor-pointer">
              <Plus className="w-4 h-4 text-[#F59E0B]" />
              <span>Import Audio</span>
              <input type="file" accept="audio/*" onChange={handleImportAudioClip} className="hidden" />
            </label>

            <button
              type="button"
              onClick={() => void toggleVoiceoverRecord()}
              className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-3.5 font-semibold ${
                recordingVoice ? 'bg-red-600 text-white animate-pulse' : 'bg-[#F59E0B] text-black'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span>{recordingVoice ? 'Stop Recording' : 'Record Voiceover'}</span>
            </button>

            {selectedClip && (
              <>
                <button
                  type="button"
                  onClick={() => updateSelectedClip({ muted: !selectedClip.muted })}
                  className="min-h-[42px] px-3 rounded-xl bg-black/5 dark:bg-white/10"
                >
                  Mute: {selectedClip.muted ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const detached: VideoClip = {
                      ...selectedClip,
                      id: `aud-det-${Date.now()}`,
                      track: 'audio',
                      name: `${selectedClip.name} (Extracted)`,
                    };
                    commitClips([...project.clips.map((c) => (c.id === selectedClip.id ? { ...c, muted: true } : c)), detached]);
                    showToast('Extracted audio onto Audio track', 'emerald');
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-black/5 dark:bg-white/10"
                >
                  Extract Audio
                </button>
              </>
            )}
          </div>

          {selectedClip && (
            <label className="block space-y-1">
              <div className="flex justify-between">
                <span>Clip Volume</span>
                <span className="font-mono-tabular">{Math.round(selectedClip.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={selectedClip.volume}
                onChange={(e) => updateSelectedClip({ volume: Number(e.target.value) })}
                className="w-full accent-[#F59E0B]"
              />
            </label>
          )}
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: TEXT */}
      {dockTool === 'text' && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDockTool('root')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
            >
              <ChevronLeft className="w-4 h-4" /> Tamil Text & Captions
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newTamilText}
              onChange={(e) => setNewTamilText(e.target.value)}
              placeholder="தமிழ் உரையை உள்ளிடவும்..."
              className="flex-1 min-h-[42px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-sm"
            />
            <button type="button" onClick={addTextOverlay} className="min-h-[42px] px-4 rounded-xl bg-[#16A34A] text-white font-semibold">
              + Add
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['cinema', 'amber', 'emerald', 'caption'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setTextPreset(st)}
                className={`min-h-[36px] px-3 rounded-lg capitalize ${
                  textPreset === st ? 'bg-[#F59E0B] text-black font-semibold' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                {st}
              </button>
            ))}
            <select
              value={textFont}
              onChange={(e) => setTextFont(e.target.value as VideoClip['fontFamily'])}
              className="min-h-[36px] rounded-lg bg-black/5 dark:bg-white/10 px-2.5"
            >
              <option value="Noto Sans Tamil">Noto Sans Tamil</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
            </select>
            <button
              type="button"
              onClick={() => void handleGeminiCaptions()}
              disabled={aiBusy}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-[#16A34A]/15 text-[#16A34A] px-3 font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiBusy ? '...' : 'Auto Captions'}</span>
            </button>
          </div>
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: STICKERS & OVERLAY (PiP) */}
      {dockTool === 'stickers' && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDockTool('root')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
            >
              <ChevronLeft className="w-4 h-4" /> Stickers & PiP Overlay
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {['🎬', '🎵', '🔥', '✨', '❤️', '🥁', '🌟'].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => addStickerOrPip('sticker', g)}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-black/5 dark:bg-white/10 text-lg"
              >
                {g}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-black/10 dark:border-white/10">
            <label className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] text-white px-3.5 font-semibold cursor-pointer">
              <Layers className="w-4 h-4" />
              <span>+ Add PiP Overlay Photo/Video</span>
              <input type="file" accept="image/*,video/*" onChange={(e) => handleImportVisualClip('overlay', e)} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => addStickerOrPip('overlay')}
              className="min-h-[40px] px-3 rounded-xl bg-black/5 dark:bg-white/10"
            >
              + Sample PiP Box
            </button>
            {selectedClip?.track === 'overlay' && (
              <button
                type="button"
                onClick={() => updateSelectedClip({ chromaKey: !selectedClip.chromaKey })}
                className="min-h-[40px] px-3 rounded-xl bg-[#16A34A]/20 text-[#16A34A] font-semibold"
              >
                Chroma Key: {selectedClip.chromaKey ? 'ON' : 'OFF'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: FILTERS */}
      {dockTool === 'filters' && selectedClip && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <button
            type="button"
            onClick={() => setDockTool('root')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" /> Filters (LUT)
          </button>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => updateSelectedClip({ filter: f.id })}
                className={`min-h-[38px] px-3 rounded-lg ${
                  selectedClip.filter === f.id ? 'bg-[#16A34A] text-white font-semibold' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: ADJUST */}
      {dockTool === 'adjust' && selectedClip && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <button
            type="button"
            onClick={() => setDockTool('root')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" /> Color Adjust
          </button>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label>
              Exposure ({selectedClip.exposure})
              <input type="range" min={-50} max={50} value={selectedClip.exposure} onChange={(e) => updateSelectedClip({ exposure: Number(e.target.value) })} className="w-full accent-[#16A34A]" />
            </label>
            <label>
              Contrast ({selectedClip.contrast})
              <input type="range" min={-50} max={50} value={selectedClip.contrast} onChange={(e) => updateSelectedClip({ contrast: Number(e.target.value) })} className="w-full accent-[#16A34A]" />
            </label>
            <label>
              Saturation ({selectedClip.saturation})
              <input type="range" min={-50} max={50} value={selectedClip.saturation} onChange={(e) => updateSelectedClip({ saturation: Number(e.target.value) })} className="w-full accent-[#16A34A]" />
            </label>
            <label>
              Temp ({selectedClip.temperature})
              <input type="range" min={-50} max={50} value={selectedClip.temperature} onChange={(e) => updateSelectedClip({ temperature: Number(e.target.value) })} className="w-full accent-[#16A34A]" />
            </label>
          </div>
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: TRANSITIONS / EFFECTS */}
      {dockTool === 'effects' && selectedClip && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <button
            type="button"
            onClick={() => setDockTool('root')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" /> Transitions ({TRANSITIONS.length})
          </button>
          <div className="flex flex-wrap gap-1.5">
            {TRANSITIONS.map((tr) => (
              <button
                key={tr}
                type="button"
                onClick={() => updateSelectedClip({ transitionIn: tr })}
                className={`min-h-[36px] px-2.5 rounded-lg ${
                  selectedClip.transitionIn === tr ? 'bg-[#F59E0B] text-black font-semibold' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                {tr}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CapCut Contextual Sub-Tool: RATIO */}
      {dockTool === 'ratio' && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 space-y-3 text-xs">
          <button
            type="button"
            onClick={() => setDockTool('root')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" /> Canvas Aspect Ratio
          </button>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {RATIOS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setAspectRatio(r.id);
                  setDockTool('root');
                }}
                className={`min-h-[42px] rounded-xl font-semibold ${
                  aspectRatio === r.id ? 'bg-[#16A34A] text-white' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tamil Sounds Picker Modal */}
      {showSoundPicker && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131917] border border-black/10 dark:border-white/10 p-4 space-y-3 max-h-[75vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Select Tamil Music for Timeline</h3>
              <button type="button" onClick={() => setShowSoundPicker(false)} className="text-xs text-neutral-400">
                {t.common.close}
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-black/10 dark:divide-white/10">
              {musicLibrary.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => addLibraryTrackClip(tr)}
                  className="w-full py-2.5 px-2 flex items-center justify-between gap-2 text-left hover:bg-black/5 dark:hover:bg-white/5 rounded-lg"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{tr.titleTa}</p>
                    <p className="text-[11px] text-neutral-500 truncate">{tr.artist}</p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#F59E0B] shrink-0">+ Use</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Export Sheet */}
      {showExport && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131917] border border-black/10 dark:border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Film className="w-4 h-4 text-[#16A34A]" />
                <span>Watermark-Free Export</span>
              </h3>
              <button
                type="button"
                onClick={() => void handleGeminiExportTags()}
                disabled={aiBusy}
                className="text-xs font-semibold text-[#16A34A] inline-flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiBusy ? '...' : 'AI Title & Tags'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['480p', '720p', '1080p'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setResolution(r)}
                  className={`min-h-[42px] rounded-xl text-xs font-bold ${
                    resolution === r ? 'bg-[#16A34A] text-white' : 'bg-black/5 dark:bg-white/10'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {([24, 30, 60] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFps(f)}
                  className={`min-h-[42px] rounded-xl text-xs font-mono-tabular ${
                    fps === f ? 'bg-[#F59E0B] text-black font-bold' : 'bg-black/5 dark:bg-white/10'
                  }`}
                >
                  {f} fps
                </button>
              ))}
            </div>

            {aiCaptionMeta && (
              <div className="rounded-xl bg-black/5 dark:bg-white/5 p-3 text-xs whitespace-pre-wrap max-h-28 overflow-y-auto">
                {aiCaptionMeta}
              </div>
            )}

            {exporting && (
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#16A34A]" style={{ width: `${exportProgress}%` }} />
                </div>
                <p className="text-xs font-mono-tabular text-center">{exportProgress}%</p>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setShowExport(false);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-black/5 dark:bg-white/10 text-sm font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportVideo()}
                className="flex-1 min-h-[44px] rounded-xl bg-[#16A34A] text-white text-sm font-bold disabled:opacity-50"
              >
                {exporting ? 'Rendering...' : `Export ${resolution}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
