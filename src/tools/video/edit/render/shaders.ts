/**
 * GLSL for the compositor. Textures of media are straight alpha; everything
 * rendered (framebuffers, the canvas) is premultiplied.
 */

/** Unit quad (-0.5..0.5) placed by a matrix; uv follows the flips. */
export const clipVertex = `#version 300 es
in vec2 a_pos;
uniform mat3 u_matrix;
uniform vec2 u_flip;
out vec2 v_uv;
void main() {
  vec3 p = u_matrix * vec3(a_pos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
  v_uv = a_pos * u_flip + 0.5;
}`

/**
 * Samples a picture, removes its background (chroma key or AI mask), then
 * runs the color filter. u_view (preview only): 0 result, 1 matte (the
 * kept opacity in grey), 2 original (no removal).
 */
export const clipFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_opacity;
uniform int u_removal;
uniform int u_view;
uniform vec3 u_keyColor;
uniform int u_keyChannel;
uniform float u_similarity;
uniform float u_smoothness;
uniform float u_spill;
uniform sampler2D u_maskA;
uniform sampler2D u_maskB;
uniform float u_maskMix;
uniform float u_maskEdge;
uniform float u_maskSoft;
uniform bool u_filter;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temperature;
uniform float u_tint;
uniform float u_hue;
uniform float u_sepia;
uniform float u_fade;
uniform float u_vignette;
uniform vec3 u_shadows;
uniform vec3 u_highlights;
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

vec2 chromaOf(vec3 c) {
  return vec2(dot(c, vec3(-0.168736, -0.331264, 0.5)), dot(c, vec3(0.5, -0.418688, -0.081312)));
}

void main() {
  vec4 tex = texture(u_tex, v_uv);
  vec3 c = tex.rgb;
  float keep = 1.0;
  int removal = u_view == 2 ? 0 : u_removal;
  if (removal == 1) {
    float d = length(chromaOf(c) - chromaOf(u_keyColor)) * 2.0;
    float lo = u_similarity * 0.5;
    keep = smoothstep(lo, lo + u_smoothness * 0.5 + 0.001, d);
    // Spill: the screen's channel may not exceed the other two.
    float limit = u_keyChannel == 1 ? max(c.r, c.b) : u_keyChannel == 2 ? max(c.r, c.g) : max(c.g, c.b);
    vec3 fixedC = c;
    if (u_keyChannel == 0) fixedC.r = min(c.r, limit);
    else if (u_keyChannel == 1) fixedC.g = min(c.g, limit);
    else fixedC.b = min(c.b, limit);
    c = mix(c, fixedC, u_spill);
  } else if (removal == 2) {
    float m = mix(texture(u_maskA, v_uv).r, texture(u_maskB, v_uv).r, u_maskMix);
    float center = 0.5 - u_maskEdge * 0.4;
    float width = 0.02 + u_maskSoft * 0.5;
    keep = smoothstep(center - width * 0.5, center + width * 0.5, m);
  }
  if (u_view == 1 && u_removal != 0) {
    float k = keep * tex.a;
    outColor = vec4(vec3(k), 1.0);
    return;
  }
  tex.a *= keep;
  if (u_filter) {
    c += u_brightness;
    c = (c - 0.5) * u_contrast + 0.5;
    c += vec3(u_temperature * 0.12, u_temperature * 0.02, -u_temperature * 0.12);
    c += vec3(u_tint * 0.06, -u_tint * 0.08, u_tint * 0.06);
    c = mix(vec3(dot(c, LUMA)), c, u_saturation);
    if (u_hue != 0.0) c = hueRotate(c, radians(u_hue));
    vec3 sep = vec3(
      dot(c, vec3(0.393, 0.769, 0.189)),
      dot(c, vec3(0.349, 0.686, 0.168)),
      dot(c, vec3(0.272, 0.534, 0.131)));
    c = mix(c, sep, u_sepia);
    float l = clamp(dot(c, LUMA), 0.0, 1.0);
    c += u_shadows * (1.0 - l) + u_highlights * l;
    c = u_fade * 0.3 + c * (1.0 - u_fade * 0.3);
    float v = 1.0 - smoothstep(0.35, 0.8, length(v_uv - 0.5));
    c *= mix(1.0, v, u_vignette);
    c = clamp(c, 0.0, 1.0);
  }
  float a = tex.a * u_opacity;
  outColor = vec4(c * a, a);
}`

/** Full-frame quad for passes that read framebuffers. */
export const screenVertex = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  gl_Position = vec4(a_pos * 2.0, 0.0, 1.0);
  v_uv = a_pos + 0.5;
}`

/** 9-tap box blur and darkening, for the blurred background. */
export const blurFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform float u_dim;
out vec4 outColor;
void main() {
  vec4 sum = vec4(0.0);
  for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++)
      sum += texture(u_tex, v_uv + vec2(float(i), float(j)) * u_texel);
  vec4 c = sum / 9.0;
  outColor = vec4(c.rgb * u_dim, c.a);
}`

/**
 * Mixes the outgoing (from) and incoming (to) layers. u_type is the
 * transition's shader number; u_p its eased progress; u_ratio the frame's
 * width / height, so round shapes stay round. uv.y = 0 is the bottom.
 */
export const transitionFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_from;
uniform sampler2D u_to;
uniform float u_p;
uniform int u_type;
uniform float u_ratio;
out vec4 outColor;

const float PI = 3.14159265;

bool outside(vec2 uv) { return uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0; }
vec4 A(vec2 uv) { return outside(uv) ? vec4(0.0) : texture(u_from, uv); }
vec4 B(vec2 uv) { return outside(uv) ? vec4(0.0) : texture(u_to, uv); }
float edge(float x) { return smoothstep(-0.003, 0.003, x); }
vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }
vec4 dip(vec4 a, vec4 b, vec4 k, float p) { return p < 0.5 ? mix(a, k, p * 2.0) : mix(k, b, p * 2.0 - 1.0); }

void main() {
  vec2 uv = v_uv;
  float p = u_p;
  vec4 a = A(uv);
  vec4 b = B(uv);
  vec4 o;
  if (u_type == 1) o = mix(a, b, p);
  else if (u_type == 2) o = dip(a, b, vec4(0.0, 0.0, 0.0, 1.0), p);
  else if (u_type == 3) o = dip(a, b, vec4(1.0), p);
  else if (u_type == 4) o = dip(a, b, vec4(0.66, 0.33, 0.97, 1.0), p);
  else if (u_type == 5) {
    o = mix(a, b, smoothstep(0.4, 0.6, p));
    o.rgb = mix(o.rgb, vec3(o.a), sin(p * PI) * 0.9);
  }
  else if (u_type == 6) { float x0 = 1.0 - p; o = uv.x >= x0 ? B(vec2(uv.x - x0, uv.y)) : a; }
  else if (u_type == 7) { o = uv.x < p ? B(vec2(uv.x + 1.0 - p, uv.y)) : a; }
  else if (u_type == 8) { o = uv.y < p ? B(vec2(uv.x, uv.y + 1.0 - p)) : a; }
  else if (u_type == 9) { float y0 = 1.0 - p; o = uv.y >= y0 ? B(vec2(uv.x, uv.y - y0)) : a; }
  else if (u_type == 10) { float x = uv.x + p; o = x < 1.0 ? A(vec2(x, uv.y)) : B(vec2(x - 1.0, uv.y)); }
  else if (u_type == 11) { float x = uv.x - p; o = x >= 0.0 ? A(vec2(x, uv.y)) : B(vec2(x + 1.0, uv.y)); }
  else if (u_type == 12) o = mix(a, b, edge(uv.x - (1.0 - p)));
  else if (u_type == 13) o = mix(a, b, edge(p - uv.x));
  else if (u_type == 14) o = mix(a, b, edge(p - uv.y));
  else if (u_type == 15) o = mix(a, b, edge(uv.y - (1.0 - p)));
  else if (u_type == 16) o = mix(a, b, edge(p * 2.0 - (uv.x + 1.0 - uv.y)));
  else if (u_type == 17) {
    vec2 d = uv - 0.5;
    d.x *= u_ratio;
    float turn = fract(atan(d.x, d.y) / (2.0 * PI) + 1.0);
    o = mix(a, b, edge(p - turn));
  }
  else if (u_type == 18) o = mix(a, b, edge(p - fract(uv.x * 8.0)));
  else if (u_type == 19) o = mix(a, b, edge(p * 0.5 - abs(uv.x - 0.5)));
  else if (u_type == 20 || u_type == 21) {
    vec2 d = uv - 0.5;
    d.x *= u_ratio;
    float far = length(vec2(0.5 * u_ratio, 0.5));
    float r = length(d);
    o = u_type == 20 ? mix(a, b, edge(p * far - r)) : mix(a, b, edge(r - (1.0 - p) * far));
  }
  else if (u_type == 22) { vec2 d = abs(uv - 0.5); o = mix(a, b, edge(p * 1.05 - (d.x + d.y))); }
  else if (u_type == 23) {
    vec2 q = (uv - vec2(0.5, 0.42)) / max(p * 1.6, 0.001);
    q.x *= u_ratio;
    float k = q.y * 1.2 - sqrt(abs(q.x)) * 0.8;
    float h = q.x * q.x + k * k;
    o = mix(a, b, edge(0.25 - h));
  }
  else if (u_type == 24) o = mix(A(0.5 + (uv - 0.5) / (1.0 + p)), b, smoothstep(0.2, 1.0, p));
  else if (u_type == 25) o = over(B(0.5 + (uv - 0.5) / max(p, 0.001)), a);
  else if (u_type == 26) {
    vec2 d = uv - 0.5;
    d.x *= u_ratio;
    d = rot(d, (1.0 - p) * PI * 2.0) / max(p, 0.001);
    d.x /= u_ratio;
    o = over(B(d + 0.5), a);
  }
  else if (u_type == 27) {
    float w = abs(1.0 - p * 2.0);
    vec2 q = vec2((uv.x - 0.5) / max(w, 0.001) + 0.5, uv.y);
    o = p < 0.5 ? A(q) : B(q);
  }
  else if (u_type == 28) {
    float split = 1.0 - p;
    if (uv.x < split) {
      float u = uv.x / max(split, 0.001);
      o = A(vec2(u, (uv.y - 0.5) * (1.0 + 0.3 * p * u) + 0.5));
      o.rgb *= 1.0 - 0.5 * p;
    } else {
      float u = (uv.x - split) / max(p, 0.001);
      o = B(vec2(u, (uv.y - 0.5) * (1.0 + 0.3 * (1.0 - p) * (1.0 - u)) + 0.5));
      o.rgb *= 0.5 + 0.5 * p;
    }
  }
  else if (u_type == 29) {
    float r = sin(p * PI) * 0.012;
    vec4 sa = vec4(0.0);
    vec4 sb = vec4(0.0);
    for (int i = -2; i <= 2; i++)
      for (int j = -2; j <= 2; j++) {
        vec2 off = vec2(float(i), float(j)) * r;
        sa += A(uv + off);
        sb += B(uv + off);
      }
    o = mix(sa, sb, p) / 25.0;
  }
  else if (u_type == 30) {
    float s = sin(p * PI);
    float row = floor(uv.y * 24.0);
    float n = fract(sin(row * 12.9898 + floor(p * 12.0) * 78.233) * 43758.5453);
    vec2 off = vec2((n - 0.5) * 0.12 * s, 0.0);
    float k = step(0.5, p);
    vec4 base = mix(A(uv + off), B(uv + off), k);
    vec4 red = mix(A(uv + off + vec2(0.012 * s, 0.0)), B(uv + off + vec2(0.012 * s, 0.0)), k);
    o = vec4(red.r, base.g, base.b, base.a);
  }
  else o = mix(a, b, p);
  outColor = o;
}`

/** Grey checkerboard behind the pictures, to show what is transparent (preview only). */
export const checkerFragment = `#version 300 es
precision highp float;
out vec4 outColor;
void main() {
  vec2 cell = floor(gl_FragCoord.xy / 12.0);
  float on = mod(cell.x + cell.y, 2.0);
  outColor = vec4(vec3(mix(0.24, 0.32, on)), 1.0);
}`
