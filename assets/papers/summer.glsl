// SABOR: desktop.palette (the four places of summer, GPU)
//
// Maresia: light going through shallow water, and the tide's edge on the sand. The bright net is not drawn: the surface
// is a sum of waves, and where it gathers the light the floor is bright. Caju: the sun in its haze over the dunes, sand
// blown from their crests. Pitanga: long clouds at dusk, lit from under by a sun already gone. Vaga-lume: fireflies over
// dark water, one lit window on the other shore. What sits on them (the dock, a clock) needs quiet, so the liveliest part
// stays away from the foot of the screen. `summer.rs` is the same maths on the CPU. GLSL ES 1.00.
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_coords;
uniform vec2 size;
uniform float alpha;
// [0] top rgb; [1] bottom rgb, light (1) or dark (0); [2] ink rgb, the place (0 water, 1 dunes, 2 clouds, 3 fireflies);
// [3] what lies between top and bottom
uniform mat4 u_paper;
// [0..2] the place's three other colours, each with its strength
uniform mat4 u_accent;
// time (s, only while the desktop is alive), breath, rise (0 at the start, 1 in place), dither
uniform vec4 u_pose;
// the pointer's design point, its presence (0..1), seconds since the last click on the bare desktop
uniform vec4 u_touch;
// where that click was (0, 0: under the hand)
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

float sq(float x) { return x * x; }

// How far the hand's click has run out from where it struck, and how much of it is left: (distance from its ring, strength).
vec2 struck(vec2 p, float speed) {
    float since = u_touch.w;
    vec2 at = dot(u_ring, u_ring) > 0.0 ? u_ring : u_touch.xy;
    return vec2(length(p - at) - since * speed, sq(clamp(1.0 - since / 1.6, 0.0, 1.0)));
}

// ------------------------------------------------------------------------------------------------------- Maresia

// One of the nine waves of the water's surface: its direction and pace (cycles go by the root of the wave number, as
// they do in deep water), and how high it is.
vec4 wave(int i) {
    float n = float(i);
    float angle = n * 2.399963 + 0.4;
    float k = 0.80 + 0.24 * n;
    return vec4(cos(angle) * k, sin(angle) * k, sqrt(k) * 0.55, 0.36 / pow(k, 1.55));
}

// The light on the floor under that surface, `depth` below it: how much is gathered, for red, green and blue (water
// bends them unequally, so the brightest lines have coloured edges).
vec3 net(vec2 q, float t, float depth) {
    vec2 slope = vec2(0.0);
    for (int i = 0; i < 9; i++) {
        vec4 w = wave(i);
        slope -= w.w * w.xy * sin(dot(w.xy, q) + w.z * t + float(i) * 1.7);
    }
    vec2 from = q - depth * slope;
    vec3 bend = vec3(0.0);
    for (int i = 0; i < 9; i++) {
        vec4 w = wave(i);
        bend -= w.w * vec3(w.x * w.x, w.y * w.y, w.x * w.y) * cos(dot(w.xy, from) + w.z * t + float(i) * 1.7);
    }
    vec3 d = depth * vec3(0.95, 1.0, 1.06);
    vec3 spread = (1.0 + d * bend.x) * (1.0 + d * bend.y) - d * d * bend.z * bend.z;
    // Where the light has crossed over, the floor is lit more than once.
    vec3 folded = 0.34 * smoothstep(0.0, 0.10, -spread);
    return max(folded, clamp((1.0 / (abs(spread) + 0.11) - 0.95) / 4.6, 0.0, 1.0));
}

vec3 water(vec2 p, float px, float t, float rise) {
    vec3 deep = u_paper[0].rgb;
    vec3 shallow = u_paper[3].rgb;
    vec3 sand = u_paper[1].rgb;
    vec3 sun = u_accent[0].rgb;
    vec3 wet = u_accent[1].rgb;
    vec3 foam = u_accent[2].rgb;

    // The shore: from the left edge down to the right, and the tide that comes in from beyond the corner at the start.
    vec2 up = vec2(0.1644, -0.9864);
    float shore = dot(p - vec2(720.0, 700.0), up) + 30.0 * sin(p.x / 230.0 + 0.9) + 13.0 * sin(p.x / 101.0 + 2.2)
        + 5.0 * sin(p.x / 37.0 + 0.5) - (1.0 - rise) * 640.0;
    // A sheet of water runs up the sand quickly, tongue by tongue, and drains back slowly.
    float beat = t / 13.0;
    float turn = floor(beat);
    float phase = beat - turn;
    float tongue = 78.0 * (0.45 + 0.85 * vnoise(vec2(p.x / 165.0, turn * 7.3)));
    float reach = tongue * smoothstep(0.0, 0.30, phase) * (1.0 - smoothstep(0.34, 0.98, phase));
    float d = shore + reach;

    // Sand: grains, a slow unevenness, darker where the water was, with a sheen while it is still wet.
    vec3 dry = sand * (0.985 + 0.03 * fbm(p / 120.0));
    dry += (hash(floor(p / 1.5)) - 0.5) * 0.030;
    float reached = shore + tongue;
    float damp = smoothstep(-6.0, 26.0, reached) * mix(1.0, 0.55, smoothstep(0.35, 1.0, phase));
    vec3 col = mix(dry, wet * (0.99 + (hash(floor(p / 1.5) + 3.0) - 0.5) * 0.02), damp * 0.85);
    col = mix(col, shallow, damp * 0.28 * smoothstep(-70.0, 10.0, d));
    // What the last tongue left behind: a thin scalloped line.
    float mark = exp(-sq((reached - 3.0) / 1.9)) * step(0.30, phase) * (1.0 - smoothstep(0.55, 1.0, phase));
    col = mix(col, foam, mark * 0.55 * smoothstep(0.25, 0.7, vnoise(p / 7.0)));
    col *= 1.0 - 0.07 * smoothstep(-9.0, 0.0, d) * step(d, 0.0);

    if (d > -1.0) {
        float into = max(d, 0.0);
        vec3 sea = mix(wet, shallow, 1.0 - exp(-into / 70.0));
        sea = mix(sea, deep, 1.0 - exp(-max(into - 40.0, 0.0) / 430.0));
        // The hand gathers a little more light under it; a click sends a ring through the surface.
        vec2 q = p / 31.0;
        float near = u_touch.z * exp(-sq(length(p - u_touch.xy) / 190.0));
        vec2 hit = struck(p, 300.0);
        vec2 at = dot(u_ring, u_ring) > 0.0 ? u_ring : u_touch.xy;
        float ring = exp(-sq(hit.x / 30.0)) * hit.y;
        q += normalize(p - at + 0.01) * ring * 0.55;
        float depth = mix(0.45, 1.15, smoothstep(0.0, 260.0, into)) * (1.0 + 0.45 * near);
        vec3 light = net(q, t, depth);
        float seen = smoothstep(10.0, 170.0, into) * mix(1.0, 0.55, smoothstep(300.0, 820.0, into)) * clamp(u_tuning.x, 0.0, 2.0);
        sea *= 1.0 - 0.07 * seen * (1.0 - light.g);
        sea = mix(sea, sun, clamp(light * (0.80 + 0.2 * near) * seen + ring * 0.18, 0.0, 1.0));
        // The next wave, coming in: a line of light with its shade behind, gone before it reaches the sand.
        float way = fract(beat + 0.62);
        float crest = into - mix(330.0, 24.0, smoothstep(0.0, 1.0, way)) + 15.0 * sin(p.x / 150.0 + turn) + 22.0 * (vnoise(vec2(p.x / 90.0, 4.0)) - 0.5);
        float there = smoothstep(0.0, 0.3, way) * smoothstep(1.0, 0.75, way);
        sea *= 1.0 - 0.10 * there * exp(-sq((crest - 17.0) / 15.0));
        sea = mix(sea, foam, there * 0.42 * exp(-sq(crest / 6.0)));
        // Foam: the lip of the sheet, and a lace that opens behind it.
        vec2 f = vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) + 16.0 * vec2(vnoise(p / 26.0), vnoise(p / 26.0 + 5.0));
        float a = 1.0 - abs(2.0 * vnoise(f / 15.0 + vec2(0.0, t * 0.11)) - 1.0);
        float b = 1.0 - abs(2.0 * vnoise(f / 6.5 - vec2(t * 0.05, 0.0)) - 1.0);
        float lace = smoothstep(0.76, 0.97, max(a, b * 0.95)) * exp(-into / 30.0) * smoothstep(0.0, 5.0, into);
        float lip = exp(-sq((into - 2.4) / 2.6));
        sea = mix(sea, foam, clamp(lace * 0.75 + lip * 0.9, 0.0, 1.0));
        col = mix(col, sea, clamp(d / max(px, 1.0) + 0.5, 0.0, 1.0));
    }
    return col;
}

// ---------------------------------------------------------------------------------------------------------- Caju

// A dune: its crest, how far each side reaches as it falls, and the brink that winds down from the crest. How much of
// the point it covers, and how much of that lies in the dune's own shade.
vec3 dune(vec2 p, vec2 top, float tall, float left, float right, float wind, float px) {
    float dx = p.x - top.x;
    float ridge = top.y + tall * (1.0 - exp(-abs(dx) / (dx < 0.0 ? left : right)));
    float down = max(p.y - top.y, 0.0);
    float brink = top.x + wind * (down * 0.62 + 40.0 * sin(down / 62.0) * (1.0 - exp(-down / 80.0)));
    float soft = px + down * 0.045;
    return vec3(clamp((p.y - ridge) / px + 0.5, 0.0, 1.0), smoothstep(-soft, soft, p.x - brink), p.y - ridge);
}

// The dune's colour at the point: lit, shaded, and the haze that gathers at its foot.
vec3 sided(vec3 lit, vec3 shade, vec3 haze, vec3 d, float dark, float mist) {
    vec3 c = mix(lit, shade, d.y * dark);
    c = mix(c, haze, mist * smoothstep(20.0, 300.0, d.z));
    return c + 0.05 * (1.0 - d.y) * exp(-d.z / 26.0);
}

vec3 dunes(vec2 p, float px, float t, float rise) {
    vec3 sky = u_paper[0].rgb;
    vec3 haze = u_paper[3].rgb;
    vec3 near = u_paper[1].rgb;
    vec3 shade = u_accent[0].rgb;
    vec3 sun = u_accent[1].rgb;
    vec3 far = u_accent[2].rgb;
    float glow = clamp(u_tuning.x, 0.0, 2.0);

    // The air trembles over the hot sand, only there.
    p.x += 1.5 * sin(p.y / 6.0 + t * 1.7) * exp(-sq((p.y - 520.0) / 46.0));
    vec3 col = mix(sky, haze, smoothstep(60.0, 560.0, p.y));
    vec2 at = vec2(452.0, 338.0 + (1.0 - rise) * 330.0);
    float r = length(p - at);
    col = mix(col, sun, clamp((0.42 * exp(-max(r - 92.0, 0.0) / 80.0) + 0.30 * exp(-r / 460.0)) * glow, 0.0, 1.0));
    // The disc, melting into the haze from below.
    float clear = clamp(0.62 + (at.y - p.y) / 200.0 + 0.16 * (vnoise(vec2(p.x / 300.0 + t * 0.006, p.y / 46.0)) - 0.5), 0.0, 1.0);
    col = mix(col, vec3(1.0, 1.0, 0.985), smoothstep(92.0 + px, 92.0 - px, r) * mix(0.10, 0.88, clear));

    float lean = u_lean.x;
    float sway = 7.0 * sin(t / 41.0);
    vec3 d = dune(p - vec2(-0.75 * lean, (1.0 - rise) * 60.0), vec2(208.0, 512.0), 46.0, 260.0, 190.0, 0.7, px);
    vec3 e = dune(p - vec2(-0.75 * lean, (1.0 - rise) * 60.0), vec2(836.0, 484.0), 78.0, 260.0, 240.0, 0.7, px);
    vec3 pale = mix(far, haze, 0.35);
    col = mix(col, sided(pale, mix(pale, shade, 0.22), haze, d, 1.0, 0.7), d.x);
    col = mix(col, sided(pale, mix(pale, shade, 0.26), haze, e, 1.0, 0.7), e.x);

    d = dune(p - vec2(-0.5 * lean, (1.0 - rise) * 110.0), vec2(1262.0 + sway * 0.4, 500.0), 168.0, 360.0, 250.0, 0.9, px);
    col = mix(col, sided(far, mix(far, shade, 0.42), haze, d, 1.0, 0.55), d.x);

    // The two near ones carry ripples across the wind, drifting very slowly.
    float ripple = sin((p.y * 1.25 + p.x * 0.42 + 9.0 * sin(p.x / 83.0 + p.y / 120.0) + 5.0 * vnoise(p / 40.0) - t * 0.35) / 3.6);
    vec3 warm = mix(far, near, 0.55);
    d = dune(p - vec2(-0.25 * lean, (1.0 - rise) * 170.0), vec2(534.0 + sway * 0.7, 560.0), 206.0, 430.0, 400.0, 0.8, px);
    vec3 side = sided(warm, mix(near, shade, 0.62), haze, d, 1.0, 0.30);
    col = mix(col, side * (1.0 + 0.012 * ripple * (1.0 - d.y)), d.x);
    float gust = exp(-sq((p.y - 549.0 - 0.10 * (p.x - 534.0)) / 15.0)) * exp(-max(p.x - 534.0, 0.0) / 150.0) * smoothstep(520.0, 590.0, p.x);

    d = dune(p - vec2(0.0, (1.0 - rise) * 240.0), vec2(1128.0 + sway, 632.0), 236.0, 560.0, 400.0, 0.9, px);
    side = sided(near, mix(near, shade, 0.90), haze, d, 1.0, 0.10);
    col = mix(col, side * (1.0 + 0.020 * ripple * (1.0 - d.y)), d.x);
    gust += exp(-sq((p.y - 618.0 - 0.08 * (p.x - 1128.0)) / 18.0)) * exp(-max(p.x - 1128.0, 0.0) / 210.0) * smoothstep(1112.0, 1196.0, p.x);

    // Sand in the wind: from the crests, wherever the hand passes, and a gust out from a click.
    vec2 hand = p - u_touch.xy;
    gust += 0.75 * u_touch.z * exp(-sq(hand.y / 34.0)) * exp(-sq(hand.x / 150.0));
    vec2 hit = struck(p, 430.0);
    gust += 1.1 * hit.y * exp(-sq(hit.x / 40.0));
    float streaks = fbm(vec2(p.x / 74.0 - t * 1.15, p.y / 7.0 + 0.6 * sin(p.x / 90.0 - t * 0.5)));
    col = mix(col, sun, clamp(gust * smoothstep(0.36, 0.74, streaks) * 0.62, 0.0, 1.0) * rise);

    float grain = hash(floor(p / 1.4)) - 0.5;
    return col + grain * 0.020 * smoothstep(500.0, 640.0, p.y);
}

// ------------------------------------------------------------------------------------------------------- Pitanga

const float SEA = 712.0;

vec3 clouds(vec2 p, float px, float t, float rise) {
    vec3 night = u_paper[0].rgb;
    vec3 dusk = u_paper[3].rgb;
    vec3 land = u_paper[1].rgb;
    vec3 ember = u_accent[0].rgb;
    vec3 gold = u_accent[1].rgb;
    vec3 body = u_accent[2].rgb;
    float glow = clamp(u_tuning.x, 0.0, 2.0) * mix(0.25, 1.0, rise);
    float gone = 452.0;

    float lean = u_lean.x;
    // The water shows the sky again, darker and broken.
    float below = p.y - SEA;
    bool sea = below > 0.0;
    vec2 s = sea ? vec2(p.x + 0.0, SEA - below * 1.35) : p;
    float far = 0.0;
    if (sea) {
        far = 640.0 / (below + 9.0);
        s.x += (vnoise(vec2((p.x - gone) * far / 190.0, far * 3.1 - t * 0.45)) - 0.5) * (8.0 + below * 0.55);
    }
    float v = clamp((SEA - s.y) / SEA, 0.0, 1.0);
    vec3 col = mix(dusk, night, smoothstep(0.02, 0.78, v));
    float across = exp(-sq((s.x - gone) / 560.0));
    col = mix(col, ember, clamp((0.62 * exp(-v * 7.5) * (0.35 + 0.65 * across)) * glow, 0.0, 1.0));
    col = mix(col, gold, clamp(0.80 * exp(-v * 24.0) * across * glow, 0.0, 1.0));

    // The first stars, high up, before the clouds.
    vec2 cell = floor(s / 44.0);
    float luck = hash(cell + 3.0);
    vec2 star = (cell + 0.2 + 0.6 * vec2(hash(cell + 11.0), hash(cell + 23.0))) * 44.0;
    float shine = step(0.86, luck) * exp(-sq(length(s - star) / 1.0)) * smoothstep(0.34, 0.75, v) * (0.65 + 0.35 * sin(t * 0.9 + luck * 90.0));
    float evening = exp(-sq(length(s - vec2(1128.0, 262.0)) / 1.9)) + 0.16 * exp(-length(s - vec2(1128.0, 262.0)) / 9.0);

    // Clouds on a ceiling that runs to the horizon: long bands, thinner the farther they are.
    float h = SEA + 40.0 - s.y;
    float z = 620.0 / max(h, 14.0);
    vec2 q = vec2((s.x + 0.6 * lean - gone) * z / 560.0, z * 1.9);
    vec2 drift = vec2(t * 0.012, t * 0.004);
    vec2 bent = q + drift + 0.35 * vec2(vnoise(q * 0.9 + 4.0), vnoise(q * 0.9 + 9.0));
    float here = fbm(vec2(bent.x * 0.62, bent.y * 1.7));
    float sunward = fbm(vec2(bent.x * 0.62 + (gone - s.x) * 0.00012, bent.y * 1.7 + 0.24));
    float thick = smoothstep(0.43, 0.72, here);
    // The side of a cloud that looks at the sun is the side with less cloud toward it.
    float lit = clamp((here - sunward) * 3.4 + 0.36, 0.0, 1.0);
    lit *= mix(0.42, 1.0, exp(-v * 2.6)) * mix(0.55, 1.0, exp(-sq((s.x - gone) / 900.0)));
    // The hand warms the clouds under it, and a click is heat lightning, far off and silent.
    float warm = u_touch.z * exp(-sq(length(p - u_touch.xy) / 210.0));
    vec2 hit = struck(p, 330.0);
    float flash = hit.y * exp(-sq(hit.x / 120.0)) * (0.6 + 0.4 * sin(u_touch.w * 41.0));
    lit = clamp(lit + 0.34 * warm + 0.55 * flash, 0.0, 1.3);
    vec3 fire = mix(ember, gold, clamp(exp(-v * 5.5) * across + 0.35 * flash, 0.0, 1.0));
    vec3 cloud = mix(body, fire, clamp(lit * glow, 0.0, 1.0) * 0.86);
    float clear = 1.0 - thick;
    col += (vec3(1.0, 0.93, 0.86) * shine * 0.7 + gold * evening * 0.9) * clear * rise;
    col = mix(col, cloud, thick * mix(0.92, 0.55, smoothstep(0.0, 0.06, 0.06 - v)));

    if (sea) {
        // Glints on the ripples, in a path under where the sun went.
        float path = exp(-sq((p.x - gone) / (90.0 + below * 1.5)));
        float glint = smoothstep(0.52, 0.92, vnoise(vec2((p.x - gone) / (15.0 + below * 0.34), far * 5.0 - t * 0.7)));
        col = mix(col * 0.46, land, smoothstep(0.0, 150.0, below) * 0.86);
        col += (gold * 0.42 + ember * 0.30) * glint * path * exp(-below / 58.0) * glow;
    }
    // The other shore: low hills against the last light.
    float hills = SEA - 3.0 - 30.0 * smoothstep(760.0, 1240.0, p.x + 0.5 * lean) * (0.55 + 0.45 * sin(p.x / 117.0 + 1.0)) - 9.0 * vnoise(vec2(p.x / 46.0, 2.0)) * smoothstep(640.0, 900.0, p.x);
    float shoreline = clamp((p.y - hills) / px + 0.5, 0.0, 1.0) * clamp((SEA + 1.5 - p.y) / px + 0.5, 0.0, 1.0);
    return mix(col, land * 0.8, shoreline * smoothstep(620.0, 760.0, p.x));
}

// ----------------------------------------------------------------------------------------------------- Vaga-lume

const float LAKE = 476.0;

// The trees on the far shore, and the nearer ones that come in from the left: how high the land stands at x.
float trees(float x) {
    float far = 24.0 + 30.0 * fbm(vec2(x / 96.0, 1.0)) + 7.0 * vnoise(vec2(x / 6.0, 5.0));
    float left = 176.0 * smoothstep(400.0, 40.0, x) * (0.62 + 0.38 * vnoise(vec2(x / 41.0, 8.0))) + 12.0 * vnoise(vec2(x / 8.0, 3.0)) * step(x, 400.0);
    return max(far, left);
}

// The light of the fireflies at a point: their glow in the air and on the water under each.
vec2 fireflies(vec2 p, float t, float rise) {
    const vec2 ROOM = vec2(104.0, 84.0);
    vec2 cell = floor(p / ROOM);
    vec2 sum = vec2(0.0);
    vec2 hit = struck(vec2(0.0), 430.0);
    // A reflection hangs below its light, so the rooms above are asked further than the ones beneath.
    for (int j = -2; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 c = cell + vec2(float(i), float(j));
            float a = hash(c + 0.7);
            float b = hash(c + 5.1);
            float e = hash(c + 9.4);
            vec2 at = (c + 0.5 + 0.40 * vec2(sin(t * (0.10 + 0.13 * a) + b * TAU) , cos(t * (0.09 + 0.12 * b) + a * TAU))) * ROOM;
            at += 7.0 * vec2(sin(t * 0.7 + e * TAU), cos(t * 0.9 + a * TAU));
            // They keep to the air over the water and its shores.
            float many = 0.80 * smoothstep(300.0, 440.0, at.y) * smoothstep(850.0, 660.0, at.y);
            if (e > many) continue;
            // Each has its own beat; near the hand they fall into one, as they do in nature.
            float together = u_touch.z * exp(-sq(length(at - u_touch.xy) / 250.0));
            float own = t * (0.55 + 0.45 * a) + b * TAU;
            float beat = sin(own);
            beat = mix(beat, sin(t * 2.6), together);
            float flash = 0.09 + sq(max(beat, 0.0));
            vec2 from = dot(u_ring, u_ring) > 0.0 ? u_ring : u_touch.xy;
            flash += 1.2 * hit.y * exp(-sq((length(at - from) - u_touch.w * 430.0) / 70.0));
            flash *= smoothstep(e * 0.8, e * 0.8 + 0.2, rise);
            float d = length(p - at);
            float size_ = 0.75 + 0.6 * a;
            sum.x += flash * (exp(-sq(d / (1.9 * size_))) * 1.25 + 0.34 * exp(-d / (10.0 * size_)) + 0.055 * exp(-d / 40.0)) * smoothstep(104.0, 60.0, d);
            float over = 24.0 + 46.0 * b;
            vec2 m = p - vec2(at.x, at.y + over);
            sum.y += flash * smoothstep(LAKE - 30.0, LAKE + 20.0, at.y) * (exp(-sq(m.x / 3.4) - sq(m.y / 16.0)) * 0.55 + 0.05 * exp(-length(m * vec2(1.0, 0.6)) / 18.0) * smoothstep(90.0, 45.0, length(m)));
        }
    }
    return sum;
}

vec3 lake(vec2 p, float px, float t, float rise) {
    vec3 night = u_paper[0].rgb;
    vec3 rim = u_paper[3].rgb;
    vec3 deep = u_paper[1].rgb;
    vec3 fly = u_accent[0].rgb;
    vec3 sheen = u_accent[1].rgb;
    vec3 lamp = u_accent[2].rgb;
    float glow = clamp(u_tuning.x, 0.0, 2.0);
    float lean = u_lean.x;

    float below = p.y - LAKE;
    bool on = below > 0.0;
    float still = on ? 420.0 / (below + 14.0) : 0.0;
    vec2 hit = struck(p, 210.0);
    float ring = hit.y * exp(-sq(hit.x / 16.0)) * sin(hit.x / 5.0);
    float tremble = on ? (vnoise(vec2(p.x * still / 260.0 + 3.0, still * 5.0 - t * 0.22)) - 0.5) : 0.0;
    vec2 s = on ? vec2(p.x + tremble * (3.0 + below * 0.11) + ring * 7.0, LAKE - below) : p;

    // The sky, a little light left over the far shore, the river of stars across it.
    float v = clamp((LAKE - s.y) / LAKE, 0.0, 1.0);
    vec3 col = mix(rim, night, smoothstep(0.0, 0.62, v));
    float river = exp(-sq((s.y - 40.0 - 0.30 * (s.x - 300.0)) / 120.0)) * (0.35 + 0.65 * fbm(s / 130.0));
    col += rim * river * 0.34;
    vec2 cell = floor(s / 30.0);
    float luck = hash(cell + 3.0);
    vec2 star = (cell + 0.2 + 0.6 * vec2(hash(cell + 11.0), hash(cell + 23.0))) * 30.0;
    float bright = step(0.80 - 0.25 * river, luck) * (0.35 + 0.65 * fract(luck * 37.0));
    float shine = bright * exp(-sq(length(s - star) / 0.95)) * smoothstep(0.10, 0.45, v) * (0.7 + 0.3 * sin(t * 1.1 + luck * 80.0));
    col += vec3(0.86, 0.95, 0.92) * shine * (on ? 0.35 : 0.85) * rise;

    // The land and its trees, and all of it again in the water.
    float land = trees(s.x + 0.6 * lean);
    float edge = on ? 1.5 + below * 0.05 : px;
    float wood = clamp((land - (LAKE - s.y)) / edge + 0.5, 0.0, 1.0);
    col = mix(col, deep * 0.55, wood);
    // One window is lit over there.
    vec2 home = vec2(1012.0 - 0.6 * lean, LAKE - 13.0);
    vec2 w = abs(s - home) - vec2(1.6, 2.3);
    float window = clamp(0.5 - max(w.x, w.y) / max(px, 1.0), 0.0, 1.0);
    float lit = window * (on ? 0.0 : 1.0) + 0.10 * exp(-length(s - home) / 15.0) * (on ? 0.4 : 1.0);
    if (on) {
        float path = exp(-sq((s.x - home.x) / (2.2 + below * 0.03))) * exp(-below / 70.0);
        lit += path * smoothstep(0.35, 0.75, vnoise(vec2(1.0, still * 9.0 - t * 0.3))) * 0.55;
        col = mix(col * 0.72, deep, smoothstep(0.0, 330.0, below) * 0.78);
        // Long quiet lines on the water, and where a click fell, rings.
        float lines = smoothstep(0.66, 0.92, vnoise(vec2(p.x * still / 330.0, still * 11.0 - t * 0.16)));
        col += sheen * (lines * 0.085 * exp(-below / 260.0) + 0.16 * max(ring, 0.0));
    }
    col += lamp * lit * glow * rise;
    // Mist lying along the shore.
    float mist = exp(-sq((p.y - LAKE - 6.0) / 30.0)) * (0.25 + 0.75 * fbm(vec2(p.x / 210.0 - t * 0.013, p.y / 60.0)));
    col = mix(col, mix(rim, sheen, 0.25), mist * 0.36);

    vec2 flies = fireflies(p, t, rise);
    vec3 hot = mix(fly, vec3(1.0), 0.35);
    col += mix(fly, hot, clamp(flies.x - 0.6, 0.0, 1.0)) * flies.x * glow;
    if (on) col += fly * flies.y * (0.45 + 0.55 * smoothstep(0.30, 0.70, vnoise(vec2(p.x / 9.0, p.y / 2.6 - t * 0.5)))) * glow * 0.8;

    // Reeds at both ends of the near shore, stirring a little.
    float sides = max(smoothstep(330.0, 0.0, p.x), smoothstep(1110.0, 1440.0, p.x));
    if (sides > 0.0 && p.y > 640.0) {
        col = mix(col, rim, 0.16 * sides * smoothstep(640.0, 860.0, p.y));
        float c0 = floor(p.x / 17.0);
        float cover = 0.0;
        for (int i = -2; i <= 2; i++) {
            float c = c0 + float(i);
            float a = hash(vec2(c, 41.0));
            float root = (c + 0.2 + 0.6 * a) * 17.0;
            float tall = (70.0 + 170.0 * hash(vec2(c, 7.0))) * max(smoothstep(330.0, 0.0, root), smoothstep(1110.0, 1440.0, root));
            float k = (H + 6.0 - p.y) / max(tall, 1.0);
            if (k < 0.0 || k > 1.0) continue;
            float bend = (a - 0.5) * 60.0 + 7.0 * sin(t * 0.45 + root / 60.0) + 22.0 * u_touch.z * exp(-sq(length(p - u_touch.xy) / 130.0)) * sign(p.x - u_touch.x);
            float x = root + bend * k * k;
            cover = max(cover, clamp((2.6 * (1.0 - k) + 0.35 - abs(p.x - x)) / max(px, 0.7) + 0.5, 0.0, 1.0));
        }
        col = mix(col, deep * 0.45, cover * 0.96);
    }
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
    vec2 mid = origin + size * px * 0.5;
    p = mid + (p - mid) / max(u_lean.y, 1.0) + vec2(u_lean.x, 0.0);
    float t = u_pose.x * max(u_tuning.y, 0.05);
    float rise = 1.0 - pow(1.0 - clamp(u_pose.z, 0.0, 1.0), 3.0);
    float place = u_paper[2].w;
    vec3 rgb = place < 0.5 ? water(p, px, t, rise)
        : place < 1.5 ? dunes(p, px, t, rise)
        : place < 2.5 ? clouds(p, px, t, rise)
        : lake(p, px, t, rise);

    float warmth = clamp(u_tuning.w, -1.0, 1.0);
    rgb.r *= 1.0 + warmth * 0.06;
    rgb.b *= 1.0 - warmth * 0.06;
    rgb += (noise(gl_FragCoord.xy) - 0.5) * (u_pose.w + 1.4 * clamp(u_tuning.z, 0.0, 2.0)) / 255.0;
    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0) * alpha * u_mix;
}
