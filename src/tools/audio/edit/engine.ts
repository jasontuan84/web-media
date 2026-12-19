import {
  audibleTracks,
  clipEnd,
  fadeEnvelope,
  type Project,
  projectDuration,
  speedOf,
  type Track,
} from './project'
import type { Source } from './sources'

/** Scheduling lead: sources start this far ahead so the first samples are never late. */
const LEAD = 0.05
const EPS = 1e-6

interface TrackNodes {
  gain: GainNode
  pan: StereoPannerNode
}

function createTrackNodes(ctx: BaseAudioContext, out: AudioNode): TrackNodes {
  const gain = ctx.createGain()
  const pan = ctx.createStereoPanner()
  gain.connect(pan).connect(out)
  return { gain, pan }
}

/**
 * Schedules every clip that is still to be heard from timeline time `from`,
 * which plays at context time `when`. Shared by live playback and export, so
 * the exported file is exactly what was heard.
 */
function scheduleClips(
  ctx: BaseAudioContext,
  project: Project,
  sources: Map<string, Source>,
  from: number,
  when: number,
  input: (trackId: string) => AudioNode | undefined,
): AudioBufferSourceNode[] {
  const nodes: AudioBufferSourceNode[] = []
  for (const clip of project.clips) {
    const source = sources.get(clip.sourceId)
    const out = input(clip.trackId)
    if (!source || !out || clipEnd(clip) <= from + EPS) continue
    const begin = Math.max(clip.start, from)
    const into = begin - clip.start
    const at = when + (begin - from)

    const gain = ctx.createGain()
    const envelope = fadeEnvelope(clip, into)
    gain.gain.setValueAtTime(envelope[0].value, at)
    for (const point of envelope.slice(1))
      gain.gain.linearRampToValueAtTime(point.value, at + point.at)

    const node = ctx.createBufferSource()
    node.buffer = source.buffer
    // A faster or slower clip plays more or less of its source in the same time (its pitch follows).
    const speed = speedOf(clip)
    node.playbackRate.value = speed
    node.connect(gain).connect(out)
    node.start(at, clip.offset + into * speed, (clip.duration - into) * speed)
    nodes.push(node)
  }
  return nodes
}

const trackLevel = (track: Track, audible: Set<string>) =>
  audible.has(track.id) ? track.volume : 0

/**
 * Live multitrack playback with Web Audio. Track volume, pan, mute and solo
 * change on the fly; clip edits need `play` again from the current time.
 */
export class PlaybackEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private meters: AnalyserNode[] = []
  private meterData = new Float32Array(1024)
  private tracks = new Map<string, TrackNodes>()
  private nodes: AudioBufferSourceNode[] = []
  private startedAt = 0
  private position = 0
  private endTimer = 0
  playing = false
  onEnded: (() => void) | null = null

  private context(): AudioContext {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: 'interactive' })
      const master = ctx.createGain()
      const splitter = ctx.createChannelSplitter(2)
      master.connect(ctx.destination)
      master.connect(splitter)
      this.meters = [0, 1].map((channel) => {
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 1024
        splitter.connect(analyser, channel)
        return analyser
      })
      this.ctx = ctx
      this.master = master
    }
    return this.ctx
  }

  /** Applies track and master levels; creates and drops track nodes as tracks come and go. */
  syncTracks(tracks: Track[], masterVolume: number) {
    // The context is created on the first Play, inside a user gesture.
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master) return
    const now = ctx.currentTime
    master.gain.setTargetAtTime(masterVolume, now, 0.015)
    const audible = audibleTracks(tracks)
    for (const track of tracks) {
      let nodes = this.tracks.get(track.id)
      if (!nodes) {
        nodes = createTrackNodes(ctx, master)
        nodes.gain.gain.value = trackLevel(track, audible)
        this.tracks.set(track.id, nodes)
      }
      // A short glide avoids clicks when dragging a slider.
      nodes.gain.gain.setTargetAtTime(trackLevel(track, audible), now, 0.015)
      nodes.pan.pan.setTargetAtTime(track.pan, now, 0.015)
    }
    for (const [id, nodes] of this.tracks) {
      if (tracks.some((t) => t.id === id)) continue
      nodes.pan.disconnect()
      this.tracks.delete(id)
    }
  }

  /** Plays the project from timeline time `from` (or restarts there if already playing). */
  play(project: Project, sources: Map<string, Source>, from: number, masterVolume: number) {
    const ctx = this.context()
    void ctx.resume()
    this.silence()
    this.syncTracks(project.tracks, masterVolume)
    const end = projectDuration(project)
    const start = from >= end - 0.01 ? 0 : Math.max(0, from)
    const when = ctx.currentTime + LEAD
    this.nodes = scheduleClips(
      ctx,
      project,
      sources,
      start,
      when,
      (id) => this.tracks.get(id)?.gain,
    )
    this.startedAt = when
    this.position = start
    this.playing = true
    this.endTimer = window.setTimeout(
      () => {
        this.silence()
        this.position = end
        this.playing = false
        this.onEnded?.()
      },
      (end - start + LEAD) * 1000,
    )
  }

  /** Stops and returns the time it stopped at. */
  pause(): number {
    this.position = this.time()
    this.silence()
    this.playing = false
    return this.position
  }

  /** Moves the stopped playhead (no sound). */
  setPosition(seconds: number) {
    this.position = Math.max(0, seconds)
  }

  /** Current timeline time, read on demand: cheap enough to call every frame. */
  time(): number {
    if (!this.playing || !this.ctx) return this.position
    return this.position + Math.max(0, this.ctx.currentTime - this.startedAt)
  }

  /** Peak level per channel over the last ~20 ms, 0..1+ (above 1 clips). */
  levels(): [number, number] {
    if (!this.playing || this.meters.length < 2) return [0, 0]
    return this.meters.map((analyser) => {
      analyser.getFloatTimeDomainData(this.meterData)
      let peak = 0
      for (const v of this.meterData) if (Math.abs(v) > peak) peak = Math.abs(v)
      return peak
    }) as [number, number]
  }

  private silence() {
    window.clearTimeout(this.endTimer)
    for (const node of this.nodes) {
      node.onended = null
      try {
        node.stop()
      } catch {
        // Already stopped.
      }
      node.disconnect()
    }
    this.nodes = []
  }

  dispose() {
    this.silence()
    this.playing = false
    void this.ctx?.close()
    this.ctx = null
    this.tracks.clear()
  }
}

/** Renders the whole mix offline, faster than real time. Always stereo. */
export async function renderMix(
  project: Project,
  sources: Map<string, Source>,
  sampleRate: number,
  masterVolume: number,
): Promise<AudioBuffer> {
  const duration = projectDuration(project)
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * sampleRate)), sampleRate)
  const master = ctx.createGain()
  master.gain.value = masterVolume
  master.connect(ctx.destination)
  const audible = audibleTracks(project.tracks)
  const tracks = new Map<string, TrackNodes>()
  for (const track of project.tracks) {
    const nodes = createTrackNodes(ctx, master)
    nodes.gain.gain.value = trackLevel(track, audible)
    nodes.pan.pan.value = track.pan
    tracks.set(track.id, nodes)
  }
  scheduleClips(ctx, project, sources, 0, 0, (id) => tracks.get(id)?.gain)
  return ctx.startRendering()
}
