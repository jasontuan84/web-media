/**
 * Main-thread side of automatic captions: two Whisper sizes (one-time
 * download each, kept in this browser) and a worker that turns speech into
 * timed text. Audio never leaves the device.
 */
import { createModelBundle, type ModelFile } from '../modelStore'
import type { Segment } from './core'
import type { FromWorker, ToWorker } from './protocol'

export type WhisperSize = 'base' | 'small'

const HF = 'https://huggingface.co/onnx-community'

/** OpenAI Whisper (MIT), int8 ONNX export by onnx-community, pinned revisions. */
const pinned = {
  base: {
    revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
    files: [
      [
        'onnx/encoder_model_quantized.onnx',
        23_201_314,
        '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46',
      ],
      [
        'onnx/decoder_model_merged_quantized.onnx',
        53_693_315,
        'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b',
      ],
      [
        'tokenizer.json',
        2_480_466,
        '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566',
      ],
      ['config.json', 2_243, 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b'],
      [
        'generation_config.json',
        3_832,
        '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0',
      ],
    ],
  },
  small: {
    revision: '36050c46d777d46dc4b5f43f6d90574fc38f8732',
    files: [
      [
        'onnx/encoder_model_quantized.onnx',
        92_326_160,
        'a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92',
      ],
      [
        'onnx/decoder_model_merged_quantized.onnx',
        156_750_845,
        'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9',
      ],
      [
        'tokenizer.json',
        2_480_466,
        '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566',
      ],
      ['config.json', 2_227, '457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18'],
      [
        'generation_config.json',
        3_893,
        'f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0',
      ],
    ],
  },
} as const

function bundle(size: WhisperSize, name: string) {
  const { revision, files } = pinned[size]
  const list: ModelFile[] = files.map(([path, bytes, sha256]) => {
    const file = path.split('/').pop() as string
    const local = `/models/whisper-${size}/${file}`
    return {
      bytes,
      sha256,
      cacheKey: local,
      sources: [
        { id: 'site', url: local },
        { id: 'cdn', url: `${HF}/whisper-${size}/resolve/${revision}/${path}` },
      ],
    }
  })
  return createModelBundle({ name, bytes: list.reduce((a, f) => a + f.bytes, 0), files: list })
}

export const whisperModels = {
  base: bundle('base', 'Whisper Base speech recognition'),
  small: bundle('small', 'Whisper Small speech recognition'),
}

let worker: Worker | null = null
let loaded: WhisperSize | null = null

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('error', (event) => {
      if (loaded) whisperModels[loaded].fail(event.message || 'The AI worker crashed.')
      worker?.terminate()
      worker = null
      loaded = null
    })
  }
  return worker
}

const send = (message: ToWorker, transfer: Transferable[] = []) =>
  getWorker().postMessage(message, transfer)

/** Downloads (once) and loads one model size; loading the other replaces it. */
export async function installWhisper(size: WhisperSize): Promise<void> {
  if (loaded && loaded !== size) {
    // One model in memory at a time; the other stays saved on this device.
    worker?.terminate()
    worker = null
    whisperModels[loaded].unloaded()
    loaded = null
  }
  return whisperModels[size].install(
    (files) =>
      new Promise((resolve, reject) => {
        const w = getWorker()
        const onMessage = (event: MessageEvent<FromWorker>) => {
          const m = event.data
          if (m.type === 'loaded') {
            w.removeEventListener('message', onMessage)
            loaded = size
            resolve({ backend: m.backend, threads: m.threads })
          } else if (m.type === 'error' && m.id === undefined) {
            w.removeEventListener('message', onMessage)
            reject(new Error(m.message))
          }
        }
        w.addEventListener('message', onMessage)
        send({ type: 'load', files, device: 'auto' }, files)
      }),
  )
}

/** Deletes one model size from this browser. */
export function removeWhisper(size: WhisperSize): Promise<void> {
  return whisperModels[size].remove(() => {
    if (loaded === size) {
      worker?.terminate()
      worker = null
      loaded = null
    }
  })
}

let nextId = 1

export interface TranscribeJob {
  promise: Promise<{ language: string; segments: Segment[] }>
  stop: () => void
}

/** Transcribes 16 kHz mono audio with the loaded model. */
export function transcribe(
  audio: Float32Array<ArrayBuffer>,
  options: {
    language?: string
    onProgress?: (done: number, total: number) => void
    onSegments?: (segments: Segment[]) => void
  } = {},
): TranscribeJob {
  const id = nextId++
  const w = getWorker()
  let cleanup = () => {}
  const promise = new Promise<{ language: string; segments: Segment[] }>((resolve, reject) => {
    if (!loaded) {
      reject(new Error('Download the AI model first.'))
      return
    }
    const onMessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data
      if (!('id' in m) || m.id !== id) return
      if (m.type === 'progress') options.onProgress?.(m.done, m.total)
      else if (m.type === 'segments') options.onSegments?.(m.segments)
      else if (m.type === 'done') {
        cleanup()
        resolve({ language: m.language, segments: m.segments })
      } else if (m.type === 'error') {
        cleanup()
        reject(m.aborted ? new DOMException('Stopped', 'AbortError') : new Error(m.message))
      }
    }
    cleanup = () => w.removeEventListener('message', onMessage)
    w.addEventListener('message', onMessage)
    send({ type: 'transcribe', id, audio, language: options.language }, [audio.buffer])
  })
  return { promise, stop: () => send({ type: 'stop', id }) }
}
