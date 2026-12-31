// SABOR: desktop.palette (the gallery-grade Spray Concrete walls and illuminated Math Paper sheets, GPU)
//
// Spray Concrete (Solar Spray, Neon Concrete): architectural poured concrete slabs, balanced 180 Hz raking
// light, primary + counter depth spray ribbons, luminous neon bloom / sunlit pigment richness, wet-paint
// rim & glint, drips, halftone, stencil crop marks & registration emblem.
// Math Paper (Vellum Cream, Slate Chalk): plain squared paper and nothing drawn on it, so that Board can be. The
// squares clear under the hand and a click sends a ring out. Both honor Theme Studio `u_tuning`. GLSL ES 1.00.
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_coords;
uniform vec2 size;
uniform float alpha;
// [0] top rgb, family (1 graffiti, 2 paper); [1] bottom rgb, light (1) or dark (0); [2] ink rgb, unused
uniform mat4 u_paper;
// [0..2] the three accents (primary, secondary, tertiary) rgb, each with its strength
uniform mat4 u_accent;
// time (s, only while the desktop is alive), breath, rise (0 at the start, 1 in place), dither
uniform vec4 u_pose;
// the pointer's design point, its presence (0..1), seconds since the last click on the bare desktop
uniform vec4 u_touch;
// where that click was: its burst stays there though the hand moves on (0, 0: under the hand)
uniform vec2 u_ring;
uniform float u_mix;
// Theme Studio atmosphere: glow_scale, energy_scale, grain_scale, warmth (-1..1)
uniform vec4 u_tuning;
// the lean with the workspaces: sideways (design px), the zoom that leaves room for it
uniform vec2 u_lean;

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

    // Architectural concrete slabs, chamfered joints, and tie holes.
    float jx = abs(fract(p.x / 360.0 + 0.5) - 0.5) * 360.0;
    float jy = abs(fract(p.y / 300.0 + 0.5) - 0.5) * 300.0;
    float joint = max(line(jx, 1.5, px), line(jy, 1.5, px));
    col *= 1.0 - joint * (light > 0.5 ? 0.09 : 0.28);
    vec2 g = mod(p - vec2(90.0, 75.0), vec2(180.0, 150.0)) - vec2(90.0, 75.0);
    float hole = clamp((4.2 - length(g)) / max(px, 0.5), 0.0, 1.0);
    col *= 1.0 - hole * (light > 0.5 ? 0.18 : 0.40);

    float rise = clamp(u_pose.z, 0.0, 1.0);

    // Subtle architectural stencil guide lines & corner crop marks.
    {
        float diag = line((p.y - 160.0) - (p.x - 180.0) * 0.28, 1.0, px) * step(180.0, p.x) * step(p.x, 1260.0);
        col = mix(col, light > 0.5 ? ink : u_accent[2].rgb, diag * 0.12 * rise);
        float c1 = max(seg(p, vec2(56.0, 56.0), vec2(84.0, 56.0), 1.4, px), seg(p, vec2(56.0, 56.0), vec2(56.0, 84.0), 1.4, px));
        float c2 = max(seg(p, vec2(1384.0, 56.0), vec2(1356.0, 56.0), 1.4, px), seg(p, vec2(1384.0, 56.0), vec2(1384.0, 84.0), 1.4, px));
        col = mix(col, light > 0.5 ? ink : u_accent[2].rgb, max(c1, c2) * 0.35 * rise);
    }

    // Three atmospheric spray clouds drifting gently.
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

    // Secondary depth counter-stroke in u_accent[1] / u_accent[2] crossing behind the hero ribbon.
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

    // Hero wet-paint stroke, neon halo, rim, specular sheen & drips.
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

    // Halftone patch + spinning stencil registration mark.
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

    // Refined raking light over concrete relief — calmer and cleaner at 180 Hz.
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

    // Interactive spray mist & burst on click.
    vec2 hand = u_touch.xy;
    float dh = length(p - hand);
    float mist = u_touch.z * smoothstep(130.0, 0.0, dh);
    float dots = step(1.0 - 0.07 * mist, hash(floor(p / 1.4) + floor(tt * 6.0)));
    col = mix(col, u_accent[0].rgb, clamp(mist * 0.16 + dots * mist * 0.7, 0.0, 1.0));
    float since = u_touch.w;
    if (since < 1.6) {
        float ring = abs(length(p - (dot(u_ring, u_ring) > 0.0 ? u_ring : hand)) - since * 420.0);
        float burst = step(0.9, hash(floor(p / 1.5) + floor(since * 30.0))) * smoothstep(26.0, 0.0, ring);
        col = mix(col, u_accent[1].rgb, burst * (1.0 - since / 1.6));
    }

    col = mix(col, u_paper[1].rgb, smoothstep(H - 170.0, H, p.y) * 0.5);
    return col;
}

vec3 paper(vec2 p, float px, float t, float light) {
    float tt = t * max(u_tuning.y, 0.05);
    vec3 ink = u_paper[2].rgb;
    vec3 primary = u_accent[0].rgb;
    vec3 secondary = u_accent[1].rgb;
    vec3 col = mix(u_paper[0].rgb, u_paper[1].rgb, clamp(p.y / H, 0.0, 1.0));
    if (light > 0.5) {
        col *= 0.976 + 0.032 * fbm(p * vec2(1.0 / 14.0, 1.0 / 3.0));
        col += (hash(floor(p / 1.3)) - 0.5) * 0.016;
    } else {
        float smudge = fbm(p / 140.0 + vec2(tt * 0.004, 0.0));
        col += ink * (0.045 * smudge + 0.03 * fbm(p / 30.0) * smudge);
        col += (hash(floor(p / 1.2)) - 0.5) * 0.012;
    }

    // The squares, a little clearer under the hand.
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

    // A click on the bare paper sends a ring out.
    float since = u_touch.w;
    if (since < 1.6) {
        float dr = length(p - (dot(u_ring, u_ring) > 0.0 ? u_ring : hand));
        col = mix(col, primary, line(dr - since * 420.0, 1.5, px) * (1.0 - since / 1.6) * 0.85);
        col = mix(col, secondary, line(dr - since * 310.0, 1.0, px) * (1.0 - since / 1.6) * 0.45);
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
    // The lean: zoomed a little about the screen's middle so it can sway with the workspaces, edges never shown.
    vec2 mid = origin + size * px * 0.5;
    p = mid + (p - mid) / max(u_lean.y, 1.0) + vec2(u_lean.x, 0.0);
    float t = u_pose.x;
    float light = u_paper[1].w;
    vec3 rgb = u_paper[0].w < 1.5 ? graffiti(p, px, t, light) : paper(p, px, t, light);

    float warm = clamp(u_tuning.w, -1.0, 1.0);
    rgb.r *= 1.0 + warm * 0.06;
    rgb.b *= 1.0 - warm * 0.06;

    float grain_k = clamp(u_tuning.z, 0.0, 2.0);
    rgb += (noise(gl_FragCoord.xy) - 0.5) * (u_pose.w + 1.4 * grain_k) / 255.0;
    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0) * alpha * u_mix;
}
