# Analysis: Video Editor (multichannel timeline, transform, filters, transitions)

Date: 2026-12-17. Status: analysis and mockup only, not implemented.

The mockup is a design canvas named "Video Editor mockup" with six screens: editor workspace, project settings, 30 filters, 30 transitions, export, and extract from video.

## Idea

A browser-only video editor in the spirit of CapCut, built for short vertical video first:

- Preview of the composed frame.
- Media bin: add video, image and audio files, plus two sources taken from a video: its audio, and frames picked from it.
- Any number of channels (tracks), each with its own color, show/hide, mute, and order (drag and drop or up/down arrows on the channel label).
- Timeline with zoom, ruler, playhead, snap guide lines, split, trim and move across channels.
- Free transform (move, scale, rotate) for images and videos in the preview.
- 30 color filters for video and image clips.
- 30 transitions between neighbouring clips on a channel.
- Audio settings per channel and per clip.
- Project settings: aspect ratio (default 9:16 for TikTok, with ratio icons), canvas size, frame rate, audio bitrate.
- Export as HD (720p) or Full HD (1080p).

## Conclusion

Doable in the browser, but **not with ffmpeg.wasm as the render engine**. The single-thread core encodes 1080p H.264 at a small fraction of real time, so a 30-second clip would take minutes, and compositing many layers through ffmpeg filter graphs in WASM is slower still.

The editor should be built on three browser engines, with ffmpeg.wasm kept as a helper:

| Job                                                   | Engine                                             | Why                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Compositing (layers, transform, filters, transitions) | WebGL2 on a `<canvas>`                             | GPU, the same code path for preview and export                                             |
| Decoding and encoding video                           | WebCodecs (`VideoDecoder`, `VideoEncoder`)         | Hardware accelerated, frame accurate                                                       |
| Audio mix                                             | Web Audio (the Audio Editor engine)                | Already built and tested: `scheduleClips`, `renderMix`, fades, pan                         |
| MP4 demux and mux                                     | A small library (evaluate mediabunny or mp4box.js) | WebCodecs gives raw frames and chunks, not files                                           |
| Fallbacks                                             | ffmpeg.wasm                                        | Codecs WebCodecs cannot decode, audio extraction, AAC encode where `AudioEncoder` lacks it |

Everything reuses what exists: the Audio Editor's project model, history, snapping and timeline; Video Extract's keyframe and audio extraction; `probe.ts`, `zipFiles`, `FileDropArea`, `player`.

## Project model

Extend the Audio Editor model (`src/tools/audio/edit/project.ts`) rather than start over. Every operation stays pure and unit tested.

```ts
type ChannelKind = 'video' | 'image' | 'audio' | 'text'

interface Channel {
  id: string
  name: string
  kind: ChannelKind
  color: string // user picked, shown on the label and clips
  visible: boolean // hidden channels are not drawn (video/image/text)
  muted: boolean // muted channels are not heard (video/audio)
  locked: boolean // clips cannot be moved or edited
  volume: number // linear gain, as in the Audio Editor
  pan: number
}

interface Transform {
  x: number
  y: number // center, in project pixels
  scale: number
  rotation: number
  flipX: boolean
  flipY: boolean
  opacity: number
  crop: { l: number; t: number; r: number; b: number }
}

interface Clip {
  id: string
  channelId: string
  sourceId: string
  start: number
  offset: number
  duration: number // seconds, as today
  speed: number // 0.25 to 4
  transform?: Transform // video, image, text
  filter?: { id: FilterId; intensity: number; adjust: ColorAdjust }
  transitionOut?: { id: TransitionId; duration: number; easing: Easing }
  gain: number
  fadeIn: number
  fadeOut: number // audio, as today
}

interface ProjectSettings {
  ratio: '9:16' | '16:9' | '1:1' | '4:5' | '4:3' | '21:9'
  size: 'hd' | 'fhd'
  fps: 24 | 25 | 30 | 60
  background: { kind: 'black' | 'blur' | 'color'; color: string }
  audio: { bitrate: 128 | 192 | 256 | 320; sampleRate: 44100 | 48000 }
}
```

Draw order: the channel at the top of the list is drawn in front, like CapCut and Premiere. Reordering channels changes only the array order.

A transition belongs to the left clip (`transitionOut`) and needs the two clips to touch on the same channel. Applying one overlaps them by its duration, centered on the cut, and is refused when either clip is shorter than that.

## Technical approach

### Preview

- One WebGL2 canvas at preview size (the frame fitted to the panel, capped at 1080 px tall), scaled with the zoom.
- For each frame: walk visible channels bottom to top, find the clip at the playhead, upload its current frame as a texture, draw a quad with the clip's transform matrix, run the filter shader, and for a cut inside a transition window draw both clips through the transition shader.
- Video sources play through hidden `<video>` elements kept close to the playhead (`requestVideoFrameCallback` for sync). At most 3 or 4 active decoders; others are paused and released. This is fast to build and smooth enough for preview; frame accuracy comes from export.
- Images become `ImageBitmap` textures once.
- Audio plays through the Audio Editor engine, which is the clock; video follows it.

### Free transform

- Selection box with 8 handles and a rotate knob above it, drawn as HTML over the canvas (crisp, accessible, easy hit testing).
- Drag to move, corners to scale (Shift keeps the ratio, Alt scales from the center), edges to stretch, knob to rotate (Shift snaps to 15°).
- Snap guides in pink when the clip's center or edges meet the frame's center, edges, safe area, or another clip's edges.
- Numeric fields in the inspector (X, Y, scale, rotation, opacity) for exact values, plus Fit, Fill, Flip, Crop and Reset.

### Filters

One fragment shader with a set of parameters; each of the 30 filters is a preset of those parameters, so the intensity slider blends from neutral to the preset:

- exposure, contrast, saturation, vibrance
- temperature and tint
- hue shift
- lift/gamma/gain (shadows, midtones, highlights tint), for the film looks
- fade (raised blacks), grayscale and sepia mix
- vignette and grain

The mockup previews them with CSS filters; the real ones run in the shader so preview and export match.

| #   | Filter      | Group   | #   | Filter        | Group    |
| --- | ----------- | ------- | --- | ------------- | -------- |
| 1   | Original    | Natural | 16  | B&W           | Mono     |
| 2   | Vivid       | Natural | 17  | Noir          | Mono     |
| 3   | Bright      | Natural | 18  | Silver        | Mono     |
| 4   | Soft        | Natural | 19  | Sepia         | Mono     |
| 5   | Crisp       | Natural | 20  | Vintage       | Film     |
| 6   | Warm        | Warm    | 21  | Faded         | Film     |
| 7   | Golden Hour | Warm    | 22  | Matte         | Film     |
| 8   | Sunset      | Warm    | 23  | Instant       | Film     |
| 9   | Autumn      | Warm    | 24  | Cinematic     | Film     |
| 10  | Rose        | Warm    | 25  | Teal & Orange | Film     |
| 11  | Cool        | Cool    | 26  | Dramatic      | Creative |
| 12  | Moonlight   | Cool    | 27  | Dreamy        | Creative |
| 13  | Winter      | Cool    | 28  | Pastel        | Creative |
| 14  | Emerald     | Cool    | 29  | Cross Process | Creative |
| 15  | Lavender    | Cool    | 30  | Neon          | Creative |

Besides the preset, the inspector has manual adjustments (brightness, contrast, saturation, temperature) that stack on top.

### Transitions

Each transition is a GLSL function `vec4 transition(vec2 uv, float progress)` mixing the outgoing and incoming textures, in the style of the gl-transitions collection (MIT). Audio gets a matching crossfade over the same window.

| #   | Transition     | Group | #   | Transition    | Group     |
| --- | -------------- | ----- | --- | ------------- | --------- |
| 1   | Cross Dissolve | Basic | 16  | Diagonal Wipe | Wipe      |
| 2   | Fade to Black  | Basic | 17  | Clock Wipe    | Wipe      |
| 3   | Fade to White  | Basic | 18  | Blinds        | Wipe      |
| 4   | Dip to Color   | Basic | 19  | Barn Door     | Wipe      |
| 5   | Flash          | Basic | 20  | Circle Open   | Shape     |
| 6   | Slide Left     | Slide | 21  | Circle Close  | Shape     |
| 7   | Slide Right    | Slide | 22  | Diamond       | Shape     |
| 8   | Slide Up       | Slide | 23  | Heart         | Shape     |
| 9   | Slide Down     | Slide | 24  | Zoom In       | Zoom & 3D |
| 10  | Push Left      | Slide | 25  | Zoom Out      | Zoom & 3D |
| 11  | Push Right     | Slide | 26  | Spin          | Zoom & 3D |
| 12  | Wipe Left      | Wipe  | 27  | Flip          | Zoom & 3D |
| 13  | Wipe Right     | Wipe  | 28  | Cube          | Zoom & 3D |
| 14  | Wipe Up        | Wipe  | 29  | Blur          | Effects   |
| 15  | Wipe Down      | Wipe  | 30  | Glitch        | Effects   |

Settings per transition: duration (0.1 to 3 s, default 0.5 s), easing (ease in out, linear, ease in, ease out), "Apply to all cuts on this channel".

### Audio per channel and clip

From the Audio Editor: volume (dB), pan, mute, solo, clip gain, fade in/out. New:

- **Ducking**: lower the music channel by a set amount (default -12 dB) while a voice channel has sound, with attack and release, computed from the voice channel's RMS before playback.
- **Normalize loudness** of a clip to a target level.
- **Detach audio** from a video clip into its own audio clip on an audio channel, muting the video clip's own sound.
- **Speed** changes keep pitch through the offline render (`playbackRate` changes pitch, so speed-changed audio is pre-rendered).

### Export

Deterministic, frame by frame, independent of the preview:

1. Mix audio offline with `renderMix` at the project sample rate.
2. For each output frame `t = n / fps`: decode the exact source frames with `VideoDecoder` (seek to the previous keyframe, decode forward), composite with the same WebGL code at output size, wrap the canvas in a `VideoFrame`, encode with `VideoEncoder` (H.264 High profile, `avc1.640028`).
3. Encode audio as AAC with `AudioEncoder` at the project bitrate (ffmpeg.wasm `aac` as a fallback where `AudioEncoder` lacks AAC).
4. Mux into MP4 with `+faststart`-style layout, then download.

| Resolution    | 9:16      | 16:9      | 1:1       | Standard | High    | Maximum |
| ------------- | --------- | --------- | --------- | -------- | ------- | ------- |
| HD 720p       | 720×1280  | 1280×720  | 720×720   | 3 Mbps   | 5 Mbps  | 8 Mbps  |
| Full HD 1080p | 1080×1920 | 1920×1080 | 1080×1080 | 6 Mbps   | 10 Mbps | 16 Mbps |

Odd sizes are rounded to even numbers (H.264 needs them). The dialog shows an estimated size from bitrate × duration, a progress view with frame count, fps and time left, and Cancel.

Browsers: WebCodecs H.264 encoding works in Chrome, Edge and Safari. Firefox support must be checked on real versions; where encoding is missing, show a clear message instead of silently falling back to a very slow ffmpeg.wasm encode.

## Project settings

| Ratio              | Icon           | Use                   | HD       | Full HD   |
| ------------------ | -------------- | --------------------- | -------- | --------- |
| **9:16 (default)** | tall rectangle | TikTok, Reels, Shorts | 720×1280 | 1080×1920 |
| 16:9               | wide rectangle | YouTube, landscape    | 1280×720 | 1920×1080 |
| 1:1                | square         | Square post           | 720×720  | 1080×1080 |
| 4:5                | slightly tall  | Instagram feed        | 720×900  | 1080×1350 |
| 4:3                | slightly wide  | Classic               | 960×720  | 1440×1080 |
| 21:9               | very wide      | Cinema                | 1680×720 | 2520×1080 |

Also: frame rate (24, 25, 30, 60; default 30), background when media does not fill the frame (black, blurred copy of the clip, solid color; default blurred copy, as on TikTok), audio bitrate (128, 192, 256, 320 kbps AAC; default 192) and sample rate (44.1 or 48 kHz; default 48). Changing the ratio keeps clips centered and never crops.

Each ratio card draws its shape as the icon, so the choice is readable at a glance; the current ratio also shows in the top bar ("9:16 · 1080×1920 · 30 fps"), which opens the settings.

## UI/UX

### Layout (desktop)

```
┌ Top bar: logo / Video Editor · project name · saved · undo redo · [▯ 9:16 1080×1920 30 fps] · [Export] ┐
├──────────────┬───────────────────────────────────────┬────────────────────────┤
│ MEDIA        │                                       │ INSPECTOR              │
│ Media Audio  │          9:16 preview                 │ logo.png · Overlay     │
│ Text Stickers│   (selection box, handles, rotate,    │ Transform Filter       │
│ [+ Add media]│    pink snap guides, safe area)       │ Audio Transition       │
│ Audio from   │                                       │ fields / presets /     │
│ video · Frames│  00:12.40 / 00:30.00  ◀ ▶ ▶▶  Guides │ sliders                │
│ from video   │                                       │                        │
│ media grid   │                                       │                        │
├──────────────┴───────────────────────────────────────┴────────────────────────┤
│ Split S · Delete · Duplicate · Add transition · + Channel      [Snap] Zoom ──○ │
├────────────────────────┬──────────────────────────────────────────────────────┤
│ ⋮⋮ ■ Overlay  ▲▼ 👁 🔈 │ ruler 00:00 · 00:05 · 00:10 ...                    │
│ ⋮⋮ ■ B-roll   ▲▼ 👁 🔈 │ [clip][⧓][clip]        ┆ yellow snap line         │
│ ⋮⋮ ■ Main     ▲▼ 👁 🔈 │ [intro][⧓][talk......][⧓][outro]   │ pink playhead  │
│ ⋮⋮ ■ Voice    ▲▼ 👁 🔈 │      [voiceover waveform......]                   │
│ ⋮⋮ ■ Music    ▲▼ 👁 🔈 │ [music waveform...................................] │
└────────────────────────┴──────────────────────────────────────────────────────┘
```

Rationale: the preview is the center of attention, so it takes the middle column; the inspector shows only what applies to the selection; the timeline runs the full width because time is the long axis.

### Channel label

- **Grip** (six dots) on the left: drag the label up or down to reorder; a purple insertion line shows where it lands. Keyboard: Alt+↑/↓ on a focused label.
- **Color swatch**: click to open a 10-color palette; the color tints the label's left border and every clip on the channel.
- **Name** (double click to rename) and kind (Video, Image, Audio, Text), with "hidden" or "muted" appended when set.
- **▲ ▼ arrows** move the channel one step; the arrow is disabled on the first or last channel.
- **Eye** shows or hides the channel in the preview and export; hidden channels dim to 35% on the timeline.
- **Speaker** mutes the channel; muted shows a crossed speaker in pink.
- Lock and solo live in the label's context menu (right click or "⋯") to keep the label compact.

### Timeline

- Ruler with labels every 5 s, every second when zoomed in; pinch or Ctrl/⌘ + wheel zooms around the pointer, as in the Audio Editor (1x to 32x, plus "Fit project").
- **Snap guides**: when a dragged clip edge or the playhead comes within 10 px of a cut, clip edge, marker, playhead or project start/end, it snaps and a yellow dashed line runs through all channels with a time label. Toggle with the Snap button (N), hold Alt to bypass.
- Video clips show a filmstrip of thumbnails, audio clips a waveform, image clips the image repeated; every clip carries its channel color.
- Selected clips get white trim handles on both ends.
- A purple square with a bowtie sits on each cut that has a transition; click it to edit, drag a transition from the library onto a cut to add one.
- Split at the playhead (S) splits the selected clips, or all clips under the playhead on unlocked channels when nothing is selected.
- Drop media on an empty area below the channels to create a new channel of the right kind.

### Media bin and extracting from a video

- **Add media** opens the file picker (video, image, audio); dropping files on the bin or straight onto a channel also works.
- **Audio from video**: choose a video from the bin, preview its audio, and send it to a new audio channel lined up under the video clip, an existing channel, or the bin only. "Mute the original video's sound" is on by default so it does not play twice. Uses Video Extract's `useAudioTrack` (stream copy where possible).
- **Frames from video**: opens a picker built on Video Extract (`keyframes.ts`, `dedupe.ts`): keyframes, scene changes or every N seconds, plus "Add a frame at" a typed time. Frames are multi-selected (click, Shift+click, ⌘A) and numbered in pick order. They can be dragged onto any channel (a ghost of the clips shows where they land), placed at the playhead on a chosen channel with a set duration per image (default 3 s), or added to the bin.

### Preview

- Fits the frame in the panel with a zoom readout; space to play, J/K/L shuttle, ←/→ one frame.
- "Guides & safe area" toggles the center lines and a safe-area overlay for the TikTok interface (caption and buttons zones), so text is not hidden under them.
- Clicking on the canvas selects the topmost visible clip under the pointer; Alt+click cycles through clips beneath it.

### Inspector tabs

- **Transform**: X, Y, scale, rotation, opacity, blend mode; Fit, Fill, Flip H, Flip V, Crop, Reset.
- **Filter**: 12 most used presets with "See all 30", intensity, brightness, contrast, saturation, temperature.
- **Audio**: volume, pan, fades, ducking, normalize, detach audio.
- **Transition**: current transition, change, duration, easing, apply to all cuts.

Tabs that do not apply to the selection are hidden (an audio clip has no Transform or Filter tab).

### Keyboard shortcuts

Space play/pause, S split, Del delete, ⌘D duplicate, ⌘Z/⌘⇧Z undo/redo, N snap, +/− zoom, ←/→ frame step (Shift: 1 s), Alt+↑/↓ move channel, M mute channel, H hide channel, Esc deselect.

### Accessibility

- Every control is a real button, input or select with a label; icon-only buttons have `aria-label`; toggles use `aria-pressed`.
- Timeline clips are focusable; arrow keys nudge them, Enter opens the inspector.
- Channel state is announced ("Music, audio, muted").
- Colors are never the only signal: hidden and muted also change the icon and the kind text; contrast at least 4.5:1.
- `prefers-reduced-motion` disables auto-scroll and animated transitions in thumbnails.

### Small screens

The editor needs width. Below 1024 px: the media bin and inspector become bottom sheets, the timeline shows fewer channels with vertical scroll, and the top bar collapses into a menu. Below 640 px, show a notice that editing works best on a larger screen, while still allowing playback and export.

## Extra features proposed

| Feature                                                                     | Why                                                      |
| --------------------------------------------------------------------------- | -------------------------------------------------------- |
| Text and title channel (fonts, color, stroke, background, animation in/out) | Almost every short video has captions or titles          |
| Keyframes for position, scale, rotation, opacity and volume                 | Ken Burns zooms, moving overlays, volume rides           |
| Clip speed 0.25x to 4x and freeze frame                                     | Common in short-form edits                               |
| Crop and blend modes (multiply, screen, overlay)                            | Overlays and logos                                       |
| Background fill: blurred copy, color, image                                 | Fits 16:9 footage into 9:16 without black bars           |
| Magnetic main channel and ripple delete                                     | Removing a clip closes the gap automatically             |
| Markers (M on the ruler), snapped to like cuts                              | Beat sync with music                                     |
| Auto-save to IndexedDB, media kept in OPFS                                  | A reload does not lose the project                       |
| Project file (.json plus media references) import/export                    | Move work between devices                                |
| Captions from speech                                                        | Reuses the lyrics transcription analysis (Whisper) later |
| Templates (intro, outro, lower third)                                       | Faster start                                             |
| Proxy previews for 4K sources                                               | Smooth preview on weak devices                           |

## Proposed code structure

```
src/tools/video/edit/
  VideoEditorTool.tsx      layout, shared state, shortcuts
  project.ts               channels, clips, transform, history (pure, tested)
  settings.ts              ratios, sizes, fps, audio, bitrates (pure, tested)
  timeline/                Timeline, ChannelLabel, ClipBlock, Ruler, SnapGuide
  preview/                 PreviewCanvas, TransformBox, SafeArea
  inspector/               TransformPanel, FilterPanel, AudioPanel, TransitionPanel
  media/                   MediaBin, ExtractAudioDialog, ExtractFramesDialog
  render/
    compositor.ts          WebGL2 setup, draw order, textures
    filters.ts             30 presets as shader parameters (tested)
    filters.glsl
    transitions.ts         30 transitions, metadata, easing (tested)
    transitions/*.glsl
    sources.ts             <video> pool for preview, ImageBitmap cache
  export/
    exporter.ts            frame loop, VideoEncoder, AudioEncoder, mux
    ExportDialog.tsx
```

The Audio Editor's `engine.ts`, `mixdown.ts` and snapping helpers move to a shared folder (for example `src/lib/timeline/`) so both editors use them.

## Risks

- **Memory**: several 1080p decoders and textures at once. Limit active decoders, release textures off screen, cap project length (for example 10 minutes) at first.
- **Browser support**: WebCodecs encoding and AAC in `AudioEncoder` differ between browsers and versions; detect with `VideoEncoder.isConfigSupported` and `AudioEncoder.isConfigSupported` up front and say clearly what is missing.
- **Seeking accuracy in preview**: `<video>` seeks are not frame exact; acceptable for preview since export decodes exactly.
- **Performance with many layers and transitions**: keep shaders simple, render preview at reduced size while playing, full size when paused.
- **Variable frame rate phone footage**: map output frame times to source timestamps, never assume constant frame rate.
- **Library licenses**: check the muxer's license (mediabunny is MPL-2.0, mp4box.js is BSD-3-Clause) against the project's GPL question for `@ffmpeg/core`.

## Proposed phases

1. **Prototype the risky part**: WebGL compositor with two layers and one transition, and a WebCodecs export of 10 s at 1080×1920 30 fps. Measure export speed on a laptop and a phone.
2. **MVP**: project settings, media bin, channels (color, show, mute, order), timeline (zoom, snap, split, trim, move), free transform, export HD/Full HD.
3. **Look**: 30 filters, 30 transitions, background fill, safe area.
4. **Audio and sources**: channel and clip audio settings, ducking, extract audio and frames from video.
5. **Extras**: text channel, keyframes, speed, auto-save, project file.
