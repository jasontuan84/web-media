/**
 * Downloads the AI models the site serves itself (vocal separation, background removal,
 * speech recognition, human parsing for Photo Remix) into public/models and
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
  {
    // MODNet portrait matting (Apache-2.0, ZHKKKe/MODNet), ONNX export by Xenova, pinned revision.
    file: 'modnet.onnx',
    url: 'https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx',
    size: 25888640,
    sha256: '07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9',
  },
  {
    // SegFormer B2 human parsing (mattmdjaga/segformer_b2_clothes), int8 ONNX export by Xenova, pinned revision.
    file: 'segformer-clothes.onnx',
    url: 'https://huggingface.co/Xenova/segformer_b2_clothes/resolve/cb6ac44e641faa309f29561c1afe08d87ef52631/onnx/model_quantized.onnx',
    size: 28837959,
    sha256: '2b18fbdd196a7ee12702c2fceaa6f812fe70d1154573a43bd62667b9157ee48d',
  },
  // OpenAI Whisper base and small (MIT), int8 ONNX export by onnx-community, pinned revisions.
  {
    file: 'whisper-base/encoder_model_quantized.onnx',
    url: 'https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c/onnx/encoder_model_quantized.onnx',
    size: 23201314,
    sha256: '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46',
  },
  {
    file: 'whisper-base/decoder_model_merged_quantized.onnx',
    url: 'https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c/onnx/decoder_model_merged_quantized.onnx',
    size: 53693315,
    sha256: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b',
  },
  {
    file: 'whisper-base/tokenizer.json',
    url: 'https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c/tokenizer.json',
    size: 2480466,
    sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566',
  },
  {
    file: 'whisper-base/config.json',
    url: 'https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c/config.json',
    size: 2243,
    sha256: 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b',
  },
  {
    file: 'whisper-base/generation_config.json',
    url: 'https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c/generation_config.json',
    size: 3832,
    sha256: '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0',
  },
  {
    file: 'whisper-small/encoder_model_quantized.onnx',
    url: 'https://huggingface.co/onnx-community/whisper-small/resolve/36050c46d777d46dc4b5f43f6d90574fc38f8732/onnx/encoder_model_quantized.onnx',
    size: 92326160,
    sha256: 'a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92',
  },
  {
    file: 'whisper-small/decoder_model_merged_quantized.onnx',
    url: 'https://huggingface.co/onnx-community/whisper-small/resolve/36050c46d777d46dc4b5f43f6d90574fc38f8732/onnx/decoder_model_merged_quantized.onnx',
    size: 156750845,
    sha256: 'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9',
  },
  {
    file: 'whisper-small/tokenizer.json',
    url: 'https://huggingface.co/onnx-community/whisper-small/resolve/36050c46d777d46dc4b5f43f6d90574fc38f8732/tokenizer.json',
    size: 2480466,
    sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566',
  },
  {
    file: 'whisper-small/config.json',
    url: 'https://huggingface.co/onnx-community/whisper-small/resolve/36050c46d777d46dc4b5f43f6d90574fc38f8732/config.json',
    size: 2227,
    sha256: '457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18',
  },
  {
    file: 'whisper-small/generation_config.json',
    url: 'https://huggingface.co/onnx-community/whisper-small/resolve/36050c46d777d46dc4b5f43f6d90574fc38f8732/generation_config.json',
    size: 3893,
    sha256: 'f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0',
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
  mkdirSync(dirname(target), { recursive: true })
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
