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
out vec2 v_box;
void main() {
  vec3 p = u_matrix * vec3(a_pos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
  v_uv = a_pos * u_flip + 0.5;
  // The clip's box, unflipped: masks stay put when the picture flips. y = 0 is the top.
  v_box = a_pos + 0.5;
}`

/**
 * Samples a picture, removes its background (chroma key or AI mask), then
 * runs the color filter. u_view (preview only): 0 result, 1 matte (the
 * kept opacity in grey), 2 original (no removal).
 */
export const clipFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_box;
uniform sampler2D u_tex;
uniform float u_opacity;
// Clip mask: 0 none, 1 shape, 2 media. See mask.ts.
uniform int u_clipMask;
uniform bool u_maskInvert;
uniform vec2 u_boxSize;
uniform int u_shape;
uniform vec2 u_shapeCenter;
uniform vec2 u_shapeSize;
uniform float u_shapeAngle;
uniform float u_shapeFeather;
uniform float u_shapeRound;
uniform float u_shapeExpand;
uniform float u_shapePoints;
uniform sampler2D u_matte;
uniform int u_matteUse;
uniform vec2 u_matteScale;
uniform float u_matteContrast;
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
// Adjust (color.ts): every slider -1..1 but exposure (stops).
uniform bool u_adjust;
uniform vec4 u_light;   // exposure, contrast, highlights, shadows
uniform vec4 u_tone;    // whites, blacks, clarity, dehaze
uniform vec4 u_wb;      // temperature, tint, vibrance, saturation
uniform vec4 u_detail;  // sharpen, vignette, grain
uniform float u_grainSeed;
uniform bool u_curvesOn;
uniform sampler2D u_curves;
uniform bool u_hslOn;
uniform vec3 u_hsl[8];
uniform bool u_wheelsOn;
uniform vec4 u_wheels[3];
uniform float u_lutMix;
uniform float u_lutSize;
uniform highp sampler3D u_lut;
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

float bell(float x, float c, float w) {
  float d = (x - c) / w;
  return exp(-d * d);
}

float grainHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

/** Basic: exposure, white balance, contrast, tones, clarity, dehaze, vibrance, saturation. */
vec3 adjustBasic(vec3 c, float localL) {
  c *= exp2(u_light.x);
  // White balance as channel gains, kept at the same brightness.
  vec3 gain = vec3(1.0 + 0.25 * u_wb.x, 1.0 - 0.25 * u_wb.y, 1.0 - 0.25 * u_wb.x);
  c *= gain / dot(gain, LUMA);
  float l = clamp(dot(c, LUMA), 0.0, 1.0);
  // Tones: each slider lifts or lowers its own part of the range.
  float dl = u_tone.y * 0.18 * bell(l, 0.0, 0.18)
    + u_light.w * 0.28 * bell(l, 0.25, 0.2)
    + u_light.z * 0.28 * bell(l, 0.75, 0.2)
    + u_tone.x * 0.18 * bell(l, 1.0, 0.18);
  c += dl;
  // Contrast around mid grey, softer at the ends.
  c = mix(c, (c - 0.5) * (1.0 + u_light.y) + 0.5, 1.0 - 0.3 * abs(u_light.y));
  // Clarity: local contrast in the midtones.
  l = clamp(dot(c, LUMA), 0.0, 1.0);
  // Capped, so strong edges get no bright or dark halo.
  c += clamp(l - localL, -0.12, 0.12) * u_tone.z * 0.8 * (4.0 * l * (1.0 - l));
  // Dehaze: take away (or add) a veil of light.
  if (u_tone.w > 0.0) {
    float k = u_tone.w * 0.35;
    c = (c - k * 0.35) / (1.0 - k * 0.35);
    c = mix(vec3(dot(c, LUMA)), c, 1.0 + u_tone.w * 0.35);
  } else if (u_tone.w < 0.0) {
    c = mix(c, vec3(0.78), -u_tone.w * 0.45);
  }
  // Vibrance: saturation that spares the colors already strong.
  l = dot(c, LUMA);
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1.0 + u_wb.z * (1.0 - clamp(sat, 0.0, 1.0)));
  c = mix(vec3(l), c, 1.0 + u_wb.w);
  return c;
}

vec3 adjustCurves(vec3 c) {
  vec3 x = clamp(c, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0;
  // The luma (RGB) curve on each channel, then each channel's own.
  vec3 l = vec3(texture(u_curves, vec2(x.r, 0.5)).a, texture(u_curves, vec2(x.g, 0.5)).a, texture(u_curves, vec2(x.b, 0.5)).a);
  l = l * (255.0 / 256.0) + 0.5 / 256.0;
  return vec3(texture(u_curves, vec2(l.r, 0.5)).r, texture(u_curves, vec2(l.g, 0.5)).g, texture(u_curves, vec2(l.b, 0.5)).b);
}

vec3 adjustWheels(vec3 c) {
  float l = clamp(dot(c, LUMA), 0.0, 1.0);
  float ws = (1.0 - l) * (1.0 - l);
  float wm = 4.0 * l * (1.0 - l);
  float wh = l * l;
  c += u_wheels[0].rgb * 0.35 * ws + u_wheels[1].rgb * 0.3 * wm + u_wheels[2].rgb * 0.35 * wh;
  c += u_wheels[0].a * 0.3 * ws + u_wheels[1].a * 0.25 * wm + u_wheels[2].a * 0.3 * wh;
  return c;
}

/** HSL: the two bands around the hue share it (see color.ts bandWeights). */
vec3 adjustHsl(vec3 c) {
  vec3 hsv = rgb2hsv(clamp(c, 0.0, 1.0));
  float h = hsv.x * 360.0;
  float centers[9] = float[9](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 270.0, 300.0, 360.0);
  vec3 a = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    if (h >= centers[i] && h < centers[i + 1]) {
      float t = (h - centers[i]) / (centers[i + 1] - centers[i]);
      t = t * t * (3.0 - 2.0 * t);
      int j = i == 7 ? 0 : i + 1;
      a = mix(u_hsl[i], u_hsl[j], t);
    }
  }
  // Greys have no hue: leave them be.
  float k = smoothstep(0.02, 0.2, hsv.y);
  hsv.x = fract(hsv.x + a.x * k * (30.0 / 360.0) + 1.0);
  hsv.y = clamp(hsv.y * (1.0 + a.y * k), 0.0, 1.0);
  vec3 o = hsv2rgb(hsv);
  return o + a.z * k * 0.3 * hsv.y;
}

vec3 adjustLut(vec3 c) {
  vec3 x = clamp(c, 0.0, 1.0) * ((u_lutSize - 1.0) / u_lutSize) + 0.5 / u_lutSize;
  return mix(c, texture(u_lut, x).rgb, u_lutMix);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdPolygon(vec2 p, float r, float n) {
  float an = 3.14159265 / n;
  float a = atan(p.x, -p.y);
  float bn = mod(a + an, 2.0 * an) - an;
  return length(p) * cos(bn) - r * cos(an);
}

float sdStar(vec2 p, float r, float n) {
  // Five-point look for any n: inner radius 0.45 r.
  float an = 3.14159265 / n;
  float a = atan(p.x, -p.y);
  float bn = mod(a, 2.0 * an) - an;
  vec2 q = length(p) * vec2(cos(bn), abs(sin(bn)));
  vec2 tip = vec2(r, 0.0);
  vec2 inner = 0.45 * r * vec2(cos(an), sin(an));
  vec2 e = inner - tip;
  vec2 w = q - tip;
  float h = clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
  float d = length(w - e * h);
  return (e.x * w.y - e.y * w.x) > 0.0 ? -d : d;
}

float sdHeart(vec2 p) {
  // Unit heart, point at y = -0.5, top at y = 0.5 (y up).
  p.y += 0.5;
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  vec2 a = p - vec2(0.0, 1.0);
  vec2 b = p - 0.5 * max(p.x + p.y, 0.0);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}

/** How much of the clip shows at this point of its box, 0..1. */
float clipMask() {
  if (u_clipMask == 0) return 1.0;
  float m = 1.0;
  if (u_clipMask == 1) {
    // Pixels from the shape's center, turned with it; y down.
    vec2 p = (v_box - 0.5 - u_shapeCenter) * u_boxSize;
    float ca = cos(u_shapeAngle), sa = sin(u_shapeAngle);
    p = vec2(ca * p.x + sa * p.y, -sa * p.x + ca * p.y);
    vec2 h = max(u_shapeSize * u_boxSize * 0.5, vec2(0.5));
    float r = min(h.x, h.y);
    float d;
    if (u_shape == 0) d = sdRoundBox(p, h, 0.0);
    else if (u_shape == 1) d = sdRoundBox(p, h, u_shapeRound * r);
    else if (u_shape == 2) d = (length(p / h) - 1.0) * r;
    else if (u_shape == 3) { d = p.y; r = max(u_boxSize.x, u_boxSize.y) * 0.25; }
    else if (u_shape == 4) { d = abs(p.y) - h.y; r = max(h.y, 0.5); }
    else {
      // Round shapes drawn square, then stretched to the box's ratio.
      vec2 q = p * r / h;
      if (u_shape == 5) d = sdHeart(vec2(q.x, -q.y) / (2.0 * r)) * 2.0 * r;
      else if (u_shape == 6) d = sdStar(q, r, u_shapePoints);
      else d = sdPolygon(q, r, u_shapePoints);
    }
    d -= u_shapeExpand * r;
    float f = max(1.0, u_shapeFeather * r);
    m = 1.0 - smoothstep(-f * 0.5, f * 0.5, d);
  } else if (u_clipMask == 2) {
    vec2 uv = 0.5 + (v_box - 0.5) * u_matteScale;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) m = 0.0;
    else {
      vec4 t = texture(u_matte, uv);
      m = u_matteUse == 1 ? t.a : dot(t.rgb, LUMA) * t.a;
      m = clamp((m - 0.5) * (1.0 + u_matteContrast * 6.0) + 0.5, 0.0, 1.0);
    }
  }
  return u_maskInvert ? 1.0 - m : m;
}

vec2 chromaOf(vec3 c) {
  return vec2(dot(c, vec3(-0.168736, -0.331264, 0.5)), dot(c, vec3(0.5, -0.418688, -0.081312)));
}

void main() {
  vec4 tex = texture(u_tex, v_uv);
  vec3 c = tex.rgb;
  // Adjust's sharpen and clarity compare each pixel with its neighbors.
  vec3 sharpDelta = vec3(0.0);
  float localL = 0.0;
  if (u_adjust && (u_detail.x != 0.0 || u_tone.z != 0.0)) {
    vec2 px = 1.0 / vec2(textureSize(u_tex, 0));
    if (u_detail.x != 0.0) {
      vec3 near = (texture(u_tex, v_uv + vec2(px.x, 0.0)).rgb + texture(u_tex, v_uv - vec2(px.x, 0.0)).rgb
        + texture(u_tex, v_uv + vec2(0.0, px.y)).rgb + texture(u_tex, v_uv - vec2(0.0, px.y)).rgb) * 0.25;
      // Below a small threshold the difference is noise or 8-bit steps: left alone.
      vec3 d = c - near;
      sharpDelta = sign(d) * max(abs(d) - 0.004, 0.0) * u_detail.x * 1.4;
    }
    if (u_tone.z != 0.0) {
      vec2 r = max(px * 10.0, vec2(0.004));
      float sum = 0.0;
      // Two rings, the inner one turned half a step: a smooth enough local average.
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398;
        sum += dot(texture(u_tex, v_uv + vec2(cos(a), sin(a)) * r).rgb, LUMA);
        sum += dot(texture(u_tex, v_uv + vec2(cos(a + 0.3927), sin(a + 0.3927)) * r * 0.5).rgb, LUMA);
      }
      localL = clamp(sum / 16.0 * exp2(u_light.x), 0.0, 1.0);
    }
  }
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
  if (u_adjust) {
    c += sharpDelta;
    c = adjustBasic(c, localL);
  }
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
  if (u_adjust) {
    if (u_curvesOn) c = adjustCurves(c);
    if (u_wheelsOn) c = adjustWheels(c);
    if (u_hslOn) c = adjustHsl(c);
    if (u_lutMix > 0.0) c = adjustLut(c);
    if (u_detail.y != 0.0) {
      float d = smoothstep(0.3, 0.85, length(v_uv - 0.5));
      c = u_detail.y < 0.0 ? c * (1.0 + u_detail.y * 0.85 * d) : mix(c, vec3(1.0), u_detail.y * 0.7 * d);
    }
    if (u_detail.z > 0.0) {
      float n = grainHash(floor(v_uv * vec2(textureSize(u_tex, 0))) + u_grainSeed * 17.31) - 0.5;
      float l = clamp(dot(c, LUMA), 0.0, 1.0);
      c += n * u_detail.z * 0.09 * (0.35 + 4.0 * l * (1.0 - l));
    }
    c = clamp(c, 0.0, 1.0);
  }
  float a = tex.a * u_opacity * clipMask();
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

/**
 * Puts one layer (u_src, premultiplied) on the frame so far (u_backdrop)
 * with a blend mode (codes in mask.ts), through an optional stencil
 * (u_stencil: the channel above, by alpha or luma). Writes the new frame.
 */
export const blendFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_src;
uniform sampler2D u_backdrop;
uniform sampler2D u_stencil;
uniform int u_mode;
// 0 none, 1 alpha, 2 luma
uniform int u_stencilUse;
uniform bool u_stencilInvert;
out vec4 outColor;

const vec3 LUMA = vec3(0.3, 0.59, 0.11);

float lum(vec3 c) { return dot(c, LUMA); }
vec3 clipColor(vec3 c) {
  float l = lum(c);
  float n = min(min(c.r, c.g), c.b);
  float x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = l + (c - l) * l / max(l - n, 1e-5);
  if (x > 1.0) c = l + (c - l) * (1.0 - l) / max(x - l, 1e-5);
  return c;
}
vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lum(c))); }
float sat(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 setSat(vec3 c, float s) {
  float mn = min(min(c.r, c.g), c.b);
  float mx = max(max(c.r, c.g), c.b);
  return mx > mn ? (c - mn) * s / (mx - mn) : vec3(0.0);
}
float softLight(float b, float s) {
  if (s <= 0.5) return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
  return b + (2.0 * s - 1.0) * (d - b);
}
vec3 softLight3(vec3 b, vec3 s) { return vec3(softLight(b.r, s.r), softLight(b.g, s.g), softLight(b.b, s.b)); }
vec3 hardLight(vec3 b, vec3 s) {
  return mix(b * 2.0 * s, 1.0 - (1.0 - b) * (1.0 - (2.0 * s - 1.0)), step(0.5, s));
}
vec3 dodge(vec3 b, vec3 s) {
  return mix(min(vec3(1.0), b / max(1.0 - s, 1e-5)), vec3(1.0), step(1.0, s)) * step(1e-5, b);
}
vec3 burn(vec3 b, vec3 s) {
  vec3 r = 1.0 - min(vec3(1.0), (1.0 - b) / max(s, 1e-5));
  return mix(mix(r, vec3(0.0), step(s, vec3(0.0))), vec3(1.0), step(1.0, b));
}

vec3 blend(vec3 b, vec3 s) {
  if (u_mode == 1) return min(b, s);
  if (u_mode == 2) return b * s;
  if (u_mode == 3) return burn(b, s);
  if (u_mode == 4) return max(b, s);
  if (u_mode == 5) return b + s - b * s;
  if (u_mode == 6) return min(b + s, vec3(1.0));
  if (u_mode == 7) return dodge(b, s);
  if (u_mode == 8) return hardLight(s, b);
  if (u_mode == 9) return softLight3(b, s);
  if (u_mode == 10) return hardLight(b, s);
  if (u_mode == 11) return abs(b - s);
  if (u_mode == 12) return b + s - 2.0 * b * s;
  if (u_mode == 13) return setLum(setSat(s, sat(b)), lum(b));
  if (u_mode == 14) return setLum(setSat(b, sat(s)), lum(b));
  if (u_mode == 15) return setLum(s, lum(b));
  if (u_mode == 16) return setLum(b, lum(s));
  return s;
}

void main() {
  vec4 src = texture(u_src, v_uv);
  vec4 dst = texture(u_backdrop, v_uv);
  if (u_stencilUse != 0) {
    vec4 st = texture(u_stencil, v_uv);
    // Premultiplied: luma of the color already carries the alpha.
    float m = u_stencilUse == 1 ? st.a : clamp(dot(st.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    if (u_stencilInvert) m = 1.0 - m;
    src *= m;
  }
  float as = src.a;
  float ab = dst.a;
  vec3 cs = as > 0.0 ? src.rgb / as : vec3(0.0);
  vec3 cb = ab > 0.0 ? dst.rgb / ab : vec3(0.0);
  vec3 mixed = clamp(blend(cb, cs), 0.0, 1.0);
  // W3C compositing: the blended color where both are, each alone elsewhere.
  vec3 rgb = src.rgb * (1.0 - ab) + dst.rgb * (1.0 - as) + as * ab * mixed;
  outColor = vec4(rgb, as + ab * (1.0 - as));
}`

/** Draws a framebuffer as it is (premultiplied), for compositing effect results. */
export const copyFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
out vec4 outColor;
void main() {
  outColor = texture(u_tex, v_uv);
}`

/**
 * The 31 effects (u_type 1..31, see effects.ts) on a premultiplied picture.
 * u_time is effect seconds (speed applied), u_progress 0..1 through the
 * segment, u_strength the faded intensity, u_params.xy the effect's own
 * settings. v_uv.y = 1 is the top of the picture. With u_clipOnly, light
 * and particles stay inside the picture's own shape.
 */
export const effectFragment = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform int u_type;
uniform float u_time;
uniform float u_progress;
uniform float u_strength;
uniform vec4 u_params;
uniform float u_seed;
uniform float u_ratio;
uniform vec2 u_texel;
uniform bool u_clipOnly;
out vec4 outColor;

const float PI = 3.14159265;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise1(float x) {
  float i = floor(x);
  float f = fract(x);
  return mix(hash12(vec2(i, u_seed)), hash12(vec2(i + 1.0, u_seed)), f * f * (3.0 - 2.0 * f));
}
vec3 hsv(float h, float s, float v) {
  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}
vec4 tex(vec2 uv) {
  return texture(u_tex, clamp(uv, 0.0, 1.0));
}
vec3 unpremul(vec4 c) {
  return c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
}
float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}
vec2 zoomAt(vec2 uv, float z) {
  return (uv - 0.5) / z + 0.5;
}
/* Puts a light or particle layer (premultiplied) over the picture. */
vec4 over(vec4 top, vec4 base) {
  if (u_clipOnly) top *= base.a;
  return vec4(top.rgb + base.rgb * (1.0 - top.a), top.a + base.a * (1.0 - top.a));
}
/* Points of an aspect-correct space, x across the width in units of the height. */
vec2 aspect(vec2 uv) {
  return vec2(uv.x * u_ratio, uv.y);
}

/* How strongly the brightness changes at a point: 0 on flat areas, 1 on outlines. */
float edgeAt(vec2 uv) {
  vec2 dx = vec2(u_texel.x * 1.5, 0.0);
  vec2 dy = vec2(0.0, u_texel.y * 1.5);
  float gx = luma(tex(uv + dx).rgb) - luma(tex(uv - dx).rgb);
  float gy = luma(tex(uv + dy).rgb) - luma(tex(uv - dy).rgb);
  return clamp(length(vec2(gx, gy)) * 4.0, 0.0, 1.0);
}

vec4 defocus(vec2 uv, float radius) {
  vec4 sum = tex(uv);
  float n = 1.0;
  for (int i = 0; i < 24; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 24.0) * radius;
    float a = fi * 2.39996;
    sum += tex(uv + vec2(cos(a) / u_ratio, sin(a)) * r);
    n += 1.0;
  }
  return sum / n;
}

vec4 particles(vec2 uv, int kind, float density, float size) {
  vec2 p = aspect(uv);
  vec4 acc = vec4(0.0);
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float scale = kind == 29 ? 3.0 + fl * 1.5 : kind == 27 ? 22.0 + fl * 10.0 : 7.0 + fl * 5.0;
    vec2 q = p * scale;
    float fall = kind == 26 ? 0.12 + fl * 0.05 : kind == 27 ? 1.6 + fl * 0.4 : kind == 29 ? -0.03 : kind == 30 ? 0.16 + fl * 0.05 : 0.0;
    if (kind == 27) {
      // Rain: lean the whole field by the angle.
      float ang = radians(u_params.y);
      q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
      q.y *= 0.15;
    }
    q.y += u_time * fall * scale;
    if (kind == 26) q.x += sin(u_time * 0.9 + fl * 2.1 + floor(q.y) * 1.7) * 0.35;
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash12(cell + fl * 31.7 + u_seed * 7.0);
    if (h > density) continue;
    vec2 o = vec2(hash12(cell + 3.1 + fl), hash12(cell + 7.7 + fl)) - 0.5;
    vec2 d = f - o * 0.6;
    float h2 = hash12(cell + 11.3);
    if (kind == 26) {
      float r = mix(0.05, 0.16, size) * (0.6 + fl * 0.25);
      float a = smoothstep(r, r * 0.25, length(d)) * (0.55 + 0.2 * fl);
      acc += vec4(vec3(a), a);
    } else if (kind == 27) {
      float a = smoothstep(0.035, 0.0, abs(d.x)) * smoothstep(0.5, 0.0, abs(d.y)) * 0.45;
      acc += vec4(vec3(0.75, 0.82, 0.95) * a, a);
    } else if (kind == 28) {
      float tw = pow(0.5 + 0.5 * sin(u_time * 3.0 + h2 * 6.283), 6.0);
      float r = length(d);
      float star = (0.004 / max(abs(d.x) * abs(d.y), 0.0004)) * smoothstep(0.35, 0.0, r);
      float a = clamp((star * 0.08 + smoothstep(0.06, 0.0, r)) * tw, 0.0, 1.0);
      acc += vec4(mix(vec3(1.0), vec3(1.0, 0.85, 0.5), h2) * a, a);
    } else if (kind == 29) {
      float r = mix(0.18, 0.42, size) * (0.6 + h2 * 0.5);
      float a = smoothstep(r, r * 0.8, length(d)) * 0.28 * (0.7 + 0.3 * sin(u_time + h2 * 6.0));
      acc += vec4(hsv(0.75 + h2 * 0.35, 0.55, 1.0) * a, a);
    } else if (kind == 30) {
      float ang = u_time * (2.0 + h2 * 3.0) + h2 * 6.283;
      vec2 r = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * d;
      r.x *= 0.5 + 0.5 * abs(sin(u_time * 4.0 + h2 * 9.0));
      vec2 box = abs(r) - vec2(0.09, 0.05);
      float a = smoothstep(0.02, 0.0, max(box.x, box.y));
      acc += vec4(hsv(h2, 0.75, 1.0) * a, a);
    }
  }
  return clamp(acc, 0.0, 1.0);
}

vec4 effect(vec2 uv, vec4 src) {
  float k = u_strength;
  float a = u_params.x;
  float b = u_params.y;
  float t = u_time;
  if (u_type == 1) {
    // Shake: zoom in a little so the edges never show.
    vec2 off = (vec2(noise1(t * 14.0), noise1(t * 14.0 + 37.0)) - 0.5) * 0.08 * a * k;
    return tex(zoomAt(uv, 1.0 + 0.09 * a * k) + off);
  } else if (u_type == 2) {
    float beat = pow(1.0 - fract(t * 1.5), 3.0);
    return tex(zoomAt(uv, 1.0 + a * 0.35 * k * beat));
  } else if (u_type == 3) {
    float pr = b < 0.5 ? u_progress : 1.0 - u_progress;
    return tex(zoomAt(uv, 1.0 + a * 0.6 * k * pr));
  } else if (u_type == 4) {
    return defocus(uv, a * k * 0.03);
  } else if (u_type == 5) {
    vec2 p = aspect(uv - 0.5);
    float r = length(p);
    p *= 1.0 - a * k * 0.55 * (1.0 - smoothstep(0.0, 0.75, r));
    return tex(vec2(p.x / u_ratio, p.y) + 0.5);
  } else if (u_type == 6) {
    float line = exp(-pow((fract(uv.y + t * 0.18) - 0.5) * 30.0, 2.0));
    float off = (noise1(uv.y * 90.0 + t * 8.0) - 0.5) * 0.006 + line * 0.05 * a;
    float bleed = 0.006 * b;
    vec2 q = uv + vec2(off * k, 0.0);
    vec4 c = tex(q);
    c.r = tex(q + vec2(bleed, 0.0)).r;
    c.b = tex(q - vec2(bleed, 0.0)).b;
    float n = hash12(uv / u_texel * 0.5 + floor(t * 30.0)) - 0.5;
    c.rgb += n * 0.12 * c.a;
    c.rgb *= 0.9 + 0.1 * sin(uv.y / u_texel.y * 1.5);
    c.rgb = mix(vec3(luma(c.rgb)), c.rgb, 0.8);
    return mix(src, c, k);
  } else if (u_type == 7) {
    vec3 c = unpremul(src);
    float l = luma(c);
    vec3 sep = vec3(l * 1.07, l * 0.88, l * 0.68);
    sep *= 1.0 - b * 0.25 * hash12(vec2(floor(t * 14.0), u_seed));
    sep += (hash12(uv / u_texel + floor(t * 24.0)) - 0.5) * 0.12;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float slice = floor(t * 9.0) + fi * 13.0;
      if (hash12(vec2(slice, u_seed + fi)) > a) continue;
      float x = hash12(vec2(slice, 4.0 + fi));
      sep *= 1.0 - 0.55 * smoothstep(0.0016, 0.0, abs(uv.x - x));
    }
    float vig = 1.0 - smoothstep(0.4, 0.85, length(uv - 0.5));
    sep *= mix(1.0, vig, 0.6);
    return mix(src, vec4(clamp(sep, 0.0, 1.0) * src.a, src.a), k);
  } else if (u_type == 8) {
    vec2 p = uv * 2.0 - 1.0;
    p *= 1.0 + b * k * 0.22 * (p.yx * p.yx);
    vec2 q = p * 0.5 + 0.5;
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return mix(src, vec4(0.0, 0.0, 0.0, 1.0), k);
    vec4 c = tex(q);
    float rows = mix(180.0, 520.0, a);
    c.rgb *= 0.72 + 0.28 * sin(q.y * rows * PI);
    c.rgb *= 1.12;
    return mix(src, c, k);
  } else if (u_type == 9) {
    float cells = mix(1.0, 0.18, b);
    vec2 g = floor(uv / u_texel * cells);
    float n = hash12(g + floor(t * 24.0) * 1.37) - 0.5;
    return vec4(clamp(src.rgb + n * a * 0.45 * k * src.a, 0.0, 1.0), src.a);
  } else if (u_type == 10) {
    vec2 p = aspect(uv);
    vec2 c1 = vec2(0.15 * u_ratio + sin(t * 0.35) * 0.3, 0.8 + cos(t * 0.27) * 0.2);
    vec2 c2 = vec2(0.9 * u_ratio + cos(t * 0.31) * 0.3, 0.25 + sin(t * 0.23) * 0.2);
    float l1 = exp(-pow(length(p - c1) * 1.6, 2.0));
    float l2 = exp(-pow(length(p - c2) * 2.0, 2.0));
    vec3 warm = mix(vec3(1.0, 0.35, 0.55), vec3(1.0, 0.6, 0.2), a);
    vec3 light = warm * l1 + vec3(1.0, 0.45, 0.25) * l2 * 0.8;
    float al = clamp(max(light.r, max(light.g, light.b)) * 0.85 * k, 0.0, 1.0);
    return over(vec4(light * 0.85 * k, al * 0.5), src);
  } else if (u_type == 11) {
    float ang = radians(b);
    vec2 d = vec2(cos(ang), sin(ang)) * (a * 0.03 * k) * (0.75 + 0.25 * sin(t * 3.0));
    vec4 r = tex(uv + d);
    vec4 g = tex(uv);
    vec4 bl = tex(uv - d);
    return vec4(r.r, g.g, bl.b, max(max(r.a, g.a), bl.a));
  } else if (u_type == 12) {
    float size = mix(0.02, 0.14, b);
    float slice = floor(t * 9.0);
    float row = floor(uv.y / size);
    float h = hash12(vec2(row, slice + u_seed * 3.0));
    vec2 q = uv;
    vec4 c = src;
    if (h < a * 0.45 * k) {
      q.x += (hash12(vec2(row + 5.0, slice)) - 0.5) * 0.25 * k;
      c = tex(q);
      c.r = tex(q + vec2(0.012, 0.0)).r;
      if (hash12(vec2(row, slice + 9.0)) < 0.25) c.rgb = c.a - c.rgb;
    }
    return c;
  } else if (u_type == 13) {
    float freq = mix(4.0, 40.0, b);
    vec2 q = uv;
    q.x += sin(uv.y * freq + t * 4.0) * a * 0.035 * k;
    q.y += sin(uv.x * freq * 0.7 + t * 3.0) * a * 0.012 * k;
    return tex(q);
  } else if (u_type == 14) {
    float n = hash12(floor(uv / u_texel * 0.5) + floor(t * 30.0) * 7.31);
    float band = smoothstep(0.08, 0.0, abs(fract(uv.y - t * 0.4) - 0.5) - 0.42);
    vec4 noise = vec4(vec3(n * (0.8 + band * 0.4)), 1.0);
    return mix(src, noise, clamp(a * 0.85 * k, 0.0, 1.0));
  } else if (u_type == 15) {
    float slice = floor(t * 12.0);
    float on = step(0.45, hash12(vec2(slice, u_seed)));
    vec2 off = (vec2(hash12(vec2(slice, 1.0)), hash12(vec2(slice, 2.0))) - 0.5) * 0.05 * a * k * on;
    vec2 q = zoomAt(uv, 1.0 + 0.05 * a * k) + off;
    vec4 c = tex(q);
    c.r = tex(q + off * 0.5).r;
    return c;
  } else if (u_type == 16) {
    float radius = mix(0.005, 0.04, a);
    float thr = mix(0.25, 0.9, b);
    vec3 bloom = vec3(0.0);
    for (int i = 0; i < 24; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 24.0) * radius;
      float an = fi * 2.39996;
      vec4 s = tex(uv + vec2(cos(an) / u_ratio, sin(an)) * r);
      bloom += max(s.rgb - thr * s.a, 0.0);
    }
    bloom /= 24.0;
    return vec4(clamp(src.rgb + bloom * 2.5 * k, 0.0, 1.0), max(src.a, clamp(luma(bloom) * 2.0 * k, 0.0, 1.0)));
  } else if (u_type == 17) {
    float pulse = pow(1.0 - fract(t * 2.0), 5.0) * a * k;
    return over(vec4(vec3(pulse), pulse), src);
  } else if (u_type == 18) {
    vec3 c = unpremul(src);
    vec3 shifted = hsv(fract(luma(c) * 0.6 + uv.x * 0.3 + t * 0.4), 0.75, max(c.r, max(c.g, c.b)) + 0.1);
    return vec4(mix(c, clamp(shifted, 0.0, 1.0), a * k) * src.a, src.a);
  } else if (u_type == 19) {
    vec2 dx = vec2(u_texel.x * 1.5, 0.0);
    vec2 dy = vec2(0.0, u_texel.y * 1.5);
    float gx = luma(tex(uv + dx).rgb) - luma(tex(uv - dx).rgb);
    float gy = luma(tex(uv + dy).rgb) - luma(tex(uv - dy).rgb);
    float edge = clamp(length(vec2(gx, gy)) * 4.0, 0.0, 1.0);
    vec3 neon = hsv(fract(a / 360.0 + t * 0.05 + uv.y * 0.15), 0.85, 1.0) * edge * 1.6;
    vec3 c = src.rgb * b + neon * src.a;
    return mix(src, vec4(clamp(c, 0.0, 1.0), src.a), k);
  } else if (u_type == 20) {
    vec2 pos = vec2(mix(0.12, 0.88, a) * u_ratio + sin(t * 0.4) * 0.03, 0.78 + cos(t * 0.33) * 0.02);
    vec2 p = aspect(uv);
    vec2 center = vec2(0.5 * u_ratio, 0.5);
    float size = mix(0.04, 0.18, b);
    float d = length(p - pos);
    float glow = exp(-d * d / (size * size)) + 0.08 / (d * 40.0 + 1.0);
    float rays = pow(max(0.0, 1.0 - abs(sin(atan(p.y - pos.y, p.x - pos.x) * 6.0 + t * 0.3))), 12.0) * exp(-d * 4.0) * 0.5;
    vec3 light = vec3(1.0, 0.92, 0.8) * (glow + rays);
    for (int i = 1; i <= 3; i++) {
      float fi = float(i);
      vec2 gp = pos + (center - pos) * (0.6 * fi);
      float gd = length(p - gp);
      light += hsv(0.08 + fi * 0.22, 0.6, 1.0) * smoothstep(size * fi * 0.5, size * fi * 0.35, gd) * 0.18;
    }
    light *= k;
    return over(vec4(light, clamp(luma(light), 0.0, 1.0) * 0.6), src);
  } else if (u_type == 21) {
    vec2 q = uv;
    int mode = int(a + 0.5);
    if (mode == 0 || mode == 2) q.x = q.x > 0.5 ? 1.0 - q.x : q.x;
    if (mode == 1 || mode == 2) q.y = q.y < 0.5 ? 1.0 - q.y : q.y;
    return mix(src, tex(q), k);
  } else if (u_type == 22) {
    float n = floor(a + 0.5);
    return mix(src, tex(fract(uv * n)), k);
  } else if (u_type == 23) {
    vec2 p = aspect(uv - 0.5);
    float segs = floor(a + 0.5);
    float an = atan(p.y, p.x) + t * 0.25;
    float wedge = 2.0 * PI / segs;
    an = mod(an, wedge);
    an = abs(an - wedge * 0.5);
    vec2 q = length(p) * vec2(cos(an), sin(an));
    q = vec2(q.x / u_ratio, q.y) + 0.5;
    q = abs(1.0 - abs(mod(q, 2.0) - 1.0));
    return mix(src, tex(q), k);
  } else if (u_type == 24) {
    float cell = mix(4.0, 20.0, a);
    vec2 px = uv / u_texel;
    mat2 rot = mat2(0.7071, -0.7071, 0.7071, 0.7071);
    vec2 g = rot * px / cell;
    vec2 center = (floor(g) + 0.5);
    vec2 cpx = transpose(rot) * center * cell;
    vec4 c = tex(cpx * u_texel);
    float l = luma(unpremul(c));
    float radius = sqrt(1.0 - l) * 0.62;
    float inDot = smoothstep(radius + 0.06, radius - 0.06, length(g - center));
    vec3 paper = vec3(0.98, 0.97, 0.94);
    vec3 col = mix(paper, unpremul(c) * 0.85, inDot);
    return mix(src, vec4(col * src.a, src.a), k);
  } else if (u_type == 25) {
    float block = max(1.0, mix(4.0, 56.0, a) * k);
    vec2 res = 1.0 / u_texel;
    vec2 q = (floor(uv * res / block) + 0.5) * block / res;
    return tex(q);
  } else if (u_type == 31) {
    // Neon sign: the scene goes dark, its outlines become glowing tubes that buzz.
    float core = edgeAt(uv);
    float spread = mix(2.0, 9.0, b);
    float halo = 0.0;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 16.0) * spread;
      float an = fi * 2.39996;
      halo += edgeAt(uv + vec2(cos(an), sin(an)) * r * u_texel * 2.0);
    }
    halo /= 16.0;
    float buzz = 0.9 + 0.1 * sin(t * 60.0);
    float dropout = step(0.94, hash12(vec2(floor(t * 9.0), u_seed)));
    float power = buzz * mix(1.0, 0.35, dropout);
    vec3 tint = hsv(fract(a / 360.0 + 0.04 * sin(t * 0.8 + uv.y * 4.0)), 0.85, 1.0);
    vec3 light = (tint * halo * mix(1.5, 3.5, b) + mix(tint, vec3(1.0), 0.6) * core * 1.5) * power;
    vec3 c = src.rgb * 0.15 + light * src.a;
    return mix(src, vec4(clamp(c, 0.0, 1.0), src.a), k);
  } else if (u_type >= 26 && u_type <= 30) {
    float density = u_type == 29 ? a * 0.5 : a * 0.8;
    vec4 layer = particles(uv, u_type, density, b) * k;
    return over(layer, src);
  }
  return src;
}

void main() {
  vec4 src = texture(u_tex, v_uv);
  outColor = effect(v_uv, src);
}`
