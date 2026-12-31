// The living paper: Shell's own three shaders (papers/*.glsl, brought by tools/from_shell.py) on the visitor's graphics
// card. Shell draws in a space of 1440 by 900 kept to the foot of the screen; the numbers of each theme are in
// papers/papers.json. It breathes while the desktop is bare, answers the hand, and stands still when nothing moves.
const BREATH = 11, INTRO = 1.1, CROSSFADE = .7, LEAN = 1.03;
const VERTEX = `attribute vec2 at; varying vec2 v_coords;
void main() { v_coords = vec2(at.x * .5 + .5, .5 - at.y * .5); gl_Position = vec4(at, 0., 1.); }`;
const easeOut = (k) => 1 - (1 - k) ** 3;

export async function livingPaper(canvas, book, look) {
  // the first shaders built while the browser still starts its graphics can come out broken: wait for it
  if (document.readyState !== "complete") await new Promise((go) => addEventListener("load", go, { once: true }));
  if (!document.hidden) await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const programs = {};
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  async function program(name) {
    if (programs[name]) return programs[name];
    const source = await (await fetch(new URL(`papers/${name}.glsl`, import.meta.url))).text();
    const made = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(kind); gl.shaderSource(shader, text); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(shader)}`);
      gl.attachShader(made, shader);
    }
    gl.bindAttribLocation(made, 0, "at"); gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(made)}`);
    const at = {}; for (let i = gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const u = gl.getActiveUniform(made, i).name; at[u.replace("[0]", "")] = gl.getUniformLocation(made, u);
    }
    return programs[name] = { made, at };
  }

  const now = () => performance.now() / 1000;
  let paper = look.paper, under = null, turned = 0, motion = look.motion, bare = true, born = now(), last = now(), life = 0;
  let amplitude = 0, presence = 0, moved = -1e6, struck = -1e6, dirty = true, raf = 0, grain = Math.min(devicePixelRatio || 1, 1.5);
  const hand = [720, 450], ring = [0, 0];
  const slow = []; // the last frames' times: a slow card gives up detail first, and then the breath
  let tired = false;

  function size() {
    canvas.width = Math.max(1, Math.round(innerWidth * grain)); canvas.height = Math.max(1, Math.round(innerHeight * grain));
    gl.viewport(0, 0, canvas.width, canvas.height); dirty = true; wake();
  }
  const place = (x, y) => { // the screen's point on Shell's paper
    const px = 1 / Math.max(innerWidth / 1440, innerHeight / 900);
    const x0 = (1440 - innerWidth * px) / 2, y0 = 900 - innerHeight * px, cx = 720, cy = y0 + innerHeight * px / 2;
    return [cx + (x0 + x * px - cx) / LEAN, cy + (y0 + y * px - cy) / LEAN];
  };
  function paint(key, mix, rise) {
    const p = book.papers[key], { made, at } = programs[p.shader], t = now();
    gl.useProgram(made);
    for (const [name, value] of Object.entries(p)) if (name.startsWith("u_") && at[name]) gl.uniformMatrix4fv(at[name], false, value);
    if (at.u_curve) gl.uniformMatrix4fv(at.u_curve, false, book.curves);
    gl.uniform2f(at.size, canvas.width, canvas.height); gl.uniform1f(at.alpha, 1); gl.uniform1f(at.u_mix, mix);
    gl.uniform4f(at.u_pose, p.shader === "waves" ? t - born : life, amplitude, rise, 1);
    gl.uniform4f(at.u_touch, ...hand, motion === "still" ? 0 : presence * (motion === "reduced" ? .5 : 1), motion === "still" ? 1e3 : Math.min(1e3, t - struck));
    gl.uniform2f(at.u_ring, ...ring); gl.uniform4f(at.u_tuning, 1, 1, 1, 0); gl.uniform2f(at.u_lean, 0, LEAN);
    if (at.u_tint) gl.uniform4f(at.u_tint, 0, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function frame() {
    raf = 0;
    const t = now(), dt = Math.min(.25, t - last); last = t;
    const alive = motion === "fluid" && bare && !tired, near = (from, to, speed) => from + (to - from) * (1 - Math.exp(-dt * speed));
    amplitude = near(amplitude, alive ? BREATH : 0, 2.4); presence = near(presence, t - moved < 3 ? 1 : 0, 6);
    life += dt * amplitude / BREATH;
    const rise = motion === "still" ? 1 : easeOut(Math.min(1, (t - born) / INTRO)), k = under ? easeOut(Math.min(1, (t - turned) / CROSSFADE)) : 1;
    if (under) paint(under, 1, rise);
    paint(paper, k, rise);
    if (under && k >= 1) under = null;
    dirty = false; canvas.classList.add("alive");
    if (alive || amplitude > .02 || presence > .01 || rise < 1 || under || t - struck < 1.8) { watch(dt); wake(); }
  }
  function watch(dt) {
    slow.push(dt); if (slow.length < 24) return;
    const middle = slow.sort((a, b) => a - b)[12]; slow.length = 0;
    if (middle > .024 && grain > .5) { grain = Math.max(.5, grain * .7); size(); }
    else if (middle > .05) tired = true;
  }
  const wake = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); };
  const nudge = () => { if (motion !== "still") { last = Math.max(last, now() - .05); wake(); } };

  try { await program(book.papers[paper].shader); } catch (e) { console.error(e); return null; }
  size(); addEventListener("resize", size);
  document.addEventListener("visibilitychange", () => { last = now(); wake(); });
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); canvas.classList.remove("alive"); });
  addEventListener("pointermove", (e) => {
    if (e.target !== canvas && !e.target.closest?.("[data-bare]")) return;
    [hand[0], hand[1]] = place(e.clientX, e.clientY); moved = now(); nudge();
  }, { passive: true });
  addEventListener("pointerdown", (e) => {
    if (e.target !== canvas && !e.target.matches?.("[data-bare]")) return;
    [ring[0], ring[1]] = place(e.clientX, e.clientY); struck = now(); nudge();
  }, { passive: true });

  return {
    async wear(key) {
      if (key === paper) return;
      await program(book.papers[key].shader);
      if (motion !== "still") { under = paper; turned = now(); }
      paper = key; last = now(); wake();
    },
    motion(kind) { motion = kind; last = now(); wake(); },
    bare(is) { bare = is; last = now(); wake(); },
    rise() { born = last = now(); wake(); },
  };
}
