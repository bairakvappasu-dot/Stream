import type { TrackItem } from '@/types';

const SCALES: Record<NonNullable<TrackItem['synthScale']>, number[]> = {
  carnatic: [261.63, 277.18, 329.63, 349.23, 392.0, 415.3, 493.88, 523.25], // Mayamalavagowla
  indie: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // Pentatonic major
  folk: [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 587.33], // Karaharapriya vibe
  devotional: [246.94, 293.66, 329.63, 369.99, 440.0, 493.88], // Kalyani/Mohanam drone
  ambient: [220.0, 261.63, 329.63, 392.0, 440.0],
};

/**
 * Renders a real harmonic PCM WAV buffer (usable both for offline download and instant playback!)
 */
export function synthesizeTrackWavBlob(track: TrackItem, seconds = 18): Blob {
  const sampleRate = 22050;
  const numSamples = sampleRate * seconds;
  const pcm = new Float32Array(numSamples);
  const scale = SCALES[track.synthScale || 'carnatic'];
  const stepDur = 60 / Math.max(60, track.bpm || 92) / 2;

  // Seeded pseudo-random melody from track id
  let seed = 0;
  for (let i = 0; i < track.id.length; i++) seed = (seed * 31 + track.id.charCodeAt(i)) % 997;

  const droneFreq = scale[0] / 2;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const stepIdx = Math.floor(t / stepDur);
    const noteTime = t % stepDur;
    const noteIdx = (seed + stepIdx * 3 + Math.floor(stepIdx / 4)) % scale.length;
    const freq = scale[noteIdx];

    // Smooth plucked veena/synth envelope with clear audibility
    const env = Math.exp(-noteTime * 4.0) * Math.min(1, noteTime * 50);
    const fadeEdge = Math.min(1, t * 3) * Math.min(1, (seconds - t) * 2.5);

    const melody =
      0.46 * Math.sin(2 * Math.PI * freq * t) +
      0.18 * Math.sin(2 * Math.PI * freq * 2 * t) +
      0.07 * Math.sin(2 * Math.PI * freq * 3 * t);
    const tanpura = 0.2 * Math.sin(2 * Math.PI * droneFreq * t) + 0.1 * Math.sin(2 * Math.PI * (droneFreq * 1.5) * t);

    // Subtle percussive mridangam pulse on beat
    const beatTime = t % (stepDur * 2);
    const beat = beatTime < 0.09 ? 0.24 * Math.sin(2 * Math.PI * 115 * beatTime) * Math.exp(-beatTime * 32) : 0;

    pcm[i] = Math.max(-0.95, Math.min(0.95, (melody * env + tanpura + beat) * fadeEdge));
  }

  return encodeWavBlob(pcm, sampleRate);
}

export function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Creates a live canvas-driven MediaStream + ambient Tamil score audio track
 * so offline/synthetic video playback renders crisp visuals AND real audible sound.
 */
export function createSyntheticVideoStream(
  titleTa: string,
  titleEn: string,
  subtitle: string,
  accentColor = '#16A34A'
): { stream: MediaStream; stop: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  let frame = 0;
  let rafId = 0;

  const draw = () => {
    frame += 1;
    const t = frame * 0.03;

    // Deep atmospheric cinema backdrop
    const grad = ctx.createLinearGradient(0, 0, 640, 360);
    grad.addColorStop(0, '#0B0F0E');
    grad.addColorStop(0.6, '#121B17');
    grad.addColorStop(1, '#09110E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 360);

    // Subtle rain & cinema bokeh particles
    ctx.strokeStyle = `${accentColor}44`;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 28; i++) {
      const x = ((i * 53 + frame * 1.4) % 660) - 10;
      const y = ((i * 41 + frame * 5.2) % 380) - 10;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 14);
      ctx.stroke();
    }

    // Animated audio/film waveform bar at bottom
    for (let i = 0; i < 32; i++) {
      const h = 10 + Math.abs(Math.sin(t + i * 0.35)) * 28;
      ctx.fillStyle = i % 3 === 0 ? '#F59E0B99' : `${accentColor}AA`;
      ctx.fillRect(48 + i * 17, 305 - h, 8, h);
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('SPIDY STREAM · TAMIL CINEMA STREAM', 48, 72);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 32px "Noto Sans Tamil", sans-serif';
    ctx.fillText(titleTa, 48, 155);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(titleEn, 48, 192);

    ctx.fillStyle = accentColor;
    ctx.font = '500 14px "Noto Sans Tamil", sans-serif';
    ctx.fillText(subtitle, 48, 226);

    rafId = requestAnimationFrame(draw);
  };

  draw();
  const canvasStream = canvas.captureStream(24);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  // Attach synthesized ambient score audio track into the MediaStream
  let audioCtx: AudioContext | null = null;
  let noteTimer = 0;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const dest = audioCtx.createMediaStreamDestination();
    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.25;
    masterGain.connect(dest);

    const droneOsc = audioCtx.createOscillator();
    const droneGain = audioCtx.createGain();
    droneOsc.type = 'sine';
    droneOsc.frequency.value = 130.81;
    droneGain.gain.value = 0.22;
    droneOsc.connect(droneGain).connect(masterGain);
    droneOsc.start();

    const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
    let step = 0;
    noteTimer = window.setInterval(() => {
      if (!audioCtx || audioCtx.state !== 'running') return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = notes[(step * 3) % notes.length];
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.35, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      osc.connect(g).connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.8);
      step += 1;
    }, 650);

    tracks.push(...dest.stream.getAudioTracks());
  } catch {
    // Fallback to video-only if AudioContext unavailable
  }

  const stream = new MediaStream(tracks);
  return {
    stream,
    stop: () => {
      cancelAnimationFrame(rafId);
      if (noteTimer) clearInterval(noteTimer);
      if (audioCtx && audioCtx.state !== 'closed') {
        void audioCtx.close().catch(() => {});
      }
    },
  };
}
