# SPIDY STREAM

Tamil-first entertainment hub, CloudStream-style multi-source aggregator, offline music player, and mobile Video & Audio Studio PWA.

## Features
- **Tamil-First Catalog**: Seeded with 60+ Tamil movies, series, short films, podcasts, and audiobooks plus 126 Tamil tracks across cinema, indie, devotional, folk, and storytelling.
- **CloudStream-Style Streaming Engine**: Parallel fan-out search across 3 bundled SFW provider manifests (`/providers/tamil-archive.json`, `/providers/kural-indie-shorts.json`, `/providers/sangam-podcasts.json`), title+year deduplication, Tamil-prioritized ranking, provider health tracking (auto-disables after 3 consecutive failures), and custom SFW provider JSON import.
- **Custom Video Player**: `hls.js` adaptive HLS + MP4 + offline synthetic stream fallback, double-tap ±10s gesture seek, brightness/volume swipe, 0.25x–2x speed, SRT/VTT subtitle loader, Gemini Tamil subtitle generation, PiP, fullscreen, cast sheet, and resume history.
- **Offline Music Module & Library**: 10-band Web Audio EQ + presets, crossfade, gapless toggle, sleep timer, synced LRC lyrics, Media Session lock-screen controls, bitrate-selectable offline downloads into Dexie IndexedDB, and local device audio/video import.
- **Video Editor (CapCut-style)**: Multi-track timeline (Video, PiP Overlay, Text, Sticker, Audio), split, trim, ripple delete, undo/redo, 12 transitions, LUT filters, color grading, Tamil fonts, green-screen chroma key, voiceover with auto-ducking, and watermark-free 480p/720p/1080p export to Library.
- **Audio Editor (BandLab/Lexis-style)**: Canvas waveform, beat grid, metronome, mic recording, trim/cut/copy/paste/silence/reverse/normalize/fade, noise gate, compressor, limiter, pitch/tempo, center-channel vocal remover, reverb presets, and MP3/WAV/M4A export to Library.
- **Optional Gemini AI Tools**: Tamil natural-language search, export title/hashtags generator, Tamil subtitle authoring, podcast summarization, similar track suggestions, and provider JSON generator (using an optional user-provided key stored locally in `localStorage`).

## Run & Deploy

```bash
# Install dependencies
npm install

# Run development server on port 3000
npm run dev

# Typecheck & production build
npm run lint
npm run build
```

Deploy the static `dist/` bundle to any HTTPS static host (Cloudflare Pages, Vercel, Netlify, Firebase Hosting) for full installable PWA support and Service Worker caching.

## Provider JSON Format Specification (`sfw: true` required)

```json
{
  "id": "prov-custom-tamil",
  "name": "Custom Tamil Archive",
  "version": "1.0.0",
  "baseUrl": "https://example.org/api",
  "language": "Tamil",
  "sfw": true,
  "enabled": true,
  "reliability": 95,
  "resolverType": "direct-json",
  "searchTemplate": "https://example.org/providers/manifest.json?q={query}",
  "fetchTemplate": "https://example.org/providers/manifest.json?id={id}",
  "catalog": [
    {
      "mediaId": "mov-001",
      "titleTa": "காவேரி இரவு",
      "titleEn": "Kaveri Iravu",
      "year": 2024,
      "kind": "movie",
      "language": "Tamil",
      "quality": "1080p",
      "url": "https://example.org/stream.m3u8",
      "streamType": "hls",
      "label": "Tamil Archive 1080p"
    }
  ]
}
```

## Sensible Architectural Choices
- **Local-First Persistence**: All 12 Dexie IndexedDB tables (`media`, `sources`, `providers`, `history`, `downloads`, `playlists`, `tracks`, `localFiles`, `projects`, `edits`, `settings`, `aiCache`) run client-side with zero required backend.
- **Offline & Sandbox Audio/Video Resilience**: Harmonic Web Audio synthesis and Canvas MediaStream fallback ensure every Tamil track and title plays reliably even offline in airplane mode or restricted sandboxes, alongside real HLS/MP4 playback when online.
- **Zero Adult / No DRM Bypass**: Providers are validated SFW-only (`sfw: true` and keyword filtering), linking only to free/public-domain streams.
