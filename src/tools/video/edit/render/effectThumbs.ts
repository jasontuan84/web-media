/**
 * Effect library pictures: one small shared WebGL canvas draws any effect
 * over a sample scene, for still thumbnails (cached) and the moving
 * picture of a hovered tile. One context for all 30 tiles.
 */
import { effectUniforms, newEffect } from '../effects'
import { effectFragment, screenVertex } from './shaders'

const W = 192
const H = 108
/** Seconds a tile loops through when hovered. */
const LOOP = 3

/** A dusky landscape with a sun, hills and a few stars. */
function sampleScene(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  if (!g) return c
  const sky = g.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#2b1055')
  sky.addColorStop(0.55, '#d53369')
  sky.addColorStop(1, '#fbb03b')
  g.fillStyle = sky
  g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgba(255,255,255,0.8)'
  for (const [x, y] of [
    [20, 12],
    [48, 24],
    [150, 10],
    [172, 30],
    [100, 8],
  ])
    g.fillRect(x, y, 1.5, 1.5)
  g.fillStyle = '#ffe29a'
  g.beginPath()
  g.arc(128, 62, 16, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#5b1a5e'
  g.beginPath()
  g.moveTo(0, 80)
  g.lineTo(40, 58)
  g.lineTo(80, 78)
  g.lineTo(120, 64)
  g.lineTo(170, 84)
  g.lineTo(W, 72)
  g.lineTo(W, H)
  g.lineTo(0, H)
  g.fill()
  g.fillStyle = '#2a0b34'
  g.beginPath()
  g.moveTo(0, 96)
  g.lineTo(60, 82)
  g.lineTo(110, 94)
  g.lineTo(160, 86)
  g.lineTo(W, 98)
  g.lineTo(W, H)
  g.lineTo(0, H)
  g.fill()
  return c
}

class EffectThumbs {
  readonly canvas = document.createElement('canvas')
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private uniforms = new Map<string, WebGLUniformLocation | null>()
  private cache = new Map<string, string>()

  constructor() {
    this.canvas.width = W
    this.canvas.height = H
    const gl = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true })
    if (!gl) throw new Error('WebGL2 is not available.')
    this.gl = gl
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)
      if (!s) throw new Error('Could not create a shader.')
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${gl.getShaderInfoLog(s)}`)
      return s
    }
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, screenVertex))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, effectFragment))
    gl.bindAttribLocation(program, 0, 'a_pos')
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error('Effect shader failed to link.')
    this.program = program
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]),
      gl.STATIC_DRAW,
    )
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    // The effect shader has the top of the picture at v = 1.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sampleScene())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  private u(name: string) {
    if (!this.uniforms.has(name))
      this.uniforms.set(name, this.gl.getUniformLocation(this.program, name))
    return this.uniforms.get(name) ?? null
  }

  /** Draws an effect `time` seconds into its loop. */
  draw(effectId: string, time: number) {
    const gl = this.gl
    const u = effectUniforms(newEffect(effectId), time % LOOP, LOOP)
    gl.viewport(0, 0, W, H)
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGLRenderingContext.useProgram
    gl.useProgram(this.program)
    gl.uniform1i(this.u('u_tex'), 0)
    gl.uniform1i(this.u('u_type'), u?.type ?? 0)
    gl.uniform1f(this.u('u_time'), u?.time ?? 0)
    gl.uniform1f(this.u('u_progress'), u?.progress ?? 0)
    gl.uniform1f(this.u('u_strength'), u?.strength ?? 0)
    gl.uniform4f(this.u('u_params'), ...(u?.params ?? [0, 0, 0, 0]))
    gl.uniform1f(this.u('u_seed'), 1)
    gl.uniform1f(this.u('u_ratio'), W / H)
    gl.uniform2f(this.u('u_texel'), 1 / W, 1 / H)
    gl.uniform1i(this.u('u_clipOnly'), 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  /** A still of the effect, well into its loop. */
  thumb(effectId: string): string {
    let url = this.cache.get(effectId)
    if (!url) {
      this.draw(effectId, 1.4)
      url = this.canvas.toDataURL('image/jpeg', 0.85)
      this.cache.set(effectId, url)
    }
    return url
  }
}

let shared: EffectThumbs | null | undefined

/** The shared renderer, or null where WebGL2 is missing. */
export function effectThumbs(): EffectThumbs | null {
  if (shared === undefined) {
    try {
      shared = new EffectThumbs()
    } catch {
      shared = null
    }
  }
  return shared
}

export const THUMB_SIZE = { width: W, height: H }
