# Analysis: Video Extract (pull audio and keyframe images from a video)

Date: 2026-12-17. Status: done, code in `src/tools/video/extract/`.

## Idea

The user picks or drops a video. The tool automatically:

- Extracts the video's audio, lets the user preview and save it (as is or in another format).
- Extracts keyframe images, shows them in a grid, lets the user select several and save them.
- Shows a video preview, kept in sync with the image grid.

## Conclusion

Fully doable with what already exists: ffmpeg.wasm (`src/wasm/ffmpeg`), `TrackRow` and `Waveform` from the Vocal Isolator, `formats.ts` from the Audio Converter, `zipFiles` and `downloadBlob`. No AI model, nothing to download beyond the ffmpeg core (~32 MB, already cached if another tool was opened before).

## Technical approach

| Part                       | Approach                                                                                                                                                                                                                                                                                                                            | Notes                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Read video info            | Existing `probe.ts`: resolution, codec, fps, duration, whether there is audio                                                                                                                                                                                                                                                       | Mount the file with WORKERFS (`mount: true`) so large videos do not double RAM usage                   |
| Audio                      | **Original**: `-vn -c:a copy` into a matching container (AAC → `.m4a`, Opus → `.webm`/`.ogg`, MP3 → `.mp3`). Nearly instant, no quality loss. **MP3 / WAV / FLAC**: re-encode, reusing `formats.ts`                                                                                                                                 | Video without audio: the audio block shows an empty state, not an error                                |
| Keyframes (default)        | `-skip_frame nokey -ss S -t D -i in -vf showinfo -fps_mode passthrough -c:v libwebp -quality 92 -f image2pipe out.webp`. Only I-frames are decoded, so it is fast. All images of a chunk land in one file (a WebP stream), split using the length in each RIFF header. Each image's time comes from the `showinfo` log (`pts_time`) | Phone videos usually have a keyframe every 1 to 2 seconds: 3 minutes can yield 100 to 180 images       |
| Scene change (optional)    | `-vf "select='gt(scene,0.3)',showinfo"`. Must decode every frame, much slower in WASM                                                                                                                                                                                                                                               | Scale down before comparing (`scale=320:-1`), then grab full-resolution images by timestamp afterwards |
| Every N seconds (optional) | `-vf "fps=1/N"` or several `-ss t -frames:v 1` commands (fast seek)                                                                                                                                                                                                                                                                 | Image count is easy to predict                                                                         |
| Hide near-duplicates       | Compute a dHash (8x8) of each thumbnail on a canvas, hide images with a small Hamming distance to the previous one                                                                                                                                                                                                                  | Static scenes produce many similar keyframes; on by default, shows how many were hidden                |
| Save images                | Extracted as WebP at quality 92. On save, convert to JPG or PNG with `OffscreenCanvas.convertToBlob`; WebP is saved as is                                                                                                                                                                                                           | One image: direct download. Several: `zipFiles` (already level 0, suits pre-compressed images)         |
| File names                 | `{video name} - 00m42s000.jpg`, `{video name}.m4a`, zip `{video name} - frames.zip`                                                                                                                                                                                                                                                 | Sorting by name gives chronological order                                                              |

### Progressive results

`engine.run` only returns files once the command finishes. For long videos the image grid would stay empty for a long time. Proposal: split the video into chunks of about 30 seconds (`-ss start -t 30` before `-i`), run them in sequence, and show each chunk's images as soon as it finishes. Benefits:

- The user sees images within seconds and can start selecting while the tool is still running.
- Accurate progress bar (chunk 4/8).
- Can be cancelled midway while keeping the images already extracted.
- ffmpeg's FS memory is cleaned up after each chunk.

Order: audio first (Original, fast), then keyframes. Audio finishes early, so the audio block is usable right away.

### Limits and memory safety

- Limit of 300 images. Beyond that: stop and report "This video has more than 300 keyframes, use Every N seconds", suggesting a value for N.
- 4K video: JPEG images are about 1 to 2 MB each. The grid shows thumbnails (`createImageBitmap` with `resizeWidth`) instead of originals for smooth scrolling; the original Blob is kept for saving.
- Revoke every `URL.createObjectURL` when the video changes or the page is left.
- Codecs ffmpeg.wasm cannot decode (for example some AV1, ProRes): show a clear error naming the codec and suggest converting.

## UI/UX

### Layout (desktop)

```
┌───────────────────────────────────────┬────────────────────┐
│ Video preview 16:9                    │ AUDIO              │
│ [▶]                                   │ ▶ ▁▃▅▇▅▃ waveform  │
│ ──|──|──|──●──|──|──|── (keyframe ticks)│ Original|MP3|WAV|FLAC
│ 00:42.0 / 03:42.5                     │ [Save audio 3.4 MB]│
│ trip.mp4  3840×2160 · H.264 · 29.97fps│ FRAME MODE         │
│                       [Replace video] │ ◉ Keyframes        │
│                                       │ ○ Scene ○ N seconds│
│                                       │ ☑ Hide similar     │
├───────────────────────────────────────┴────────────────────┤
│ FRAMES 48   [Select all]   Shift+click · ⌘A · Enter   S M L │
│ ┌────┐┌────┐┌────┐┌────┐┌────┐                             │
│ │☑   ││☐   ││☑NOW││☐   ││☐   │  timestamp in each corner   │
│ └────┘└────┘└────┘└────┘└────┘                             │
└────────────────────────────────────────────────────────────┘
        ┌─ 12 selected · ~5 MB  Clear  JPG|PNG|WebP [Save 12 images (.zip)] ─┐
        (action bar sticks to the bottom of the screen, highlighted only when images are selected)
```

Rationale: the video is the centerpiece, so it gets the large column; audio is a single result, so it sits compactly in the right column at eye level; images are the largest result set, so they get the full screen width. The image save button lives in a sticky bottom bar so the user does not have to scroll back up after selecting at the end of the grid.

### Flow

1. **Empty**: `FileDropArea` "Drop a video", hinting MP4, MOV, WebM, MKV. Page-wide drag and drop (like the other tools). Receives a file from the home page via `takePendingFile`.
2. **Start immediately, no questions**: dropping a video runs right away with the defaults (Keyframes, Original). Changing the mode reruns. The user is never asked to configure before seeing results.
3. **Processing**: the video preview appears immediately (`<video>` with an object URL, no need to wait for ffmpeg). The audio block shows a skeleton, then the waveform. The image grid shows shimmering skeleton tiles, filled in chunk by chunk. A status line: "Extracting keyframes, 34 images, chunk 3/8" with a Cancel button.
4. **Done**: a small notice "48 keyframes, 6 similar images hidden".

### Video and image sync

- Click (or Enter) on an image: the video seeks to that time. Double click: open the lightbox.
- The video's seek bar has a tick for each keyframe; clicking a tick seeks there.
- While the video plays, the closest image before the current time gets a "NOW" label and the grid scrolls to it if it is off screen (disabled while the user is scrolling manually).
- Only one source plays at a time: playing audio pauses the video and vice versa (shared `player`).

### Selecting images

- The checkbox is always visible in the image corner (not only on hover), since phones have no hover.
- Click an image: select or deselect. Shift+click: select a range. ⌘/Ctrl+A: select all. Esc: deselect.
- Selected images get a bold purple border and a filled checkbox; the difference shows in brightness too, not only color.
- The "Select all" button becomes "Clear selection" once everything is selected.
- Lightbox: large image, left/right arrows to switch images, Space to select or deselect, a "Save this image" button.
- Thumbnail sizes S, M, L so users can pick the density.

### Save bar

- "12 selected · about 5 MB", a Clear button, a JPG, PNG, WebP format picker, and a main button whose label follows the count: "Select frames to save" (disabled), "Save 1 image", "Save 12 images (.zip)".
- The estimated size changes with the format, so users can see that PNG is much heavier.

### Audio block

- Reuses `TrackRow`: play button, click-to-seek waveform.
- Source info: codec, sample rate, channels, duration.
- Format picker: Original (default, labeled "No re-encode"), MP3, WAV, FLAC; the save button shows the estimated size.
- Button to open in the Audio Editor (existing `AddToEditorButton`).
- Silent video: "This video has no audio", block collapsed.

### Phone

- Stacked vertically: video, audio, frame mode, image grid.
- 2 to 3 column grid; the save bar is fixed to the bottom of the screen, full width.
- Minimum 44px touch target for checkboxes (22px visible box, larger hit area).

### Accessibility

- The image grid is a `listbox` with `aria-multiselectable`, each image an `option` with `aria-selected` and the label "Frame at 00:42".
- Arrow keys move within the grid, Space selects, Enter opens.
- Status announcements (`role="status"`) for progress and the selected count.
- Respect `prefers-reduced-motion` for the shimmer and auto-scroll.

## Proposed code structure

Following the pattern of the audio tools:

```
src/tools/video/extract/
  VideoExtractTool.tsx     layout, shared state
  useVideoSource.ts        receive file, probe, video object URL
  useAudioTrack.ts         extract audio, convert format, peaks for the waveform
  useKeyframes.ts          run chunk by chunk, cancel, 300 image limit
  keyframes.ts             build ffmpeg commands, read pts_time from the log (tested)
  dedupe.ts                dHash, near-duplicate filtering (tested)
  VideoPreview.tsx         <video> + seek bar with keyframe ticks
  AudioCard.tsx            wraps TrackRow + format picker
  FrameGrid.tsx            grid, selection, shortcuts
  FrameLightbox.tsx
  SaveBar.tsx              sticky save bar
```

Add to `registry.ts` with `category: 'video'`, `accepts: ['video/*']`, icon `Film` or `Images`, keywords: `extract audio`, `keyframe`, `frames`, `screenshot`, `thumbnail`, `mp4`.

## Implementation notes

- **The JPEG encoder (mjpeg) hangs in the ffmpeg.wasm build in use** (FFmpeg 5.1), even when writing a single image. PNG, BMP and libwebp work fine. libwebp was chosen because it is fast (about 200 ms for 9 images at 640×360) and much smaller than PNG.
- A chunk with no frames (for example Scene mode on a static section) makes ffmpeg exit with an error code. The code detects this case from the log (`isEmptyChunkFailure`) and treats it as an empty result.
- `engine.run` needs to know the output file name in advance, so the output file is pre-created (empty) as an input so it can always be read.
- Near-duplicate threshold: 3 bits out of 64 (dHash 9×8). A threshold of 5 hid too many images on the test video.
- Verified in real Chrome: keyframes, scene change (correctly caught 3 scenes at 0s, 25s, 50s), every N seconds, timestamps consistent across chunks, zip save, single PNG save, M4A and MP3 audio save.

## Risks

- **Scene mode speed** in WASM: a 3-minute 1080p video can take several minutes. That is why Keyframes is the default and Scene is clearly labeled "Slower".
- **Unpredictable keyframe count**: screen recordings or heavily compressed videos can have very few keyframes (one every 10 seconds), phone videos a great many. The 300 limit and the near-duplicate filter handle most cases.
- **Very large videos** (several GB): WORKERFS avoids copying, but WAV audio output still lives in RAM. Warn when the estimated WAV exceeds 1 GB.
- **Unsupported codecs**: the browser may play the video (preview works) while ffmpeg.wasm cannot decode it. This case needs its own error message.

## Proposed next steps

1. Review the mockup, settle the layout and modes.
2. Build `keyframes.ts` + tests for reading `pts_time` first (the riskiest part), and try it on a few real videos: phone, screen recording, 4K.
3. Build the full tool following the structure above.
