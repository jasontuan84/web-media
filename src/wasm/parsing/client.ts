/**
 * Main-thread side of human parsing: the SegFormer model (one-time download,
 * kept in this browser) and a worker that keeps a template's own pixels
 * outside the outfit of an AI result.
 */
import { createModelStore } from '../modelStore'
import type { FromWorker, ToWorker } from './protocol'

/**
 * SegFormer B2 fine-tuned on ATR for clothes (mattmdjaga/segformer_b2_clothes),
 * int8 ONNX export by Xenova, pinned to one revision.
 */
export const parsingModel = createModelStore({
  name: 'SegFormer human parsing',
  bytes: 28_837_959,
  sha256: '2b18fbdd196a7ee12702c2fceaa6f812fe70d1154573a43bd62667b9157ee48d',
  sources: [
    { id: 'site', url: '/models/segformer-clothes.onnx' },
    {
      id: 'cdn',
      url: 'https://huggingface.co/Xenova/segformer_b2_clothes/resolve/cb6ac44e641faa309f29561c1afe08d87ef52631/onnx/model_quantized.onnx',
    },
  ],
  cacheKey: '/models/segformer-clothes.onnx',
})

let worker: Worker | null = null

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./parsing.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('error', (event) => {
      parsingModel.fail(event.message || 'The AI worker crashed.')
      worker?.terminate()
      worker = null
    })
  }
  return worker
}

const send = (message: ToWorker, transfer: Transferable[] = []) =>
  getWorker().postMessage(message, transfer)

/** Downloads (once) and loads the model (CPU: see the worker). */
export function installParsing(): Promise<void> {
  return parsingModel.install(
    (model) =>
      new Promise((resolve, reject) => {
        const w = getWorker()
        const onMessage = (event: MessageEvent<FromWorker>) => {
          const m = event.data
          if (m.type === 'loaded') {
            w.removeEventListener('message', onMessage)
            resolve({ backend: m.backend, threads: m.threads })
          } else if (m.type === 'error' && m.id === undefined) {
            w.removeEventListener('message', onMessage)
            reject(new Error(m.message))
          }
        }
        w.addEventListener('message', onMessage)
        send({ type: 'load', model }, [model])
      }),
  )
}

/** Deletes the model from this browser and frees the worker. */
export function removeParsing(): Promise<void> {
  return parsingModel.remove(() => {
    worker?.terminate()
    worker = null
  })
}

let nextId = 1

/**
 * The template with the result's outfit laid over it, at width × height;
 * undefined when the result shows no clothes to take. With the outfit
 * photo, shoes, a bag or a hat are taken only when it shows them.
 */
export async function keepTemplate(
  template: Blob,
  result: Blob,
  width: number,
  height: number,
  format: 'image/png' | 'image/jpeg',
  outfit?: Blob,
): Promise<Blob | undefined> {
  if (parsingModel.getState().status !== 'ready') throw new Error('Download the AI model first.')
  const [t, r, o] = await Promise.all([
    createImageBitmap(template),
    createImageBitmap(result),
    outfit ? createImageBitmap(outfit) : undefined,
  ])
  const id = nextId++
  const w = getWorker()
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data
      if (!('id' in m) || m.id !== id) return
      w.removeEventListener('message', onMessage)
      if (m.type === 'kept') resolve(m.blob)
      else if (m.type === 'error') reject(new Error(m.message))
    }
    w.addEventListener('message', onMessage)
    send(
      { type: 'keep', id, template: t, result: r, outfit: o, width, height, format },
      o ? [t, r, o] : [t, r],
    )
  })
}
