<div align="center">

<img src="public/favicon.svg" alt="WebMedia logo" width="72" height="72" />

# WebMedia

**Audio, video and image tools for creators, running 100% in the browser with WebAssembly.**
Your files never leave your device.

[![Version](https://img.shields.io/badge/version-1.1.0-8b5cf6)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%E2%89%A524-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-required-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![ffmpeg.wasm](https://img.shields.io/badge/ffmpeg.wasm-0.12-007808?logo=ffmpeg&logoColor=white)](https://ffmpegwasm.netlify.app)

[**Live demo**](https://web-media.tuanquynh.com/) · [Changelog](CHANGELOG.md) · [Roadmap](TODO.md)

<img src="docs/screenshot.png" alt="WebMedia home page" width="820" />

</div>

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Getting started](#getting-started)
- [Dependencies](#dependencies)
- [Tool details](#tool-details)
- [Architecture](#architecture)
- [Installable app (PWA)](#installable-app-pwa)
- [Project structure](#project-structure)
- [Adding a tool](#adding-a-tool)
- [Limitations](#limitations)
- [License](#license)
- [Author](#author)

## Overview

|              |                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------- |
| Version      | **1.1.0** ([CHANGELOG](CHANGELOG.md))                                                       |
| Demo         | [web-media.tuanquynh.com](https://web-media.tuanquynh.com/)                                 |
| Author       | Jason Tuan · [tuanquynh.com](https://tuanquynh.com) · jasontuan.dev@gmail.com               |
| Requirements | Node 24+, pnpm, a browser with WebAssembly support (recent Chrome, Edge, Firefox or Safari) |

## Features

- **Private by design**: all processing happens locally in the browser. Nothing is uploaded to a server.
- **Nothing to install**: open the page and start. Drop a file on the home page to see the tools that fit.
- **Installable and offline**: install it as an app (PWA) from Chrome, Edge or Safari. It opens in its own window, works without a connection, and on desktop Chrome and Edge offers "Open with WebMedia" for media files.
- **WebAssembly power**: ffmpeg.wasm for encoding and decoding, libheif and libavif for images, onnxruntime-web (WebGPU or WASM) for AI.
- **Creator UI**: dark, light or system theme, aurora background, frosted glass, respects reduced motion.

| Tool            | Route                   | Category | Description                                                                                                 |
| --------------- | ----------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| Audio Converter | `/tools/audio-convert`  | Audio    | Convert between MP3, M4A, WAV and FLAC in batches, pick the quality                                         |
| Audio Splitter  | `/tools/audio-split`    | Audio    | Cut audio into parts at any point or by time range, works on videos too                                     |
| Vocal Isolator  | `/tools/vocal-isolator` | Audio    | Split a song into vocals and music with AI, detect its key and vocal range                                  |
| Audio Editor    | `/tools/audio-edit`     | Audio    | Multitrack editor: arrange, split, trim, fade and mix audio, then export                                    |
| Video Converter | `/tools/video-convert`  | Video    | Convert between MP4, MOV, MKV, WebM, AVI and WMV in batches, repackage without loss when possible           |
| Video Extract   | `/tools/video-extract`  | Video    | Pull the audio and keyframes out of a video, pick frames and save them all                                  |
| Video Editor    | `/tools/video-edit`     | Video    | Multichannel editor: transform, filters, transitions, effects, text, captions, masks, keyframes, MP4 export |
| Image Converter | `/tools/image-convert`  | Images   | Convert between JPEG, PNG, GIF, WebP, AVIF and HEIC/HEIF in batches, resize, pick the quality               |

## Getting started

```bash
git clone git@github.com:jasontuan84/web-media.git
cd web-media
pnpm install
pnpm models       # optional: download the AI models (Demucs, MODNet, Whisper) into public/models
pnpm dev          # http://localhost:5173
```

| Command                           | What it does                                                          |
| --------------------------------- | --------------------------------------------------------------------- |
| `pnpm dev`                        | Start the dev server with COOP/COEP headers                           |
| `pnpm build`                      | Typecheck, then build for production into `dist/`                     |
| `pnpm preview`                    | Serve the production build locally                                    |
| `pnpm typecheck`                  | Run TypeScript only                                                   |
| `pnpm check`                      | Biome: lint, format, sort imports and Tailwind classes                |
| `pnpm check:fix`                  | Apply every fix Biome can make                                        |
| `pnpm test`                       | Run unit tests (Vitest)                                               |
| `pnpm models`                     | Download the AI models into `public/models/` and verify their SHA-256 |
| `node scripts/generate-icons.mjs` | Render the PWA icons in `public/` from the logo, with headless Chrome |

## Dependencies

### Runtime

| Package              | Version  | Purpose                                                            |
| -------------------- | -------- | ------------------------------------------------------------------ |
| `react`, `react-dom` | ^19.3.1  | UI                                                                 |
| `react-router`       | ^8.5.4   | Routing, lazy loading per tool                                     |
| `@ffmpeg/ffmpeg`     | ^0.12.15 | ffmpeg.wasm API running in a Web Worker                            |
| `@ffmpeg/core`       | ^0.12.10 | Single-thread ffmpeg WASM core, served from the same domain        |
| `@ffmpeg/core-mt`    | ^0.12.10 | Multi-threaded ffmpeg WASM core, used for HEIC encoding (libx265)  |
| `@ffmpeg/util`       | ^0.12.2  | File helpers for ffmpeg.wasm                                       |
| `onnxruntime-web`    | ^1.31.1  | Runs the HT-Demucs model (WebGPU or WASM)                          |
| `fflate`             | ^0.8.4   | Zip packaging                                                      |
| `libheif-js`         | ^1.23.7  | Decodes HEIC/HEIF where the browser cannot (everywhere but Safari) |
| `@jsquash/avif`      | ^2.1.1   | AVIF encoding (libavif + aom), and AVIF decoding on older browsers |
| `@jsquash/webp`      | ^1.5.0   | WebP encoding where the browser has no WebP encoder (Safari)       |
| `gifenc`             | ^1.0.3   | GIF encoding with a 256-colour palette                             |
| `lucide-react`       | ^1.92.0  | Icons                                                              |
| `clsx`               | ^2.1.1   | Class name composition                                             |

### Development

| Package                                           | Version       | Purpose                                                 |
| ------------------------------------------------- | ------------- | ------------------------------------------------------- |
| `vite`                                            | ^8.4.3        | Dev server and bundler                                  |
| `@vitejs/plugin-react`                            | ^6.3.1        | React plugin for Vite                                   |
| `typescript`                                      | ~7.0.2        | Type checking                                           |
| `tailwindcss`, `@tailwindcss/vite`                | ^4.3.5        | Styling (Tailwind v4, no config file needed)            |
| `@biomejs/biome`                                  | ^2.6.11       | Lint and format, replacing ESLint and Prettier          |
| `vitest`                                          | ^5.1.2        | Unit tests                                              |
| `vite-plugin-pwa`                                 | ^2.0.0        | Web app manifest, service worker build and registration |
| `workbox-*`                                       | ^7.4.1        | Precaching, routing and caching in the service worker   |
| `@types/react`, `@types/react-dom`, `@types/node` | ^19.3 / ^26.6 | Type definitions                                        |

The exact list lives in [`package.json`](package.json) and [`pnpm-lock.yaml`](pnpm-lock.yaml).

## Tool details

### Audio Converter

- Accepts many files at once: pick files, drag them onto the drop area, or drop them anywhere on the page. Unsupported files are skipped with a notice.
- Each file has a play button, its duration and a waveform (click the waveform to seek). Waveforms use the browser decoder and fall back to ffmpeg.wasm.
- Convert processes the whole list one file at a time, with per-file progress and a stop button.
- Each file's Download button is enabled only once that file is converted. Download everything as a `.zip`.
- Change settings after converting: files whose output would differ are flagged and reconverted on the next run.
- Settings are remembered for next time (localStorage).

| Output | Options                                    | Default      | ffmpeg                                      |
| ------ | ------------------------------------------ | ------------ | ------------------------------------------- |
| MP3    | 128 / 192 / 256 / 320 kbps CBR             | 192 kbps     | `libmp3lame`, ID3v2.3 tags                  |
| M4A    | AAC 128 / 192 / 256 kbps, or ALAC lossless | AAC 256 kbps | `aac` or `alac`, `ipod` muxer, `+faststart` |
| WAV    | 16-bit, 24-bit, 32-bit float               | 16-bit       | `pcm_s16le`, `pcm_s24le`, `pcm_f32le`       |
| FLAC   | 16-bit, 24-bit                             | 16-bit       | `flac`, compression level 5                 |

Advanced (all formats): sample rate (keep, 44.1 kHz, 48 kHz) and channels (keep, stereo, mono). The first audio stream is kept, text tags are copied, cover art is dropped.

Pure logic lives in `src/tools/audio/convert/formats.ts` and is unit tested.

### Audio Splitter

- Accepts one audio or video file (pick, drag and drop, or drop anywhere on the page). For videos, the audio is extracted automatically: AAC, MP3, FLAC, ALAC and PCM are stream-copied; other codecs (Opus, Vorbis…) are converted to FLAC.
- CapCut-style timeline: each part is a clip with its own waveform, click to select. The selected clip has white handles on both ends to adjust the cut points. Time ruler, draggable playhead, zoom from 1x to 32x, auto-scroll during playback.
- Toolbar: Undo/Redo, **Split** at the playhead (S), **Delete**/Restore the selected clip (Del), **Split evenly** into N equal clips, **Reset** clears all cuts and restores every clip (still undoable).
- **Snap** (magnet button, N, on by default): when dragging or clicking within 10px of a cut point or the start/end of the file, the playhead snaps to it; clip handles snap to the playhead. A yellow line shows an active snap. Hold Alt while dragging to bypass snapping.
- **Selected clip** panel: preview, join with the next clip, delete or restore.
- **Cut a range** panel: enter Start/End (`75`, `1:15.5`, `1m15s`) or take them from the playhead, then press **Apply** to cut at both marks and select the clip between them. The next range continues right after. The **Length** row (15s, 20s, 30s, 40s, 50s, 60s, Custom) sets End = Start + length; the length is kept when Start changes (I/O take Start/End from the playhead) and across repeated Applies, and released when End is edited by hand.
- Deleted clips keep their place on the timeline (hatched) and are not exported.
- The Clips list stays in sync with the timeline. Export clip by clip, Download is enabled once exported, download everything as a zip.
- "Original" export: MP3 and AAC are cut with stream copy (no quality loss, frame accurate at ~25 ms); WAV, FLAC and ALAC are re-encoded with the same codec (lossless, sample accurate). MP3, M4A, WAV or FLAC can be chosen to re-encode.
- Shortcuts: Space play, S split, Del delete clip, ⌘Z/⌘⇧Z undo/redo, ←/→ nudge 0.1 s (Shift 1 s), Esc deselect, N toggle snap, +/− zoom.

Pure logic lives in `src/tools/audio/split/clips.ts` (timeline, undo history) and `src/tools/audio/split/split.ts` (time parsing, ffmpeg commands), both unit tested.

### Vocal Isolator

- Accepts one audio or video file, like the Splitter (shares the `useSplitSource` hook). The source file has play, duration and a seekable waveform.
- Two engines:
  - **AI** (default): HT-Demucs v4 as ONNX (MIT), run by onnxruntime-web in a Web Worker. Uses WebGPU when available (tested on one chunk, dropped if it returns NaN), otherwise multi-threaded WASM. About 4 seconds per 7.8-second chunk on a 4-thread CPU.
  - **Fast**: extracts the center of a stereo mix from per-frequency L/R correlation (STFT). Nothing to download, needs a stereo file.
- The AI model (166 MB) is downloaded once, with the user's consent, showing progress, speed, time remaining, a Cancel button and a "Skip, use Fast" button. The download is verified with SHA-256, stored in Cache Storage and reused offline. The model can be deleted.
- Two model sources, tried in order: `/models/htdemucs_fp16weights.onnx` on the site itself, then the Hugging Face CDN if missing (or if HTML comes back).
- Settings: Quality (Standard: 1 pass, 25% overlap; High: 2 phase-shifted passes, 50% overlap), Music track (Instruments or Mix − vocals), and for Fast, Strength and vocal frequency band. Key detection can be toggled.
- Result: Vocals and Music tracks, each with play, duration, a seekable waveform and Download. The **Export as** panel picks MP3 320 kbps, M4A, WAV or FLAC and downloads both as a zip.
- **Key & vocal range**: the key is estimated from the vocal pitch (YIN) combined with the chroma of the music, matched against Krumhansl-Kessler profiles; shows the key, an alternative key, confidence, and the vocal range (lowest to highest, most sung note) on a piano keyboard.
- Limited to 30 minutes per file, since several full float copies are held in memory.

Pure logic lives in `src/tools/audio/vocal/settings.ts` and `src/lib/dsp/` (FFT, WAV, overlapping chunks, center extraction, key detection), all unit tested.

**Deployment:** `pnpm build` copies `public/models/*.onnx` into `dist/models/` if `pnpm models` was run. Some hosts limit file size (for example 25 MB on Cloudflare Pages); in that case leave the model out and the site will fetch it from the CDN. Model files are not committed (they are in `.gitignore`).

### Audio Editor

- Multitrack editor: arrange clips on several tracks, split, trim, fade and mix them, then export the mixdown.
- Other tools can send their results straight to the editor (Add to editor button).

Pure logic lives in `src/tools/audio/edit/project.ts` and `src/tools/audio/edit/mixdown.ts`, both unit tested.

### Video Converter

- Accepts many files at once, like the Audio Converter. Each file shows a poster frame, its duration, video codec, resolution and audio codec, read with ffmpeg.
- **Fast copy**: when the target container takes the file's codecs as they are (MOV to MP4, MP4 to MKV, WebM to MKV), the streams are copied instead of re-encoded. This takes seconds, even for large files, and loses no quality. Each file is marked "Fast copy", "Audio re-encode" (only the audio changes) or "Re-encode" before converting.
- If a copy fails (odd timestamps or headers), the file is re-encoded automatically.
- Results in MP4, WebM and H.264 MOV can be previewed in the page before downloading.
- Settings are remembered for next time (localStorage).

| Output | Video when re-encoding                           | Audio when re-encoding                  | Copied as is                                                                            |
| ------ | ------------------------------------------------ | --------------------------------------- | --------------------------------------------------------------------------------------- |
| MP4    | H.264 (`libx264`, veryfast, CRF 28 / 23 / 18)    | AAC 192 kbps                            | H.264, HEVC (tagged `hvc1`), AV1; AAC, MP3, AC-3, ALAC                                  |
| MOV    | H.264, or ProRes 422 (`prores`, 10-bit)          | AAC 192 kbps, or PCM 16-bit with ProRes | H.264, HEVC, ProRes, MJPEG; AAC, MP3, ALAC, PCM                                         |
| MKV    | H.264                                            | AAC 192 kbps                            | Nearly everything: H.264, HEVC, AV1, VP8, VP9, MPEG-4, ProRes; Opus, Vorbis, FLAC, AC-3 |
| WebM   | VP8 (`libvpx`, CRF 30 / 12 / 4)                  | Opus 128 kbps                           | VP8, VP9, AV1; Opus, Vorbis                                                             |
| AVI    | MPEG-4 Part 2 tagged XviD (`mpeg4`, q 8 / 4 / 2) | MP3 192 kbps                            | MPEG-4, MJPEG; MP3, AC-3, PCM                                                           |
| WMV    | WMV 8 (`wmv2`, q 8 / 4 / 2)                      | WMA v2 192 kbps                         | WMV 7/8/9, VC-1; WMA                                                                    |

Advanced: mode (Fast copies when possible, Re-encode always re-encodes), resolution (original, 1080p, 720p, 480p: caps the short side, never upscales) and audio (keep or remove). The first video and first audio stream are kept with their text tags; subtitles and extra tracks are dropped.

Speed on an M-series Mac, 30 seconds of 1080p H.264: Fast copy to MP4 under 1 second, re-encode to 720p MP4 about 1 minute, re-encode at 1080p about 1.5 minutes.

Pure logic lives in `src/tools/video/convert/formats.ts` and is unit tested.

### Image Converter

- Accepts many images at once, like the other converters. Each image shows a thumbnail, its real format (read from the file's bytes, not its name), size, and whether it is transparent or animated.
- Convert processes the list one image at a time in a Web Worker, with a stop button, the size change per file (for example `−63%`), a preview, and a zip download.
- Settings are remembered for next time (localStorage). Changing them flags the images whose output would differ.

| Output                    | Encoder                                                       | Quality (Small / Standard / High) | Transparency               |
| ------------------------- | ------------------------------------------------------------- | --------------------------------- | -------------------------- |
| JPEG (`.jpg` or `.jpeg`)  | Browser canvas                                                | 0.70 / 0.85 / 0.94                | Filled with white or black |
| PNG                       | Browser canvas                                                | Lossless                          | Kept                       |
| WebP                      | Browser canvas, `@jsquash/webp` on Safari                     | 0.70 / 0.82 / 0.92                | Kept                       |
| AVIF                      | `@jsquash/avif` (libavif, aom, multi-threaded), speed 6       | 50 / 65 / 80                      | Kept                       |
| HEIC (`.heic` or `.heif`) | `libx265` in `@ffmpeg/core-mt`, packed into HEIF by `heif.ts` | CRF 30 / 24 / 18                  | Filled with white or black |
| GIF                       | `gifenc`, 256 colours chosen per image                        | Palette                           | One transparent colour     |

Decoding: the browser first (`createImageBitmap`, which also turns photos upright from their EXIF orientation), then `libheif-js` for HEIC/HEIF outside Safari and `@jsquash/avif` for AVIF on older browsers. Every codec library is loaded on first use, so converting JPEG to PNG downloads none of them.

HEIC output: ffmpeg.wasm has libx265 but no HEIF muxer, so `heif.ts` writes the container itself (ftyp, then meta with `hvcC`, `ispe`, `colr`, `pixi` and, for odd sizes, `clap`, then mdat). Colour is BT.601 full-range YUV tagged as sRGB, as iPhones write it. libx265 hangs in the single-thread core, so HEIC uses the multi-threaded one, with x265 limited to two pool threads: more threads than Emscripten's pre-started worker pool deadlock the encoder.

Advanced: max size (original, 3840, 2560, 1920 or 1280 px on the longest side, never upscales) and the background colour for transparent areas in JPEG and HEIC. Metadata (EXIF, camera details, GPS location) is not copied. Animated GIF, WebP, APNG, AVIF and HEIF files are converted as their first frame.

Speed in Chrome on an M-series Mac, three images including a 36-megapixel HEIC: to JPEG about 3 seconds, to AVIF about 7 seconds, to HEIC about 17 seconds.

Pure logic lives in `src/tools/image/convert/formats.ts`, `heif.ts` and `gif.ts`, all unit tested. The HEIF test encodes with a native ffmpeg when one is installed and decodes the result with libheif.

### Video Extract

- Pulls the audio track out of a video and extracts its keyframes.
- Browse frames in a grid or lightbox, flag near-duplicates, pick the ones you want and save them all as images in a zip.

Pure logic lives in `src/tools/video/extract/keyframes.ts` and `src/tools/video/extract/dedupe.ts`, both unit tested.

### Video Editor

- Multichannel timeline for video, image, audio, text and effect channels, with snapping, zoom and drag to reorder.
- WebGL2 preview and export share one compositor: transform, 30 filters, 30 transitions, 31 effects, background removal (green screen or AI), masks (shapes, pen, image/video, track matte), 16 blend modes and keyframes.
- Text with 19 style presets and animations, captions from SRT/VTT or AI (Whisper), exported as SRT.
- MP4 export with WebCodecs H.264, muxed by ffmpeg.wasm.

Pure logic lives in `src/tools/video/edit/` (`project.ts`, `scene.ts`, `keyframes.ts`, `mask.ts`, `text.ts`, `captions.ts`, `effects.ts`, `transitions.ts`), all unit tested.

## Architecture

```
React UI  ──►  src/wasm (engine)  ──►  ffmpeg.wasm (in its own Web Worker)
```

- The UI never calls ffmpeg directly, only through `ffmpegEngine` or the `useFFmpeg()` hook.
- `ffmpegThreadedEngine` is a second instance on `@ffmpeg/core-mt`, for encoders that need threads (libx265 for HEIC). It downloads only when a tool uses it. Its `.worker.js` is imported with `?url&no-inline`: inlined as a data URL, the worker could not import the core. Vite's dev server rewrites that worker and breaks it, so test threaded encodes with `pnpm build && pnpm preview`.
- The engine loads the core (about 32 MB) only when a tool needs it. The home page never loads it.
- Jobs run one after another in a queue, report progress and can be cancelled with an `AbortSignal`. Temporary in-memory files are deleted after each job.
- Cancelling terminates the worker and creates a new one, because ffmpeg.wasm's `AbortSignal` only rejects the promise without stopping the encode.
- ffmpeg.wasm's `writeFile` transfers buffer ownership to the worker, so the engine always sends a copy.
- ffmpeg errors are surfaced as `FFmpegError` with the last 20 log lines.
- If ffmpeg.wasm crashes (for example `memory access out of bounds` after many jobs), the engine creates a new worker and retries that job once.
- Large files are mounted (WORKERFS) instead of being copied into WASM memory. `ffmpegEngine.inspect()` reads a file's duration and streams.
- Waveforms: short files are decoded by the browser; files over 20 minutes or 150 MB are downsampled to low-rate mono by ffmpeg to save memory.

### UI

- Purple accent, dark theme by default (light and system also available).
- Slow-moving "aurora" background, frosted glass surfaces (`glass`), gradient text (`text-gradient`), rotating gradient borders (`border-glow`), glowing buttons (`btn-glow`). These utilities live in `src/index.css`.
- Respects the operating system's reduced motion setting.

### Cross-origin isolation

`vite.config.ts` (dev, preview) and `public/_headers` (static hosting) set two headers:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

These enable `SharedArrayBuffer`, needed by the multi-threaded `@ffmpeg/core-mt` (HEIC encoding) and the multi-threaded AVIF encoder. As a consequence, every resource from another domain (fonts, images, scripts) must send CORS or CORP headers or it will be blocked. When changing the headers, update both places.

The service worker adds the same two headers to every response it serves, so the app stays cross-origin isolated offline, and also on a host that cannot set headers once the service worker is installed (not on the very first visit).

### Custom WASM modules

When logic is needed that ffmpeg does not offer (for example silence detection), write it in Rust with `wasm-pack` in a `wasm/` folder at the repo root, build it into a package and wrap it in `src/wasm/`. This is not set up yet, see [TODO.md](TODO.md).

## Installable app (PWA)

`vite-plugin-pwa` builds the manifest and the service worker (`src/sw.ts`, Workbox, `injectManifest` mode). The service worker only runs in production builds: test it with `pnpm build && pnpm preview`.

| Part                              | What it does                                                                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App shell precache                | HTML, every JS chunk under 2 MB, CSS, `woff2` fonts and icons (about 3.5 MB) are cached at install: every tool's page opens offline                                                                  |
| Runtime cache (`webmedia-assets`) | Hashed files under `/assets/` that are not precached (ffmpeg cores, codec `.wasm`, libheif) are cached on first use, cache-first, 90 days, at most 150 files. A tool used once keeps working offline |
| AI models                         | Not handled by the service worker: `modelStore` keeps them in its own cache (`webmedia-models-v1`)                                                                                                   |
| COOP/COEP                         | Added to every response the service worker serves (see [Cross-origin isolation](#cross-origin-isolation))                                                                                            |
| Updates                           | A new version waits; a notice offers Reload, so a running conversion is never cut off. Open apps check for updates every hour                                                                        |
| Install button                    | "Install app" in the header when the browser offers installation (Chrome, Edge, Android). On iOS: Share, then Add to Home Screen                                                                     |
| Storage                           | The installed app asks for persistent storage (`navigator.storage.persist()`), so the browser does not evict cached cores and models                                                                 |
| File handling                     | Desktop Chrome and Edge: "Open with WebMedia" for images, videos and audio files. Files land on `/open` through `launchQueue`                                                                        |
| Share target                      | Android: share images, videos or audio to WebMedia. The service worker receives the POST on `/share-target`, keeps the files in the `webmedia-inbox` cache and opens `/open`                         |
| `/open`                           | Goes straight to the tool when only one fits the files, otherwise lists the tools that take them all (same category first)                                                                           |
| Shortcuts                         | Image Converter, Video Converter, Audio Converter and Video Editor from the app icon's menu                                                                                                          |

`public/_headers` keeps `sw.js` and `manifest.webmanifest` from being cached by the host, so updates are seen at once. The file types the app opens live in `src/lib/mime.ts`, shared by the manifest and the tool matching.

## Project structure

```
src/
  wasm/                   WebAssembly layer, independent of the UI
    capabilities.ts       Detects WASM, SharedArrayBuffer, WebCodecs, core count
    ffmpeg/engine.ts      ffmpeg.wasm singleton: lazy load, queue, progress, FS cleanup
    ffmpeg/useFFmpeg.ts   React hook: status, progress, run()
    separator/            onnxruntime-web worker (Demucs, Fast), model download and cache
    image/                Image worker (decode, resize, encode) and its main-thread client
  tools/
    types.ts              ToolDefinition, ToolCategory
    categories.ts         Audio, Video, Images
    registry.ts           Tool list, search, MIME filtering
    audio/convert/        Audio Converter: formats (pure logic), queue, UI
    audio/split/          Audio Splitter: split (pure logic), source, export, editor, UI
    audio/vocal/          Vocal Isolator: settings (pure logic), processing, model card, key card, UI
    audio/edit/           Audio Editor: project, engine, mixdown, timeline, UI
    video/convert/        Video Converter: formats and stream plan (pure logic), queue, UI
    video/extract/        Video Extract: keyframes, dedupe, frame grid, UI
    image/convert/        Image Converter: formats, HEIF muxer, GIF encoder (pure logic), queue, UI
  sw.ts                   Service worker: precache, runtime cache, COOP/COEP, share target
  pwa/                    Install prompt, update and offline notices, opened and shared files
  pages/
    home/                 Hero, DropZone, CategorySection, ToolCard
    tool/ToolPage.tsx     /tools/:slug route, lazy loads the tool component
    OpenPage.tsx          /open: files opened with or shared to the installed app
    NotFoundPage.tsx
  components/layout/      Header, Footer, Logo, ThemeToggle, Aurora, RootLayout
  components/ui/          Button, Segmented, accent
  components/tool/        FileDropArea, page-wide file drop
  components/media/       Waveform
  hooks/useTheme.ts
  lib/                    format, download, zip, media, probe, waveform, player, pendingFile, mime
  lib/dsp/                FFT, WAV, overlapping chunks, center extraction, key detection
scripts/fetch-models.mjs  Downloads the AI model into public/models
scripts/generate-icons.mjs Renders the PWA icons from the logo
public/_headers           COOP/COEP headers for Netlify and Cloudflare Pages, no-cache for sw.js
```

## Adding a tool

1. Create a component (default export), for example `src/tools/video/extract-audio/ExtractAudioTool.tsx`.
2. Inside the component:
   - Use `useFFmpeg()` to run ffmpeg commands and show progress.
   - Call `takePendingFile()` to receive the file the user dropped on the home page, if any.
3. Add an entry to the `tools` array in `src/tools/registry.ts`:

```ts
{
  slug: 'extract-audio',
  name: 'Extract audio',
  description: 'Save the soundtrack of a video as MP3, WAV or AAC.',
  category: 'video',
  icon: FileAudio,
  accepts: ['video/*'],
  load: () => import('./video/extract-audio/ExtractAudioTool'),
}
```

The tool then appears on the home page, in search and at `/tools/<slug>`. Each tool is split into its own chunk.

## Limitations

- 32-bit WASM can address at most 4 GB of memory, and in practice a tab is only stable at 1 to 2 GB. Very large files can crash the tab.
- The single-thread build is about 2 to 5 times slower than native ffmpeg.
- The ffmpeg.wasm 0.12 core crashes when encoding VP9 ("memory access out of bounds" after the first frame), so the Video Converter encodes WebM as VP8. VP9 files are still copied as they are. The core cannot decode AV1 either: AV1 videos can only be repackaged.
- The Vocal Isolator's AI is fairly slow on CPU (about 2 minutes for a 3-minute song). onnxruntime-web must run with graph optimization disabled to avoid running out of WASM memory.
- The Image Converter decodes each image whole: very large images (over about 100 megapixels) can run out of memory, especially on phones. Use a smaller max size.
- HEIC output needs cross-origin isolation (for `SharedArrayBuffer`) and downloads the multi-threaded ffmpeg core (about 32 MB) the first time.
- Key detection is an estimate: it can confuse a major key with its relative minor (C major and A minor).

## License

The project source code has no public license yet (all rights reserved by the author). Third-party licenses:

| Component                                        | License          |
| ------------------------------------------------ | ---------------- |
| HT-Demucs ONNX model (StemSplitio/htdemucs-onnx) | MIT              |
| onnxruntime-web                                  | MIT              |
| `@ffmpeg/core`, `@ffmpeg/core-mt`                | GPL-2.0-or-later |
| `libheif-js` (libheif, libde265)                 | LGPL-3.0         |
| `@jsquash/avif`, `@jsquash/webp`                 | Apache-2.0       |
| `gifenc`                                         | MIT              |

`@ffmpeg/core` and `@ffmpeg/core-mt` are licensed under GPL-2.0-or-later, and `libheif-js` under LGPL-3.0. Review this before releasing if the product is commercial or closed source.

## Author

**Jason Tuan**

- Website: [tuanquynh.com](https://tuanquynh.com)
- Email: jasontuan.dev@gmail.com
- GitHub: [@jasontuan84](https://github.com/jasontuan84)
