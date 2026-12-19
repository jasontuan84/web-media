/**
 * WebGL2 compositor: draws the layers of one frame (pictures with transform,
 * filter and opacity, transitions between two clips, the background) into
 * its canvas. The preview and the export each own one, so both run the same
 * code and show the same frame.
 */
import { hexToRgb as hexToBytes } from '../background'
import { type ColorAdjust, colorUniforms, isNeutralColor } from '../color'
import type { EffectUniforms } from '../effects'
import { isNeutral, resolveFilter } from '../filters'
import { lutById } from '../lut'
import { blendById, matteScale, shapeCode } from '../mask'
import type { VClip } from '../project'
import { type ClipLayer, type Layer, layerClips, type PictureLayer } from '../scene'
import type { BackgroundKind } from '../settings'
import { pointScale } from '../text'
import { boxOf, fillScale, identityTransform, quadMatrix, type Size } from '../transform'
import { PenMasks } from './penRaster'
import {
  blendFragment,
  blurFragment,
  checkerFragment,
  clipFragment,
  clipVertex,
  copyFragment,
  effectFragment,
  screenVertex,
  transitionFragment,
} from './shaders'

export type PictureSource = HTMLVideoElement | ImageBitmap | HTMLCanvasElement | HTMLImageElement

export interface FrameScene {
  frame: Size
  layers: Layer[]
  background: { kind: BackgroundKind; color: string }
  /** The picture to draw for a clip (its layer gives a text's animation), or null while it is not ready. */
  pictureOf: (clip: VClip, layer: ClipLayer) => PictureSource | null
  /** Natural size of a clip's media. */
  sizeOf: (clip: VClip) => Size | undefined
  /** AI masks around a source time; null while none is ready (the clip is drawn whole). */
  maskOf?: (clip: VClip, sourceTime: number) => MaskSample | null
  /** Preview only: shows one clip's matte or original, to judge a background removal. */
  inspect?: { clipId: string; view: InspectView } | null
  /** Preview only: a checkerboard where the frame is transparent. */
  checker?: boolean
  /** Timeline time, in seconds: moves Adjust's grain. */
  time?: number
  /**
   * Preview only: Before / After. Left of `split` (0..1 of the width) the
   * frame shows without Filter and Adjust.
   */
  compare?: { split: number } | null
  /** Preview only: called with a small copy of the finished frame (RGBA, bottom row first). */
  onScopes?: (pixels: Uint8Array, width: number, height: number) => void
}

/** Width of the frame copy handed to onScopes. */
const SCOPE_WIDTH = 240

export type InspectView = 'result' | 'matte' | 'original'

/** One AI mask: one byte per pixel, 255 where the subject is. */
export interface MaskFrame {
  data: Uint8Array
  width: number
  height: number
}

/** The two masks around a moment, blended by `mix`. */
export interface MaskSample {
  a: MaskFrame
  b: MaskFrame
  mix: number
}

const VIEW_CODE: Record<InspectView, number> = { result: 0, matte: 1, original: 2 }
/** Mask textures kept on the GPU; the oldest go first. */
const MASK_CACHE = 48

type Program = { program: WebGLProgram; uniforms: Map<string, WebGLUniformLocation | null> }

interface Target {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  width: number
  height: number
}

/**
 * Offscreen buffers: the two sides of a transition, the small blurred
 * background, the frame while effects change it (acc), and one clip while
 * its own effects run (fx).
 */
type TargetKey =
  | 'from'
  | 'to'
  | 'small'
  | 'accA'
  | 'accB'
  | 'fxA'
  | 'fxB'
  | 'layer'
  | 'stencil'
  | 'before'
  | 'scope'

/** The blurred background is drawn this many times smaller, then scaled up. */
const BLUR_DOWNSCALE = 16

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const n = m ? Number.parseInt(m[1], 16) : 0
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export class Compositor {
  private gl: WebGL2RenderingContext
  private clip: Program
  private transition: Program
  private blur: Program
  private effect: Program
  private copy: Program
  private checker: Program
  private blend: Program
  private masks = new Map<MaskFrame, WebGLTexture>()
  private blank: WebGLTexture
  private quad: WebGLVertexArrayObject
  private textures = new Map<PictureSource, WebGLTexture>()
  private pens = new PenMasks()
  private penTextures = new Map<HTMLCanvasElement, WebGLTexture>()
  private targets: Partial<Record<TargetKey, Target>> = {}
  /** Adjust's curve table (unit 4), uploaded again for each graded draw. */
  private curves: WebGLTexture
  /** Imported LUTs by registry key (unit 5), and an empty one for the rest. */
  private luts = new Map<string, WebGLTexture>()
  private blank3d: WebGLTexture
  /** Set while drawing the Before side of Compare: Filter and Adjust are skipped. */
  private noColor = false
  readonly canvas: HTMLCanvasElement | OffscreenCanvas

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, { preserve = false } = {}) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: preserve,
    }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('WebGL2 is not available in this browser.')
    if (gl.isContextLost())
      throw new Error('The graphics context was lost. Reload the page to preview again.')
    this.gl = gl
    this.clip = this.link(clipVertex, clipFragment)
    this.transition = this.link(screenVertex, transitionFragment)
    this.blur = this.link(screenVertex, blurFragment)
    this.effect = this.link(screenVertex, effectFragment)
    this.copy = this.link(screenVertex, copyFragment)
    this.checker = this.link(screenVertex, checkerFragment)
    this.blend = this.link(screenVertex, blendFragment)

    const vao = gl.createVertexArray()
    const buffer = gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]),
      gl.STATIC_DRAW,
    )
    // Every program binds a_pos to location 0 before linking, so one VAO serves them all.
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    this.quad = vao
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    // Bound to the mask units when a clip has no mask, so no sampler ever
    // points at a texture that is also being drawn into.
    this.blank = this.maskTexture({ data: new Uint8Array([255]), width: 1, height: 1 })
    this.curves = gl.createTexture() as WebGLTexture
    gl.bindTexture(gl.TEXTURE_2D, this.curves)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA16F,
      256,
      1,
      0,
      gl.RGBA,
      gl.FLOAT,
      new Float32Array(1024),
    )
    this.blank3d = this.lutTexture(2, new Float32Array(24))
  }

  /** A 3D texture of a LUT: size³ RGB entries, red fastest. */
  private lutTexture(size: number, data: Float32Array): WebGLTexture {
    const gl = this.gl
    const tex = gl.createTexture() as WebGLTexture
    gl.bindTexture(gl.TEXTURE_3D, tex)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, size, size, size, 0, gl.RGB, gl.FLOAT, data)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    return tex
  }

  /**
   * Adjust uniforms (curves on unit 4, LUT on unit 5) for the bound clip
   * program; `color` null (or Compare's Before side) turns it off.
   */
  private setColor(color: ColorAdjust | null | undefined, time: number) {
    const gl = this.gl
    const p = this.clip
    const on = !!color && !this.noColor && !isNeutralColor(color)
    gl.uniform1i(this.u(p, 'u_adjust'), on ? 1 : 0)
    let lut = this.blank3d
    let lutMix = 0
    let lutSize = 2
    let curvesOn = false
    if (on && color) {
      const u = colorUniforms(color)
      gl.uniform4fv(this.u(p, 'u_light'), u.light)
      gl.uniform4fv(this.u(p, 'u_tone'), u.tone)
      gl.uniform4fv(this.u(p, 'u_wb'), u.color)
      gl.uniform4fv(this.u(p, 'u_detail'), u.detail)
      gl.uniform1f(this.u(p, 'u_grainSeed'), Math.floor(time * 24) % 997)
      gl.uniform1i(this.u(p, 'u_hslOn'), u.hsl ? 1 : 0)
      if (u.hsl) gl.uniform3fv(this.u(p, 'u_hsl'), u.hsl)
      gl.uniform1i(this.u(p, 'u_wheelsOn'), u.wheels ? 1 : 0)
      if (u.wheels) gl.uniform4fv(this.u(p, 'u_wheels'), u.wheels)
      if (u.curves) {
        curvesOn = true
        gl.activeTexture(gl.TEXTURE4)
        gl.bindTexture(gl.TEXTURE_2D, this.curves)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.FLOAT, u.curves)
      }
      const table = u.lut ? lutById(u.lut.id) : undefined
      if (u.lut && table) {
        let tex = this.luts.get(u.lut.id)
        if (!tex) {
          tex = this.lutTexture(table.size, table.data)
          this.luts.set(u.lut.id, tex)
        }
        lut = tex
        lutMix = Math.min(1, Math.max(0, u.lut.intensity))
        lutSize = table.size
      }
    }
    gl.uniform1i(this.u(p, 'u_curvesOn'), curvesOn ? 1 : 0)
    gl.uniform1f(this.u(p, 'u_lutMix'), lutMix)
    gl.uniform1f(this.u(p, 'u_lutSize'), lutSize)
    gl.activeTexture(gl.TEXTURE4)
    gl.bindTexture(gl.TEXTURE_2D, this.curves)
    gl.uniform1i(this.u(p, 'u_curves'), 4)
    gl.activeTexture(gl.TEXTURE5)
    gl.bindTexture(gl.TEXTURE_3D, lut)
    gl.uniform1i(this.u(p, 'u_lut'), 5)
    gl.activeTexture(gl.TEXTURE0)
  }

  private maskTexture(mask: MaskFrame): WebGLTexture {
    const gl = this.gl
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      mask.width,
      mask.height,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      mask.data,
    )
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    return tex
  }

  /** The texture of an AI mask, uploaded on first use. */
  private mask(mask: MaskFrame): WebGLTexture {
    let tex = this.masks.get(mask)
    if (tex) {
      // Most recently used last.
      this.masks.delete(mask)
      this.masks.set(mask, tex)
      return tex
    }
    tex = this.maskTexture(mask)
    this.masks.set(mask, tex)
    while (this.masks.size > MASK_CACHE) {
      const [oldest, oldTex] = this.masks.entries().next().value as [MaskFrame, WebGLTexture]
      this.gl.deleteTexture(oldTex)
      this.masks.delete(oldest)
    }
    return tex
  }

  private link(vertex: string, fragment: string): Program {
    const gl = this.gl
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)
      if (!shader) throw new Error('Could not create a shader.')
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`Shader failed to compile: ${gl.getShaderInfoLog(shader)}`)
      }
      return shader
    }
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment))
    gl.bindAttribLocation(program, 0, 'a_pos')
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Shader failed to link: ${gl.getProgramInfoLog(program)}`)
    }
    return { program, uniforms: new Map() }
  }

  /** Makes `p` the current program. */
  private activate(p: Program) {
    // A WebGL call, not a React hook.
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGLRenderingContext.useProgram
    this.gl.useProgram(p.program)
  }

  private u(p: Program, name: string) {
    if (!p.uniforms.has(name)) p.uniforms.set(name, this.gl.getUniformLocation(p.program, name))
    return p.uniforms.get(name) ?? null
  }

  /** Size of the drawing buffer in pixels; the frame is scaled into it. */
  resize(width: number, height: number) {
    const w = Math.max(2, Math.round(width))
    const h = Math.max(2, Math.round(height))
    if (this.canvas.width !== w) this.canvas.width = w
    if (this.canvas.height !== h) this.canvas.height = h
  }

  private target(key: TargetKey, width: number, height: number): Target {
    const gl = this.gl
    const existing = this.targets[key]
    if (existing && existing.width === width && existing.height === height) return existing
    if (existing) {
      gl.deleteFramebuffer(existing.fbo)
      gl.deleteTexture(existing.tex)
    }
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const fbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    const target = { fbo, tex, width, height }
    this.targets[key] = target
    return target
  }

  /** Uploads the current picture of a source; static pictures only once. */
  private texture(source: PictureSource): WebGLTexture | null {
    const gl = this.gl
    if (source instanceof HTMLVideoElement && source.readyState < 2) {
      return this.textures.get(source) ?? null
    }
    let tex = this.textures.get(source)
    const fresh = !tex
    if (!tex) {
      tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      this.textures.set(source, tex)
    }
    gl.bindTexture(gl.TEXTURE_2D, tex)
    if (fresh || source instanceof HTMLVideoElement || source instanceof HTMLCanvasElement) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    }
    return tex
  }

  /** The texture of a pen mask canvas, uploaded again when it changed. */
  private penTexture(canvas: HTMLCanvasElement, changed: boolean): WebGLTexture {
    const gl = this.gl
    let tex = this.penTextures.get(canvas)
    const fresh = !tex
    if (!tex) {
      tex = gl.createTexture() as WebGLTexture
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      this.penTextures.set(canvas, tex)
    }
    if (fresh || changed) {
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
    }
    return tex
  }

  /** Drops the texture of a source that is gone. */
  forget(source: PictureSource) {
    const tex = this.textures.get(source)
    if (tex) this.gl.deleteTexture(tex)
    this.textures.delete(source)
  }

  /** Draws one clip's picture into the bound framebuffer. */
  private drawClip(scene: FrameScene, layer: ClipLayer, opts: { cover?: boolean } = {}): boolean {
    const gl = this.gl
    const { clip, sourceTime } = layer
    const natural = clip.kind === 'text'
    // Text makes no sense as a blurred backdrop.
    if (opts.cover && natural) return false
    const source = scene.pictureOf(clip, layer)
    const size = scene.sizeOf(clip)
    if (!source || !size) return false
    const tex = this.texture(source)
    if (!tex) return false
    const p = this.clip
    this.activate(p)
    let t = opts.cover
      ? { ...identityTransform, scale: fillScale(size, scene.frame) }
      : clip.transform
    // A text's animation moves, scales, turns and fades it; offsets are in em.
    if (natural && layer.text && clip.text) {
      const f = layer.text
      const em = clip.text.style.size * pointScale(scene.frame) * t.scale
      t = {
        ...t,
        x: t.x + f.dx * em,
        y: t.y + f.dy * em,
        scale: t.scale * f.scale,
        rotation: t.rotation + f.rotation,
        opacity: t.opacity * f.opacity,
      }
    }
    const box = boxOf(t, size, scene.frame, natural)
    gl.uniformMatrix3fv(this.u(p, 'u_matrix'), false, quadMatrix(box, scene.frame))
    this.setClipMask(scene, layer, box, opts.cover === true)
    gl.uniform2f(this.u(p, 'u_flip'), t.flipX ? -1 : 1, t.flipY ? -1 : 1)
    gl.uniform1f(this.u(p, 'u_opacity'), opts.cover ? 1 : t.opacity)
    const filtered = !this.noColor && !isNeutral(clip.filter)
    gl.uniform1i(this.u(p, 'u_filter'), filtered ? 1 : 0)
    this.setColor(clip.color, scene.time ?? sourceTime)
    if (filtered) {
      const f = resolveFilter(clip.filter)
      gl.uniform1f(this.u(p, 'u_brightness'), f.brightness)
      gl.uniform1f(this.u(p, 'u_contrast'), f.contrast)
      gl.uniform1f(this.u(p, 'u_saturation'), f.saturation)
      gl.uniform1f(this.u(p, 'u_temperature'), f.temperature)
      gl.uniform1f(this.u(p, 'u_tint'), f.tint)
      gl.uniform1f(this.u(p, 'u_hue'), f.hue)
      gl.uniform1f(this.u(p, 'u_sepia'), f.sepia)
      gl.uniform1f(this.u(p, 'u_fade'), f.fade)
      gl.uniform1f(this.u(p, 'u_vignette'), f.vignette)
      gl.uniform3fv(this.u(p, 'u_shadows'), f.shadows)
      gl.uniform3fv(this.u(p, 'u_highlights'), f.highlights)
    }
    this.setRemoval(scene, clip, sourceTime, opts.cover === true)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(this.u(p, 'u_tex'), 0)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.activeTexture(gl.TEXTURE0)
    return true
  }

  /** Shape or media mask uniforms (media picture on unit 3) for one clip. */
  private setClipMask(
    scene: FrameScene,
    layer: ClipLayer,
    box: { width: number; height: number },
    cover: boolean,
  ) {
    const gl = this.gl
    const p = this.clip
    const m = layer.clip.mask
    let kind = 0
    let matte = this.blank
    const pen =
      !cover && m?.kind === 'shape' && m.shape.shape === 'pen'
        ? this.pens.get(layer.clip.id, m.shape, box)
        : null
    if (pen) {
      // Pen outline: drawn into a canvas, used like an alpha matte.
      kind = 2
      matte = this.penTexture(pen.raster.canvas, pen.changed)
      gl.uniform2f(this.u(p, 'u_matteScale'), pen.raster.scale[0], pen.raster.scale[1])
      gl.uniform1i(this.u(p, 'u_matteUse'), 1)
      gl.uniform1f(this.u(p, 'u_matteContrast'), 0)
    } else if (!cover && m?.kind === 'shape' && m.shape.shape !== 'pen') {
      kind = 1
      const s = m.shape
      gl.uniform1i(this.u(p, 'u_shape'), shapeCode(s.shape))
      gl.uniform2f(this.u(p, 'u_shapeCenter'), s.x, s.y)
      gl.uniform2f(this.u(p, 'u_shapeSize'), s.width, s.height)
      gl.uniform1f(this.u(p, 'u_shapeAngle'), (s.rotation * Math.PI) / 180)
      gl.uniform1f(this.u(p, 'u_shapeFeather'), s.feather)
      gl.uniform1f(this.u(p, 'u_shapeRound'), s.roundness)
      gl.uniform1f(this.u(p, 'u_shapeExpand'), s.expand)
      gl.uniform1f(this.u(p, 'u_shapePoints'), s.points)
    } else if (!cover && m?.kind === 'media' && layer.matte) {
      const matteLayer: ClipLayer = { ...layer.matte, effects: [] }
      const source = scene.pictureOf(layer.matte.clip, matteLayer)
      const size = scene.sizeOf(layer.matte.clip)
      const tex = source && size ? this.texture(source) : null
      if (tex && size) {
        kind = 2
        matte = tex
        const [sx, sy] = matteScale(
          m.media.fit,
          box.width / Math.max(1e-6, box.height),
          size.width / Math.max(1, size.height),
        )
        gl.uniform2f(this.u(p, 'u_matteScale'), sx, sy)
        gl.uniform1i(this.u(p, 'u_matteUse'), m.media.use === 'alpha' ? 1 : 0)
        gl.uniform1f(this.u(p, 'u_matteContrast'), m.media.contrast)
      }
    }
    gl.uniform1i(this.u(p, 'u_clipMask'), kind)
    gl.uniform1i(this.u(p, 'u_maskInvert'), kind && m?.invert ? 1 : 0)
    gl.uniform2f(this.u(p, 'u_boxSize'), box.width, box.height)
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, matte)
    gl.uniform1i(this.u(p, 'u_matte'), 3)
  }

  /** Background removal uniforms and mask textures (units 1 and 2) for one clip. */
  private setRemoval(scene: FrameScene, clip: VClip, sourceTime: number, cover: boolean) {
    const gl = this.gl
    const p = this.clip
    const removal = clip.background
    let mode = 0
    let maskA = this.blank
    let maskB = this.blank
    let mix = 0
    if (removal?.mode === 'chroma') {
      mode = 1
      const key = removal.chroma
      const [r, g, b] = hexToBytes(key.color)
      gl.uniform3f(this.u(p, 'u_keyColor'), r / 255, g / 255, b / 255)
      gl.uniform1i(this.u(p, 'u_keyChannel'), g >= r && g >= b ? 1 : b >= r ? 2 : 0)
      gl.uniform1f(this.u(p, 'u_similarity'), key.similarity)
      gl.uniform1f(this.u(p, 'u_smoothness'), key.smoothness)
      gl.uniform1f(this.u(p, 'u_spill'), key.spill)
    } else if (removal?.mode === 'ai') {
      const sample = scene.maskOf?.(clip, sourceTime)
      if (sample) {
        mode = 2
        maskA = this.mask(sample.a)
        maskB = this.mask(sample.b)
        mix = sample.mix
        gl.uniform1f(this.u(p, 'u_maskEdge'), removal.ai.edge)
        gl.uniform1f(this.u(p, 'u_maskSoft'), removal.ai.softness)
      }
    }
    gl.uniform1i(this.u(p, 'u_removal'), mode)
    const view = !cover && scene.inspect?.clipId === clip.id ? scene.inspect.view : 'result'
    gl.uniform1i(this.u(p, 'u_view'), VIEW_CODE[view])
    gl.uniform1f(this.u(p, 'u_maskMix'), mix)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, maskA)
    gl.uniform1i(this.u(p, 'u_maskA'), 1)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, maskB)
    gl.uniform1i(this.u(p, 'u_maskB'), 2)
  }

  private bindOutput(target: Target | null) {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null)
    gl.viewport(0, 0, target?.width ?? this.canvas.width, target?.height ?? this.canvas.height)
  }

  /** Runs one effect from `src` into `dst` (replacing it). */
  private applyEffect(
    scene: FrameScene,
    src: Target,
    dst: Target,
    u: EffectUniforms,
    clipOnly: boolean,
  ) {
    const gl = this.gl
    this.bindOutput(dst)
    gl.disable(gl.BLEND)
    const p = this.effect
    this.activate(p)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, src.tex)
    gl.uniform1i(this.u(p, 'u_tex'), 0)
    gl.uniform1i(this.u(p, 'u_type'), u.type)
    gl.uniform1f(this.u(p, 'u_time'), u.time)
    gl.uniform1f(this.u(p, 'u_progress'), u.progress)
    gl.uniform1f(this.u(p, 'u_strength'), u.strength)
    gl.uniform4f(this.u(p, 'u_params'), ...u.params)
    gl.uniform1f(this.u(p, 'u_seed'), u.seed)
    gl.uniform1f(this.u(p, 'u_ratio'), scene.frame.width / scene.frame.height)
    gl.uniform2f(this.u(p, 'u_texel'), 1 / dst.width, 1 / dst.height)
    gl.uniform1i(this.u(p, 'u_clipOnly'), clipOnly ? 1 : 0)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.enable(gl.BLEND)
  }

  /** An adjustment layer: grades `src` (the frame so far) into `dst`, through the clip shader. */
  private applyAdjust(src: Target, dst: Target, color: ColorAdjust, time: number) {
    const gl = this.gl
    this.bindOutput(dst)
    gl.disable(gl.BLEND)
    const p = this.clip
    this.activate(p)
    // The unit quad stretched over the whole target; framebuffers are bottom row first, like clip space.
    gl.uniformMatrix3fv(this.u(p, 'u_matrix'), false, [2, 0, 0, 0, 2, 0, 0, 0, 1])
    gl.uniform2f(this.u(p, 'u_flip'), 1, 1)
    gl.uniform1f(this.u(p, 'u_opacity'), 1)
    gl.uniform1i(this.u(p, 'u_filter'), 0)
    gl.uniform1i(this.u(p, 'u_clipMask'), 0)
    gl.uniform1i(this.u(p, 'u_maskInvert'), 0)
    gl.uniform1i(this.u(p, 'u_removal'), 0)
    gl.uniform1i(this.u(p, 'u_view'), 0)
    this.setColor(color, time)
    // No unit may hold a framebuffer texture being drawn into.
    for (const [unit, name] of [
      [1, 'u_maskA'],
      [2, 'u_maskB'],
      [3, 'u_matte'],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, this.blank)
      gl.uniform1i(this.u(p, name), unit)
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, src.tex)
    gl.uniform1i(this.u(p, 'u_tex'), 0)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.enable(gl.BLEND)
  }

  /** Draws a framebuffer over the bound output. */
  private composite(src: Target, blend = true) {
    const gl = this.gl
    if (!blend) gl.disable(gl.BLEND)
    const p = this.copy
    this.activate(p)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, src.tex)
    gl.uniform1i(this.u(p, 'u_tex'), 0)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.enable(gl.BLEND)
  }

  /** Draws a clip into `out`, through its own effects when it has any. */
  private drawLayer(scene: FrameScene, layer: ClipLayer, out: Target | null) {
    const gl = this.gl
    if (!layer.effects.length) {
      this.bindOutput(out)
      this.drawClip(scene, layer)
      return
    }
    const W = this.canvas.width
    const H = this.canvas.height
    let src = this.target('fxA', W, H)
    let dst = this.target('fxB', W, H)
    this.bindOutput(src)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (!this.drawClip(scene, layer)) return
    for (const u of layer.effects) {
      this.applyEffect(scene, src, dst, u, true)
      ;[src, dst] = [dst, src]
    }
    this.bindOutput(out)
    this.composite(src)
  }

  /** Draws one clip, or a transition between two, into `out`. */
  private drawPicture(scene: FrameScene, layer: PictureLayer, out: Target | null) {
    const gl = this.gl
    if (layer.kind === 'clip') {
      this.drawLayer(scene, layer, out)
      return
    }
    const W = this.canvas.width
    const H = this.canvas.height
    const from = this.target('from', W, H)
    const to = this.target('to', W, H)
    for (const [target, side] of [
      [from, layer.from],
      [to, layer.to],
    ] as const) {
      this.bindOutput(target)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      this.drawLayer(scene, side, target)
    }
    this.bindOutput(out)
    const p = this.transition
    this.activate(p)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, from.tex)
    gl.uniform1i(this.u(p, 'u_from'), 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, to.tex)
    gl.uniform1i(this.u(p, 'u_to'), 1)
    gl.uniform1f(this.u(p, 'u_p'), layer.progress)
    gl.uniform1i(this.u(p, 'u_type'), layer.def.shader)
    gl.uniform1f(this.u(p, 'u_ratio'), scene.frame.width / scene.frame.height)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.activeTexture(gl.TEXTURE0)
  }

  /** Draws the whole frame, with Compare's Before side and the scope copy when asked. */
  render(scene: FrameScene) {
    const gl = this.gl
    const W = this.canvas.width
    const H = this.canvas.height
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const split = scene.compare ? Math.min(1, Math.max(0, scene.compare.split)) : 0
    let before: Target | null = null
    if (split > 0) {
      before = this.target('before', W, H)
      this.noColor = true
      try {
        this.frameInto(scene, before)
      } finally {
        this.noColor = false
      }
    }
    const final = this.frameInto(scene, null, !!scene.onScopes)
    if (scene.onScopes && final) this.readScopes(final, scene.onScopes)
    if (before) {
      // The Before side over the left part of the frame.
      this.bindOutput(null)
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(0, 0, Math.round(W * split), H)
      this.composite(before, false)
      gl.disable(gl.SCISSOR_TEST)
    }
  }

  /** A small copy of a finished frame, read back for the scopes. */
  private readScopes(src: Target, done: NonNullable<FrameScene['onScopes']>) {
    const gl = this.gl
    const w = Math.min(SCOPE_WIDTH, src.width)
    const h = Math.max(1, Math.round((src.height * w) / src.width))
    const t = this.target('scope', w, h)
    this.bindOutput(t)
    this.composite(src, false)
    const pixels = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    done(pixels, w, h)
  }

  /**
   * Draws the frame into `final` (null: the canvas). With `keep`, the frame
   * is drawn offscreen and that target returned, so it can be read again.
   */
  private frameInto(scene: FrameScene, final: Target | null, keep = false): Target | null {
    const gl = this.gl
    const W = this.canvas.width
    const H = this.canvas.height

    // Effect segments, blend modes and stencils read the frame drawn so far:
    // draw it offscreen, then copy it out.
    const offscreen =
      keep || scene.layers.some((l) => l.kind === 'effect' || l.kind === 'adjust' || l.mix)
    let out: Target | null = offscreen ? this.target('accA', W, H) : final

    const bg = scene.background
    const [r, g, b] = bg.kind === 'color' ? hexToRgb(bg.color) : [0, 0, 0]
    this.bindOutput(out)
    gl.clearColor(r, g, b, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (scene.checker) {
      this.activate(this.checker)
      gl.bindVertexArray(this.quad)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    // Blurred background: the bottom picture, covering the frame, small and soft.
    // A masked clip shows only part of itself: blurring all of it behind would undo the mask.
    const bottom = layerClips(scene.layers).find((l) => l.clip.kind !== 'text')
    const masked = !!bottom && (bottom.clip.mask?.kind ?? 'none') !== 'none'
    if (bg.kind === 'blur' && bottom && !masked && !scene.checker) {
      const small = this.target(
        'small',
        Math.max(2, Math.round(W / BLUR_DOWNSCALE)),
        Math.max(2, Math.round(H / BLUR_DOWNSCALE)),
      )
      this.bindOutput(small)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (this.drawClip(scene, bottom, { cover: true })) {
        this.bindOutput(out)
        const p = this.blur
        this.activate(p)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, small.tex)
        gl.uniform1i(this.u(p, 'u_tex'), 0)
        gl.uniform2f(this.u(p, 'u_texel'), 1 / small.width, 1 / small.height)
        gl.uniform1f(this.u(p, 'u_dim'), 0.55)
        gl.bindVertexArray(this.quad)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
    }

    for (const layer of scene.layers) {
      if (layer.kind === 'effect') {
        if (!out || out === final) continue
        const next = this.target(out === this.targets.accA ? 'accB' : 'accA', W, H)
        this.applyEffect(scene, out, next, layer.effect, false)
        out = next
        continue
      }
      if (layer.kind === 'adjust') {
        if (!out || out === final || this.noColor) continue
        const next = this.target(out === this.targets.accA ? 'accB' : 'accA', W, H)
        this.applyAdjust(out, next, layer.color, scene.time ?? layer.time)
        out = next
        continue
      }
      if (!layer.mix || !out || out === final) {
        this.drawPicture(scene, layer, out)
        continue
      }
      // Blend mode or stencil: the layer alone, then mixed with the frame so far.
      const src = this.target('layer', W, H)
      this.bindOutput(src)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      this.drawPicture(scene, layer, src)
      const stencil = layer.mix.stencil
      let stencilTarget: Target | null = null
      if (stencil) {
        stencilTarget = this.target('stencil', W, H)
        this.bindOutput(stencilTarget)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        if (stencil.layer) this.drawPicture(scene, stencil.layer, stencilTarget)
      }
      const next = this.target(out === this.targets.accA ? 'accB' : 'accA', W, H)
      this.bindOutput(next)
      gl.disable(gl.BLEND)
      const p = this.blend
      this.activate(p)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, src.tex)
      gl.uniform1i(this.u(p, 'u_src'), 0)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, out.tex)
      gl.uniform1i(this.u(p, 'u_backdrop'), 1)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, stencilTarget?.tex ?? this.blank)
      gl.uniform1i(this.u(p, 'u_stencil'), 2)
      gl.uniform1i(this.u(p, 'u_mode'), blendById(layer.mix.blend).code)
      gl.uniform1i(this.u(p, 'u_stencilUse'), stencil ? (stencil.use === 'alpha' ? 1 : 2) : 0)
      gl.uniform1i(this.u(p, 'u_stencilInvert'), stencil?.invert ? 1 : 0)
      gl.bindVertexArray(this.quad)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.activeTexture(gl.TEXTURE0)
      gl.enable(gl.BLEND)
      out = next
    }

    if (out && out !== final) {
      this.bindOutput(final)
      this.composite(out, false)
      return out
    }
    return null
  }

  /**
   * Frees textures and framebuffers. The canvas keeps its context unless
   * `loseContext` is set: a canvas has one context for life, so losing it
   * would break a later Compositor on the same canvas (React StrictMode
   * mounts the preview twice). Only canvases that are thrown away lose it.
   */
  dispose({ loseContext = false } = {}) {
    const gl = this.gl
    for (const tex of this.textures.values()) gl.deleteTexture(tex)
    this.textures.clear()
    for (const tex of this.penTextures.values()) gl.deleteTexture(tex)
    this.penTextures.clear()
    this.pens.clear(() => {})
    for (const tex of this.masks.values()) gl.deleteTexture(tex)
    this.masks.clear()
    gl.deleteTexture(this.blank)
    gl.deleteTexture(this.curves)
    gl.deleteTexture(this.blank3d)
    for (const tex of this.luts.values()) gl.deleteTexture(tex)
    this.luts.clear()
    for (const t of Object.values(this.targets)) {
      if (!t) continue
      gl.deleteFramebuffer(t.fbo)
      gl.deleteTexture(t.tex)
    }
    this.targets = {}
    if (loseContext) gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
