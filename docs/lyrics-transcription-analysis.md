# Analysis: Lyrics transcript with chords and vocal ornaments

Date: 2026-12-16. Status: analysis only, not implemented.

## Idea

The user picks a file (or drops it). The tool produces:

- A lyrics transcript, with start and end times for each line (or each word).
- Chord symbols attached to the transcript.
- Singing technique annotations, for example `[melisma on "nay"]`.
- Key and vocal range information, as in the Vocal Isolator.

## Conclusion

Most of it is doable, but not with the current model alone. HT-Demucs only separates audio; it cannot recognize words. A lyrics recognition model must be added. Chords, ornaments and key can be built from what already exists in `src/lib/dsp/`.

## Parts

| Part                        | Approach                                                                                                                                                                                                                                                                                                         | Feasibility                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Lyrics with start/end times | Add a **Whisper** model (MIT) run with transformers.js (Apache-2.0, ONNX, WebGPU or WASM), with word-level timestamps. Running it on the separated Vocals track is far more accurate than on the full mix.                                                                                                       | Doable, but accuracy on Vietnamese sung lyrics is the biggest risk   |
| Chords (C, Am, F, G7…)      | Use the chroma of the Music track (already in `key.ts`), plus beat tracking. Split the song by beat, then match against chord templates (major, minor, 7th…). Each chord is attached to the word being sung when it changes.                                                                                     | Doable, good for pop and ballads; weaker for jazz or complex harmony |
| Melisma, sustain, vibrato   | Vocal pitch already exists (YIN, step of about 46 ms). Combine it with per-word timing to see what the voice does within each word:<br>• moves across 2 or more notes → `[melisma on "nay"]`<br>• holds one note for long → `[sustain 2.5s on "ơi"]`<br>• oscillates steadily at 4 to 7 Hz → `[vibrato on "em"]` | Doable, but depends on accurate word timestamps                      |
| Key, vocal range            | Reuse `analyzeKey` from the Vocal Isolator.                                                                                                                                                                                                                                                                      | Already available                                                    |

## Processing pipeline

1. Decode the file with ffmpeg.wasm (stereo float, 44.1 kHz).
2. Demucs separates Vocals and Music.
3. Find sung segments (VAD) from the RMS and pitch of the Vocals.
4. Whisper recognizes lyrics on the Vocals, only in sung segments, with per-word timing.
5. For each word, analyze the pitch contour to detect melisma, sustain and vibrato.
6. Detect chords on the Music track by beat.
7. Assemble the transcript, with key and vocal range.

Possible exports: LRC (karaoke), SRT, or a text file with chords above the lyrics.

## Risks

- **Vietnamese lyrics:** Whisper recognizes spoken Vietnamese fairly well, but sung Vietnamese noticeably worse. Vowels are stretched, ornaments distort the tones, and Whisper sometimes "hallucinates" words in sections with no lyrics (mitigated by running only on sung segments). Larger models are more accurate but heavier. No real numbers measured yet; this is the first thing to test.
- **Vietnamese is tonal:** the hỏi, ngã and sắc tones also make the pitch curve. The melisma threshold must be strict enough not to mistake tones for ornaments, and needs tuning on real songs.
- **Size and speed:**
  - Users must download an extra Whisper model, on top of the 166 MB Demucs model.
  - Small versions are a few tens to over a hundred MB; versions good for Vietnamese (small, large-v3-turbo) are much larger.
  - On CPU, a 3-minute song may take several minutes. With a GPU (WebGPU) it is much faster.
  - Phones may run out of memory.
- **Results should be treated as a draft:** users need to be able to edit lyrics and chords directly in the list.

## Proposed next steps

Build a small prototype before the full tool:

1. Run Whisper (small and large-v3-turbo) on the Vocals track of 3 to 5 Vietnamese songs.
2. Measure word accuracy, per-word timing offset and speed (CPU and WebGPU).
3. If the lyrics are good enough, build the full tool.

The chords and ornaments part can be built independently, regardless of the prototype results.

## Code references

- `src/wasm/separator/`: Demucs worker, model download and cache (template for adding Whisper).
- `src/lib/dsp/key.ts`: `pitchTrack` (YIN), `chromaProfile`, `analyzeKey`.
- `src/tools/audio/vocal/`: model download UI, progress, tracks with waveforms.
