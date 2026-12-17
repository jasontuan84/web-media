/**
 * Whisper speech recognition, model-agnostic: log-mel features, greedy
 * decoding with timestamp rules (as in openai/whisper and HF transformers),
 * long audio in 30 s windows, and the byte-level BPE decoder. The ONNX
 * sessions are passed in, so the same code runs in the worker and in tests.
 * No imports: it runs under Node's type stripping as well.
 */

export const SAMPLE_RATE = 16000
const N_FFT = 400
const HOP = 160
const WINDOW_SAMPLES = 30 * SAMPLE_RATE
const FRAMES = 3000
/** Seconds per timestamp token. */
const TS_STEP = 0.02
const MAX_TOKENS = 448

/* Features. */

/** Mixed-radix complex FFT of size 400 (2^4 * 5^2), recursive, with a twiddle table. */
function makeFft(n: number) {
  const cos = new Float64Array(n)
  const sin = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n)
    sin[i] = -Math.sin((2 * Math.PI * i) / n)
  }
  const factor = (m: number) => (m % 2 === 0 ? 2 : m % 5 === 0 ? 5 : m % 3 === 0 ? 3 : m)
  // out[k] = sum x[j] e^{-2πi jk/m}, input strided.
  function rec(
    re: Float64Array,
    im: Float64Array,
    offset: number,
    stride: number,
    m: number,
    outRe: Float64Array,
    outIm: Float64Array,
    outOffset: number,
  ) {
    if (m === 1) {
      outRe[outOffset] = re[offset]
      outIm[outOffset] = im[offset]
      return
    }
    const p = factor(m)
    const q = m / p
    // p sub-transforms of length q.
    for (let r = 0; r < p; r++) {
      rec(re, im, offset + r * stride, stride * p, q, outRe, outIm, outOffset + r * q)
    }
    const tRe = new Float64Array(p)
    const tIm = new Float64Array(p)
    const step = n / m
    for (let k = 0; k < q; k++) {
      for (let r = 0; r < p; r++) {
        const idx = outOffset + r * q + k
        const w = (r * k * step) % n
        const xr = outRe[idx]
        const xi = outIm[idx]
        tRe[r] = xr * cos[w] - xi * sin[w]
        tIm[r] = xr * sin[w] + xi * cos[w]
      }
      for (let s = 0; s < p; s++) {
        let sr = 0
        let si = 0
        for (let r = 0; r < p; r++) {
          const w = (((r * s * q) % m) * step) % n
          sr += tRe[r] * cos[w] - tIm[r] * sin[w]
          si += tRe[r] * sin[w] + tIm[r] * cos[w]
        }
        outRe[outOffset + s * q + k] = sr
        outIm[outOffset + s * q + k] = si
      }
    }
  }
  const outRe = new Float64Array(n)
  const outIm = new Float64Array(n)
  const zero = new Float64Array(n)
  return (input: Float64Array) => {
    rec(input, zero, 0, 1, n, outRe, outIm, 0)
    return { re: outRe, im: outIm }
  }
}

const hzToMel = (hz: number) => {
  const fsp = 200 / 3
  if (hz < 1000) return hz / fsp
  return 15 + Math.log(hz / 1000) / (Math.log(6.4) / 27)
}
const melToHz = (mel: number) => {
  const fsp = 200 / 3
  if (mel < 15) return mel * fsp
  return 1000 * Math.exp((Math.log(6.4) / 27) * (mel - 15))
}

/** Slaney-normalised triangular mel filters, [mels][201], as librosa and HF build them. */
export function melFilters(mels: number): Float32Array[] {
  const bins = N_FFT / 2 + 1
  const fftFreqs = Array.from({ length: bins }, (_, i) => (i * SAMPLE_RATE) / 2 / (bins - 1))
  const lo = hzToMel(0)
  const hi = hzToMel(SAMPLE_RATE / 2)
  const points = Array.from({ length: mels + 2 }, (_, i) =>
    melToHz(lo + ((hi - lo) * i) / (mels + 1)),
  )
  return Array.from({ length: mels }, (_, m) => {
    const row = new Float32Array(bins)
    const enorm = 2 / (points[m + 2] - points[m])
    for (let k = 0; k < bins; k++) {
      const down = (fftFreqs[k] - points[m]) / (points[m + 1] - points[m])
      const up = (points[m + 2] - fftFreqs[k]) / (points[m + 2] - points[m + 1])
      row[k] = Math.max(0, Math.min(down, up)) * enorm
    }
    return row
  })
}

/**
 * Whisper's input features for one 30 s window (zero padded): log10 mel
 * power, clamped to 8 below the peak and scaled, as [mels * 3000].
 */
export function logMel(
  window: Float32Array,
  mels: number,
  filters = melFilters(mels),
): Float32Array {
  const samples = new Float32Array(WINDOW_SAMPLES)
  samples.set(window.subarray(0, WINDOW_SAMPLES))
  const pad = N_FFT / 2
  // Reflect padding (center = true).
  const padded = new Float32Array(WINDOW_SAMPLES + 2 * pad)
  padded.set(samples, pad)
  for (let i = 0; i < pad; i++) {
    padded[pad - 1 - i] = samples[i + 1]
    padded[pad + WINDOW_SAMPLES + i] = samples[WINDOW_SAMPLES - 2 - i]
  }
  const hann = new Float64Array(N_FFT)
  for (let i = 0; i < N_FFT; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT)
  const fft = makeFft(N_FFT)
  const bins = N_FFT / 2 + 1
  const frame = new Float64Array(N_FFT)
  const power = new Float64Array(bins)
  const out = new Float32Array(mels * FRAMES)
  let peak = -Infinity
  for (let f = 0; f < FRAMES; f++) {
    const start = f * HOP
    for (let i = 0; i < N_FFT; i++) frame[i] = padded[start + i] * hann[i]
    const { re, im } = fft(frame)
    for (let k = 0; k < bins; k++) power[k] = re[k] * re[k] + im[k] * im[k]
    for (let m = 0; m < mels; m++) {
      const row = filters[m]
      let sum = 0
      for (let k = 0; k < bins; k++) sum += row[k] * power[k]
      const v = Math.log10(Math.max(sum, 1e-10))
      out[m * FRAMES + f] = v
      if (v > peak) peak = v
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], peak - 8) + 4) / 4
  return out
}

/* Tokenizer. */

function byteDecoder(): Map<string, number> {
  const bs: number[] = []
  for (let b = 33; b <= 126; b++) bs.push(b)
  for (let b = 161; b <= 172; b++) bs.push(b)
  for (let b = 174; b <= 255; b++) bs.push(b)
  const cs = [...bs]
  let n = 0
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b)
      cs.push(256 + n)
      n++
    }
  }
  return new Map(cs.map((c, i) => [String.fromCharCode(c), bs[i]]))
}

export interface Tokenizer {
  /** Text of ordinary tokens; special and timestamp tokens are skipped. */
  decode: (ids: number[]) => string
}

/** Builds the decoder from HF tokenizer.json (byte-level BPE). */
export function createTokenizer(tokenizerJson: {
  model: { vocab: Record<string, number> }
  added_tokens?: { id: number; content: string }[]
}): Tokenizer {
  const pieces: string[] = []
  for (const [piece, id] of Object.entries(tokenizerJson.model.vocab)) pieces[id] = piece
  const special = new Set((tokenizerJson.added_tokens ?? []).map((t) => t.id))
  const bytes = byteDecoder()
  const utf8 = new TextDecoder('utf-8')
  return {
    decode(ids) {
      const out: number[] = []
      for (const id of ids) {
        if (special.has(id)) continue
        const piece = pieces[id]
        if (piece === undefined) continue
        for (const ch of piece) {
          const b = bytes.get(ch)
          if (b !== undefined) out.push(b)
        }
      }
      return utf8.decode(new Uint8Array(out))
    },
  }
}

/* Decoding. */

export interface GenerationConfig {
  decoder_start_token_id: number
  eos_token_id: number
  no_timestamps_token_id: number
  suppress_tokens: number[]
  begin_suppress_tokens: number[]
  lang_to_id: Record<string, number>
  task_to_id: Record<string, number>
  max_initial_timestamp_index?: number
}

export interface ModelConfig {
  decoder_layers: number
  decoder_attention_heads: number
  d_model: number
  num_mel_bins: number
}

/** The slice of onnxruntime-web this code needs. */
export interface OrtLike {
  Tensor: new (
    type: 'float32' | 'int64' | 'bool',
    data: Float32Array | BigInt64Array | Uint8Array | boolean[],
    dims: number[],
  ) => TensorLike
}
export interface TensorLike {
  data: unknown
  dims: readonly number[]
}
export interface SessionLike {
  inputNames: readonly string[]
  outputNames: readonly string[]
  run: (feeds: Record<string, TensorLike>) => Promise<Record<string, TensorLike>>
}

export interface Segment {
  start: number
  end: number
  text: string
}

export interface TranscribeOptions {
  /** ISO code such as 'vi' or 'en'; detected from the first window when missing. */
  language?: string
  onProgress?: (done: number, total: number) => void
  /** Called with each finished window's segments, for a live list. */
  onSegments?: (segments: Segment[]) => void
  signal?: { aborted: boolean }
}

export class Whisper {
  private filters: Float32Array[]
  private tsBegin: number
  private suppress: Set<number>
  private ort: OrtLike
  private encoder: SessionLike
  private decoder: SessionLike
  private model: ModelConfig
  private gen: GenerationConfig
  private tokenizer: Tokenizer

  constructor(
    ort: OrtLike,
    encoder: SessionLike,
    decoder: SessionLike,
    model: ModelConfig,
    gen: GenerationConfig,
    tokenizer: Tokenizer,
  ) {
    this.ort = ort
    this.encoder = encoder
    this.decoder = decoder
    this.model = model
    this.gen = gen
    this.tokenizer = tokenizer
    this.filters = melFilters(model.num_mel_bins)
    this.tsBegin = gen.no_timestamps_token_id + 1
    this.suppress = new Set(gen.suppress_tokens)
  }

  /** Languages the model knows, as ISO codes. */
  languages(): string[] {
    return Object.keys(this.gen.lang_to_id).map((k) => k.slice(2, -2))
  }

  private async encode(window: Float32Array): Promise<TensorLike> {
    const mels = this.model.num_mel_bins
    const features = new this.ort.Tensor('float32', logMel(window, mels, this.filters), [
      1,
      mels,
      FRAMES,
    ])
    const out = await this.encoder.run({ [this.encoder.inputNames[0]]: features })
    return out[this.encoder.outputNames[0]]
  }

  /** One decoder pass; returns the logits of the last position and the new cache. */
  private async step(
    ids: number[],
    hidden: TensorLike,
    past: Record<string, TensorLike> | null,
  ): Promise<{ logits: Float32Array; present: Record<string, TensorLike> }> {
    const { ort } = this
    const heads = this.model.decoder_attention_heads
    const headDim = this.model.d_model / heads
    const feeds: Record<string, TensorLike> = {
      input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      encoder_hidden_states: hidden,
    }
    const empty = new Float32Array(0)
    for (const name of this.decoder.inputNames) {
      if (!name.startsWith('past_key_values.')) continue
      feeds[name] = past?.[name] ?? new ort.Tensor('float32', empty, [1, heads, 0, headDim])
    }
    if (this.decoder.inputNames.includes('use_cache_branch')) {
      feeds.use_cache_branch = new ort.Tensor('bool', [past !== null], [1])
    }
    const out = await this.decoder.run(feeds)
    const logitsT = out.logits
    const vocab = logitsT.dims[2]
    const all = logitsT.data as Float32Array
    const logits = all.slice((ids.length - 1) * vocab, ids.length * vocab)
    const present: Record<string, TensorLike> = {}
    for (const name of this.decoder.outputNames) {
      if (!name.startsWith('present.')) continue
      const key = name.replace('present.', 'past_key_values.')
      // The encoder half of the cache is computed once, on the first pass.
      if (past && name.includes('.encoder.')) present[key] = past[key]
      else present[key] = out[name]
    }
    return { logits, present }
  }

  /** Most likely language of a window, as an ISO code. */
  async detectLanguage(hidden: TensorLike): Promise<string> {
    const { logits } = await this.step([this.gen.decoder_start_token_id], hidden, null)
    let best = ''
    let bestLogit = -Infinity
    for (const [token, id] of Object.entries(this.gen.lang_to_id)) {
      if (logits[id] > bestLogit) {
        bestLogit = logits[id]
        best = token.slice(2, -2)
      }
    }
    return best
  }

  /** Timestamp rules on the logits of the next token, given what was generated so far. */
  private constrain(logits: Float32Array, generated: number[]) {
    const ts = this.tsBegin
    const eos = this.gen.eos_token_id
    for (const id of this.suppress) logits[id] = -Infinity
    logits[this.gen.no_timestamps_token_id] = -Infinity
    if (generated.length === 0)
      for (const id of this.gen.begin_suppress_tokens) logits[id] = -Infinity
    const n = generated.length
    const lastTs = n >= 1 && generated[n - 1] >= ts
    const penultTs = n < 2 || generated[n - 2] >= ts
    if (lastTs) {
      if (penultTs) for (let i = ts; i < logits.length; i++) logits[i] = -Infinity
      else for (let i = 0; i < eos; i++) logits[i] = -Infinity
    }
    const stamps = generated.filter((id) => id >= ts)
    if (stamps.length) {
      const last = stamps[stamps.length - 1]
      const floor = lastTs && !penultTs ? last : last + 1
      for (let i = ts; i < floor; i++) logits[i] = -Infinity
    }
    if (n === 0) {
      for (let i = 0; i < ts; i++) logits[i] = -Infinity
      const maxInitial = ts + (this.gen.max_initial_timestamp_index ?? 50)
      for (let i = maxInitial + 1; i < logits.length; i++) logits[i] = -Infinity
    }
    // When timestamps together are likelier than any one word, take a timestamp.
    let max = -Infinity
    for (let i = 0; i < logits.length; i++) if (logits[i] > max) max = logits[i]
    let sum = 0
    for (let i = 0; i < logits.length; i++)
      if (logits[i] > -Infinity) sum += Math.exp(logits[i] - max)
    const logZ = max + Math.log(sum)
    let tsMax = -Infinity
    for (let i = ts; i < logits.length; i++) if (logits[i] > tsMax) tsMax = logits[i]
    if (tsMax > -Infinity) {
      let tsSum = 0
      for (let i = ts; i < logits.length; i++)
        if (logits[i] > -Infinity) tsSum += Math.exp(logits[i] - tsMax)
      const tsLogProb = tsMax + Math.log(tsSum) - logZ
      let textMax = -Infinity
      for (let i = 0; i < ts; i++) if (logits[i] > textMax) textMax = logits[i]
      if (tsLogProb > textMax - logZ) for (let i = 0; i < ts; i++) logits[i] = -Infinity
    }
  }

  /** Greedy decoding of one window: token ids after the prompt, without the end token. */
  private async decodeWindow(hidden: TensorLike, language: string): Promise<number[]> {
    const langId = this.gen.lang_to_id[`<|${language}|>`]
    const prompt = [this.gen.decoder_start_token_id, langId, this.gen.task_to_id.transcribe]
    const generated: number[] = []
    let { logits, present } = await this.step(prompt, hidden, null)
    for (;;) {
      this.constrain(logits, generated)
      let best = 0
      for (let i = 1; i < logits.length; i++) if (logits[i] > logits[best]) best = i
      if (best === this.gen.eos_token_id) break
      generated.push(best)
      if (prompt.length + generated.length >= MAX_TOKENS || repeating(generated)) break
      ;({ logits, present } = await this.step([best], hidden, present))
    }
    return generated
  }

  /** Segments of one window's tokens, and how far the next window should start. */
  private segmentsOf(tokens: number[], offset: number, length: number) {
    const ts = this.tsBegin
    const segments: Segment[] = []
    let start: number | null = null
    let text: number[] = []
    let lastEnd = 0
    for (let i = 0; i < tokens.length; i++) {
      const id = tokens[i]
      if (id < ts) {
        text.push(id)
        continue
      }
      const time = (id - ts) * TS_STEP
      if (start === null || text.length === 0) {
        start = time
        continue
      }
      const words = this.tokenizer.decode(text).trim()
      if (words) segments.push({ start: offset + start, end: offset + time, text: words })
      lastEnd = time
      text = []
      start = null
    }
    const n = tokens.length
    const singleEnding = n >= 2 && tokens[n - 1] >= ts && tokens[n - 2] < ts
    let advance: number
    if (text.length && start !== null) {
      // Speech running past the window: keep it whole for the next window, unless nothing ended here.
      if (lastEnd > 0) advance = lastEnd
      else {
        const words = this.tokenizer.decode(text).trim()
        if (words) segments.push({ start: offset + start, end: offset + length, text: words })
        advance = length
      }
    } else if (singleEnding || segments.length === 0) {
      advance = length
    } else {
      advance = lastEnd > 0 ? lastEnd : length
    }
    return { segments, advance: Math.max(1, Math.min(length, advance)) }
  }

  /** Transcribes 16 kHz mono audio into timed segments. */
  async transcribe(audio: Float32Array, options: TranscribeOptions = {}) {
    const total = audio.length / SAMPLE_RATE
    let language = options.language
    const segments: Segment[] = []
    let seek = 0
    while (seek < total - 0.2) {
      if (options.signal?.aborted) throw new DOMException('Stopped', 'AbortError')
      const from = Math.round(seek * SAMPLE_RATE)
      const window = audio.subarray(from, from + WINDOW_SAMPLES)
      const length = window.length / SAMPLE_RATE
      options.onProgress?.(seek, total)
      if (rms(window) < 1e-4) {
        seek += length
        continue
      }
      const hidden = await this.encode(window)
      language ??= await this.detectLanguage(hidden)
      const tokens = await this.decodeWindow(hidden, language)
      const found = this.segmentsOf(tokens, seek, length)
      const fresh = found.segments.filter((s) => s.start < total)
      for (const s of fresh) s.end = Math.min(s.end, total)
      segments.push(...fresh)
      if (fresh.length) options.onSegments?.(fresh)
      seek += found.advance
    }
    options.onProgress?.(total, total)
    return { language: language ?? 'en', segments }
  }
}

function rms(x: Float32Array): number {
  let s = 0
  for (let i = 0; i < x.length; i++) s += x[i] * x[i]
  return Math.sqrt(s / Math.max(1, x.length))
}

/** The last 6 to 24 tokens repeated three times in a row: the model is looping. */
function repeating(tokens: number[]): boolean {
  for (let size = 6; size <= 24; size++) {
    if (tokens.length < size * 3) return false
    const n = tokens.length
    let same = true
    for (let i = 0; i < size && same; i++) {
      const a = tokens[n - 1 - i]
      if (a !== tokens[n - 1 - i - size] || a !== tokens[n - 1 - i - 2 * size]) same = false
    }
    if (same) return true
  }
  return false
}
