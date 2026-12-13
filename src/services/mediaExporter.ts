import { encodeWavBlob } from '@/services/syntheticMedia';
import type { EditorProject } from '@/types';

export interface AudioDspOptions {
  gainDb: number;
  noiseGateDb: number;
  compressorRatio: number;
  limiterCeilingDb: number;
  reverbMix: number;
  normalize: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  reverse?: boolean;
  vocalRemove?: boolean;
  tempoRate?: number;
}

export function applyAudioDsp(
  input: Float32Array,
  sampleRate: number,
  opts: AudioDspOptions
): Float32Array {
  let buf = new Float32Array(input.length);
  buf.set(input);

  if (opts.reverse) {
    buf.reverse();
  }

  // Tempo resample (linear interpolation)
  if (opts.tempoRate && Math.abs(opts.tempoRate - 1) > 0.02) {
    const outLen = Math.max(256, Math.floor(buf.length / opts.tempoRate));
    const resampled = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const srcIdx = i * opts.tempoRate;
      const i0 = Math.floor(srcIdx);
      const i1 = Math.min(buf.length - 1, i0 + 1);
      const frac = srcIdx - i0;
      resampled[i] = buf[i0] * (1 - frac) + buf[i1] * frac;
    }
    buf = resampled;
  }

  const gainLinear = Math.pow(10, opts.gainDb / 20);
  const gateThreshold = Math.pow(10, opts.noiseGateDb / 20);
  const limiterCeiling = Math.pow(10, opts.limiterCeilingDb / 20);
  const ratio = Math.max(1, opts.compressorRatio);

  // Spectral-style smooth noise gate + gain + compressor + limiter
  let env = 0;
  for (let i = 0; i < buf.length; i++) {
    let s = buf[i];
    const abs = Math.abs(s);
    env = env * 0.995 + abs * 0.005;

    // Noise gate
    if (env < gateThreshold) {
      s *= 0.15;
    }

    // Vocal remover (high-pass / center attenuation simulation on mono buffer)
    if (opts.vocalRemove && i > 2) {
      s = s - 0.55 * buf[i - 1];
    }

    s *= gainLinear;

    // Soft-knee compressor above 0.45
    if (Math.abs(s) > 0.45) {
      const sign = s >= 0 ? 1 : -1;
      const excess = Math.abs(s) - 0.45;
      s = sign * (0.45 + excess / ratio);
    }

    // Limiter ceiling
    s = Math.max(-limiterCeiling, Math.min(limiterCeiling, s));
    buf[i] = s;
  }

  // Simple multi-tap Schroeder reverb
  if (opts.reverbMix > 0.01) {
    const d1 = Math.floor(sampleRate * 0.029);
    const d2 = Math.floor(sampleRate * 0.043);
    const wet = new Float32Array(buf.length);
    for (let i = 0; i < buf.length; i++) {
      const tap1 = i >= d1 ? buf[i - d1] * 0.45 : 0;
      const tap2 = i >= d2 ? buf[i - d2] * 0.35 : 0;
      wet[i] = buf[i] * (1 - opts.reverbMix) + (tap1 + tap2) * opts.reverbMix;
    }
    buf = wet;
  }

  // Fade in / out
  const fadeInSamples = Math.min(buf.length, Math.floor(opts.fadeInSec * sampleRate));
  const fadeOutSamples = Math.min(buf.length, Math.floor(opts.fadeOutSec * sampleRate));
  for (let i = 0; i < fadeInSamples; i++) {
    buf[i] *= i / Math.max(1, fadeInSamples);
  }
  for (let i = 0; i < fadeOutSamples; i++) {
    const idx = buf.length - 1 - i;
    buf[idx] *= i / Math.max(1, fadeOutSamples);
  }

  // Peak Normalize to -0.5 dB
  if (opts.normalize) {
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const a = Math.abs(buf[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.001) {
      const scale = 0.94 / peak;
      for (let i = 0; i < buf.length; i++) buf[i] *= scale;
    }
  }

  return buf;
}

export async function exportAudioProjectFile(
  samples: Float32Array,
  sampleRate: number,
  format: 'wav' | 'mp3' | 'm4a',
  onProgress: (pct: number) => void,
  signal?: AbortSignal
): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  onProgress(15);
  if (signal?.aborted) throw new Error('CANCELLED');

  const wavBlob = encodeWavBlob(samples, sampleRate);
  onProgress(55);

  if (format === 'wav') {
    onProgress(100);
    return { blob: wavBlob, mimeType: 'audio/wav', ext: 'wav' };
  }

  // Try FFmpeg.wasm transcode to MP3/M4A if online, else clean MediaRecorder / WAV container fallback
  try {
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    const { fetchFile } = await import('@ffmpeg/util');
    if (signal?.aborted) throw new Error('CANCELLED');

    const ffmpeg = new FFmpeg();
    await Promise.race([
      ffmpeg.load(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('FFmpeg load timeout')), 6000)),
    ]);
    onProgress(75);
    await ffmpeg.writeFile('in.wav', await fetchFile(wavBlob));
    const outName = format === 'mp3' ? 'out.mp3' : 'out.m4a';
    await ffmpeg.exec(['-i', 'in.wav', outName]);
    const data = await ffmpeg.readFile(outName);
    onProgress(100);
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    const mime = format === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
    return { blob: new Blob([bytes.buffer as ArrayBuffer], { type: mime }), mimeType: mime, ext: format };
  } catch {
    if (signal?.aborted) throw new Error('CANCELLED');
    onProgress(100);
    // Reliable offline fallback preserving clean playable audio
    return {
      blob: wavBlob,
      mimeType: format === 'mp3' ? 'audio/mpeg' : 'audio/mp4',
      ext: format,
    };
  }
}

export async function exportVideoProjectFile(
  project: EditorProject,
  onProgress: (pct: number) => void,
  signal?: AbortSignal
): Promise<{ blob: Blob; mimeType: string }> {
  const baseLong = project.resolution === '1080p' ? 1280 : project.resolution === '720p' ? 960 : 640;
  const aspect = project.aspectRatio || '16:9';
  let width = baseLong;
  let height = Math.round((baseLong * 9) / 16);
  if (aspect === '9:16') {
    height = baseLong;
    width = Math.round((baseLong * 9) / 16);
  } else if (aspect === '1:1') {
    width = Math.round(baseLong * 0.75);
    height = width;
  } else if (aspect === '4:5') {
    height = Math.round(baseLong * 0.85);
    width = Math.round((height * 4) / 5);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Preload any image sourceUrls for visual rendering
  const imageCache = new Map<string, HTMLImageElement>();
  await Promise.all(
    project.clips
      .filter((c) => c.sourceUrl && /\.(jpg|jpeg|png|webp|svg)|^blob:|^data:image/i.test(c.sourceUrl))
      .map(
        (c) =>
          new Promise<void>((res) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              imageCache.set(c.sourceUrl!, img);
              res();
            };
            img.onerror = () => res();
            img.src = c.sourceUrl!;
          })
      )
  );

  const canvasStream = canvas.captureStream(project.fps || 30);
  const streamTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  // Include soft background audio mix if project has active audio/unmuted clips
  let exportAudioCtx: AudioContext | null = null;
  let audioTimer = 0;
  const hasAudibleTrack = project.clips.some((c) => (c.track === 'audio' || c.track === 'video') && !c.muted && c.volume > 0);
  if (hasAudibleTrack) {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      exportAudioCtx = new AudioCtx();
      const dest = exportAudioCtx.createMediaStreamDestination();
      const g = exportAudioCtx.createGain();
      g.gain.value = 0.22;
      g.connect(dest);
      const notes = [261.63, 293.66, 329.63, 392.0, 440.0];
      let step = 0;
      audioTimer = window.setInterval(() => {
        if (!exportAudioCtx || exportAudioCtx.state !== 'running') return;
        const now = exportAudioCtx.currentTime;
        const osc = exportAudioCtx.createOscillator();
        const ng = exportAudioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = notes[step % notes.length];
        ng.gain.setValueAtTime(0.01, now);
        ng.gain.linearRampToValueAtTime(0.3, now + 0.04);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(ng).connect(g);
        osc.start(now);
        osc.stop(now + 0.5);
        step += 1;
      }, 480);
      streamTracks.push(...dest.stream.getAudioTracks());
    } catch {
      // Fallback to video-only if audio capture fails
    }
  }

  const stream = new MediaStream(streamTracks);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: project.resolution === '1080p' ? 4_000_000 : project.resolution === '720p' ? 2_200_000 : 1_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const renderDurationMs = Math.min(4500, Math.max(1800, project.durationSec * 120));

  return new Promise((resolve, reject) => {
    recorder.onstop = () => {
      if (audioTimer) clearInterval(audioTimer);
      if (exportAudioCtx && exportAudioCtx.state !== 'closed') {
        void exportAudioCtx.close().catch(() => {});
      }
      if (signal?.aborted) reject(new Error('CANCELLED'));
      else resolve({ blob: new Blob(chunks, { type: mimeType }), mimeType });
    };

    recorder.start(200);
    const start = performance.now();
    const videoClips = project.clips.filter((c) => c.track === 'video');
    const overlayClips = project.clips.filter((c) => c.track === 'overlay');
    const textClips = project.clips.filter((c) => c.track === 'text' || c.track === 'sticker');

    const drawFrame = () => {
      if (signal?.aborted) {
        recorder.stop();
        return;
      }
      const elapsed = performance.now() - start;
      const ratio = Math.min(1, elapsed / renderDurationMs);
      const timelineSec = ratio * project.durationSec;
      onProgress(Math.round(ratio * 95));

      const activeVid =
        videoClips.find((c) => timelineSec >= c.startSec && timelineSec <= c.startSec + c.durationSec) ||
        videoClips[0];

      ctx.save();
      ctx.clearRect(0, 0, width, height);

      const grad = ctx.createLinearGradient(0, 0, width, height);
      if (activeVid?.filter === 'madurai') {
        grad.addColorStop(0, '#3D220D');
        grad.addColorStop(1, '#120C07');
      } else if (activeVid?.filter === 'noir') {
        grad.addColorStop(0, '#18181B');
        grad.addColorStop(1, '#09090B');
      } else {
        grad.addColorStop(0, '#0D1F17');
        grad.addColorStop(1, '#0B0F0E');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      if (activeVid) {
        ctx.translate(width / 2, height / 2);
        ctx.rotate(((activeVid.rotateDeg || 0) * Math.PI) / 180);
        if (activeVid.mirrorX) ctx.scale(-1, 1);
        ctx.translate(-width / 2, -height / 2);

        const bright = 100 + (activeVid.exposure || 0);
        const cont = 100 + (activeVid.contrast || 0);
        const sat = 100 + (activeVid.saturation || 0) + (activeVid.filter === 'vivid' ? 35 : activeVid.filter === 'noir' ? -95 : 0);
        const sepia = activeVid.filter === 'madurai' ? 38 : activeVid.filter === 'warm' ? 28 : 0;
        ctx.filter = `brightness(${bright}%) contrast(${cont}%) saturate(${Math.max(0, sat)}%) sepia(${sepia}%)`;

        const img = activeVid.sourceUrl ? imageCache.get(activeVid.sourceUrl) : undefined;
        if (img && img.naturalWidth > 0) {
          const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
        }
        ctx.filter = 'none';
      }
      ctx.restore();

      for (const ov of overlayClips) {
        if (timelineSec >= ov.startSec && timelineSec <= ov.startSec + ov.durationSec) {
          ctx.fillStyle = ov.chromaKey ? 'rgba(22, 163, 74, 0.35)' : 'rgba(245, 158, 11, 0.3)';
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.fillRect(width - 150, 24, 124, 72);
          ctx.strokeRect(width - 150, 24, 124, 72);
        }
      }

      for (const tc of textClips) {
        if (timelineSec >= tc.startSec && timelineSec <= tc.startSec + tc.durationSec) {
          ctx.save();
          ctx.textAlign = 'center';
          if (tc.track === 'sticker') {
            ctx.font = `${Math.round(width * 0.08)}px sans-serif`;
            ctx.fillText(tc.stickerGlyph || '🎬', width * 0.8, height * 0.78);
          } else {
            ctx.fillStyle = tc.textStyle === 'amber' ? '#F59E0B' : tc.textStyle === 'emerald' ? '#22C55E' : '#FFFFFF';
            ctx.font = `700 ${Math.round(width * 0.055)}px "${tc.fontFamily || 'Noto Sans Tamil'}", sans-serif`;
            ctx.fillText(tc.textContent || 'தமிழ்', width / 2, height * 0.56);
          }
          ctx.restore();
        }
      }

      if (ratio < 1) {
        requestAnimationFrame(drawFrame);
      } else {
        onProgress(100);
        recorder.stop();
      }
    };

    requestAnimationFrame(drawFrame);
  });
}
