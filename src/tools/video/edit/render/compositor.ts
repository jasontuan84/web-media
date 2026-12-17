/**
 * WebGL2 compositor: draws the layers of one frame (pictures with transform,
 * filter and opacity, transitions between two clips, the background) into
 * its canvas. The preview and the export each own one, so both run the same
 * code and show the same frame.
 */
import { isNeutral, resolveFilter } from '../filters'
import type { VClip } from '../project'
import type { Layer } from '../scene'
import type { BackgroundKind } from '../settings'
import { boxOf, fillScale, identityTransform, quadMatrix, type Size } from '../transform'
import { blurFragment, clipFragment, clipVertex, screenVertex, transitionFragment } from './shaders'

export type PictureSource = HTMLVideoElement | ImageBitmap | HTMLCanvasElement | HTMLImageElement

export interface FrameScene {
  frame: Size
  layers: Layer[]
  background: { kind: BackgroundKind; color: string }
  /** The picture to draw for a clip, or null while it is not ready. */
  pictureOf: (clip: VClip) => PictureSource | null
  /** Natural size of a clip's media. */
  sizeOf: (clip: VClip) => Size | undefined
}

type Program = { program: WebGLProgram; uniforms: Map<string, WebGLUniformLocation | null> }

interface Target {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  width: number
  height: number
}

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
  private quad: WebGLVertexArrayObject
  private textures = new Map<PictureSource, WebGLTexture>()
  private targets: { from?: Target; to?: Target; small?: Target } = {}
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

  private target(key: 'from' | 'to' | 'small', width: number, height: number): Target {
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

  /** Drops the texture of a source that is gone. */
  forget(source: PictureSource) {
    const tex = this.textures.get(source)
    if (tex) this.gl.deleteTexture(tex)
    this.textures.delete(source)
  }

  /** Draws one clip's picture into the bound framebuffer. */
  private drawClip(scene: FrameScene, clip: VClip, opts: { cover?: boolean } = {}): boolean {
    const gl = this.gl
    const source = scene.pictureOf(clip)
    const size = scene.sizeOf(clip)
    if (!source || !size) return false
    const tex = this.texture(source)
    if (!tex) return false
    const p = this.clip
    this.activate(p)
    const t = opts.cover
      ? { ...identityTransform, scale: fillScale(size, scene.frame) }
      : clip.transform
    const box = boxOf(t, size, scene.frame)
    gl.uniformMatrix3fv(this.u(p, 'u_matrix'), false, quadMatrix(box, scene.frame))
    gl.uniform2f(this.u(p, 'u_flip'), t.flipX ? -1 : 1, t.flipY ? -1 : 1)
    gl.uniform1f(this.u(p, 'u_opacity'), opts.cover ? 1 : t.opacity)
    const filtered = !isNeutral(clip.filter)
    gl.uniform1i(this.u(p, 'u_filter'), filtered ? 1 : 0)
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
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(this.u(p, 'u_tex'), 0)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    return true
  }

  private bindOutput(target: Target | null) {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null)
    gl.viewport(0, 0, target?.width ?? this.canvas.width, target?.height ?? this.canvas.height)
  }

  /** Draws the whole frame. */
  render(scene: FrameScene) {
    const gl = this.gl
    const W = this.canvas.width
    const H = this.canvas.height
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    const bg = scene.background
    const [r, g, b] = bg.kind === 'color' ? hexToRgb(bg.color) : [0, 0, 0]
    this.bindOutput(null)
    gl.clearColor(r, g, b, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)

    // Blurred background: the bottom picture, covering the frame, small and soft.
    const bottom = scene.layers[0]
    if (bg.kind === 'blur' && bottom) {
      const clip = bottom.kind === 'clip' ? bottom.clip : bottom.from.clip
      const small = this.target(
        'small',
        Math.max(2, Math.round(W / BLUR_DOWNSCALE)),
        Math.max(2, Math.round(H / BLUR_DOWNSCALE)),
      )
      this.bindOutput(small)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (this.drawClip(scene, clip, { cover: true })) {
        this.bindOutput(null)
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
      this.bindOutput(null)
    }

    for (const layer of scene.layers) {
      if (layer.kind === 'clip') {
        this.drawClip(scene, layer.clip)
        continue
      }
      const from = this.target('from', W, H)
      const to = this.target('to', W, H)
      for (const [target, side] of [
        [from, layer.from],
        [to, layer.to],
      ] as const) {
        this.bindOutput(target)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        this.drawClip(scene, side.clip)
      }
      this.bindOutput(null)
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
    for (const t of Object.values(this.targets)) {
      if (!t) continue
      gl.deleteFramebuffer(t.fbo)
      gl.deleteTexture(t.tex)
    }
    this.targets = {}
    if (loseContext) gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
