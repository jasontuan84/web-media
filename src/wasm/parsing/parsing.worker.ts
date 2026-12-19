/// <reference lib="webworker" />
/**
 * Human parsing worker: SegFormer B2 (ATR classes: face, hair, clothes,
 * arms, legs...) through onnxruntime-web. Used by Photo Remix to keep the
 * template's own face, skin and light after an outfit swap.
 *
 * CPU only: on WebGPU this int8 model returns finite but wrong logits (no
 * clothes found anywhere), and a run parses only two or three images.
 */
import type { InferenceSession } from 'onnxruntime-web'
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import { coverCrop } from '@/tools/image/ai/prompt/options'
import {
  blendThroughMask,
  itemsShown,
  labelsFromLogits,
  maskSize,
  outfitMask,
  PARSE_SIDE,
  toParseInput,
} from '@/tools/image/ai/remix/keep'
import type { FromWorker, KeepRequest, ToWorker } from './protocol'

declare const self: DedicatedWorkerGlobalScope

type Ort = typeof import('onnxruntime-web')

let ort: Ort | null = null
let session: InferenceSession | null = null

const post = (message: FromWorker) => self.postMessage(message)

function pixelsOf(image: ImageBitmap, width: number, height: number): Uint8ClampedArray {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas is not available.')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  return context.getImageData(0, 0, width, height).data
}

/** Logits of one image: classes × h × w, at a quarter of the input side. */
async function parse(image: ImageBitmap) {
  if (!session || !ort) throw new Error('The AI model is not loaded.')
  const pixels = PARSE_SIDE * PARSE_SIDE
  const input = toParseInput(pixelsOf(image, PARSE_SIDE, PARSE_SIDE), pixels)
  const tensor = new ort.Tensor('float32', input, [1, 3, PARSE_SIDE, PARSE_SIDE])
  const out = await session.run({ [session.inputNames[0]]: tensor })
  const logits = out[session.outputNames[0]]
  const [, classes, h, w] = logits.dims
  return { data: logits.data as Float32Array, classes, h, w }
}

async function load(model: ArrayBuffer) {
  ort ??= await import('onnxruntime-web')
  ort.env.wasm.wasmPaths = { wasm: ortWasm }
  const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  ort.env.wasm.numThreads = threads
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
  return { backend: 'wasm' as const, threads }
}

/**
 * The result in the template's frame: scaled to cover it and centred, not
 * stretched, as a model that takes only a ratio may return another shape.
 */
function inFrame(image: ImageBitmap, width: number, height: number): ImageBitmap {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is not available.')
  context.imageSmoothingQuality = 'high'
  const crop = coverCrop(image.width, image.height, width, height)
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  return canvas.transferToImageBitmap()
}

async function keep(request: KeepRequest) {
  const { template, outfit, width, height } = request
  const result = inFrame(request.result, width, height)
  request.result.close()
  try {
    const t = await parse(template)
    const r = await parse(result)
    let shown: Set<number> | undefined
    if (outfit) {
      const o = await parse(outfit)
      shown = itemsShown(labelsFromLogits(o.data, o.classes, o.h, o.w, o.w, o.h))
    }
    const m = maskSize(width, height)
    const mask = outfitMask(
      labelsFromLogits(t.data, t.classes, t.h, t.w, m.width, m.height),
      labelsFromLogits(r.data, r.classes, r.h, r.w, m.width, m.height),
      m.width,
      m.height,
      shown,
    )
    if (!mask) {
      post({ type: 'kept', id: request.id })
      return
    }
    const merged = blendThroughMask(
      pixelsOf(template, width, height),
      pixelsOf(result, width, height),
      width,
      height,
      mask,
      m.width,
      m.height,
    )
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is not available.')
    context.putImageData(
      new ImageData(merged as Uint8ClampedArray<ArrayBuffer>, width, height),
      0,
      0,
    )
    const blob = await canvas.convertToBlob({ type: request.format, quality: 0.95 })
    post({ type: 'kept', id: request.id, blob })
  } finally {
    template.close()
    result.close()
    outfit?.close()
  }
}

self.addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const m = event.data
  if (m.type === 'load') {
    load(m.model).then(
      (info) => post({ type: 'loaded', ...info }),
      (error: Error) => post({ type: 'error', message: error.message }),
    )
  } else if (m.type === 'keep') {
    keep(m).catch((error: Error) => post({ type: 'error', id: m.id, message: error.message }))
  }
})
