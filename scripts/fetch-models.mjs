/**
 * Downloads the AI models the site serves itself into public/models and
 * verifies their SHA-256. Models are too large for git: run `pnpm models`
 * after cloning and before building.
 */
import { createHash } from 'node:crypto'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const models = [
  {
    // HT-Demucs v4 (MIT, facebookresearch/demucs), ONNX export with STFT in the graph.
    file: 'htdemucs_fp16weights.onnx',
    url: 'https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx',
    size: 165612636,
    sha256: 'd05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a',
  },
]

const sha256 = async (path) => {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

mkdirSync(join(root, 'public/models'), { recursive: true })
for (const model of models) {
  const target = join(root, 'public/models', model.file)
  if (
    existsSync(target) &&
    statSync(target).size === model.size &&
    (await sha256(target)) === model.sha256
  ) {
    console.log(`✓ ${model.file} already present`)
    continue
  }
  console.log(`↓ ${model.file} (${(model.size / 1e6).toFixed(0)} MB)`)
  const response = await fetch(model.url)
  if (!response.ok || !response.body) throw new Error(`Download failed: HTTP ${response.status}`)
  const partial = `${target}.part`
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial))
  const digest = await sha256(partial)
  if (digest !== model.sha256) throw new Error(`${model.file}: checksum mismatch (${digest})`)
  renameSync(partial, target)
  console.log(`✓ ${model.file} verified`)
}
