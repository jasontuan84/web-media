# TODO

Mark items `[x]` when done and record them in [CHANGELOG.md](CHANGELOG.md).

## Pending decisions

- [ ] Finalize the remaining tool list for Audio and Video
- [ ] UI language: English, Vietnamese or bilingual (i18n)
- [ ] Official domain and product name (currently "WebMedia" as a placeholder)
- [ ] Review the GPL license of `@ffmpeg/core` against the product model

## Tools

### Audio

- [x] Audio Converter: MP3, M4A, WAV, FLAC
- [x] Audio Splitter: cut at points, by range, accepts video
- [x] Vocal Isolator: AI (Demucs) and Fast, key and vocal range detection
- [ ] Vocal Isolator: add Drums/Bass/Other stems, pitch shift the Music track
- [ ] Vocal Isolator: benchmark WebGPU on real devices, consider a smaller model for mobile
- [ ] Audio Splitter: name each clip, short fade in/out when re-encoding, drag and drop to reorder

### Video

- [x] Video Extract: audio (original or MP3/WAV/FLAC) and frames (keyframes, scene changes, every N seconds), near-duplicate filter, save as JPG/PNG/WebP or zip
- [ ] Video Extract: warn when the estimated WAV output exceeds 1 GB
- [ ] Video Extract: dedicated error when the browser can play a codec that ffmpeg.wasm cannot decode (some AV1, ProRes)
- [ ] Video Extract: benchmark Scene mode on long 1080p and 4K videos, consider downscaling before scene detection
- [x] Video Converter: MP4, MOV, MKV, WebM, AVI, WMV, fast copy when the codecs fit, quality, resolution, ProRes for MOV
- [ ] Video Converter: encode WebM as VP9 once an ffmpeg.wasm core no longer crashes on it, and offer H.265 for MP4 and MKV
- [ ] Video Converter: keep subtitle tracks when converting to MKV, trim before converting
- [x] Video Editor: 31 effects as effect channels (adjustment layers) and per-clip effects (up to 3 per clip)
- [ ] Video Editor effects: confirm a full export with effects in a desktop browser (the headless H.264 encoder stalls in automated tests)
- [ ] Video Editor effects: keyframes for effect settings, and user presets
- [x] Video Editor text: 19 style presets, inline editing, Text and Animate tabs, saved styles
- [x] Video Editor captions: SRT/VTT import, SRT export, AI auto captions (Whisper Base and Small)
- [ ] Video Editor captions: benchmark Whisper Small on real devices, word-level timing for Word by word captions
- [x] Video Editor masks: shape masks edited on the preview, image/video masks, track matte from the channel above
- [x] Video Editor blend modes: 16 modes with hover preview and apply to channel
- [x] Video Editor keyframes: transform and shape mask values, easing, timeline diamonds, motion path
- [x] Video Editor masks: pen tool for free-form masks, keyframes for the mask and its outline
- [ ] Video Editor keyframes: confirm mask keyframes, pen point editing and an export with keyframes in a desktop browser
- [ ] Video Editor keyframes: copy and paste keyframes, keyframes for filters and effects, speed curves
- [ ] Video Editor masks: confirm image/video masks and an export with masks and blends in a desktop browser
- [ ] (remaining video tools: waiting for the list)

### Images

- [x] Image Converter: JPEG (.jpg/.jpeg), PNG, GIF, WebP, AVIF, HEIC (.heic/.heif), quality, max size, background for transparency
- [ ] Image Converter: confirm in Safari (native HEIC decode, WebP through `@jsquash/webp`) and Firefox, and on phones with large photos
- [ ] Image Converter: keep animation (GIF, WebP, APNG), lossless WebP and AVIF, optional EXIF copy (without GPS)
- [ ] Image Converter: try WebCodecs HEVC (hardware) before libx265 where the browser has an encoder
- [ ] (more image tools: resize, compress, crop, remove background)
- [x] Settings (theme, AI Connect) and Prompt to Image on fal.ai with prices and balance
- [ ] Prompt to Image: run once with a real fal key (only mocked API calls and real CDN images were tested): check FLUX.2 Pro sizes, the 1080 rounding, and the estimator's prices against the bill
- [x] Prompt to Image: reference images (up to 4) through the FLUX.2 edit endpoints
- [ ] Prompt to Image: upload references once to fal storage instead of sending them with every request; reorder references by drag
- [ ] Prompt to Image: check FLUX.2 Pro edit's real reference limit with a key (fal states none)
- [ ] Prompt to Image: keep results across reloads (IndexedDB)
- [x] Photo Remix: template plus person, outfit and setting swaps on FLUX.2 edit
- [ ] Photo Remix: try the three-step setting swap with a real key (cut-out quality on hair, blend keeping the pose); tune the prompt for likeness, and compare FLUX.2 Pro with other fal edit models if faces drift
- [ ] AI tools: remove background, upscale (fal)

## Shared tool infrastructure

- [x] File input component on tool pages (drag and drop, file picker, file handed over from the home page)
- [x] Progress bar, cancel button, readable error messages
- [x] Download results: single file, multiple files (zip)
- [x] Audio player with waveform for input files
- [x] Preview results before downloading (Vocal Isolator)
- [x] Video preview and image grid for video tools (Video Extract)
- [ ] File size limits and warnings based on device memory
- [ ] Read file metadata with ffprobe (codec, bitrate, sample rate)
- [x] Show loading status of the ffmpeg core on first use (about 32 MB)
- [ ] Sticky Convert bar at the bottom of the screen on mobile

## WebAssembly

- [ ] Switch to `@ffmpeg/core-mt` when the browser has cross-origin isolation, keeping the single-thread build as a fallback (already used for HEIC encoding through `ffmpegThreadedEngine`)
- [ ] Build a slimmed-down ffmpeg with only the codecs in use, to reduce download size
- [ ] Try WebCodecs for fast decode tasks (for example keyframe extraction)
- [ ] Install Rust and `wasm-pack`, set up the `wasm/` folder for custom modules

## Quality

- [x] Vitest for the pure logic of Audio Converter, zip and waveform
- [x] Vitest for `registry` (file matching, MIME from extensions)
- [ ] Vitest for `format`, `capabilities`
- [ ] Playwright for the main flows (drop a file, run a tool, download the result)
- [ ] CI: Biome, typecheck, build and test on every PR (Azure DevOps Pipelines)
- [ ] Accessibility (axe) and Lighthouse audits

## Release

- [ ] Choose a static host that supports COOP/COEP headers
- [x] PWA: manifest, icons, service worker with offline app shell and cached cores, install button, update notice, file handling, share target
- [ ] PWA: confirm installation, "Open with" and sharing on real devices (Windows, macOS, Android, iOS), which headless tests cannot reach
- [ ] PWA: screenshots in the manifest for the richer install dialog on Android and desktop
- [ ] SEO: per-tool title, description and Open Graph tags
- [ ] Privacy page
