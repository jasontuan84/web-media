<div align="center">

<img src="public/favicon.svg" alt="WebMedia logo" width="72" height="72" />

# WebMedia

**Audio, video and image tools for creators, running 100% in the browser with WebAssembly.**
Your files never leave your device.

[![Version](https://img.shields.io/badge/version-1.15.0-8b5cf6)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%E2%89%A524-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-required-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![ffmpeg.wasm](https://img.shields.io/badge/ffmpeg.wasm-0.12-007808?logo=ffmpeg&logoColor=white)](https://ffmpegwasm.netlify.app)

[**Live demo**](https://web-media.tuanquynh.com/) · [Changelog](CHANGELOG.md) · [Roadmap](TODO.md)

<img src="docs/Screenshot-1.png" alt="WebMedia home page, Images slide: one photo converted to WebP, AVIF and JPEG" width="820" />

<img src="docs/Screenshot-2.png" alt="Audio slide" width="270" /> <img src="docs/Screenshot-3.png" alt="Video slide" width="270" /> <img src="docs/Screenshot-4.png" alt="AI slide" width="270" />

</div>

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Getting started](#getting-started)
- [Dependencies](#dependencies)
- [Tool details](#tool-details)
- [Architecture](#architecture)
- [Installable app (PWA)](#installable-app-pwa)
- [Settings and AI Connect](#settings-and-ai-connect)
- [Gallery](#gallery)
- [Sync with Google Drive](#sync-with-google-drive)
- [Workflows (projects)](#workflows-projects)
- [Saved images](#saved-images)
- [Characters](#characters)
- [Project structure](#project-structure)
- [Adding a tool](#adding-a-tool)
- [Limitations](#limitations)
- [License](#license)
- [Author](#author)

## Overview

|              |                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------- |
| Version      | **1.15.0** ([CHANGELOG](CHANGELOG.md))                                                       |
| Demo         | [web-media.tuanquynh.com](https://web-media.tuanquynh.com/)                                 |
| Author       | Jason Tuan · [tuanquynh.com](https://tuanquynh.com) · jasontuan.dev@gmail.com               |
| Requirements | Node 24+, pnpm, a browser with WebAssembly support (recent Chrome, Edge, Firefox or Safari) |

## Features

- **Private by design**: media tools process everything locally in the browser. Nothing is uploaded to a server.
- **Optional cloud AI**: connect your own fal.ai, OpenRouter or Google Gemini key (or several, with one picked as the default) in Settings to unlock AI image tools (Prompt to Image, Photo Remix, Character Create, Fashion Item Extraction, Clone Pose, Clone Expression, Clone Hair) and Image Workflow, which chains them as nodes on a canvas, plus Characters (in the Gallery menu), where you keep your own characters to reuse in those tools. They are the only tools that send anything out: the prompt and the images you attach, straight to the service the run is on, billed to your account there.
- **Nothing to install**: open the page and start. The home page is one screen of four slides (Images, Audio, Video, AI); every tool is in the Images, Audio and Video menus of the header.
- **Installable and offline**: install it as an app (PWA) from Chrome, Edge or Safari. It opens in its own window, works without a connection, and on desktop Chrome and Edge offers "Open with WebMedia" for media files.
- **WebAssembly power**: ffmpeg.wasm for encoding and decoding, libheif and libavif for images, onnxruntime-web (WebGPU or WASM) for AI.
- **Creator UI**: dark, light or system theme (in Settings), aurora background, frosted glass, respects reduced motion.

| Tool            | Route                   | Category | Description                                                                                                                                   |
| --------------- | ----------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Audio Converter | `/tools/audio-convert`  | Audio    | Convert between MP3, M4A, WAV and FLAC in batches, pick the quality                                                                           |
| Audio Splitter  | `/tools/audio-split`    | Audio    | Cut audio into parts at any point or by time range, works on videos too                                                                       |
| Vocal Isolator  | `/tools/vocal-isolator` | Audio    | Split a song into vocals and music with AI, detect its key and vocal range                                                                    |
| Audio Editor    | `/tools/audio-edit`     | Audio    | Multitrack editor: arrange, split, trim, fade and mix audio, then export                                                                      |
| Video Converter | `/tools/video-convert`  | Video    | Convert between MP4, MOV, MKV, WebM, AVI and WMV in batches, repackage without loss when possible                                             |
| Video Extract   | `/tools/video-extract`  | Video    | Pull the audio and keyframes out of a video, pick frames and save them all                                                                    |
| Video Editor    | `/tools/video-edit`     | Video    | Multichannel editor: transform, filters, Adjust color grading, clip speed, transitions, effects, text, captions, masks, keyframes, MP4 export |
| Image Converter | `/tools/image-convert`  | Images   | Convert between JPEG, PNG, GIF, WebP, AVIF and HEIC/HEIF in batches, resize, pick the quality                                                 |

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

### Prompt to Image

`/tools/prompt-to-image`, in the Images category. Hidden until an AI service (fal.ai, OpenRouter or Google Gemini) is connected in Settings; the URL shows a connect screen until then.

- **Prompt** with example prompts, a character count and Ctrl/⌘+Enter to generate.
- **Reference images**: attach up to 4 images to edit, restyle or combine them ("put the cat from image 2 on the sofa in image 1"). Add them with the Add tile, by dropping them on the prompt card or by pasting into the prompt; a counter with four dots shows how many more fit (`2/4 · 2 more`, then `limit reached`), and extra files are left out with a notice. Each image is decoded in the image worker (HEIC and AVIF too), turned upright, scaled to 2048 px at most and re-encoded as JPEG (PNG when transparent), so EXIF, camera details and GPS location are not sent. With references, the run goes to the model's edit endpoint (`…/edit`) with the images as `image_urls` (data URIs), and each result can be attached again to keep editing. fal documents a limit of 4 for FLUX.2 Turbo and Standard edit; Pro states none, and the tool uses 4 for all.
- **Image size** in two small choices. **Shape**: 9:16 (default), 16:9, 1:1, 3:4 or 4:3, each drawn at its real aspect ratio. **Resolution**: 1K, HD or 2K (default), the same three as the other AI image tools, each with its pixels and price per image for the picked shape. 1K is fal's presets (a longest side of 1024); HD is Full HD for the two video shapes (1080×1920, 1920×1080) and a longest side of 1536 for the others; 2K is a longest side of 2048, the most FLUX.2 takes. Changing the shape keeps the resolution. The Size node of Image Workflow uses the same picker.
- **Model**: a dropdown of fal.ai models, each with its price for the run: Nano Banana 3 (default, recommended), Nano Banana Pro, Nano Banana, FLUX.2 Pro, FLUX.2, FLUX.2 Turbo and Seedream 4.5; 1 to 4 images; advanced PNG or JPEG and a seed. Models that take only an aspect ratio are asked for the nearest one and cropped to the exact size.
- **Nano Banana 3 prices**: fal bills it by tokens, not by image: $1.764 per million input tokens (the prompt and each image sent, about 1,120 tokens an image), $8.823 per million text and thinking tokens, $35.294 per million image tokens (1,120 for a 1K image, 1,680 for 2K, 3,780 for 4K). It is asked to think at its default medium level, which fal bills as text tokens. The price shown is an estimate from those rates with about 1,200 thinking tokens, so about $0.051 at 1K, $0.071 at 2K and $0.145 at 4K, and is not asked of fal's estimator, which prices tokens rather than images. Each response says what it cost; Clone Expression shows it on the image.
- **Camera** (optional, off by default): a few named steps for each choice, because the models take the camera as words and tell "low" from "eye level", not 50 cm from 70 cm: the shot direction dial (front, ¾, profile, ¾ back and back, in steps of 45°), the camera height (Ground, Low, Eye, High or Top, the camera always pointing at the subject), the lens (Wide 24 mm, Natural 50 mm or Tele 85 mm), the subject's place in the frame (Left third, Centre or Right third) and a shot size (Auto, Close-up, Medium, Full body). It starts as a fashion model shot: front, Eye, Tele 85 mm, Centre, Full body. Its words go into the prompt: a short lead first ("Shot as a full-body shot, photographed from a low angle, looking up."), then your prompt, then a CAMERA block with the shot named as photographers name it, the camera's place against a body landmark, what the angle shows and the lens's look. An off-centre place is said once, in the lead, as the result in the picture ("The subject is in the left third of the frame, with open space on the right."). Words in the prompt that pull against the camera ("eye level" with a low camera, "looking at the camera" from behind, "centered" with a subject placed left) are flagged under it. See [docs/image-workflow-camera.md](docs/image-workflow-camera.md). With reference images the model tends to keep their angle.
- **Saved** beside Add picks a reference from [Saved images](#saved-images).
- **Price**: the price of one image and of the whole run, next to the Generate button. Reference images add their megapixels at the model's list input rate ($0.008, $0.012 or $0.015 per megapixel), for every image of the run. Prices come from fal's free estimator (`/v1/models/pricing/estimate` with `expand=account_pricing`), so they match the account's own prices; fal's list prices are shown until they load. A warning appears when the balance may not cover the run.
- **Runs**: one fal queue request per image, all at once, with the queue position, an elapsed timer and a Stop button (which cancels on fal's side). Runs go on while leaving the tool, and they stay for the visit; add the images to keep to the [Gallery](#gallery).
- **Locked while running**: once Generate is pressed, the prompt, references and settings are locked until the run finishes, fails or is stopped. The button reads "Sending…" until fal has the request in its queue, then "Generating…"; a note under it says to press Stop to change something.
- **Each image**: view, download (icon button), or open in the Image Converter (to JPEG, WebP, AVIF, HEIC, or resize). The model rounds sides to a multiple of 16, so the Full HD sizes are cropped back to exactly 1080×1920 or 1920×1080 in the browser.

Pure logic lives in `src/tools/image/ai/prompt/options.ts` (sizes, models, request bodies for both services, crop, file names); the clients are in `src/ai/fal/` and `src/ai/openrouter/`, the saved keys and the default service in `src/ai/connections.ts`, and `src/tools/image/ai/prompt/run.ts` sends one image to whichever service a run is on. All are unit tested, the clients with a mocked `fetch`.

**Three services.** With more than one of fal.ai, OpenRouter and Google Gemini connected, a small switch beside the "Model" label picks the service for this tool (with three, only the picked one is named; the others are their logo); Settings picks the default for all. OpenRouter runs go to its Images API (`POST /api/v1/images`) as one request with no queue: there is no cancel call, so a stopped run may still be billed, and there is no estimator, so prices are OpenRouter's list prices and the exact cost comes back with the result.

**Google Gemini** (`src/ai/gemini/client.ts`). A Google AI Studio key runs the Nano Banana family on Google's own Gemini API: Nano Banana 3 (`gemini-nano-banana-3`), 2.1, Pro (`gemini-3-pro-image`), 2 (`gemini-3.1-flash-image`), 2 Lite and the first Nano Banana (`gemini-2.5-flash-image`, shut down by Google on March 15, 2027). FLUX.2, Seedream and GPT Image are not offered there.

- **The call**: `POST /v1beta/models/{model}:generateContent`, one request with no queue and no cancel call, with `responseModalities: ["IMAGE"]`, an aspect ratio and, for the models that take one, a 1K, 2K or 4K size; reference images go inline. Google's newer Interactions API is not used: it asks for an `Api-Revision` header that its CORS policy does not let a browser send. `generateContent` keeps nothing of a request on Google's side.
- **Billing**: everything is tokens. An output image is a fixed number of them by resolution (Nano Banana 3: 1,120 at 1K, 1,680 at 2K, 3,780 at 4K, at $30 a million, so $0.034, $0.050 and $0.113), thinking is billed as output text, and each reference image is a fixed number of input tokens. The price shown is an estimate from those rates; the cost shown after a run is worked out from the tokens Google counted (`usageMetadata`).
- **No free tier for images**: the key's project needs billing (a prepaid credit, usually from $5). A run on a free key is refused, costs nothing, and the message says where to set billing up. A failed or blocked request is not billed. Reading photos (Gemini Flash) works on a free key within Google's limits; on the free tier Google may use what is sent to improve its products.
- **No balance**: Google reports none through the API, so the header and Settings link to AI Studio's Billing page instead. With a prepaid credit used up, runs fail with 402 until credit is added.
- Every image Google makes carries an invisible SynthID watermark.

**The model block.** Three lines, the same in every AI image tool and in Image Workflow: the label with the service switch and an info button, the list, and one line about the picked model (a "Free now", "% off" or "Recommended" mark, its hint, its price). The list holds only the models the service runs for this user: one fal.ai has retired, one OpenRouter has dropped or the account's privacy settings leave out, one a Gemini API key cannot call, and the models of a maker OpenRouter refused for the region are left out. The info button opens on click, and on hover with a mouse (a bottom sheet on a phone): free runs and offers, the models left out and why, a note on the price, when it was last checked and **Refresh**. A green dot on it marks an offer, an amber one a model left out.

**Keeping it current** (`prompt/catalog.ts`). Supported models, prices and offers come from one catalog shared by all tools: shown at once from `localStorage` (`webmedia:ai-catalog`), read again in the background, in the browser's idle time, once older than an hour, when a tool opens and when the tab is looked at again. One request a service (OpenRouter's public image model list; fal.ai's records of the endpoints the app uses; Google's list of the models the key can call), plus one for the key's own OpenRouter list; requests in flight are shared, nothing polls on a timer, and a read that fails keeps what was known.

**The run block.** What a run makes and what it costs share one row above the button; until the run can start, the button itself says what is missing ("Add a photo of a person to start"). Under it, one line says where the run goes, with what is sent and how it is billed behind "What is sent".

### Photo Remix

`/tools/photo-remix`, shown only once an AI service is connected. It recreates a template photo and swaps in only what you give it:

- **1. Template photo** (required): the photo to recreate. Its composition, camera angle, lens, light, pose, gesture, gaze, facial expression and mood are always kept.
- **2. Swap in** (each optional): **Person** (face, hair, skin tone and body shape), **Outfit** (clothes, shoes, accessories) and **Setting** (background and location). What is not swapped comes from the template. Each slot takes a click, a drop or a paste while focused.
- **A new person** takes their face (features, moles and marks, their own makeup), hair (length, colour, texture, parting and how it is worn: the template's braid, bun or hair tie is not kept) and build from their photo; the template gives the pose, the facial expression (shown on the new face), the camera, light, clothes and background. The swap prompt names the change first ("make the photo of image 1 again with the person of image 2"), with the same IDENTITY wording as Character Create: asked only to "edit image 1", models kept the template's face and hairstyle.
- **From my characters** under Person also sends the character's height and gender: the body takes their proportions, shown as "Body proportions for 165 cm ← Person" and under Extra details, where **Keep the template's body instead** drops it. A height typed in the details wins; another photo in the Person slot drops the character's body. Reuse keeps it.
- **The result**: chips under the slots show where each part comes from (for example "Outfit ← Template", "Face, hair & body ← Person") and update as slots fill.
- **3. Extra details** (optional): free text added to the end of the prompt, for what the images cannot say. With a template and only details, it works as a plain edit.
- **Keeps the original**: in an outfit swap (no new person or setting), a human parsing model (SegFormer, a one-time 29 MB download, run in the browser) finds the clothes in the template and the result, and only those are laid over the template: face, hair, skin, background and light stay the template's own pixels.
- **Settings**: model (the same dropdown as Prompt to Image, Nano Banana 3 by default), 1 to 4 images, and resolution 1K, HD or 2K. The result keeps the template's shape: its longest side becomes 1024, 1536 or 2048, sides are multiples of 16 and at least 512.
- **Steps**: sent together with a photo of a whole place, FLUX.2 composes a new picture and loses the template's person, pose and camera. So a remix runs in up to three steps per image, shown on the result card ("Step 2 of 3: cutting out the person"):
  1. **Swap** (when a person or an outfit is set, or only details): FLUX.2 edit with the template as image 1, then the person and the outfit. The background of the template is kept.
  2. **Cut out** (with a setting): BiRefNet on fal (`fal-ai/birefnet/v2`) removes the background of that result, and the browser lays the person over the setting, which is cropped to fill the frame. The person stays at exactly the same place, size and pose. The setting photo itself is never uploaded.
  3. **Blend** (with a setting): FLUX.2 edit gets only that composite and matches light, colour, shadows, edges and depth of field.
- The prompts are written by the tool (`src/tools/image/ai/remix/recipe.ts`, the steps in `pipeline.ts`, unit tested); the result card shows "Swap person and outfit" and the images by role. Images go up at 1536 px at most, re-encoded without EXIF or GPS.
- **Price**: fal's list price per FLUX.2 step (its result plus the images sent to it, per megapixel); the cut-out costs a fraction of a cent and is left out.
- **Runs**: the same result cards as Prompt to Image (the two tools list only their own runs). Reuse puts the images, details and settings back; a result can become the next template. The form locks while a run is in progress.
- The page asks to use photos of people only with their consent; fal's safety checker applies.

### Character Create

`/tools/character-create`, shown only once an AI service is connected. It makes a person true to their height, age and gender, on a grey studio backdrop or in a setting of your own:

- Every image slot here and in the other AI image tools takes a click, a drop, a paste, or **From saved images** under it (see [Saved images](#saved-images)).
- **1. Character** and **3. Outfit** (each optional): the face and hair to keep, and the clothes to wear. Without an outfit photo the person wears the QT studio set (white T-shirt with a big red "QT", white shorts, white sneakers with a red "QT"; regular fit and knee-length under 18). An outfit photo is copied garment by garment and worn as designed, with its shoes, bag, belt, hat, glasses and jewellery; a logo or print on a garment or shoe stays, and only a mannequin, a hanger and a watermark or text laid over the photo are left out. When the head in the photo has hair (a wig on the mannequin, with its hairpins, ribbons, flowers, crown or veil), that hair is part of the outfit and replaces the person's own, colour, length, style and ornaments; a bald or headless mannequin or a flat lay leaves the person's own hair as it is. An outfit shown barefoot stays barefoot. What the photo does not show (the back, the shoes of a waist-up photo) is continued plainly, with nothing new invented, so a full-body picture is truest from a full-body outfit photo. The outfit is said again at the end of the prompt, and a Refine is told which image it is.
- **2. Hair** (optional): a photo of a hairstyle, or a sheet from [Clone Hair](#clone-hair) (**From saved images** opens on the Hair gallery). The person wears exactly that hairstyle and every accessory in it (clips, ribbons, bows, headbands, flowers), each in the same place, size, colour and number; a photo with none adds none. It has the highest priority: it replaces the hair of the character photo (which then gives the face and skin only), a wig or hairstyle shown with the outfit, and anything the description says about the hair. The HAIR section comes right after the identity and before the description, and is said again at the end. The prompt says that a sheet's three heads are views of one hairstyle (the picture shows one person, drawn from its own angle) and that only the hair is taken from a white mannequin, not its material or backdrop. A Refine is sent the hair photo too, so it brings the hair back to it and not to the character photo.
- **4. Setting** (optional): a photo of a place (a street, a room, a beach) replaces the grey studio. The person is put into it in its light, at the right scale, with a contact shadow; people in the setting photo are left out, and the mannequin guide's grey backdrop is not copied.
- **5. Objects** (optional, up to 6): things to put in the picture, such as a car, a motorbike, a guitar or a pet, each with an @tag (taken from the file name, editable). They are copied as they are, at their real size next to the person. In the description, type `@` to pick a tag, or click a tag chip: "sitting on @vespa" reaches the model as "sitting on the vespa (image 3)", and the pose may follow it. Renaming a tag renames it in the description; an unknown @tag is flagged and sent as written.
- **6. Body**: height, age and gender (175 cm, 24 years and Female to start; switching to Male moves a height still at 175 cm to 192 cm, and back, while a height you typed stays). The same defaults start a Character Create node in Image Workflow. The proportions follow the age, from about 4.5 head lengths at 2 to 7.5 for an average adult, nudged by how tall the person is for their age and gender; an unusual height is flagged. A mannequin photo, stretched band by band to these proportions, shows the body with numbered head lines.
- **7. Pose** and **8. Expression** (each optional): a click opens a grid of the reference sheets (the originals are kept outside the repo; `node scripts/slice-character-sheets.mjs <folder>` cuts them into `public/character-refs`; with `--words` it only rewrites the labels and descriptions in `refs.json`), white mannequins in 15 poses or faces per sheet (a set can span several sheets: Fashion has five, 75 poses), with separate lists for women and men, one tab per set from A to Z (the grid opens on the first, or on the set of the picked cell) and Custom last in its own colour (pose sheets: Standing, Playful, Chair, Seated, Floor; for women also Kungfu, Dance, Chinese dance, Sword dance, Spear dance, Dresses, Flowers, Dreamy portrait (cut at the waist), Singer, Ball sports, Athletics, Viral standing, Viral floor and Fashion (75 fashion-shoot poses: standing, walking, leaning on a wall, a railing or a table edge, on a chair, a box, in a squat, on the floor, stairs and a curb); 3 expression sets). The picked image is sent to the model, which copies the pose or the face from it onto the person, not the mannequin's look; the × clears it and the picture is made as without it (standing upright, a neutral face). Changing the gender clears both. Two tearful expressions the sheets do not have (Tearful smile, Silent tears) are in the expression grid's In words tab. The **Custom** tab takes your own images (a photo, a drawing, a 3D render; files, drop or paste), one list per kind and gender, kept in this browser (records in their own IndexedDB database, `webmedia-character-refs`, images as files in the site's private folder, `character-refs/`), so deleting projects keeps them. Each can be renamed, a custom pose says what it rests on (standing, chair, seat or floor) for the framing and the camera, and the prompt copies only the pose or the expression, not the face, identity, clothes or drawing style of the figure in it. A run keeps its custom images, so its project and export have them, and Reuse puts a deleted one back. The **i** button on a card (shown on hover) and beside the picked pose or expression opens the words sent with the image, to read, copy or pick it from there; a custom image's words can be written or changed there by hand (an empty text removes them), and a picked one sends the new words at once. **8. Description** for anything else, with the objects' @tags.
- **10. Framing**: Close-up (4:5), Half body (3:4) or Full body (9:16, the default). A tight framing shows only the part of a large object that fits.
- **11. Camera**: the same panel as Image Workflow's Camera node. Drag the camera around the person on the direction dial, seen from above; it stops on front, ¾, profile, ¾ back and back (arrow keys step 45°). Under it, two rows of named steps: the camera height (Ground, Low, Eye, High or Top) and the lens (Wide 24 mm, Natural 50 mm or Tele 85 mm). Until one is changed it is the default camera, eye level at the person's own eye height with an 85 mm lens; pick another height or lens and its words replace the default camera line, worked out for the person's body, pose and framing, and a shot that is not at eye level goes without the proportion guide. The subject's place in the frame and the shot size are not here: Framing decides them. **Default camera** goes back. From behind, no expression is asked of a face the picture does not show. A **Turnaround sheet** puts front, profile and back side by side in one 16:9 image, full body, standing, level and straight on: a character reference sheet, to use again as the character photo for other views and scenes.
- **Pose, expression and framing**: a full-body shot shows the whole pose, and a seated or floor pose gets a squarer picture (4:5 on a chair or cube, 1:1 on the floor) and a camera level with the middle of the pose; a half-body shot shows the upper body of the pose, with room above the head for a raised hand; a close-up keeps only the head and shoulders and any hand at the face. The view dial turns the person from the way the mannequin faces, so 0° is the pose image's own angle. A chair or cube stays in the grey studio; in a setting the person sits on a seat that fits the place. The expression faces are seen from the front and are drawn at the picture's view; in half and full body the face is kept sharp so the expression reads. The proportion guide is not sent with a pose (its mannequin stands straight), and a turnaround sheet keeps the standing pose.
- **Following the pose and the face strictly**: named only by its label, a pose was copied in the arms and fell back to straight, closed legs and level hips. So every cell also comes with its pose or face in words (`details` in `scripts/character-ref-sets.mjs`, left and right as seen in the picture): each arm and hand, the hips and their tilt, the weight leg, each leg and foot; for faces the eyebrows, lids, gaze, mouth, teeth, cheeks and creases. The prompt says the image wins where the words differ, and that the person has exactly two arms and hands: a hand whose arm the mannequin hides in front of its body made a third arm once (back view, peace sign). A bag held in the outfit photo goes only in a hand the pose leaves free. The expression comes right after the identity, at the same strength, not softened. Editing the pose image itself (the mannequin turned into the person) was tried and dropped: the pose held, but the edited image outweighed the character photo, the proportions and the outfit, so the face, build and clothes were lost. Picks saved in older projects get the words when run or reused.
- **Reference sheets**: `node scripts/slice-character-sheets.mjs` cuts the sheets into `public/character-refs` (768 px for the model, 240 px for the grid, WebP, about 2 MB in all) and writes the list with each cell's label to `src/tools/image/ai/character/refs.json`. It finds the cells from the white gutters and paints over the cell numbers, so the model never sees text. Run it again after changing a sheet; the labels are in the script. The words of the women's pose sheets from Kungfu to Seated, but Chinese dance, Sword dance, Spear dance, Flowers and Dreamy portrait, use the mannequin's own left and right and start by saying so; the others use left and right as seen in the picture. `--set <gender>/<kind>/<id>` cuts only that sheet into the existing list, for adding one sheet without the others at hand. A sheet that mixes standing, seated and floor poses gives each cell its seat (`seats`), and a sheet with bigger numbers its own boxes to paint over (`numberBox`, `numberBoxWide`, `numberBoxAt`).
- **Images per model**: the photos, objects, pose, expression and guide are sent in that order, numbered as the prompt names them. fal documents how many images each edit endpoint takes: 14 references for Nano Banana 3 and Pro, 10 for Seedream 4.5, 4 for FLUX.2 Turbo and Standard; Nano Banana and FLUX.2 Pro state no limit and are held to 4. A run with more images than its model takes is stopped with a note, instead of fal dropping some silently.
- **The prompt** (`src/tools/image/ai/character/spec.ts`, unit tested) names a build from the height for the age (tall, average or petite), gives the head-to-body ratio, head size, leg length and shoulders, describes the anatomy in words, and spells out the face and hair to copy. Views say which side of the body is nearer the camera, so they are not mirrored.
- **Proportion guide**: for half and full body shots from the front, ¾ or back, the mannequin is drawn at the body's proportions in the browser and sent as an extra image. Side views go without it (it faces the camera), and so do close-ups and turnarounds.
- **Settings**: the model dropdown (Nano Banana 3 by default), 1 to 4 images, resolution 1K, HD or 2K (2K by default, the same price as HD on Nano Banana Pro), PNG or JPEG and a seed. The background is the grey studio unless a setting photo is added.
- **Results**: **Use as the character** makes a result the character photo, to make other views and expressions with the same face. **Refine the body** runs a result again with the body corrected toward the proportions and the face brought back to the character photo (one more run). Reuse puts the form back.

### Fashion Item Extraction

`/tools/fashion-extract`, shown only once an AI service is connected. One photo of a person in, their whole outfit out, worn by a white mannequin or laid out flat:

- **1. Photo** (required): someone in the outfit; a full-body photo shows the shoes too.
- **2. Show the outfit**: **On a mannequin** (the default) or **Flat lay**.
  - **On a mannequin**: pick the Female (the default) or Male mannequin, the same two as Clone Pose, and its **height** (as Clone Pose has): 175 cm for Female and 192 cm for Male to start, each kept on its own (a number field with − and + buttons, the arrow keys, Shift for 5 cm, and a slider from 140 to 210 cm; Reset goes back to the default). A picture framed full body has no scale, so the height is shown as the build: the mannequin image sent to the model is drawn at the proportions of an adult that tall (head lengths, leg length, shoulders, as Character Create's guide, `remix/body.ts`), a live figure with head lines shows it beside the field, and the prompt says the height and asks every garment to be sized for it, with hems falling where they do in the photo. The result's note ends with the height. Two steps, as Clone Pose: a vision model (Gemini Flash through fal's OpenRouter endpoint, a fraction of a cent) reads the outfit item by item (outer layer, top, bottom, under-layers, shoes, bag, jewellery and more), each with its colour, fabric, cut, how it is worn and its details, with sides named as sides of the frame; then the edit model dresses the mannequin (image 1) in that list, copying from the photo (image 2). The mannequin keeps its faceless head, glossy white surface, proportions, standing pose, full-body front framing, grey backdrop and light; the clothes drape with folds and contact shadows and the shoes stand on the floor (bare feet stay when the photo has no shoes). A bag worn on the body is "not held in the hand". Hair, face, skin, things held and the photo's background are left out. The result keeps the mannequin's 5:8 shape and shows the outfit's name read by the vision model. With no usable reading the same prompt leaves the outfit to the image.
  - **Flat lay**: every garment, the shoes as a pair, bag, hat, belt, glasses, watch and jewellery, each once, laid out flat from above like a product photo, on a plain light grey backdrop in soft studio light. No person, mannequin or hanger, and no text: no titles, labels, arrows or colour swatches, only what is printed on the items. Hidden parts of an item are completed in its style; nothing is added that the photo does not show.
- **3. Extra details** (optional): for example "leave out the bag".
- **Settings**: the model dropdown (Nano Banana 3 by default), 1 to 4 images, shape 2:3 (the default), 3:4 or 1:1 for a flat lay, resolution 1K, HD or 2K (2K by default), PNG or JPEG and a seed.
- One edit request per image (plus one reading per run on a mannequin). The prompts are in `src/tools/image/ai/fashion/recipe.ts` (unit tested). Add results to keep to the Outfit gallery.
- **In Image Workflow** the Fashion Extract node has the same choice (Mannequin by default, then Female or Male and the height, with the same field and figure); a node saved before stays a flat lay. Templates: Dress a mannequin in an outfit, and Extract an outfit as a flat lay.

### Clone Pose

`/tools/clone-pose`, shown only once an AI service is connected. Any photo of a person in, the same pose on a glossy white mannequin out, as a pose reference:

- **1. Photo with the pose** (required) and **2. Clone onto**: the female or the male mannequin (the picker shows the two studio photos in `src/tools/image/ai/pose/assets/`), and its **height**, as in Fashion Item Extraction: 175 cm for Female and 192 cm for Male to start, each kept on its own (number field, − and +, slider from 140 to 210 cm, Reset). The mannequin sent as image 2, for the look only, is drawn at the proportions of an adult that tall (`renderGuide`, as Fashion Extract's), and the prompt says the height as head lengths and leg length; the crop and the figure's size in the frame still follow the photo. A run keeps its height for Reuse, and the note on each image ends with it. The Clone Pose node of Image Workflow has the same height.
- **The result**: the mannequin in exactly the pose, camera angle, crop and size in the frame of the photo, on a plain medium grey backdrop, darker than the mannequin so the pose stands out. What the person holds or sits, leans or rests on (a cup, a table, a sofa back) stays as a clean white 3D prop; everything else is removed: hair, clothes, jewellery, scenery, other furniture, text and watermarks. The result keeps the photo's shape.
- **Two steps per run**: a vision model (`openrouter/router/vision` on fal: Gemini 3.8 Flash, then Gemini 2.5 Flash if it fails; billed by tokens, a fraction of a cent) reads the photo into JSON: who to replace, the pose as one concrete sentence, the camera, the crop, the props, the things to remove by name, whether the feet are on a floor, a short name for the pose and what the body rests on (standing, a chair, a seat without a back, the floor). The name and seat show as the note on each image. Parts the photo hides or cuts off are worked out, never left unknown. Those fields fill a fixed prompt ("Recreate the first image exactly, but replace the young woman with the faceless glossy white mannequin from the second image… Match the young woman's pose precisely: …"), modelled on hand-written prompts that worked. One reading serves every image of the run. With no usable reading, the same template goes out with a generic pose line, and the console says why.
- **Why**: a generic prompt let the model reframe the shot like a catalogue picture of the mannequin and invent hidden legs (a crouch with the legs out of frame came out as crossed legs on a seat). Words specific to the photo fixed both.
- **Save to my poses**: a bookmark button on each result keeps it as a custom pose of its gender, named after the reading and with the seat read from the photo, in Character Create's Pose, Custom tab (never in the built-in Standing, Playful, Chair, Seated or Floor sets). The saved mannequin is also read into words (a fraction of a cent), sides as seen in the picture, as the sheets' poses are described, and Character Create sends them with the image. The name and seat can be changed there. Each image is saved once; the button shows when it is already there.
- **3. Extra details** (optional), and the same settings as Photo Remix (model, 1 to 4 images, resolution 1K, HD or 2K, 2K by default). The prompts are in `src/tools/image/ai/pose/recipe.ts` (unit tested), the steps in `pipeline.ts`.

### Clone Expression

`/tools/clone-expression`, shown only once an AI service is connected. Any photo of a face in, the same facial expression on a white mannequin head out, as an expression reference:

- **1. Photo with the face** (required) and **2. Clone onto**: female or male. The expression is sculpted into the faceless glossy mannequin of Clone Pose (`src/tools/image/ai/pose/assets/mannequin-<gender>.webp`, from `docs/mannequin`); the picker shows the Neutral face of each gender's first expression sheet, as a result looks.
- **The result**: always 1K (928×1024, the sheets' 462×514 shape), a glossy white bald mannequin head with sculpted features and no eyeballs, facing the camera, framed head, neck and top of the shoulders on a dark charcoal grey backdrop, like every face of Character Create's expression sheets. Only the expression comes from the photo: not the identity, hair, make-up, head angle, hands or background.
- **3. Intensity**: Softer, As in photo (the default) or Stronger: the same movements, shown a little more subtly or a little more markedly, none added.
- **Three steps per run**. The first two go through `openrouter/router/vision` on fal (Gemini 3.8 Flash, then Gemini 2.5 Flash if it fails; billed by tokens, a fraction of a cent each):
  1. **Find the face**: the face count, the largest face's box and its mouth's box. A photo with no face stops here, before the image is paid for.
  2. **Describe the face and read the mouth**, at the same time. The face, cropped and enlarged to 768 to 1536 px, is described area by area as a sculptor would carve it: forehead, eyebrows, eyes with the cheeks below them, nose, mouth, chin, one short phrase each of visible shapes ("eyes squeezed into closed crescent shapes, the cheeks puffed up beneath them"), "at rest" where nothing moves, nothing for an area the photo hides. The mouth phrase gives its shape only. The mouth, cut out with the cheeks and chin around it and enlarged, is asked four plain facts: do the lips touch all along, is there dark space inside, which rows of teeth show, where do the corners go. Those facts write whether the mouth is open and what shows, over the face reading: in a whole face the mouth is a few percent of the picture, and a beaming smile with the eyes shut was read as a laugh with teeth when the lips were sealed.
  3. **Sculpt**: one request to the image model, the colour face crop as image 1 (the expression reference) and the mannequin as image 2 (the subject and material), in a prompt of six parts: the images' roles; the framing (perfectly frontal, straight-on, face centred and symmetrical, the photo's turn or tilt left out); the expression area by area in one sentence; the material (seamless glossy white, monochrome, no skin texture, hair, make-up or eyeballs); what not to take from the person; and the dark charcoal backdrop with soft studio light and a gentle rim light. A sealed mouth is said positively ("the upper and lower lips sealed together all along in one continuous line"), teeth are named only when they show, and a mouth shape that opens the mouth is dropped when the lips are sealed: image models draw what a prompt names.
- **The note** on each image: the name and emotion read, the mouth ("lips sealed", "lips parted", "mouth open"), the teeth shown, "mouth zoomed" when the close-up was read, and what fal billed for the image when the model says (Nano Banana 3 does). Hover it for the whole note.
- **Why this way**: an earlier version coded the face with FACS action units and edited the sheets' neutral head, then coded the result to score it. The neutral head kept pulling the face back to its closed mouth and open eyes, and the coded lines read as a list to obey rather than a face. A reasoning image model sculpting a faceless head from a natural description and the photo itself came closer.
- **Save to my expressions**: a bookmark button on each result keeps it as a custom expression of its gender, named after the reading, in the same list as Character Create's Expression, Custom tab. The saved mannequin is also read into words (a fraction of a cent), as the expression sheets' faces are described, and Character Create sends them with the image. Each image is saved once; the button shows when it is already there.
- **4. Extra details** (optional), model (Nano Banana 3 by default), 1 to 4 images, PNG or JPEG and a seed. The prompts are in `src/tools/image/ai/expression/recipe.ts` (unit tested), the steps in `pipeline.ts`.

### Clone Hair

`/tools/clone-hair`, shown only once an AI service is connected. Any photo of a person in, their hairstyle on a white mannequin out, as one sheet of three views: front, side and back.

- **1. Photo with the hairstyle** (required) and **2. Clone onto**: the female or the male mannequin of Clone Pose. The hair keeps its own colour and texture; the face, the clothes and the background of the photo are left out.
- **3. More angles of the same hair** (optional): up to two more photos. From one photo the sides it does not show, usually the back, are worked out; a photo from behind or in profile makes those views true to the hair.
- **4. Framing**: how much of the mannequin each view shows. **Auto** (the default) fits it to the hair's length, read from the photo, so short hair is shown close up and long hair down to where it ends: the three views share the sheet's width, so a framing that shows more of the body shows the head smaller.

  | Framing | For hair | Sheet at 2K | Each view |
  | --- | --- | --- | --- |
  | Head | short, tied up, to the shoulders | 16:9, 2016×1136 | 672×1136 |
  | Bust | to the chest or mid back | 3:2, 2016×1344 | 672×1344 |
  | Half body | to the waist or the hips | 4:3, 2016×1520 | 672×1520 |

  The width is 2016, not 2048, so it divides by three (and by the 16 the models want): a view can be cut out exactly. The local service reads no photos, so Auto uses Bust there.
- **5. Hair accessories**: a checkbox, off by default. Off, clips, ribbons, bows, headbands, scrunchies and flowers are left out, and a ponytail, bun or braid keeps its shape with a plain tie in the hair's colour. On, they stay as in the photo. Hats, glasses and headphones are always left out.
- **Two steps per run**. A vision model (Gemini 3.8 Flash, then Gemini 2.5 Flash if it fails; billed by tokens, a fraction of a cent) reads every photo into a few fields: a name, the length, the style in words, what each view shows, the side of the head that says more about the style (the side view shows that one), the accessories, what they hold in place, and what else to leave out. This happens when the run starts, before it is listed, because the sheet's shape comes from the length. Then one request to the image model: the photos first, the mannequin last, in a fixed template.
- **The result**: three equal columns on the mid grey studio backdrop, the heads the same size with the eye line at the same height, no dividing lines and no text. **Download the three views** on each result cuts the sheet into front, side and back, in one zip. **Add to gallery** files it under **Hair**, from where [Character Create](#character-create)'s Hair slot picks it.
- **6. Extra details** (optional), model (Nano Banana 3 by default), 1 to 4 images, 1K, HD or 2K, PNG or JPEG and a seed. The prompts and sizes are in `src/tools/image/ai/hair/recipe.ts` (unit tested), the steps in `pipeline.ts`. Clone Hair is not a node of Image Workflow yet, and the Character Create node there has no hair input.

### Image Workflow

`/tools/image-workflow`, shown only once an AI service is connected, as Workflow in the header: a top menu of its own, first in line before Images, Audio and Video, because workflows are meant to chain every kind of tool. The AI image tools as nodes on a canvas, so one tool's result can feed the next:

- **Nodes**: Image (upload, or pick from [Saved images](#saved-images) or [your characters](#personalization-characters)) and Text feed the tool nodes Prompt to Image, Photo Remix, Fashion Extract, Clone Pose, Clone Expression and Character Create, which write the prompt for free. Size and Camera set the picture. **Pose** and **Expression** give Character Create its pose and face: a pick from the reference sheets or your own, words, or an image wired in such as the picked result of a Clone Pose (its name and what it rests on come along); they follow the gender of the Character Create they feed. **Generate** renders a recipe with its own model, images per run, format and seed: the only node that costs money. **Output** keeps every run, newest first, marked when made with older settings, until you delete it; click an image for the viewer, tick one to send it on. Preview shows a prompt, Note is for yourself, Group frames nodes.
- **Run** on a Generate card or in its settings renders that Generate only. A node that stops the run (an Image node without an image, a missing input) is marked in red, selected and brought into view, and the Generate says where it stopped.
- **The camera** is sent only to Prompt to Image and Character Create; Photo Remix, Clone Pose, Clone Expression and Fashion Extract keep their photo's camera or shoot in a fixed way, and a wired Camera says it is not used.
- **Canvas**: wires are type-checked (no loops); drag with the middle mouse button or scroll to pan, Ctrl/⌘ with the wheel to zoom, drag a box to select (Shift adds). Copy, cut and paste (⌘/Ctrl+C, X, V; pastes under the mouse, also into another workflow), duplicate (⌘/Ctrl+D), group (⌘/Ctrl+G), undo and redo.
- **Node library** adds nodes; **Templates**, a dialog of its own, holds ready workflows for every AI image tool and chains between them (an outfit extracted then remixed, a cloned pose and expression on a new character), plus your own saved from selected nodes.
- **Workflows** are projects (see [Workflows](#workflows-projects)): the bar above the canvas names the open one and lists the others (search, runs, last change), with New, Save, Save as copy, Rename, Import, Export and Delete. Changes are saved by themselves once a workflow is saved; a first run saves it as Untitled workflow.

Code: `src/tools/image/ai/workflow/` (graph, nodes, run, templates, canvas, inspector), `src/tools/image/ai/camera/` (the camera shared with the tools), `src/tools/image/ai/assets/` (saved images).

### Video Extract

- Pulls the audio track out of a video and extracts its keyframes.
- Browse frames in a grid or lightbox, flag near-duplicates, pick the ones you want and save them all as images in a zip.

Pure logic lives in `src/tools/video/extract/keyframes.ts` and `src/tools/video/extract/dedupe.ts`, both unit tested.

### Video Editor

- Multichannel timeline for video, image, audio, text and effect channels, with snapping, zoom and drag to reorder.
- WebGL2 preview and export share one compositor: transform, 30 filters, 30 transitions, 31 effects, background removal (green screen or AI), masks (shapes, pen, image/video, track matte), 16 blend modes and keyframes.
- Speed tab: play a video or audio clip from 0.25x to 4x; the clip gets shorter or longer and keeps the voice pitch (time-stretched in a worker) unless you turn that off.
- Adjust tab for color grading, in the same shader as the export: Basic (light, white balance with an eyedropper, vibrance, clarity, dehaze, sharpen, vignette, grain), Curves (RGB, R, G, B), HSL for 8 color bands, shadow, midtone and highlight color wheels, and 3D `.cube` LUTs. Histogram, waveform and vectorscope, Auto, a Before / After split on the Preview, copy and paste, saved looks, and adjustment layers that grade every channel below them. Basic values take keyframes.
- Text with 19 style presets and animations, captions from SRT/VTT or AI (Whisper), exported as SRT.
- MP4 export with WebCodecs H.264, muxed by ffmpeg.wasm.

Pure logic lives in `src/tools/video/edit/` (`project.ts`, `scene.ts`, `keyframes.ts`, `mask.ts`, `color.ts`, `lut.ts`, `scopes.ts`, `text.ts`, `captions.ts`, `effects.ts`, `transitions.ts`), all unit tested.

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

## Settings and AI Connect

The gear in the header opens `/settings`. It shows one section at a time, picked in a side list (a row of tabs on a phone) where each section says where it stands, such as "2 of 4 connected". The sections are `#ai`, `#sync`, `#storage` and `#appearance`; with no hash, AI Connect opens:

- **Appearance**: Light, Dark or System theme, with previews. The choice is shared app-wide (`useTheme` is one store) and System follows the device live.
- **AI Connect** (`/settings#ai`): three services, fal.ai, OpenRouter and Google Gemini, each a row that opens on its form or its details, one at a time. Paste a key, then **Save and test**; OpenRouter can also be connected by signing in at openrouter.ai (OAuth PKCE), with nothing to copy. A key is saved only once the service accepts it; the test is free (`GET https://api.fal.ai/v1/models?limit=1`, `GET https://openrouter.ai/api/v1/key`, `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1`). Once connected, a row shows the balance, and opened, the masked key with Test connection, Replace key and Remove key. With more than one connected, the row of the service image generation runs on is marked **Default** and **Make default** on another row picks it; each tool can still be switched on its own. The notes on cost, limits and privacy fold away until asked for.

**Where the keys go.** They are kept in `localStorage` (`webmedia:fal`, `webmedia:openrouter`, `webmedia:gemini`) in this browser only and are never synced. WebMedia has no server: a key is sent only to its own service, from the browser, over HTTPS, when testing, pricing, reading the balance or generating. Anyone with access to the browser profile can read `localStorage`, so the page also advises removing the keys on shared computers.

**Balance.** The header shows one pill with the logo and credit of every connected service, the default one ringed (only the default on a phone), refreshed after each run and when the tab regains focus (fal.ai: `GET /v1/account/billing?expand=credits`, which needs a key with the `billing:usage:read` permission; OpenRouter: `GET /api/v1/credits`, else the key's remaining limit; Google Gemini reports none). Providers, with their logos and links, live in `src/ai/providers.tsx`. Prices work with any key.

**Unlocking.** Tools with `requires: 'fal'` in the registry are hidden from the header's menus until one of the services passes the test. The home page's AI slide leads to Settings until then. Settings lists what connecting unlocks, as a row of chips. All three send CORS headers, so these calls work under the page's COEP policy.

## Gallery

The images you keep (`src/gallery/`, page `src/pages/gallery/GalleryPage.tsx`). Shown, like the AI tools, once an AI service is connected: **Gallery** in the top menu opens one of six galleries, **Location**, **Pose**, **Expression**, **Hair**, **Outfit** and **Photos** (`/gallery/<kind>`).

- **Categories**, two levels deep, of their own in each gallery: a category of Pose is never seen in Outfit. Make, rename, move (under another top category, or to the top) and delete them; deleting one asks whether to delete its images too or keep them (they move up a level). Names are unique among siblings. The rules are pure and unit tested (`model.ts`).
- **Images**: upload (button, or drop files on the grid) into the category shown, view, select many, download, move (to another category or gallery) and delete. All images, or only those in no category, can be listed too.
- **Add to gallery** on every result of the AI image tools (the folder button on each image, and in the viewer, also for the outputs of Image Workflow): a dialog shows the image on the left and picks the gallery and the category on the right, with a new category typed above the tree. Adding closes the dialog and says so in a toast at the bottom right, for five seconds. The tool decides the gallery picked first (`galleryForTool`): Clone Pose goes to Pose, Clone Expression to Expression, Fashion Item Extraction to Outfit, the others to Photos. The last category used in each gallery is remembered for the visit.
- **How it is saved**: IndexedDB database `webmedia-gallery` (`categories`, `items` indexed by gallery), each image a file in the site's private folder under `gallery/`, named after its SHA-256 like the projects' files; files no item points to are swept.

**Results of the AI tools are not saved.** Since 1.6 only Image Workflow keeps projects. The other AI image tools keep their runs for the visit (they survive moving to another page, not a reload): add the images to keep to the Gallery, or download them. Leaving or reloading a tool with work in it (a typed form, a picked file, results, an unsaved workflow canvas) asks first (`LeaveGuard`, `useLeaveWarning`). Projects of the other tools saved by earlier versions are deleted the first time the app opens.

## Sync with Google Drive

Optional, for one person on several devices (`src/sync/`, Settings › Sync). Without signing in, everything stays on the device as before.

- **What syncs**: the Gallery (categories and images), saved workflows with their runs, Characters, custom poses and expressions, workflow templates and the Video Editor's saved looks, text styles and colours (`scopes.ts`, an explicit list). **Never synced**: the fal.ai, OpenRouter and Gemini keys (typed on each device; a test guards it), sync's own sign-in, caches and each device's options and layout.
- **Where**: the app's hidden folder in your Google Drive (scope `drive.appdata`; nothing else of the Drive is read). Each scope is one manifest file, `m-<scope>.json`; each image is one file, `f-<sha256>.<ext>`, sent once.
- **How**: the data in the browser stays the working copy (offline too); Drive is where devices meet. A pass compares, for every record, the version of the last pass on this device, the one here and the one in Drive (`merge.ts`, unit tested), with revision numbers, not clocks. Deletes travel as tombstones. A record changed on two devices since they last synced keeps Drive's version and a copy of this device's, marked "(conflict)"; saved lists (templates, looks) are merged by id. Files go before the manifest that names them, both ways, so a pass cut off anywhere is safe. Passes run on sign-in, when the tab comes back, every minute while shown and a few seconds after something is saved; one at a time across tabs. **Auto sync** can be turned off per device (Settings › Sync): then only Sync now (or the header's cloud, which counts what waits) runs a pass. Stores read their data again when sync or another tab changes it (`src/lib/changes.ts`).
- **Where things stand**: Gallery images and categories, workflows and Characters carry a small mark: synced (in Drive as here), waiting (changed since the last pass) or only on this device. The mark compares each record's fingerprint with the one of the last pass, so it is exact. Settings › Sync shows, for each kind of data, how many records are in each state and what the last pass moved, and while a pass runs, which kind of data and which step (images counted).
- **Sign-in** is OAuth in the browser (implicit grant, no server, no secret): a popup to Google that comes back to `/oauth-callback.html`, which hands the token over on a BroadcastChannel (the app's cross-origin isolation cuts a popup at another origin off from its page). The token lasts an hour and survives reloads in that time; then the header's cloud asks to Reconnect (one click).

**Setting it up** (once):

1. In Google Cloud, create a project, enable the **Google Drive API**, and configure the OAuth consent screen as **External**, left in **Testing**. Add your Google accounts as **Test users**: Google lets only them sign in. Add the scope `.../auth/drive.appdata`.
2. Create an **OAuth client ID** of type **Web application**. Authorized JavaScript origins: `http://localhost:5173` and the site's origin. Authorized redirect URIs: `http://localhost:5173/oauth-callback.html` and `https://<site>/oauth-callback.html`.
3. Put the client id in `.env.local` (see `.env.example`), and the same accounts in `VITE_SYNC_ALLOWED_EMAILS` for a clear message to others. Rebuild.

Google shows "Google hasn't verified this app" at sign-in while the app is in Testing; continue past it.

## Workflows (projects)

Image Workflow saves each workflow as a **project**, in this browser (`src/ai/projects/`):

- **The workflow menu** above the canvas: New, Save, Save as copy, Rename, **Import**, Export and Delete. The open workflow is in the address, `/tools/image-workflow?project=<id>`. Once saved, every change of the canvas is saved by itself (`useProjectForm.ts`), with its runs.
- **Export / Import**: one `<name>.webmedia.zip` per workflow, holding `project.json` (canvas, prompts, settings, seeds, with each image as a pointer) and the images under `files/`. Importing adds a new workflow with new ids.
- **Storage** in Settings (`/settings#storage`): space used against the browser's quota, what the Gallery and the workflows hold, whether the data is protected from being cleared when the disk runs low (Ask to keep calls `navigator.storage.persist()`, also asked when the first workflow is saved or the first image added to the Gallery), and Delete all workflows.

**How it is saved.** Data and files are kept apart. IndexedDB database `webmedia-projects` holds only data, in four stores: `projects` (name, tool, counts, dates), `generations` (one record per run, indexed by project), `thumbs` (covers of the old Projects page, emptied as projects change) and `drafts` (the form as it was left in each project, keyed by project; `useProjectForm.ts`). Every file the user makes (results, the images sent with a run, the 480 px WebP cover, images of a form) is a file in the site's private folder, the Origin Private File System, under `projects/<project id>/`; the record keeps a pointer to it (`{ $file, type, size }`). A file is named after the SHA-256 of its bytes, so the same image saved by many runs or by every save of a form is written once per project. Deleting a project deletes its folder (a folder that cannot go then, busy in another tab, is removed on a later visit once no project owns it); files no record points to any more (removed runs, old covers) are deleted when the project's counts are refreshed, once they are 10 minutes old. Records saved by older versions, with their Blobs inside, are moved to files once, when the database is first opened (one tab at a time). Where the browser has no private folder (an insecure origin, some private windows), Blobs stay in the records as before. The folder shares the site's quota with IndexedDB and is not visible in the file manager; Safari before 26 writes it from a worker (`src/lib/files/write.worker.ts`). Export and import carry the form too; an imported file carries its images in the zip, and one holding pointers into the private folder is refused. A run is saved when it starts (with its references) and when it ends; one cut off by a reload reads back as interrupted. Object URLs, the runner and the images' data URLs are not saved; data URLs are made again when a run is reused. Only the open project of each tool is held in memory, plus runs still going on. Code: `src/lib/files/` (files in the private folder, pointers), `src/ai/projects/` (database, store, zip archive) and `src/tools/image/ai/prompt/generations.ts` and `saved.ts`.

## Saved images

A picker of every image this browser keeps, to use one again as an input without downloading it first (`src/tools/image/ai/assets/`): the images of each **gallery**, filtered by top category and searched by name, and **My poses** and **My expressions** of Character Create. Picking one prepares it like a file chosen from the computer.

## Characters

**Characters** (`/tools/characters`) sits in the header's **Gallery** menu, shown only once an AI service is connected in Settings, like the AI tools. Characters are people you describe once and pick again in the AI image tools, so every picture keeps the same person without filling the same inputs each time.

- **A character** is one photo (prepared like any reference: upright, scaled to 1536 px at most, without metadata), a name, gender, age, height in cm and free notes (what the photo does not show: marks, style, what they always wear). The photo can be chosen, dropped, pasted or picked from [Saved images](#saved-images). One photo keeps the tools' logic as it is: it is sent exactly as a photo chosen in the tool would be.
- **The library** is a gallery of portrait cards, newest first (searchable past six), with an editor for each: the photo on the left, the details on the right, the usual height range for the age as a hint, and a warning before leaving unsaved changes.
- **Picking one** (**From my characters** beside **From saved images**, or **Character** in Prompt to Image):
  - Character Create, under the Character photo: sets the photo, gender, age and height, and adds the notes to the description once (a pose or expression of the other gender's sheets is dropped, as when the gender is changed by hand).
  - Photo Remix, under the Person slot: sets the photo of the person to swap in, and their height and gender for the body's proportions.
  - Prompt to Image, **Character** beside Add and Saved: adds the photo as a reference image; the prompt is left as you wrote it.
  - Image Workflow: an Image node takes the photo; a Character Create node has **Fill from a character** for the gender, age, height and notes.
- **Storage**: IndexedDB database `webmedia-characters` (one record per character) with the photos as files in the site's private folder under `characters/`, as the poses and expressions are. Characters outlive projects; a project keeps its own copy of the photo it was run with. Changes in another tab show up at once (BroadcastChannel). Files of deleted characters are swept on a later visit.

Code: `src/tools/personal/characters/` (records and storage, editor, library, picker).

## Image viewer

Results, the images attached to a prompt and the images of a remix (the template too) open in an in-page viewer instead of a new tab (`src/components/ui/Lightbox.tsx`, mounted once in the root layout and opened with `openLightbox(items, index)`):

- **Zoom** with the mouse wheel or a trackpad pinch (towards the pointer), a double-click (2.5×, again to fit), the +/− buttons or keys, and two fingers on touch screens; up to 800%. **0** or the fit button goes back.
- **Drag** to move a zoomed image; it cannot be dragged off screen.
- **Browse** the other images of the same run or form with the arrows, ← and →, or the thumbnails; a counter and caption say which one it is ("2 / 4 · Person · 1536×1152").
- **Download** from the toolbar; **Esc** or × closes it.

In Photo Remix, clicking a filled slot opens the viewer; Replace and Remove sit next to it.

## Leaving a tool

Tool pages remember nothing: files, settings and results live in the page. Once you have done something in a tool (typed, picked, dropped or pasted a file, changed a setting, or arrived with files from another page), leaving asks first:

- **Links inside the app** (header, logo, breadcrumb, Back): a dialog, "Leave Image Converter?", with **Stay on this page** focused (Enter and Escape stay) and **Leave**.
- **Reload or closing the tab**: the browser's own warning. Browsers do not let a page word it.
- Before any action, and when a tool hands its result on (Open in Image Converter, Add to editor), the page changes without asking.

This is `src/components/tool/LeaveGuard.tsx`, wrapped around every tool by the tool page, so new tools are covered without changes.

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
    categories.ts         Images, Audio, Video in the header's menus; Characters' category is reached from the Gallery menu
    registry.ts           Tool list, search, MIME filtering
    audio/convert/        Audio Converter: formats (pure logic), queue, UI
    audio/split/          Audio Splitter: split (pure logic), source, export, editor, UI
    audio/vocal/          Vocal Isolator: settings (pure logic), processing, model card, key card, UI
    audio/edit/           Audio Editor: project, engine, mixdown, timeline, UI
    video/convert/        Video Converter: formats and stream plan (pure logic), queue, UI
    video/extract/        Video Extract: keyframes, dedupe, frame grid, UI
    image/convert/        Image Converter: formats, HEIF muxer, GIF encoder (pure logic), queue, UI
    image/ai/prompt/      Prompt to Image: sizes, models, prices, runs, size picker, UI
    image/ai/remix/       Photo Remix: prompt recipe, output size, image slots, UI
    image/ai/character/   Character Create: spec and prompt, proportion guide, pose and expression sheets, UI
    image/ai/fashion/     Fashion Item Extraction: mannequin and flat-lay prompts, sizes, prices, UI
    image/ai/pose/        Clone Pose: pose reading and prompt template, mannequin images, UI
    image/ai/expression/  Clone Expression: face reading and prompt template, save to my expressions, UI
    image/ai/hair/        Clone Hair: hair reading and prompt template, framings and sheet sizes, UI
    image/ai/workflow/    Image Workflow: graph, nodes, run engine, templates, canvas, inspector, workflow bar
    image/ai/camera/      Camera settings, shot words, contradiction check and panel, shared by the workflow and tools
    image/ai/assets/      Saved images: results, photos used, poses and expressions, and their picker
    personal/characters/  Characters: the user's people (photo, body, notes), library, editor and picker
  ai/                     Connections (keys, default service, a tool's pick), balances, providers, shared errors
  ai/fal/                 fal.ai client (test, queue, media, balance, price estimate)
  ai/openrouter/          OpenRouter client (key test, sign-in, images, vision, balance)
  ai/gemini/              Gemini API client (key test, model list, images, vision, cost from tokens)
  ai/projects/            Saved projects of the AI tools: IndexedDB, store, zip export and import
  sw.ts                   Service worker: precache, runtime cache, COOP/COEP, share target
  pwa/                    Install prompt, update and offline notices, opened and shared files
  pages/
    home/                 HeroSlider, its slides and their drawn pictures (visuals/); ToolCard for /open
    tool/ToolPage.tsx     /tools/:slug route, lazy loads the tool component
    OpenPage.tsx          /open: files opened with or shared to the installed app
    settings/             /settings: Appearance, AI Connect and Storage
    projects/             /projects: saved projects of the AI tools, import
    NotFoundPage.tsx
  components/layout/      Header, Footer, Logo, FalBalance, Aurora, RootLayout
  components/ui/          Button, Segmented, accent
  components/tool/        FileDropArea, page-wide file drop, AiGate, ProjectBar
  components/media/       Waveform
  hooks/useTheme.ts
  lib/                    format, download, zip, media, probe, waveform, player, pendingFile, mime
  lib/dsp/                FFT, WAV, overlapping chunks, center extraction, key detection
  lib/files/              Files the user makes, kept in the site's private folder (OPFS), with pointers in IndexedDB
scripts/fetch-models.mjs  Downloads the AI model into public/models
scripts/generate-icons.mjs Renders the PWA icons from the logo
public/_headers           COOP/COEP headers for Netlify and Cloudflare Pages, no-cache for sw.js
```

## Adding a tool

1. Create a component (default export), for example `src/tools/video/extract-audio/ExtractAudioTool.tsx`.
2. Inside the component:
   - Use `useFFmpeg()` to run ffmpeg commands and show progress.
   - Call `takePendingFile()` to receive the file opened with or shared to the installed app, if any.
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

The tool then appears in its category's menu in the header and at `/tools/<slug>`. Each tool is split into its own chunk.

## Limitations

- 32-bit WASM can address at most 4 GB of memory, and in practice a tab is only stable at 1 to 2 GB. Very large files can crash the tab.
- The single-thread build is about 2 to 5 times slower than native ffmpeg.
- The ffmpeg.wasm 0.12 core crashes when encoding VP9 ("memory access out of bounds" after the first frame), so the Video Converter encodes WebM as VP8. VP9 files are still copied as they are. The core cannot decode AV1 either: AV1 videos can only be repackaged.
- The Vocal Isolator's AI is fairly slow on CPU (about 2 minutes for a 3-minute song). onnxruntime-web must run with graph optimization disabled to avoid running out of WASM memory.
- The Image Converter decodes each image whole: very large images (over about 100 megapixels) can run out of memory, especially on phones. Use a smaller max size.
- HEIC output needs cross-origin isolation (for `SharedArrayBuffer`) and downloads the multi-threaded ffmpeg core (about 32 MB) the first time.
- Prompt to Image needs a connection and a fal.ai account with credit. Reference images are sent with every request of a run (about 1 MB for four photos), rather than uploaded once. Prices shown are fal's estimates, not a price lock. Saved projects live in this browser only: clearing the site's data deletes them, and Safari clears them after 7 days without a visit unless the app is installed. Export the ones to keep.
- Video Editor LUTs are kept for the session only: after a reload, load the `.cube` file again.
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
