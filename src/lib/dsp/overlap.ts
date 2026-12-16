/**
 * Chunking for models that take fixed-length segments (HT-Demucs: 343,980
 * samples). Chunks overlap and are blended with linear fades, then divided by
 * the summed weights, so every sample gets a weight of exactly one.
 */
export interface Chunk {
  /** First sample of the chunk in the track. */
  offset: number
  /** Samples of the track inside the chunk (the rest is zero padding). */
  length: number
}

export function planChunks(total: number, segment: number, overlap: number): Chunk[] {
  const fade = Math.floor(segment * Math.min(Math.max(overlap, 0), 0.9))
  const stride = segment - fade
  const chunks: Chunk[] = []
  for (let offset = 0; offset < total; offset += stride) {
    chunks.push({ offset, length: Math.min(segment, total - offset) })
    if (offset + segment >= total) break
  }
  return chunks
}

/** Linear fade in and out over the overlap; never zero, so edges keep some weight. */
export function chunkWindow(segment: number, overlap: number): Float32Array {
  const fade = Math.max(1, Math.floor(segment * Math.min(Math.max(overlap, 0), 0.9)))
  const w = new Float32Array(segment)
  for (let i = 0; i < segment; i++) {
    const edge = Math.min(i + 1, segment - i)
    w[i] = Math.min(1, edge / (fade + 1))
  }
  return w
}
