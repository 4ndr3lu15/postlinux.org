// SABOR: desktop.palette (the sculptural silk-and-glass paper of waves, drawn by the GPU at any size)
//
// Preserves the exact Figma Bézier silhouettes and color harmonies while elevating the GPU surface
// with layered depth shadows beneath each crest, gliding silk caustics, pointer-reactive specular
// rim highlights, subtle celestial/sunlit micro-motes, and live Theme Studio tuning (`u_tuning`, `u_tint`).
// GLSL ES 1.00, constant indices only.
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
// time (s), drift amplitude (design px), rise (0 below the screen, 1 in place), dither strength
uniform vec4 u_pose;
// how much of this paper shows over the one beneath (a crossfade between papers)
uniform float u_mix;
// the hand on the paper: the pointer's design point, its presence (0..1), seconds since the last click
uniform vec4 u_touch;
// where that click was: its ripple stays there though the hand moves on (0, 0: under the hand)
uniform vec2 u_ring;
// Theme Studio atmosphere: glow_scale, energy_scale, grain_scale, warmth (-1..1)
uniform vec4 u_tuning;
// the lean with the workspaces: sideways (design px), the zoom that leaves room for it
uniform vec2 u_lean;
// Theme Studio accent tint: rgb, blend strength (0 = built-in untouched)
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
    float d = length(p - (dot(u_ring, u_ring) > 0.0 ? u_ring : u_touch.xy));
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

    // Soft sculptural contact shadow cast onto the layer behind this wave crest.
    float glow_k = clamp(u_tuning.x, 0.0, 2.0);
    float shadow_reach = 36.0 + index * 4.0;
    if (d < 0.0 && d > -shadow_reach) {
        float sh = exp(d / (11.0 + index * 1.4)) * (dark_mode > 0.5 ? 0.34 : 0.11);
        rgb *= (1.0 - sh * clamp(u_pose.z, 0.0, 1.0));
    }

    float fill_mask = clamp(0.5 + d / px, 0.0, 1.0);
    vec3 band_col = ramp(grad, along(line, p));

    // Apply optional Theme Studio accent tint delicately across bands (deeper on foreground waves).
    if (u_tint.a > 0.005) {
        float luma = dot(band_col, vec3(0.299, 0.587, 0.114));
        vec3 tinted = mix(band_col, u_tint.rgb * (0.45 + 0.85 * luma), u_tint.a * (0.35 + index * 0.11));
        band_col = mix(band_col, tinted, 0.85);
    }

    // Gliding silk caustic sheen just below each crest + inner luminous bevel.
    float t = u_pose.x;
    float sheen_wave = 0.5 + 0.5 * sin(p.x / (230.0 - index * 18.0) + t / (9.0 + index * 2.5) + phase);
    float caustic = exp(-max(d, 0.0) / 52.0) * (0.35 + 0.65 * sheen_wave);
    // Pointer proximity lights up the silk crest beneath the hand.
    float hand_prox = u_touch.z * exp(-pow((p.x - u_touch.x) / 310.0, 2.0));
    vec3 sheen_col = u_tint.a > 0.01 ? mix(vec3(1.0), u_tint.rgb, 0.35) : u_stroke[1][1].rgb;
    float sheen_amt = (dark_mode > 0.5 ? 0.14 : 0.10) * glow_k * (caustic + hand_prox * exp(-max(d, 0.0) / 38.0) * 0.85);
    band_col = mix(band_col, min(band_col + sheen_col * 0.55, vec3(1.0)), clamp(sheen_amt, 0.0, 0.45));

    rgb = mix(rgb, band_col, fill_mask);

    // Specular Bézier rim highlight along the wave crest.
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
    // The lean: zoomed a little about the screen's middle so it can sway with the workspaces, edges never shown.
    vec2 mid = origin + size * px * 0.5;
    p = mid + (p - mid) / max(u_lean.y, 1.0) + vec2(u_lean.x, 0.0);

    vec3 sky = ramp(u_grad[0], along(u_geo[0][0], p));
    float sky_luma = dot(sky, vec3(0.299, 0.587, 0.114));
    float dark_mode = sky_luma < 0.36 ? 1.0 : 0.0;
    float glow_k = clamp(u_tuning.x, 0.0, 2.0);
    float t = u_pose.x;

    // Atmospheric aurora/sunlight halo floating high in the sky above the waves.
    vec2 sun_c = vec2(W * (0.68 + 0.08 * sin(t / 29.0)), H * (0.18 + 0.04 * cos(t / 37.0)));
    float halo = exp(-dot((p - sun_c) / vec2(560.0, 340.0), (p - sun_c) / vec2(560.0, 340.0)));
    vec3 halo_col = u_tint.a > 0.01 ? u_tint.rgb : u_stroke[1][1].rgb;
    vec3 rgb = sky + halo_col * halo * (dark_mode > 0.5 ? 0.14 : 0.08) * glow_k;

    // Subtle celestial micro-motes in the upper sky on dark papers (Obsidian / Electric Iris).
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

    // Soft pointer light pool on the bare sky.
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

    // Subtle Theme Studio warmth shift (-1 cool .. +1 warm).
    float warm = clamp(u_tuning.w, -1.0, 1.0);
    rgb.r *= 1.0 + warm * 0.07;
    rgb.b *= 1.0 - warm * 0.07;

    // Subtle atmospheric vignette so floating dock & windows sit in calm visual depth.
    vec2 uv = v_coords - 0.5;
    float vig = 1.0 - dot(uv, uv) * (dark_mode > 0.5 ? 0.28 : 0.08);
    rgb *= vig;

    // Filmic fine grain + 8-bit anti-banding dither.
    float grain_k = clamp(u_tuning.z, 0.0, 2.0);
    rgb += (hash21(gl_FragCoord.xy) - 0.5) * (u_pose.w + 1.8 * grain_k) / 255.0;
    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0) * alpha * u_mix;
}
