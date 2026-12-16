// Monolito Shell's live GPU wallpaper renderer (ported directly from Shell/src/waves.glsl & walls.glsl)
// Eight themes in three families:
//   Waves:      Guava, Porcelain, Electric Iris, Obsidian (silk-and-glass waves, caustics, micro-motes)
//   Graffiti:   Solar Spray, Neon Concrete (poured concrete, raking light, wet-paint stroke, drips, stencil)
//   Math Paper: Vellum Cream, Slate Chalk (squared paper/chalk, unit circle, sine/cosine, vector field, golden spiral)
// Plus live Theme Studio presets, boot rise, cursor interaction, click ripples, and 700ms GPU crossfades.

const VERT = `
attribute vec2 a_pos;
varying vec2 v_coords;
void main() {
  v_coords = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const WAVES_FRAG = `
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_coords;
uniform vec2 size;
uniform float alpha;
uniform mat4 u_grad[6];
uniform mat4 u_geo[3];
uniform mat4 u_stroke[2];
uniform mat4 u_fade;
uniform mat4 u_curve[5];
uniform vec4 u_pose;
uniform float u_mix;
uniform vec4 u_touch;
uniform vec4 u_tuning;
uniform vec4 u_tint;

const float W = 1440.0;
const float H = 900.0;
const float TAU = 6.28318530718;

vec3 ramp(mat4 g, float t) {
  t = clamp(t, 0.0, 1.0);
  vec4 s0 = g[0]; vec4 s1 = g[1]; vec4 s2 = g[2]; vec4 s3 = g[3];
  if (t <= s0.w) return s0.rgb;
  if (t <= s1.w) return mix(s0.rgb, s1.rgb, (t - s0.w) / max(s1.w - s0.w, 1e-5));
  if (t <= s2.w) return mix(s1.rgb, s2.rgb, (t - s1.w) / max(s2.w - s1.w, 1e-5));
  if (t <= s3.w) return mix(s2.rgb, s3.rgb, (t - s2.w) / max(s3.w - s2.w, 1e-5));
  return s3.rgb;
}

float ramp_alpha(vec4 alphas, vec4 offsets, float t) {
  t = clamp(t, 0.0, 1.0);
  if (t <= offsets.x) return alphas.x;
  if (t <= offsets.y) return mix(alphas.x, alphas.y, (t - offsets.x) / max(offsets.y - offsets.x, 1e-5));
  if (t <= offsets.z) return mix(alphas.y, alphas.z, (t - offsets.y) / max(offsets.z - offsets.y, 1e-5));
  if (t <= offsets.w) return mix(alphas.z, alphas.w, (t - offsets.z) / max(offsets.w - offsets.z, 1e-5));
  return alphas.w;
}

float along(vec4 line, vec2 p) {
  vec2 d = line.zw - line.xy;
  return dot(p - line.xy, d) / max(dot(d, d), 1e-6);
}

float bez(float a, float b, float c, float d, float t) {
  float u = 1.0 - t;
  return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;
}

float bez_slope(float a, float b, float c, float d, float t) {
  float u = 1.0 - t;
  return 3.0 * u * u * (b - a) + 6.0 * u * t * (c - b) + 3.0 * t * t * (d - c);
}

vec2 edge(mat4 c, float x) {
  vec2 p0 = c[0].xy; vec2 p1 = c[0].zw; vec2 p2 = c[1].xy; vec2 p3 = c[1].zw;
  vec2 p4 = c[2].xy; vec2 p5 = c[2].zw; vec2 p6 = c[3].xy;
  vec2 a = p0; vec2 b = p1; vec2 cc = p2; vec2 d = p3;
  if (x > p3.x) { a = p3; b = p4; cc = p5; d = p6; }
  float t = clamp((x - a.x) / (d.x - a.x), 0.0, 1.0);
  for (int i = 0; i < 6; i++) {
    float dx = bez_slope(a.x, b.x, cc.x, d.x, t);
    if (abs(dx) > 1e-4) {
      t = clamp(t - (bez(a.x, b.x, cc.x, d.x, t) - x) / dx, 0.0, 1.0);
    }
  }
  float sx = max(bez_slope(a.x, b.x, cc.x, d.x, t), 1e-4);
  return vec2(bez(a.y, b.y, cc.y, d.y, t), bez_slope(a.y, b.y, cc.y, d.y, t) / sx);
}

float offset(float x, float index, float period, float phase, float lowest) {
  float energy = max(u_tuning.y, 0.05);
  float drift = u_pose.y * energy * (sin(TAU * (x / W * 0.55 + u_pose.x / period) + phase) * 0.72
    + sin(TAU * (x / W * 1.15 - u_pose.x / (period * 1.55)) + phase * 0.7) * 0.28);
  float k = clamp((u_pose.z - index * 0.07) / 0.72, 0.0, 1.0);
  float eased = 1.0 - pow(1.0 - k, 3.0);
  return drift + (1.0 - eased) * (H - lowest + 40.0);
}

float lift(vec2 p) {
  float dx = (p.x - u_touch.x) / 280.0;
  float lean = u_touch.z * 14.0 * exp(-dx * dx);
  float reach = u_touch.w * 540.0;
  float d = length(p - u_touch.xy);
  float fade = clamp(1.0 - u_touch.w / 1.7, 0.0, 1.0);
  float ring = clamp((d - reach) / 68.0, -3.0, 3.0);
  float ring2 = clamp((d - reach * 0.72) / 56.0, -3.0, 3.0);
  return lean + fade * fade * (8.0 * exp(-ring * ring) * cos(ring * 2.4)
    + 3.5 * exp(-ring2 * ring2) * cos(ring2 * 2.0));
}

float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec3 band(vec3 rgb, vec2 p, float px, mat4 curve, mat4 grad, vec4 line, vec4 stroke, vec4 sline,
          float index, float period, float phase, float dark_mode) {
  vec2 e = edge(curve, p.x);
  float lowest = min(curve[0].y, curve[3].y);
  float top = e.x + offset(p.x, index, period, phase, lowest) - lift(p) * (1.0 - index * 0.12);
  float norm = sqrt(1.0 + e.y * e.y);
  float d = (p.y - top) / norm;

  float glow_k = clamp(u_tuning.x, 0.0, 2.0);
  float shadow_reach = 36.0 + index * 4.0;
  if (d < 0.0 && d > -shadow_reach) {
    float sh = exp(d / (11.0 + index * 1.4)) * (dark_mode > 0.5 ? 0.34 : 0.11);
    rgb *= (1.0 - sh * clamp(u_pose.z, 0.0, 1.0));
  }

  float fill_mask = clamp(0.5 + d / px, 0.0, 1.0);
  vec3 band_col = ramp(grad, along(line, p));

  if (u_tint.a > 0.005) {
    float luma = dot(band_col, vec3(0.299, 0.587, 0.114));
    vec3 tinted = mix(band_col, u_tint.rgb * (0.45 + 0.85 * luma), u_tint.a * (0.35 + index * 0.11));
    band_col = mix(band_col, tinted, 0.85);
  }

  float t = u_pose.x;
  float sheen_wave = 0.5 + 0.5 * sin(p.x / (230.0 - index * 18.0) + t / (9.0 + index * 2.5) + phase);
  float caustic = exp(-max(d, 0.0) / 52.0) * (0.35 + 0.65 * sheen_wave);
  float hand_prox = u_touch.z * exp(-pow((p.x - u_touch.x) / 310.0, 2.0));
  vec3 sheen_col = u_tint.a > 0.01 ? mix(vec3(1.0), u_tint.rgb, 0.35) : u_stroke[1][1].rgb;
  float sheen_amt = (dark_mode > 0.5 ? 0.14 : 0.10) * glow_k * (caustic + hand_prox * exp(-max(d, 0.0) / 38.0) * 0.85);
  band_col = mix(band_col, min(band_col + sheen_col * 0.55, vec3(1.0)), clamp(sheen_amt, 0.0, 0.45));

  rgb = mix(rgb, band_col, fill_mask);

  if (stroke.w > 0.5) {
    float ds = (p.y - top - stroke.z) / norm;
    float cover = clamp(stroke.x * 0.5 / px + 0.5 - abs(ds) / px, 0.0, 1.0) * stroke.y;
    float a = ramp_alpha(u_stroke[1][2], u_stroke[1][3], along(sline, p)) * cover;
    float rim_boost = 1.0 + 0.35 * glow_k * (0.4 + 0.6 * sheen_wave + hand_prox * 0.8);
    vec3 rim_col = u_tint.a > 0.01 ? mix(u_stroke[1][1].rgb, vec3(1.0), 0.35) : u_stroke[1][1].rgb;
    rgb = mix(rgb, rim_col, clamp(a * rim_boost, 0.0, 1.0));
  }
  return rgb;
}

void main() {
  float scale = max(size.x / W, size.y / H);
  float px = 1.0 / scale;
  vec2 origin = vec2((W - size.x * px) * 0.5, H - size.y * px);
  vec2 p = origin + v_coords * size * px;

  vec3 sky = ramp(u_grad[0], along(u_geo[0][0], p));
  float sky_luma = dot(sky, vec3(0.299, 0.587, 0.114));
  float dark_mode = sky_luma < 0.36 ? 1.0 : 0.0;
  float glow_k = clamp(u_tuning.x, 0.0, 2.0);
  float t = u_pose.x;

  vec2 sun_c = vec2(W * (0.68 + 0.08 * sin(t / 29.0)), H * (0.18 + 0.04 * cos(t / 37.0)));
  float halo = exp(-dot((p - sun_c) / vec2(560.0, 340.0), (p - sun_c) / vec2(560.0, 340.0)));
  vec3 halo_col = u_tint.a > 0.01 ? u_tint.rgb : u_stroke[1][1].rgb;
  vec3 rgb = sky + halo_col * halo * (dark_mode > 0.5 ? 0.14 : 0.08) * glow_k;

  if (dark_mode > 0.5 && p.y < H * 0.68) {
    vec2 cell = floor(p / 46.0);
    vec2 local = fract(p / 46.0) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.84) {
      vec2 jitter = vec2(hash21(cell + 7.1), hash21(cell + 19.3)) - 0.5;
      float dist = length(local - jitter * 0.55) * 46.0;
      float twinkle = 0.55 + 0.45 * sin(t * (0.9 + rnd * 1.4) + rnd * 40.0);
      float star = smoothstep(2.1, 0.3, dist) * twinkle * smoothstep(H * 0.68, H * 0.12, p.y);
      rgb += mix(vec3(0.85, 0.90, 1.0), halo_col, 0.35) * star * 0.42 * glow_k;
    }
  }

  float hand_sky = u_touch.z * exp(-dot((p - u_touch.xy) / vec2(260.0, 260.0), (p - u_touch.xy) / vec2(260.0, 260.0)));
  rgb += halo_col * hand_sky * (dark_mode > 0.5 ? 0.09 : 0.05) * glow_k;

  rgb = band(rgb, p, px, u_curve[0], u_grad[1], u_geo[0][1], u_stroke[0][0], u_geo[1][2], 0.0, 47.0, 0.0, dark_mode);
  rgb = band(rgb, p, px, u_curve[1], u_grad[2], u_geo[0][2], u_stroke[0][1], u_geo[1][3], 1.0, 59.0, 1.9, dark_mode);
  rgb = band(rgb, p, px, u_curve[2], u_grad[3], u_geo[0][3], u_stroke[0][2], u_geo[2][0], 2.0, 41.0, 3.7, dark_mode);
  rgb = band(rgb, p, px, u_curve[3], u_grad[4], u_geo[1][0], u_stroke[0][3], u_geo[2][1], 3.0, 67.0, 5.1, dark_mode);
  rgb = band(rgb, p, px, u_curve[4], u_grad[5], u_geo[1][1], u_stroke[1][0], u_geo[2][2], 4.0, 53.0, 2.6, dark_mode);

  vec4 fade = u_geo[2][3];
  float f = clamp((p.y - fade.x) / max(fade.y - fade.x, 1e-5), 0.0, 1.0);
  vec4 fc = mix(u_fade[0], u_fade[1], clamp((f - u_fade[2].x) / max(u_fade[2].y - u_fade[2].x, 1e-5), 0.0, 1.0));
  rgb = mix(rgb, fc.rgb, fc.a);

  float warm = clamp(u_tuning.w, -1.0, 1.0);
  rgb.r *= 1.0 + warm * 0.07;
  rgb.b *= 1.0 - warm * 0.07;

  vec2 uv = v_coords - 0.5;
  float vig = 1.0 - dot(uv, uv) * (dark_mode > 0.5 ? 0.28 : 0.08);
  rgb *= vig;

  float grain_k = clamp(u_tuning.z, 0.0, 2.0);
  rgb += (hash21(gl_FragCoord.xy) - 0.5) * (u_pose.w + 1.8 * grain_k) / 255.0;
  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0) * alpha * u_mix;
}`;

const WALLS_FRAG = `
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_coords;
uniform vec2 size;
uniform float alpha;
uniform mat4 u_paper;
uniform mat4 u_accent;
uniform vec4 u_pose;
uniform vec4 u_touch;
uniform float u_mix;
uniform vec4 u_tuning;

const float W = 1440.0;
const float H = 900.0;
const float TAU = 6.28318530718;

float hash(vec2 p) {
  vec2 q = fract(p * vec2(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s;
}

float line(float d, float width, float px) {
  return clamp((width * 0.5 - abs(d)) / px + 0.5, 0.0, 1.0);
}

float seg(vec2 p, vec2 a, vec2 b, float width, float px) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return line(length(pa - ba * h), width, px);
}

float height(vec2 p) {
  return fbm(p / 72.0) * 0.55 + fbm(p / 18.0) * 0.32 + vnoise(p / 3.0) * 0.13;
}

vec3 lamp(float t) {
  vec2 wander = vec2(760.0 + 480.0 * cos(t / 19.0), 250.0 + 190.0 * sin(t / 25.0 + 1.0));
  vec2 at = mix(wander, u_touch.xy, clamp(u_touch.z, 0.0, 1.0));
  return vec3(at, 175.0 - 65.0 * clamp(u_touch.z, 0.0, 1.0));
}

float stroke_y(float x, float t) {
  return 600.0 - 0.24 * x + 42.0 * sin(x / 165.0 + 0.7 + 0.15 * sin(t / 23.0));
}

float counter_y(float x, float t) {
  return 320.0 + 0.18 * x + 30.0 * cos(x / 190.0 - 0.4 + 0.12 * cos(t / 29.0));
}

vec3 graffiti(vec2 p, float px, float t, float light) {
  float glow_k = clamp(u_tuning.x, 0.0, 2.0);
  float energy = max(u_tuning.y, 0.05);
  float tt = t * energy;
  vec3 ink = u_paper[2].rgb;
  vec3 col = mix(u_paper[0].rgb, u_paper[1].rgb, clamp(p.y / H, 0.0, 1.0));
  float m = fbm(p / 170.0);
  float grain = vnoise(p / 1.8);
  if (light > 0.5) {
    col = col * (0.94 + 0.09 * m) - (grain - 0.5) * 0.028;
  } else {
    col = col * (0.82 + 0.48 * m) + (grain - 0.5) * 0.024;
  }

  float jx = abs(fract(p.x / 360.0 + 0.5) - 0.5) * 360.0;
  float jy = abs(fract(p.y / 300.0 + 0.5) - 0.5) * 300.0;
  float joint = max(line(jx, 1.5, px), line(jy, 1.5, px));
  col *= 1.0 - joint * (light > 0.5 ? 0.09 : 0.28);
  vec2 g = mod(p - vec2(90.0, 75.0), vec2(180.0, 150.0)) - vec2(90.0, 75.0);
  float hole = clamp((4.2 - length(g)) / max(px, 0.5), 0.0, 1.0);
  col *= 1.0 - hole * (light > 0.5 ? 0.18 : 0.40);

  float rise = clamp(u_pose.z, 0.0, 1.0);

  {
    float diag = line((p.y - 160.0) - (p.x - 180.0) * 0.28, 1.0, px) * step(180.0, p.x) * step(p.x, 1260.0);
    col = mix(col, light > 0.5 ? ink : u_accent[2].rgb, diag * 0.12 * rise);
    float c1 = max(seg(p, vec2(56.0, 56.0), vec2(84.0, 56.0), 1.4, px), seg(p, vec2(56.0, 56.0), vec2(56.0, 84.0), 1.4, px));
    float c2 = max(seg(p, vec2(1384.0, 56.0), vec2(1356.0, 56.0), 1.4, px), seg(p, vec2(1384.0, 56.0), vec2(1384.0, 84.0), 1.4, px));
    col = mix(col, light > 0.5 ? ink : u_accent[2].rgb, max(c1, c2) * 0.35 * rise);
  }

  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 c;
    float r;
    vec4 accent;
    if (i == 0) { c = vec2(1090.0, 290.0); r = 340.0; accent = u_accent[0]; }
    else if (i == 1) { c = vec2(330.0, 610.0); r = 265.0; accent = u_accent[1]; }
    else { c = vec2(830.0, 725.0); r = 155.0; accent = u_accent[2]; }
    float period = 37.0 + fi * 11.0;
    c += vec2(sin(tt / period + fi), cos(tt / (period * 1.3) + fi * 2.0)) * 16.0;
    float e = length((p - c) / vec2(r, r * 0.78)) + (fbm(p / 55.0 + fi * 13.7) - 0.5) * 0.55;
    float core = smoothstep(1.0, 0.22, e);
    float speck = step(1.0 - 0.05 * smoothstep(1.55, 0.9, e), hash(floor(p / 1.6) + fi * 7.0))
      * smoothstep(1.75, 1.0, e);
    float a = clamp((core * 0.88 + speck * 0.75) * accent.a * rise, 0.0, 1.0);
    col = mix(col, accent.rgb, a);
    if (light < 0.5) {
      col += accent.rgb * 0.22 * glow_k * accent.a * rise * smoothstep(2.5, 0.5, e);
    }
  }

  {
    float yc = counter_y(p.x, tt);
    float sc = 0.18 - 30.0 / 190.0 * sin(p.x / 190.0 - 0.4 + 0.12 * cos(tt / 29.0));
    float dc = (p.y - yc) / sqrt(1.0 + sc * sc);
    float wc = 16.0 + 6.0 * cos(p.x / 120.0);
    float roughc = (fbm(p / 12.0 + 5.2) - 0.5) * 9.0;
    float ribbon = smoothstep(wc + 6.0 + roughc, wc - 4.0 + roughc, abs(dc)) * rise;
    float halo = exp(-max(abs(dc) - wc, 0.0) / 28.0) * rise;
    if (light < 0.5) {
      col += u_accent[2].rgb * halo * 0.14 * glow_k;
      col = mix(col, u_accent[2].rgb, ribbon * 0.42);
    } else {
      col = mix(col, u_accent[1].rgb, ribbon * 0.26 + halo * 0.08);
    }
  }

  float ys = stroke_y(p.x, tt);
  float slope = -0.24 + 42.0 / 165.0 * cos(p.x / 165.0 + 0.7 + 0.15 * sin(tt / 23.0));
  float d = (p.y - ys) / sqrt(1.0 + slope * slope);
  float w = 34.0 + 10.0 * sin(p.x / 97.0);
  float rough = (fbm(p / 9.0) - 0.5) * 10.0;
  float reach = rise * (W + 200.0) - 100.0;
  float drawn = smoothstep(reach + 40.0, reach - 40.0, p.x);
  float band = smoothstep(w + 3.0 + rough, w - 3.0 + rough, abs(d)) * drawn;
  float beyond = max(abs(d) - w, 0.0);
  float fog = exp(-beyond / 34.0) * drawn;
  float spit = step(1.0 - 0.15 * exp(-beyond / 24.0), hash(floor(p / 1.5) + 31.0)) * drawn * step(w, abs(d));
  if (light < 0.5) {
    col += u_accent[0].rgb * fog * 0.26 * glow_k * rise * (1.0 - band);
    col += u_accent[1].rgb * exp(-abs(abs(d) - (w + 14.0)) / 18.0) * 0.24 * glow_k * drawn * (1.0 - band) * rise;
  } else {
    col = mix(col, u_accent[0].rgb, fog * 0.18 * (1.0 - band));
  }
  col = mix(col, u_accent[0].rgb, spit * 0.85);
  col = mix(col, u_accent[0].rgb, band * 0.94);

  float across = clamp(d / w, -1.0, 1.0);
  float rim = smoothstep(0.62, 1.0, abs(across));
  float mottle = fbm(p / 7.0 + vec2(0.0, tt * 0.02));
  col = mix(col, col * (light > 0.5 ? 0.86 : 0.72), rim * band * 0.9);
  col += (mottle - 0.5) * 0.09 * band;
  float sheen = smoothstep(0.30, 0.0, abs(across + 0.38 + 0.08 * sin(p.x / 53.0)));
  float glint = pow(max(sin(p.x / 83.0 - tt * 0.55), 0.0), 7.0);
  col += vec3(1.0) * sheen * (0.12 + 0.32 * glint) * glow_k * band * (light > 0.5 ? 0.8 : 1.0);
  float outline = line(abs(d) - (w + 14.0 + rough * 0.4), 3.2, px) * drawn;
  col = mix(col, light > 0.5 ? ink : u_accent[1].rgb, outline * 0.88);

  float column = floor(p.x / 26.0);
  float pick = hash(vec2(column, 3.0));
  if (pick > 0.7) {
    float cx = (column + 0.5) * 26.0 + (hash(vec2(column, 5.0)) - 0.5) * 10.0;
    float top = stroke_y(cx, tt) + (34.0 + 10.0 * sin(cx / 97.0)) * 0.8;
    float len = (30.0 + 130.0 * hash(vec2(column, 9.0))) * fract(tt / 61.0 + pick * 3.1) * rise;
    float k = clamp((p.y - top) / max(len, 1.0), 0.0, 1.0);
    float body = line(p.x - cx, 4.4 * (1.0 - k * 0.45), px) * step(top, p.y) * step(p.y, top + len);
    float bulb = clamp((3.4 - length(p - vec2(cx, top + len))) / max(px, 0.5) + 0.5, 0.0, 1.0) * step(4.0, len);
    col = mix(col, u_accent[0].rgb, max(body, bulb) * 0.92 * drawn);
    col += vec3(0.9) * (line(p.x - cx + 1.2, 1.0, px) * step(top, p.y) * step(p.y, top + len) * 0.18
      + clamp((1.6 - length(p - vec2(cx - 1.0, top + len - 1.0))) / max(px, 0.5), 0.0, 1.0) * 0.55) * drawn * step(4.0, len);
  }
  float column2 = floor((p.x + 13.0) / 34.0);
  float pick2 = hash(vec2(column2, 11.0));
  if (pick2 > 0.76) {
    float cx2 = (column2 + 0.5) * 34.0 - 13.0 + (hash(vec2(column2, 13.0)) - 0.5) * 8.0;
    float top2 = stroke_y(cx2, tt) - (34.0 + 10.0 * sin(cx2 / 97.0)) - 12.0;
    float len2 = (24.0 + 90.0 * hash(vec2(column2, 17.0))) * fract(tt / 83.0 + pick2 * 5.3) * rise;
    float body2 = line(p.x - cx2, 3.4, px) * step(p.y, top2) * step(top2 - len2, p.y);
    float bulb2 = clamp((3.0 - length(p - vec2(cx2, top2 - len2))) / max(px, 0.5) + 0.5, 0.0, 1.0) * step(4.0, len2);
    col = mix(col, u_accent[1].rgb, max(body2, bulb2) * 0.85 * drawn);
  }

  {
    vec2 hc = vec2(330.0, 610.0);
    float e = length((p - hc) / vec2(250.0, 195.0));
    vec2 q = (mat2(0.7071, -0.7071, 0.7071, 0.7071) * (p - hc)) / 13.0;
    float r = 0.5 * smoothstep(1.35, 0.35, e) * (0.9 + 0.1 * sin(tt / 9.0));
    float dot_ = smoothstep(r, r - 0.14, length(fract(q) - 0.5)) * step(0.02, r);
    col = mix(col, light > 0.5 ? ink : vec3(1.0), dot_ * 0.18 * rise * step(0.6, e));
  }
  {
    vec2 rc = vec2(1190.0, 655.0);
    vec2 v = p - rc;
    float dr = length(v);
    float ang = atan(v.y, v.x) + tt / 40.0;
    float dashed = line(dr - 62.0, 2.0, px) * step(0.5, fract(ang * 14.0 / TAU));
    float whole = line(dr - 44.0, 1.6, px);
    float cross = max(line(v.x, 1.4, px) * step(abs(v.y), 76.0), line(v.y, 1.4, px) * step(abs(v.x), 76.0));
    float tick = cross * step(30.0, max(abs(v.x), abs(v.y)));
    col = mix(col, u_accent[2].rgb, max(max(dashed, whole), tick) * 0.55 * rise);
  }

  {
    vec3 lp = lamp(tt);
    float h0 = height(p);
    vec2 gradient = vec2(height(p + vec2(1.8, 0.0)) - h0, height(p + vec2(0.0, 1.8)) - h0) / 1.8;
    vec3 n = normalize(vec3(-gradient * (light > 0.5 ? 2.1 : 3.2), 1.0));
    vec3 l = normalize(vec3(lp.xy - p, lp.z + 80.0));
    float lit = dot(n, l) - dot(vec3(0.0, 0.0, 1.0), l);
    float pool = smoothstep(820.0, 0.0, length(p - lp.xy));
    col *= 1.0 + lit * (light > 0.5 ? 0.48 : 0.65);
    col += (light > 0.5 ? vec3(1.0, 0.96, 0.88) : u_accent[2].rgb) * pool * (light > 0.5 ? 0.045 : 0.08) * glow_k;
  }

  vec2 hand = u_touch.xy;
  float dh = length(p - hand);
  float mist = u_touch.z * smoothstep(130.0, 0.0, dh);
  float dots = step(1.0 - 0.07 * mist, hash(floor(p / 1.4) + floor(tt * 6.0)));
  col = mix(col, u_accent[0].rgb, clamp(mist * 0.16 + dots * mist * 0.7, 0.0, 1.0));
  float since = u_touch.w;
  if (since < 1.6) {
    float ring = abs(dh - since * 420.0);
    float burst = step(0.9, hash(floor(p / 1.5) + floor(since * 30.0))) * smoothstep(26.0, 0.0, ring);
    col = mix(col, u_accent[1].rgb, burst * (1.0 - since / 1.6));
  }

  col = mix(col, u_paper[1].rgb, smoothstep(H - 170.0, H, p.y) * 0.5);
  return col;
}

vec3 paper(vec2 p, float px, float t, float light) {
  float glow_k = clamp(u_tuning.x, 0.0, 2.0);
  float energy = max(u_tuning.y, 0.05);
  float tt = t * energy;
  vec3 ink = u_paper[2].rgb;
  vec3 primary = u_accent[0].rgb;
  vec3 secondary = u_accent[1].rgb;
  vec3 tertiary = u_accent[2].rgb;
  vec3 col = mix(u_paper[0].rgb, u_paper[1].rgb, clamp(p.y / H, 0.0, 1.0));
  if (light > 0.5) {
    col *= 0.976 + 0.032 * fbm(p * vec2(1.0 / 14.0, 1.0 / 3.0));
    col += (hash(floor(p / 1.3)) - 0.5) * 0.016;
  } else {
    float smudge = fbm(p / 140.0 + vec2(tt * 0.004, 0.0));
    col += ink * (0.045 * smudge + 0.03 * fbm(p / 30.0) * smudge);
    col += (hash(floor(p / 1.2)) - 0.5) * 0.012;
    col += primary * 0.05 * glow_k * exp(-dot((p - vec2(300.0, 430.0)) / 320.0, (p - vec2(300.0, 430.0)) / 320.0));
  }
  float rise = clamp(u_pose.z, 0.0, 1.0);
  vec2 hand = u_touch.xy;
  float dh = length(p - hand);
  float lens = 1.0 + 1.7 * u_touch.z * exp(-(dh * dh) / (190.0 * 190.0));
  vec2 minor = abs(fract(p / 24.0 + 0.5) - 0.5) * 24.0;
  vec2 major = abs(fract(p / 120.0 + 0.5) - 0.5) * 120.0;
  float gm = max(line(minor.x, 1.0, px), line(minor.y, 1.0, px));
  float gM = max(line(major.x, 1.1, px), line(major.y, 1.1, px));
  vec3 grid = light > 0.5 ? primary : ink;
  col = mix(col, grid, clamp((gm * (light > 0.5 ? 0.055 : 0.032) + gM * (light > 0.5 ? 0.095 : 0.055)) * lens, 0.0, 1.0));
  if (light > 0.5) {
    col = mix(col, secondary, line(p.x - 118.0, 1.3, px) * 0.45);
  }
  float chalk = light > 0.5 ? 1.0 : 0.62 + 0.38 * hash(floor(p * 0.9));

  if (u_touch.z > 0.02) {
    vec2 node = floor((p + 30.0) / 60.0) * 60.0;
    float nd = length(node - hand);
    if (nd < 260.0 && nd > 16.0) {
      vec2 dir = normalize(vec2(-(node.y - hand.y), node.x - hand.x));
      float needle = seg(p, node - dir * 7.0, node + dir * 7.0, 1.15, px);
      float strength = smoothstep(260.0, 40.0, nd) * u_touch.z * 0.52 * glow_k;
      col = mix(col, primary, needle * strength * chalk);
    }
  }

  vec2 c = vec2(300.0, 430.0);
  float r = 150.0;
  float theta = tt * TAU / 26.0 + 0.9;
  vec2 q = c + r * vec2(cos(theta), -sin(theta));
  float axes = max(line(p.y - c.y, 1.0, px) * step(96.0, p.x) * step(p.x, 1376.0),
                   line(p.x - c.x, 1.0, px) * step(250.0, p.y) * step(p.y, 610.0));
  col = mix(col, ink, axes * 0.42 * rise * chalk);
  float ring = line(length(p - c) - r, 1.65, px);
  col = mix(col, ink, ring * 0.80 * rise * chalk);
  float a = atan(-(p.y - c.y), p.x - c.x);
  a = a < 0.0 ? a + TAU : a;
  float swept = mod(theta, TAU);
  float wedge = step(a, swept) * step(length(p - c), r);
  col = mix(col, primary, wedge * 0.08 * rise);
  vec2 v = q - c;
  float h = clamp(dot(p - c, v) / dot(v, v), 0.0, 1.0);
  float radius = line(length(p - c - v * h), 1.85, px);
  col = mix(col, primary, radius * 0.92 * rise * chalk);

  float x0 = 560.0;
  float across = line(p.y - q.y, 1.1, px) * step(min(q.x, x0), p.x) * step(p.x, x0) * step(fract(p.x / 14.0), 0.57);
  float down = line(p.x - q.x, 1.1, px) * step(min(q.y, c.y), p.y) * step(p.y, max(q.y, c.y)) * step(fract(p.y / 14.0), 0.57);
  col = mix(col, ink, max(across, down) * 0.5 * rise * chalk);

  float span = x0 + 820.0 * rise;
  float phase = theta - (p.x - x0) / 120.0;
  float f = c.y - r * sin(phase);
  float fs = r * cos(phase) / 120.0;
  float d_wave = abs(p.y - f) / sqrt(1.0 + fs * fs);
  float wave = line(d_wave, 1.95, px) * step(x0, p.x) * smoothstep(span, span - 120.0, p.x);
  if (light < 0.5) {
    col += secondary * exp(-d_wave / 10.0) * 0.14 * glow_k * step(x0, p.x) * smoothstep(span, span - 120.0, p.x);
  }
  col = mix(col, secondary, wave * 0.90 * chalk);
  float cosine = line((p.y - (c.y - r * cos(phase))) / sqrt(1.0 + fs * fs), 1.15, px) * step(x0, p.x)
    * smoothstep(span, span - 120.0, p.x) * step(fract(p.x / 10.0), 0.6);
  col = mix(col, tertiary, cosine * 0.55 * chalk);
  float dots = max(clamp((4.8 - length(p - q)) / max(px, 0.5), 0.0, 1.0),
                   clamp((4.8 - length(p - vec2(x0, q.y))) / max(px, 0.5), 0.0, 1.0));
  col = mix(col, primary, dots * rise);

  vec2 ka = vec2(1080.0, 300.0);
  vec2 kb = vec2(1260.0, 300.0);
  float da = length(p - ka);
  float db = length(p - kb);
  float aa = abs(atan(-(p.y - ka.y), p.x - ka.x));
  float ab = abs(atan(-(p.y - kb.y), p.x - kb.x));
  float arcs = max(line(da - 130.0, 1.2, px) * step(0.45, aa) * step(aa, 1.15),
                   line(db - 130.0, 1.2, px) * step(1.99, ab) * step(ab, 2.69));
  arcs = max(arcs, line(p.y - ka.y, 1.2, px) * step(ka.x, p.x) * step(p.x, kb.x));
  arcs = max(arcs, line(p.x - 1170.0, 1.0, px) * step(150.0, p.y) * step(p.y, 450.0) * step(fract(p.y / 12.0), 0.55));
  float ends = max(clamp((3.5 - da) / max(px, 0.5), 0.0, 1.0), clamp((3.5 - db) / max(px, 0.5), 0.0, 1.0));
  col = mix(col, tertiary, max(arcs * 0.62, ends) * rise * chalk);

  {
    vec2 sc = vec2(1185.0, 680.0);
    vec2 sv = p - sc;
    float sr = length(sv);
    if (sr > 6.0 && sr < 135.0) {
      float sa = atan(sv.y, sv.x) + tt * 0.14;
      float k_log = log(sr / 7.0) / 0.306349;
      float diff = abs(fract((k_log - sa) / TAU + 0.5) - 0.5) * TAU;
      float dist_sp = diff * sr * 0.306349;
      float spiral = line(dist_sp, 1.25, px) * smoothstep(135.0, 96.0, sr) * smoothstep(6.0, 14.0, sr);
      col = mix(col, primary, spiral * 0.42 * rise * chalk);
    }
  }

  float since = u_touch.w;
  if (since < 1.6) {
    col = mix(col, primary, line(dh - since * 420.0, 1.5, px) * (1.0 - since / 1.6) * 0.85);
    col = mix(col, secondary, line(dh - since * 310.0, 1.0, px) * (1.0 - since / 1.6) * 0.45);
  }

  col = mix(col, u_paper[1].rgb, smoothstep(H - 170.0, H, p.y) * 0.45);
  return col;
}

float noise(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  float scale = max(size.x / W, size.y / H);
  float px = 1.0 / scale;
  vec2 origin = vec2((W - size.x * px) * 0.5, H - size.y * px);
  vec2 p = origin + v_coords * size * px;
  float t = u_pose.x;
  float light = u_paper[1].w;
  vec3 rgb = u_paper[0].w < 1.5 ? graffiti(p, px, t, light) : paper(p, px, t, light);

  float warm = clamp(u_tuning.w, -1.0, 1.0);
  rgb.r *= 1.0 + warm * 0.06;
  rgb.b *= 1.0 - warm * 0.06;

  float grain_k = clamp(u_tuning.z, 0.0, 2.0);
  rgb += (noise(gl_FragCoord.xy) - 0.5) * (u_pose.w + 1.4 * grain_k) / 255.0;
  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0) * alpha * u_mix;
}`;

const CURVES = [
  [[0, 537], [248, 616], [418, 588], [651, 445], [879, 304], [1044, 164], [1440, 77]],
  [[0, 688], [344, 716], [510, 668], [744, 502], [993, 322], [1176, 207], [1440, 221]],
  [[0, 742], [340, 843], [533, 724], [787, 576], [975, 466], [1156, 351], [1440, 318]],
  [[0, 788], [418, 828], [629, 744], [894, 616], [1097, 516], [1237, 477], [1440, 460]],
  [[0, 851], [362, 874], [564, 833], [851, 736], [1054, 667], [1255, 597], [1440, 592]],
];

const EDGE_LINES = [
  [0, 581.351, 313.578, -315.74],
  [0, 696.493, 283.307, -161.214],
  [0, 780.522, 268.279, -56.5383],
  [0, 799.042, 150.422, 158.27],
  [0, 858.246, 94.5096, 345.162],
];

const STD_EDGES = (rgb, alphas) => [
  { width: 1.25, opacity: 1.0, dy: 1.0, line: EDGE_LINES[0], rgb, alphas, offsets: [0, 0.38, 0.67, 1] },
  { width: 1.25, opacity: 0.88, dy: 1.0, line: EDGE_LINES[1], rgb, alphas, offsets: [0, 0.38, 0.67, 1] },
  { width: 2.0, opacity: 0.76, dy: 1.0, line: EDGE_LINES[2], rgb, alphas, offsets: [0, 0.38, 0.67, 1] },
  { width: 1.25, opacity: 0.64, dy: 1.0, line: EDGE_LINES[3], rgb, alphas, offsets: [0, 0.38, 0.67, 1] },
  { width: 1.25, opacity: 0.52, dy: 1.0, line: EDGE_LINES[4], rgb, alphas, offsets: [0, 0.38, 0.67, 1] },
];

const hex = (h) => {
  const v = parseInt(h.replace("#", ""), 16);
  return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
};
const shade = (rgb, k) => rgb.map((v) => Math.min(1, Math.max(0, v * k)));
const grad = (line, stops) => {
  const s = stops.map(([o, c]) => [...hex(c), o]);
  while (s.length < 4) s.push(s[s.length - 1]);
  return { line, stops: s };
};

const WAVE_PAPERS = {
  guava: {
    bg: grad([0, 0, 808.989, 1294.38], [[0, "#FFE5CF"], [0.52, "#FFBFA8"], [1, "#FA8FA0"]]),
    bands: [
      grad([0, 112.3, 661.681, 1151.49], [[0, "#FA7C8C"], [0.365, "#FFBC99"], [0.66, "#E13A67"], [1, "#F882A4"]]),
      grad([0, 253.858, 627.118, 1276.2], [[0, "#CB2763"], [0.365, "#FF806F"], [0.66, "#F9537D"], [1, "#FFB692"]]),
      grad([0, 347.1, 495.457, 1291.02], [[0, "#FF996D"], [0.365, "#FFD4A5"], [0.66, "#E6437F"], [1, "#FA8694"]]),
      grad([0, 482.0, 312.061, 1268.39], [[0, "#DC477B"], [0.365, "#FF977F"], [0.66, "#EC5483"], [1, "#FF9D95"]]),
      grad([0, 607.4, 164.311, 1198.92], [[0, "#FF9069"], [0.365, "#FFCEA2"], [0.66, "#EB638B"], [1, "#FFB099"]]),
    ],
    edges: STD_EDGES(hex("#FFECBC"), [0.04, 0.47, 0.84, 0.14]),
    fade: { y0: 712, y1: 900, c0: [...hex("#FFC4AE"), 0], c1: [...hex("#FFC4AE"), 0.96] },
  },
  porcelain: {
    bg: grad([0, 0, 808.989, 1294.38], [[0, "#F1F5FA"], [0.45, "#DFE7F2"], [1, "#B7C4DA"]]),
    bands: [
      grad([144, 77, 601.19, 974.542], [[0, "#E4EAF3"], [0.37, "#F6F9FC"], [0.67, "#A2ADC2"], [1, "#DBE3EF"]]),
      grad([144, 219.85, 574.701, 1097.53], [[0, "#929FB7"], [0.37, "#E9F0F8"], [0.67, "#BDC9DA"], [1, "#F0F4F9"]]),
      grad([144, 318, 476.653, 1110.19], [[0, "#ECF1F9"], [0.37, "#F9FBFE"], [0.67, "#B0BDD4"], [1, "#E4EDF6"]]),
      grad([144, 460, 347.179, 1100.01], [[0, "#A6B2CB"], [0.37, "#F2F6FC"], [0.67, "#ACBAD2"], [1, "#DCE8F5"]]),
      grad([144, 592, 248.434, 1061.95], [[0, "#EBF3FA"], [0.37, "#FFFFFF"], [0.67, "#9EADC8"], [1, "#D4E1F1"]]),
    ],
    edges: [
      { width: 2, opacity: 1, dy: 2, line: [0, 0, 1440, 0], rgb: [1, 1, 1], alphas: [0.53, 0.53, 0.53, 0.53], offsets: [0, 0.38, 0.67, 1] },
      { width: 2, opacity: 1, dy: 2, line: [0, 0, 1440, 0], rgb: [1, 1, 1], alphas: [0.53, 0.53, 0.53, 0.53], offsets: [0, 0.38, 0.67, 1] },
      { width: 2, opacity: 1, dy: 2, line: [0, 0, 1440, 0], rgb: [1, 1, 1], alphas: [0.53, 0.53, 0.53, 0.53], offsets: [0, 0.38, 0.67, 1] },
      { width: 2, opacity: 1, dy: 2, line: [0, 0, 1440, 0], rgb: [1, 1, 1], alphas: [0.53, 0.53, 0.53, 0.53], offsets: [0, 0.38, 0.67, 1] },
      null,
    ],
    fade: { y0: 720, y1: 900, c0: [...hex("#E7EDF6"), 0], c1: [...hex("#E2EAF5"), 0.93] },
  },
  iris: {
    bg: grad([0, 0, 808.989, 1294.38], [[0, "#22176A"], [0.52, "#3720A0"], [1, "#3F29AA"]]),
    bands: [
      grad([0, 112.3, 661.681, 1151.49], [[0, "#3D2AC3"], [0.365, "#766DFF"], [0.66, "#3420CC"], [1, "#887CFF"]]),
      grad([0, 253.858, 627.118, 1276.2], [[0, "#3F2397"], [0.365, "#9E81FF"], [0.66, "#3630DC"], [1, "#6587FF"]]),
      grad([0, 347.1, 495.457, 1291.02], [[0, "#5935DC"], [0.365, "#588BFF"], [0.66, "#592DEB"], [1, "#727CFF"]]),
      grad([0, 482.0, 312.061, 1268.39], [[0, "#5036C4"], [0.365, "#A579F8"], [0.66, "#4530B8"], [1, "#594FE0"]]),
      grad([0, 607.4, 164.311, 1198.92], [[0, "#562DCB"], [0.365, "#7569FA"], [0.66, "#4036C6"], [1, "#3254BD"]]),
    ],
    edges: STD_EDGES(hex("#ADC6FF"), [0.04, 0.47, 0.84, 0.14]),
    fade: { y0: 712, y1: 900, c0: [...hex("#1B125A"), 0], c1: [...hex("#1B125A"), 0.96] },
  },
  obsidian: {
    bg: grad([0, 0, 808.989, 1294.38], [[0, "#000000"], [0.52, "#040507"], [1, "#10121D"]]),
    bands: [
      grad([0, 112.3, 661.681, 1151.49], [[0, "#030408"], [0.365, "#171B2C"], [0.66, "#0B0C16"], [1, "#202535"]]),
      grad([0, 253.858, 627.118, 1276.2], [[0, "#06070D"], [0.365, "#202636"], [0.66, "#101225"], [1, "#151B33"]]),
      grad([0, 347.1, 495.457, 1291.02], [[0, "#05070D"], [0.365, "#151D32"], [0.66, "#0C1023"], [1, "#222943"]]),
      grad([0, 482.0, 312.061, 1268.39], [[0, "#080A14"], [0.365, "#1B2340"], [0.66, "#0B0E1A"], [1, "#111730"]]),
      grad([0, 607.4, 164.311, 1198.92], [[0, "#06070D"], [0.365, "#171B2A"], [0.66, "#04060C"], [1, "#0B1021"]]),
    ],
    edges: STD_EDGES(hex("#7589D7"), [0.04, 0.15, 0.56, 0.14]),
    fade: { y0: 712, y1: 900, c0: [0, 0, 0, 0], c1: [0, 0, 0, 0.96] },
  },
};

function packWall(family, light, surfaceHex, inkHex, accents) {
  const s = hex(surfaceHex);
  const top = light ? s : shade(s, 1.12);
  const bottom = light ? shade(s, 0.955) : shade(s, 0.86);
  const ink = hex(inkHex);
  const paper = new Float32Array(16);
  paper.set([...top, family === "graffiti" ? 1.0 : 2.0], 0);
  paper.set([...bottom, light ? 1.0 : 0.0], 4);
  paper.set([...ink, 0.0], 8);
  const accent = new Float32Array(16);
  accents.forEach(([c, strength], i) => {
    accent.set([...hex(c), strength], i * 4);
  });
  return { kind: "wall", family, paper, accent };
}

function packWave(p) {
  const gradArr = new Float32Array(6 * 16);
  [p.bg, ...p.bands].forEach((g, i) => {
    for (let j = 0; j < 4; j++) gradArr.set(g.stops[j], i * 16 + j * 4);
  });
  const geoArr = new Float32Array(3 * 16);
  const putGeo = (k, v) => geoArr.set(v, Math.floor(k / 4) * 16 + (k % 4) * 4);
  [p.bg, ...p.bands].forEach((g, i) => putGeo(i, g.line));
  p.edges.forEach((e, i) => { if (e) putGeo(6 + i, e.line); });
  putGeo(11, [p.fade.y0, p.fade.y1, 0, 0]);

  const strokeArr = new Float32Array(2 * 16);
  p.edges.forEach((e, i) => {
    const v = e ? [e.width, e.opacity, e.dy, 1] : [0, 0, 0, 0];
    strokeArr.set(v, Math.floor(i / 4) * 16 + (i % 4) * 4);
  });
  const firstEdge = p.edges.find(Boolean);
  if (firstEdge) {
    strokeArr.set([...firstEdge.rgb, 0], 16 + 4);
    strokeArr.set(firstEdge.alphas, 16 + 8);
    strokeArr.set(firstEdge.offsets, 16 + 12);
  }

  const fadeArr = new Float32Array(16);
  fadeArr.set(p.fade.c0, 0);
  fadeArr.set(p.fade.c1, 4);
  fadeArr.set([0, 1, 0, 0], 8);

  return { kind: "waves", family: "waves", grad: gradArr, geo: geoArr, stroke: strokeArr, fade: fadeArr };
}

export const STUDIO_PRESETS = {
  "bioluminescent-reef": {
    name: "Bioluminescent Reef",
    base: "obsidian",
    family: "waves",
    dark: true,
    primary: "#00F5D4",
    secondary: "#00BBF9",
    tertiary: "#9B5DE5",
    surface: "#07131A",
    surfaceHigh: "#0F222D",
    ink: "#EBFBFF",
    tuning: [1.45, 1.25, 0.8, -0.25],
    tint: [...hex("#00F5D4"), 0.55],
  },
  "cyber-sakura": {
    name: "Cyber Sakura",
    base: "neon-concrete",
    family: "graffiti",
    dark: true,
    primary: "#FF4DA6",
    secondary: "#00E5FF",
    tertiary: "#FFE66D",
    surface: "#141019",
    surfaceHigh: "#221A2B",
    ink: "#FFF0F7",
    tuning: [1.35, 1.15, 1.1, 0.15],
  },
  "kyoto-ink": {
    name: "Kyoto Ink",
    base: "vellum-cream",
    family: "paper",
    dark: false,
    primary: "#B23A2F",
    secondary: "#264653",
    tertiary: "#6B705C",
    surface: "#F7F1E5",
    surfaceHigh: "#EDE3D2",
    ink: "#1C1917",
    tuning: [0.9, 0.85, 1.2, 0.35],
  },
  "solaris-gold": {
    name: "Solaris Gold",
    base: "slate-chalk",
    family: "paper",
    dark: true,
    primary: "#F4C465",
    secondary: "#7CC6FE",
    tertiary: "#7AE582",
    surface: "#11161D",
    surfaceHigh: "#1D2631",
    ink: "#F4EFE6",
    tuning: [1.3, 1.0, 1.0, 0.25],
  },
  "brutalist-vermilion": {
    name: "Brutalist Vermilion",
    base: "solar-spray",
    family: "graffiti",
    dark: false,
    primary: "#E63946",
    secondary: "#1D3557",
    tertiary: "#2A9D8F",
    surface: "#FBF5EE",
    surfaceHigh: "#EFE5DA",
    ink: "#161414",
    tuning: [1.1, 1.1, 1.3, 0.2],
  },
  "arctic-glass": {
    name: "Arctic Glass",
    base: "porcelain",
    family: "waves",
    dark: false,
    primary: "#2563EB",
    secondary: "#0EA5E9",
    tertiary: "#6366F1",
    surface: "#F4F8FD",
    surfaceHigh: "#E5EEF9",
    ink: "#0F172A",
    tuning: [1.25, 0.9, 0.6, -0.35],
    tint: [...hex("#2563EB"), 0.45],
  },
};

const PACKED = {
  guava: packWave(WAVE_PAPERS.guava),
  porcelain: packWave(WAVE_PAPERS.porcelain),
  iris: packWave(WAVE_PAPERS.iris),
  obsidian: packWave(WAVE_PAPERS.obsidian),
  "solar-spray": packWall("graffiti", true, "#FFF7EE", "#1A1614", [["#1B3BFF", 0.92], ["#C93800", 0.88], ["#006A35", 0.8]]),
  "neon-concrete": packWall("graffiti", false, "#121318", "#F4F5F7", [["#C6FF00", 0.82], ["#FF4DA6", 0.8], ["#00E5FF", 0.72]]),
  "vellum-cream": packWall("paper", true, "#FAF6EE", "#1D1B18", [["#1B3B6F", 1.0], ["#A62639", 1.0], ["#2D5A27", 1.0]]),
  "slate-chalk": packWall("paper", false, "#14191F", "#EDEBE4", [["#E8B86D", 1.0], ["#9EC5E8", 1.0], ["#86EFAC", 1.0]]),
};

const STUDIO_PACKED = {};
for (const [k, s] of Object.entries(STUDIO_PRESETS)) {
  if (s.family === "waves") {
    STUDIO_PACKED[k] = { ...PACKED[s.base], tuning: s.tuning, tint: s.tint };
  } else {
    const strengths = s.family === "graffiti" ? (s.dark ? [0.84, 0.8, 0.72] : [0.92, 0.88, 0.8]) : [1, 1, 1];
    STUDIO_PACKED[k] = {
      ...packWall(s.family, !s.dark, s.surface, s.ink, [
        [s.primary, strengths[0]],
        [s.secondary, strengths[1]],
        [s.tertiary, strengths[2]],
      ]),
      tuning: s.tuning,
    };
  }
}

const CURVE_ARR = new Float32Array(5 * 16);
CURVES.forEach((c, i) => {
  for (let k = 0; k < 7; k++) {
    CURVE_ARR[i * 16 + k * 2] = c[k][0];
    CURVE_ARR[i * 16 + k * 2 + 1] = c[k][1];
  }
});

export function createWaveCanvas(canvas, initialPaper = "obsidian", initialMotion = "fluid") {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) return null;

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error("shader:", gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const makeProg = (fragSrc) => {
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error("link:", gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  };

  const waveProg = makeProg(WAVES_FRAG);
  const wallProg = makeProg(WALLS_FRAG);
  if (!waveProg || !wallProg) return null;

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const waveLoc = {
    pos: gl.getAttribLocation(waveProg, "a_pos"),
    size: gl.getUniformLocation(waveProg, "size"),
    alpha: gl.getUniformLocation(waveProg, "alpha"),
    grad: gl.getUniformLocation(waveProg, "u_grad"),
    geo: gl.getUniformLocation(waveProg, "u_geo"),
    stroke: gl.getUniformLocation(waveProg, "u_stroke"),
    fade: gl.getUniformLocation(waveProg, "u_fade"),
    curve: gl.getUniformLocation(waveProg, "u_curve"),
    pose: gl.getUniformLocation(waveProg, "u_pose"),
    mix: gl.getUniformLocation(waveProg, "u_mix"),
    touch: gl.getUniformLocation(waveProg, "u_touch"),
    tuning: gl.getUniformLocation(waveProg, "u_tuning"),
    tint: gl.getUniformLocation(waveProg, "u_tint"),
  };
  gl.useProgram(waveProg);
  gl.uniformMatrix4fv(waveLoc.curve, false, CURVE_ARR);
  gl.uniform1f(waveLoc.alpha, 1.0);

  const wallLoc = {
    pos: gl.getAttribLocation(wallProg, "a_pos"),
    size: gl.getUniformLocation(wallProg, "size"),
    alpha: gl.getUniformLocation(wallProg, "alpha"),
    paper: gl.getUniformLocation(wallProg, "u_paper"),
    accent: gl.getUniformLocation(wallProg, "u_accent"),
    pose: gl.getUniformLocation(wallProg, "u_pose"),
    touch: gl.getUniformLocation(wallProg, "u_touch"),
    mix: gl.getUniformLocation(wallProg, "u_mix"),
    tuning: gl.getUniformLocation(wallProg, "u_tuning"),
  };
  gl.useProgram(wallProg);
  gl.uniform1f(wallLoc.alpha, 1.0);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let W = 1440, H = 900;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(canvas.clientWidth * dpr));
    H = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    gl.viewport(0, 0, W, H);
  };
  resize();
  addEventListener("resize", resize);

  const resolve = (key) => STUDIO_PACKED[key] || PACKED[key] || PACKED.obsidian;

  const state = {
    paper: PACKED[initialPaper] || STUDIO_PACKED[initialPaper] ? initialPaper : "obsidian",
    fromPaper: null,
    mix: 1,
    mixStart: 0,
    motion: initialMotion,
    rise: initialMotion === "still" ? 1 : 0,
    riseStart: performance.now(),
    riseDur: 1150,
    touchX: 720,
    touchY: 450,
    presence: 0,
    targetPresence: 0,
    clickAt: -1e6,
    t0: performance.now(),
    fps: 60,
    frameMs: 16.6,
  };

  const toDesign = (clientX, clientY) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sx = clientX * dpr, sy = clientY * dpr;
    const scale = Math.max(W / 1440, H / 900);
    const px = 1 / scale;
    const ox = (1440 - W * px) * 0.5;
    const oy = 900 - H * px;
    return [ox + sx * px, oy + sy * px];
  };

  const onMove = (e) => {
    const [dx, dy] = toDesign(e.clientX, e.clientY);
    state.touchX = dx;
    state.touchY = dy;
    state.targetPresence = state.motion === "still" ? 0 : 1;
  };
  const onLeave = () => { state.targetPresence = 0; };
  const onDown = (e) => {
    if (state.motion === "still") return;
    if (e.target.closest("button, a, input, textarea, .shell-pane, .shell-window, .signin-card, .dock-popover, .hover-card")) return;
    const [dx, dy] = toDesign(e.clientX, e.clientY);
    state.touchX = dx;
    state.touchY = dy;
    state.clickAt = performance.now();
  };
  addEventListener("pointermove", onMove, { passive: true });
  addEventListener("pointerleave", onLeave);
  addEventListener("pointerdown", onDown, { passive: true });

  const drawTarget = (key, mixVal, pose, touch) => {
    const p = resolve(key);
    const tuning = p.tuning || [1.0, 1.0, 1.0, 0.0];
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    if (p.kind === "waves") {
      gl.useProgram(waveProg);
      gl.enableVertexAttribArray(waveLoc.pos);
      gl.vertexAttribPointer(waveLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(waveLoc.size, W, H);
      gl.uniformMatrix4fv(waveLoc.grad, false, p.grad);
      gl.uniformMatrix4fv(waveLoc.geo, false, p.geo);
      gl.uniformMatrix4fv(waveLoc.stroke, false, p.stroke);
      gl.uniformMatrix4fv(waveLoc.fade, false, p.fade);
      gl.uniform4f(waveLoc.pose, pose[0], pose[1], pose[2], pose[3]);
      gl.uniform4f(waveLoc.touch, touch[0], touch[1], touch[2], touch[3]);
      gl.uniform4f(waveLoc.tuning, tuning[0], tuning[1], tuning[2], tuning[3]);
      const tint = p.tint || [0, 0, 0, 0];
      gl.uniform4f(waveLoc.tint, tint[0], tint[1], tint[2], tint[3]);
      gl.uniform1f(waveLoc.mix, mixVal);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      gl.useProgram(wallProg);
      gl.enableVertexAttribArray(wallLoc.pos);
      gl.vertexAttribPointer(wallLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(wallLoc.size, W, H);
      gl.uniformMatrix4fv(wallLoc.paper, false, p.paper);
      gl.uniformMatrix4fv(wallLoc.accent, false, p.accent);
      gl.uniform4f(wallLoc.pose, pose[0], pose[1], pose[2], pose[3]);
      gl.uniform4f(wallLoc.touch, touch[0], touch[1], touch[2], touch[3]);
      gl.uniform4f(wallLoc.tuning, tuning[0], tuning[1], tuning[2], tuning[3]);
      gl.uniform1f(wallLoc.mix, mixVal);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const rawMs = now - last;
    const dt = Math.min(0.05, rawMs / 1000);
    last = now;
    if (rawMs > 1 && rawMs < 200) {
      state.frameMs = state.frameMs * 0.9 + rawMs * 0.1;
      state.fps = Math.round(1000 / Math.max(state.frameMs, 1));
    }

    if (state.rise < 1) {
      state.rise = Math.min(1, (now - state.riseStart) / state.riseDur);
    }
    if (state.fromPaper && state.mix < 1) {
      state.mix = Math.min(1, (now - state.mixStart) / 700);
      if (state.mix >= 1) state.fromPaper = null;
    }
    state.presence += (state.targetPresence - state.presence) * (1 - Math.pow(0.002, dt));

    const t = state.motion === "still" ? 0 : (now - state.t0) / 1000;
    const amp = state.motion === "fluid" ? 11.0 : (state.motion === "reduced" ? 3.5 : 0.0);
    const sinceClick = state.motion === "still" ? 1e3 : (now - state.clickAt) / 1000;
    const pose = [t, amp, state.rise, 1.0];
    const touch = [state.touchX, state.touchY, state.motion === "still" ? 0 : state.presence, sinceClick];

    if (state.fromPaper) {
      drawTarget(state.fromPaper, 1.0, pose, touch);
      const m = state.mix;
      const eased = m < 0.5 ? 2 * m * m : 1 - Math.pow(-2 * m + 2, 2) / 2;
      drawTarget(state.paper, eased, pose, touch);
    } else {
      drawTarget(state.paper, 1.0, pose, touch);
    }
  }
  requestAnimationFrame(frame);

  return {
    setPaper(next) {
      if (!(PACKED[next] || STUDIO_PACKED[next]) || next === state.paper) return;
      if (state.motion === "still") {
        state.paper = next;
        state.fromPaper = null;
        state.mix = 1;
      } else {
        state.fromPaper = state.paper;
        state.paper = next;
        state.mix = 0;
        state.mixStart = performance.now();
      }
    },
    setMotion(m) {
      state.motion = m;
      if (m === "still") {
        state.rise = 1;
        state.presence = 0;
        state.targetPresence = 0;
      }
    },
    riseAgain() {
      if (state.motion === "still") {
        state.rise = 1;
        return;
      }
      state.rise = 0;
      state.riseStart = performance.now();
      state.riseDur = state.motion === "reduced" ? 650 : 1150;
    },
    stats() {
      return { fps: state.fps, frameMs: state.frameMs };
    },
  };
}
