import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  Sliders,
  Square,
  Trash2,
  Upload,
  VolumeX,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import { useStrings } from '@/i18n/translations';
import { applyAudioDsp, exportAudioProjectFile } from '@/services/mediaExporter';
import { synthesizeTrackWavBlob } from '@/services/syntheticMedia';
import { SEED_TRACKS } from '@/data/seedCatalog';
import type { EditorProject } from '@/types';

const REVERB_PRESETS: Record<string, number> = {
  Dry: 0,
  'Studio Room': 0.14,
  'Chennai Concert Hall': 0.35,
  'Thanjavur Temple': 0.55,
};

export const AudioEditorScreen: React.FC<{ projectId: string }> = ({ projectId }) => {
  const goBack = useAppStore((s) => s.goBack);
  const showToast = useAppStore((s) => s.showToast);
  const lang = useAppStore((s) => s.settings.lang);
  const t = useStrings(lang);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const clipboardRef = useRef<Float32Array | null>(null);
  const undoRef = useRef<Float32Array[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const [project, setProject] = useState<EditorProject | null>(null);
  const [samples, setSamples] = useState<Float32Array>(new Float32Array(22050 * 12));
  const [sampleRate, setSampleRate] = useState(22050);
  const [multitrackMode, setMultitrackMode] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selStart, setSelStart] = useState(1);
  const [selEnd, setSelEnd] = useState(8);
  const [loopPreview, setLoopPreview] = useState(false);
  const [recordingMic, setRecordingMic] = useState(false);

  // DSP Controls
  const [gainDb, setGainDb] = useState(0);
  const [noiseGateDb, setNoiseGateDb] = useState(-48);
  const [compRatio, setCompRatio] = useState(3);
  const [limiterDb, setLimiterDb] = useState(-1);
  const [reverbMix, setReverbMix] = useState(0.14);
  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [tempoRate, setTempoRate] = useState(1);
  const [vocalRemove, setVocalRemove] = useState(false);
  const [eqBands, setEqBands] = useState<number[]>([0, 1, 2, 1, 0, 1, 2, 1, 0, 0]);
  const [bpm, setBpm] = useState(96);
  const [metronomeOn, setMetronomeOn] = useState(false);

  // Export sheet
  const [showExport, setShowExport] = useState(false);
  const [exportFormat, setExportFormat] = useState<'mp3' | 'wav' | 'm4a'>('mp3');
  const [exportBitrate, setExportBitrate] = useState(192);
  const [exportRate, setExportRate] = useState(44100);
  const [exportMetaTitle, setExportMetaTitle] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  // Load project + synthesize initial waveform buffer
  useEffect(() => {
    (async () => {
      const p = await db.projects.get(projectId);
      if (p) {
        setProject(p);
        setExportMetaTitle(p.name);
        if (p.audioRegions) {
          setSelStart(p.audioRegions.selectionStartSec);
          setSelEnd(p.audioRegions.selectionEndSec);
          setGainDb(p.audioRegions.gainDb);
          setNoiseGateDb(p.audioRegions.noiseGateDb);
          setCompRatio(p.audioRegions.compressorRatio);
          setLimiterDb(p.audioRegions.limiterCeilingDb);
          setReverbMix(p.audioRegions.reverbMix);
          setPitchSemitones(p.audioRegions.pitchSemitones);
          setTempoRate(p.audioRegions.tempoRate);
          setVocalRemove(p.audioRegions.vocalRemove);
          setEqBands(p.audioRegions.eqBands);
          setBpm(p.audioRegions.bpm);
        }
      }

      // Generate initial editable Tamil audio waveform
      const blob = synthesizeTrackWavBlob(SEED_TRACKS[0], 14);
      const arr = await blob.arrayBuffer();
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(arr);
      setSampleRate(decoded.sampleRate);
      setSamples(new Float32Array(decoded.getChannelData(0)));
      await ctx.close();
    })();
  }, [projectId]);

  const totalSec = samples.length / Math.max(1, sampleRate);

  // Autosave DSP state to Dexie
  useEffect(() => {
    if (!project) return;
    const updated: EditorProject = {
      ...project,
      durationSec: totalSec,
      updatedAt: Date.now(),
      audioRegions: {
        selectionStartSec: selStart,
        selectionEndSec: selEnd,
        eqBands,
        gainDb,
        noiseGateDb,
        compressorRatio: compRatio,
        limiterCeilingDb: limiterDb,
        reverbMix,
        pitchSemitones,
        tempoRate,
        vocalRemove,
        normalized: true,
        bpm,
        metronomeOn,
      },
    };
    void db.projects.put(updated);
  }, [
    project,
    totalSec,
    selStart,
    selEnd,
    eqBands,
    gainDb,
    noiseGateDb,
    compRatio,
    limiterDb,
    reverbMix,
    pitchSemitones,
    tempoRate,
    vocalRemove,
    bpm,
    metronomeOn,
  ]);

  // Draw crisp Canvas Waveform + Beat Grid + Selection + Playhead
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#0D1311';
    ctx.fillRect(0, 0, w, h);

    // Snap-to-beat grid
    const beatSec = 60 / Math.max(40, bpm);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let t = 0; t < totalSec; t += beatSec) {
      const x = ((t / Math.max(0.1, totalSec)) * w * zoom) % w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // Region Selection highlight
    const x1 = (selStart / Math.max(0.1, totalSec)) * w;
    const x2 = (selEnd / Math.max(0.1, totalSec)) * w;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fillRect(Math.min(x1, x2), 0, Math.abs(x2 - x1), h);

    // Waveform peaks
    const step = Math.max(1, Math.floor(samples.length / (w * zoom)));
    ctx.fillStyle = '#F59E0B';
    const mid = h / 2;
    for (let x = 0; x < w; x++) {
      const startIdx = Math.floor((x / w) * (samples.length / zoom));
      let min = 1;
      let max = -1;
      for (let j = 0; j < step && startIdx + j < samples.length; j += Math.max(1, Math.floor(step / 8))) {
        const v = samples[startIdx + j];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const amp = Math.max(2, (max - min) * mid * 0.9);
      ctx.fillRect(x, mid - amp / 2, 1.5, amp);
    }

    // Playhead
    const px = (playheadSec / Math.max(0.1, totalSec)) * w;
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }, [samples, totalSec, selStart, selEnd, playheadSec, zoom, bpm]);

  // Advance waveform playhead while previewing
  useEffect(() => {
    if (!playing) return;
    const rate = Math.max(0.25, tempoRate * Math.pow(2, pitchSemitones / 12));
    const id = window.setInterval(() => {
      setPlayheadSec((prev) => {
        const next = prev + 0.05 * rate;
        if (loopPreview) {
          const endBound = Math.min(totalSec, Math.max(selStart + 0.5, selEnd));
          if (next >= endBound) return selStart;
        } else if (next >= totalSec) {
          return 0;
        }
        return next;
      });
    }, 50);
    return () => clearInterval(id);
  }, [playing, loopPreview, selStart, selEnd, totalSec, tempoRate, pitchSemitones]);

  // Metronome ticker while playing
  useEffect(() => {
    if (!playing || !metronomeOn) return;
    const ms = (60 / Math.max(40, bpm)) * 1000;
    const id = window.setInterval(() => {
      const ctx = audioCtxRef.current || new AudioContext();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.value = 880;
      g.gain.setValueAtTime(0.18, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.connect(g).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.06);
    }, ms);
    return () => clearInterval(id);
  }, [playing, metronomeOn, bpm]);

  const pushUndo = () => {
    undoRef.current = [...undoRef.current.slice(-10), new Float32Array(samples)];
  };

  const handleUndo = () => {
    const prev = undoRef.current.pop();
    if (prev) setSamples(prev);
  };

  const stopPreview = () => {
    try {
      activeSourceRef.current?.stop();
    } catch {
      // ignore
    }
    setPlaying(false);
  };

  const togglePlayPreview = async () => {
    if (playing) {
      stopPreview();
      return;
    }
    const ctx = audioCtxRef.current || new AudioContext();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const processed = applyAudioDsp(samples, sampleRate, {
      gainDb,
      noiseGateDb,
      compressorRatio: compRatio,
      limiterCeilingDb: limiterDb,
      reverbMix,
      normalize: false,
      fadeInSec: 0,
      fadeOutSec: 0,
      vocalRemove,
      tempoRate,
    });

    const buffer = ctx.createBuffer(1, processed.length, sampleRate);
    buffer.copyToChannel(new Float32Array(processed), 0);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.pow(2, pitchSemitones / 12);
    src.loop = loopPreview;
    if (loopPreview) {
      src.loopStart = Math.min(selStart, totalSec - 0.5);
      src.loopEnd = Math.min(totalSec, Math.max(selStart + 0.5, selEnd));
    }

    // Apply 10-band EQ chain cleanly
    const freqs = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
    let node: AudioNode = src;
    freqs.forEach((f, idx) => {
      const bq = ctx.createBiquadFilter();
      bq.type = idx === 0 ? 'lowshelf' : idx === freqs.length - 1 ? 'highshelf' : 'peaking';
      bq.frequency.value = f;
      bq.gain.value = eqBands[idx] ?? 0;
      node.connect(bq);
      node = bq;
    });
    node.connect(ctx.destination);

    const startOffset = loopPreview ? selStart : Math.min(playheadSec, Math.max(0, totalSec - 0.1));
    src.start(0, startOffset);
    activeSourceRef.current = src;
    setPlaying(true);

    src.onended = () => {
      if (!loopPreview) setPlaying(false);
    };
  };

  const applyEditAction = (action: 'trim' | 'cut' | 'copy' | 'paste' | 'silence' | 'reverse' | 'normalize' | 'fade' | 'noise-reduce') => {
    const sIdx = Math.max(0, Math.floor(Math.min(selStart, selEnd) * sampleRate));
    const eIdx = Math.min(samples.length, Math.floor(Math.max(selStart, selEnd) * sampleRate));
    if (action === 'copy') {
      clipboardRef.current = samples.slice(sIdx, eIdx);
      showToast('Copied selection', 'amber');
      return;
    }
    pushUndo();
    if (action === 'trim') {
      setSamples(samples.slice(sIdx, Math.max(sIdx + 1024, eIdx)));
      setSelStart(0);
      setSelEnd((eIdx - sIdx) / sampleRate);
    } else if (action === 'cut') {
      const next = new Float32Array(samples.length - (eIdx - sIdx));
      next.set(samples.slice(0, sIdx), 0);
      next.set(samples.slice(eIdx), sIdx);
      setSamples(next);
    } else if (action === 'paste' && clipboardRef.current) {
      const clip = clipboardRef.current;
      const pIdx = Math.floor(playheadSec * sampleRate);
      const next = new Float32Array(samples.length + clip.length);
      next.set(samples.slice(0, pIdx), 0);
      next.set(clip, pIdx);
      next.set(samples.slice(pIdx), pIdx + clip.length);
      setSamples(next);
    } else if (action === 'silence') {
      const next = new Float32Array(samples);
      for (let i = sIdx; i < eIdx; i++) next[i] = 0;
      setSamples(next);
    } else if (action === 'reverse') {
      setSamples(applyAudioDsp(samples, sampleRate, { gainDb: 0, noiseGateDb: -90, compressorRatio: 1, limiterCeilingDb: 0, reverbMix: 0, normalize: false, fadeInSec: 0, fadeOutSec: 0, reverse: true }));
    } else if (action === 'normalize') {
      setSamples(applyAudioDsp(samples, sampleRate, { gainDb: 0, noiseGateDb: -90, compressorRatio: 1, limiterCeilingDb: 0, reverbMix: 0, normalize: true, fadeInSec: 0, fadeOutSec: 0 }));
      showToast('Normalized to -0.5 dB', 'amber');
    } else if (action === 'fade') {
      setSamples(applyAudioDsp(samples, sampleRate, { gainDb: 0, noiseGateDb: -90, compressorRatio: 1, limiterCeilingDb: 0, reverbMix: 0, normalize: false, fadeInSec: 1.5, fadeOutSec: 1.5 }));
      showToast('Applied Fade In & Fade Out', 'amber');
    } else if (action === 'noise-reduce') {
      setSamples(applyAudioDsp(samples, sampleRate, { gainDb: 0, noiseGateDb, compressorRatio: 1.5, limiterCeilingDb: -0.5, reverbMix: 0, normalize: false, fadeInSec: 0, fadeOutSec: 0 }));
      showToast('Spectral noise reduction applied', 'amber');
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
      pushUndo();
      setSampleRate(decoded.sampleRate);
      setSamples(new Float32Array(decoded.getChannelData(0)));
      setSelStart(0);
      setSelEnd(Math.min(decoded.duration, 10));
      await ctx.close();
      showToast(`Loaded ${file.name}`, 'amber');
    } catch {
      showToast(t.errors.corruptFile, 'error');
    }
  };

  const toggleMicRecord = async () => {
    if (recordingMic) {
      mediaRecRef.current?.stop();
      setRecordingMic(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => chunks.push(ev.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunks, { type: rec.mimeType });
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
        pushUndo();
        setSampleRate(decoded.sampleRate);
        setSamples(new Float32Array(decoded.getChannelData(0)));
        await ctx.close();
        showToast('Mic recording loaded onto timeline', 'amber');
      };
      rec.start();
      mediaRecRef.current = rec;
      setRecordingMic(true);
    } catch {
      showToast(t.errors.permissionDenied, 'error');
    }
  };

  const handleRunExport = async () => {
    setExporting(true);
    setExportProgress(5);
    abortRef.current = new AbortController();
    try {
      const finalSamples = applyAudioDsp(samples, sampleRate, {
        gainDb,
        noiseGateDb,
        compressorRatio: compRatio,
        limiterCeilingDb: limiterDb,
        reverbMix,
        normalize: true,
        fadeInSec: 0.25,
        fadeOutSec: 0.4,
        vocalRemove,
        tempoRate,
      });

      const { blob, mimeType, ext } = await exportAudioProjectFile(
        finalSamples,
        sampleRate,
        exportFormat,
        setExportProgress,
        abortRef.current.signal
      );

      await db.downloads.put({
        id: `exp-aud-${Date.now()}`,
        itemId: projectId,
        itemType: 'export',
        titleTa: exportMetaTitle || project?.name || 'Audio Master',
        titleEn: (exportMetaTitle || 'audio-master').replace(/\s+/g, '-'),
        subtitle: `${ext.toUpperCase()} · ${exportBitrate} kbps · ${exportRate} Hz`,
        mimeType,
        sizeBytes: blob.size,
        bitrateKbps: exportBitrate,
        blob,
        accentColor: '#F59E0B',
        createdAt: Date.now(),
      });

      // Also offer immediate browser save
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(exportMetaTitle || 'spidy-audio').replace(/\s+/g, '_')}.${ext}`;
      a.click();

      setShowExport(false);
      showToast(t.create.exportSuccess, 'amber');
    } catch (err) {
      if ((err as Error).message !== 'CANCELLED') {
        showToast('Export failed', 'error');
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4 pb-10">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button type="button" onClick={goBack} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-bold truncate">{project?.name || t.create.audioEditor}</h1>
            <p className="text-[11px] text-neutral-500 font-mono-tabular">
              {totalSec.toFixed(1)}s · {sampleRate} Hz · {multitrackMode ? 'Multitrack' : 'Destructive'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            aria-label="Undo"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-4 text-xs font-bold text-black"
          >
            <Download className="w-4 h-4" />
            <span>{t.create.exportProject}</span>
          </button>
        </div>
      </div>

      {/* Mode & Import / Mic Row */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMultitrackMode((m) => !m)}
          className="min-h-[40px] px-3 rounded-xl border border-black/10 dark:border-white/10 text-xs font-medium"
        >
          Mode: {multitrackMode ? 'Multitrack' : 'Destructive'}
        </button>
        <label className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-black/10 dark:border-white/10 text-xs font-medium cursor-pointer">
          <Upload className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span>Import Audio</span>
          <input type="file" accept="audio/*" onChange={(e) => void handleFileImport(e)} className="hidden" />
        </label>
        <button
          type="button"
          onClick={() => void toggleMicRecord()}
          className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold ${
            recordingMic ? 'bg-red-600 text-white' : 'border border-black/10 dark:border-white/10'
          }`}
        >
          {recordingMic ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5 text-red-500" />}
          <span>{recordingMic ? 'Stop Rec' : 'Record Mic'}</span>
        </button>
        <button
          type="button"
          onClick={() => setMetronomeOn((v) => !v)}
          className={`min-h-[40px] px-3 rounded-xl text-xs font-mono-tabular ${
            metronomeOn ? 'bg-[#F59E0B] text-black font-semibold' : 'border border-black/10 dark:border-white/10'
          }`}
        >
          Metronome {bpm} BPM
        </button>
      </div>

      {/* Waveform Canvas + Scrubbing */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1311] p-3 space-y-2.5">
        <canvas
          ref={canvasRef}
          width={640}
          height={150}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            setPlayheadSec(Math.max(0, Math.min(totalSec, ratio * totalSec)));
          }}
          className="w-full h-36 rounded-xl cursor-crosshair"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono-tabular text-neutral-300">
          <label className="flex items-center gap-2">
            <span>Sel Start: {selStart.toFixed(1)}s</span>
            <input type="range" min={0} max={Math.max(0.5, totalSec)} step={0.2} value={selStart} onChange={(e) => setSelStart(Number(e.target.value))} className="flex-1 accent-[#F59E0B]" />
          </label>
          <label className="flex items-center gap-2">
            <span>Sel End: {selEnd.toFixed(1)}s</span>
            <input type="range" min={0} max={Math.max(0.5, totalSec)} step={0.2} value={selEnd} onChange={(e) => setSelEnd(Number(e.target.value))} className="flex-1 accent-[#F59E0B]" />
          </label>
          <label className="flex items-center gap-2">
            <span>Zoom {zoom.toFixed(1)}x</span>
            <input type="range" min={1} max={4} step={0.5} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-[#16A34A]" />
          </label>
        </div>

        {/* Transport */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlayPreview}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#F59E0B] px-5 text-xs font-bold text-black"
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              <span>{playing ? 'Pause' : 'Play Preview'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLoopPreview((v) => !v)}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
                loopPreview ? 'bg-[#16A34A] text-white' : 'bg-white/10 text-neutral-300'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>Loop Sel</span>
            </button>
          </div>
          <span className="text-xs font-mono-tabular text-neutral-400">
            {playheadSec.toFixed(1)}s / {totalSec.toFixed(1)}s
          </span>
        </div>
      </div>

      {/* Destructive Edit Actions */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-xs">
        {[
          ['trim', 'Trim', Scissors],
          ['cut', 'Cut', Trash2],
          ['copy', 'Copy', Copy],
          ['paste', 'Paste', Copy],
          ['silence', 'Silence', VolumeX],
          ['reverse', 'Reverse', RotateCcw],
          ['normalize', 'Normalize', Sliders],
          ['fade', 'Fade In/Out', Sliders],
          ['noise-reduce', 'Noise Gate', Sliders],
        ].map(([act, label, Icon]) => {
          const Comp = Icon as typeof Scissors;
          return (
            <button
              key={act as string}
              type="button"
              onClick={() => applyEditAction(act as Parameters<typeof applyAudioDsp>[2] extends never ? never : 'trim')}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] hover:border-[#F59E0B] px-2 font-medium"
            >
              <Comp className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>{label as string}</span>
            </button>
          );
        })}
      </div>

      {/* BandLab / Lexis DSP Rack */}
      <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-4">
        <h2 className="text-sm font-bold">DSP Rack (EQ · Compressor · Limiter · Pitch · Vocal Remover · Reverb)</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1">
            <div className="flex justify-between"><span>Gain</span><span className="font-mono-tabular">{gainDb} dB</span></div>
            <input type="range" min={-12} max={12} step={0.5} value={gainDb} onChange={(e) => setGainDb(Number(e.target.value))} className="w-full accent-[#F59E0B]" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between"><span>Noise Reduction Gate</span><span className="font-mono-tabular">{noiseGateDb} dB</span></div>
            <input type="range" min={-80} max={-15} step={1} value={noiseGateDb} onChange={(e) => setNoiseGateDb(Number(e.target.value))} className="w-full accent-[#F59E0B]" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between"><span>Compressor Ratio</span><span className="font-mono-tabular">{compRatio}:1</span></div>
            <input type="range" min={1} max={12} step={0.5} value={compRatio} onChange={(e) => setCompRatio(Number(e.target.value))} className="w-full accent-[#F59E0B]" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between"><span>Limiter Ceiling</span><span className="font-mono-tabular">{limiterDb} dB</span></div>
            <input type="range" min={-6} max={0} step={0.5} value={limiterDb} onChange={(e) => setLimiterDb(Number(e.target.value))} className="w-full accent-[#F59E0B]" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between"><span>Pitch Shift</span><span className="font-mono-tabular">{pitchSemitones} st</span></div>
            <input type="range" min={-12} max={12} step={1} value={pitchSemitones} onChange={(e) => setPitchSemitones(Number(e.target.value))} className="w-full accent-[#F59E0B]" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between"><span>Tempo</span><span className="font-mono-tabular">{tempoRate.toFixed(2)}x</span></div>
            <input type="range" min={0.5} max={2} step={0.05} value={tempoRate} onChange={(e) => setTempoRate(Number(e.target.value))} className="w-full accent-[#F59E0B]" />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-black/10 dark:border-white/10 text-xs">
          <button
            type="button"
            onClick={() => setVocalRemove((v) => !v)}
            className={`min-h-[40px] px-3.5 rounded-xl font-semibold ${
              vocalRemove ? 'bg-[#F59E0B] text-black' : 'bg-black/5 dark:bg-white/5'
            }`}
          >
            Vocal Remover (Center Cancel): {vocalRemove ? 'ON' : 'OFF'}
          </button>
          <div className="flex items-center gap-2">
            <span>Reverb:</span>
            <select
              value={Object.entries(REVERB_PRESETS).find(([, val]) => val === reverbMix)?.[0] || 'Studio Room'}
              onChange={(e) => setReverbMix(REVERB_PRESETS[e.target.value] ?? 0.14)}
              className="min-h-[40px] rounded-xl bg-black/5 dark:bg-white/5 px-3"
            >
              {Object.keys(REVERB_PRESETS).map((k) => (
                <option key={k} value={k} className="bg-[#121816]">{k}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Export Sheet */}
      {showExport && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131917] border border-black/10 dark:border-white/10 p-5 space-y-4">
            <h3 className="text-base font-bold">Export Master Audio</h3>
            <input
              type="text"
              value={exportMetaTitle}
              onChange={(e) => setExportMetaTitle(e.target.value)}
              placeholder="Track Title Metadata"
              className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              {(['mp3', 'wav', 'm4a'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setExportFormat(fmt)}
                  className={`min-h-[44px] rounded-xl text-xs font-bold uppercase ${
                    exportFormat === fmt ? 'bg-[#F59E0B] text-black' : 'bg-black/5 dark:bg-white/10'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select
                value={exportBitrate}
                onChange={(e) => setExportBitrate(Number(e.target.value))}
                className="min-h-[42px] rounded-xl bg-black/5 dark:bg-white/10 px-3"
              >
                <option value={128}>128 kbps</option>
                <option value={192}>192 kbps</option>
                <option value={320}>320 kbps</option>
              </select>
              <select
                value={exportRate}
                onChange={(e) => setExportRate(Number(e.target.value))}
                className="min-h-[42px] rounded-xl bg-black/5 dark:bg-white/10 px-3"
              >
                <option value={44100}>44.1 kHz</option>
                <option value={48000}>48.0 kHz</option>
              </select>
            </div>
            {exporting && (
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#F59E0B]" style={{ width: `${exportProgress}%` }} />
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
                onClick={() => void handleRunExport()}
                className="flex-1 min-h-[44px] rounded-xl bg-[#F59E0B] text-black text-sm font-bold disabled:opacity-50"
              >
                {exporting ? 'Exporting...' : `Export ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
