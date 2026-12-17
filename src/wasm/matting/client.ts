/**
 * Main-thread side of AI background removal: the MODNet model (one-time
 * download, kept in this browser) and a worker that turns frames into
 * foreground masks.
 */
import { createModelStore } from '../modelStore'
import type { FromWorker, ToWorker } from './protocol'

/** MODNet (Apache-2.0, ZHKKKe/MODNet), ONNX export by Xenova, pinned to one revision. */
export const mattingModel = createModelStore({
  name: 'MODNet portrait matting',
  bytes: 25_888_640,
  sha256: '07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9',
  sources: [
    { id: 'site', url: '/models/modnet.onnx' },
    {
      id: 'cdn',
      url: 'https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx',
    },
  ],
  cacheKey: '/models/modnet.onnx',
})

let worker: Worker | null = null

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./matting.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('error', (event) => {
      mattingModel.fail(event.message || 'The AI worker crashed.')
      worker?.terminate()
      worker = null
    })
  }
  return worker
}

const send = (message: ToWorker, transfer: Transferable[] = []) =>
  getWorker().postMessage(message, transfer)

/** Downloads (once) and loads the model. */
export function installMatting(device: 'auto' | 'cpu' = 'auto'): Promise<void> {
  return mattingModel.install(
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
        send({ type: 'load', model, device }, [model])
      }),
  )
}

/** Deletes the model from this browser and frees the worker. */
export function removeMatting(): Promise<void> {
  return mattingModel.remove(() => {
    worker?.terminate()
    worker = null
  })
}

let nextId = 1

/** Foreground mask of one RGBA frame (its size must be multiples of 32). */
export function matteFrame(
  rgba: Uint8ClampedArray<ArrayBuffer>,
  width: number,
  height: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (mattingModel.getState().status !== 'ready') {
    return Promise.reject(new Error('Download the AI model first.'))
  }
  const id = nextId++
  const w = getWorker()
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data
      if (!('id' in m) || m.id !== id) return
      w.removeEventListener('message', onMessage)
      if (m.type === 'matte') resolve(m.mask)
      else if (m.type === 'error') reject(new Error(m.message))
    }
    w.addEventListener('message', onMessage)
    send({ type: 'matte', id, rgba, width, height }, [rgba.buffer])
  })
}
