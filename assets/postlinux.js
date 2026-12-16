// Post Linux OS — interactive Monolito Shell presentation page (2026-12-16)
// Drives both the full-page GPU backdrop and the inline Shell screen preview across all 8 themes.

import { createWaveCanvas } from "./waves.js?v=d6a4069e7e";

const root = document.documentElement;
const THEMES = {
  guava:           { label: "Guava",         family: "waves",    familyLabel: "Waves" },
  porcelain:       { label: "Porcelain",     family: "waves",    familyLabel: "Waves" },
  iris:            { label: "Electric Iris", family: "waves",    familyLabel: "Waves" },
  obsidian:        { label: "Obsidian",      family: "waves",    familyLabel: "Waves" },
  "solar-spray":   { label: "Solar Spray",   family: "graffiti", familyLabel: "Graffiti" },
  "neon-concrete": { label: "Neon Concrete", family: "graffiti", familyLabel: "Graffiti" },
  "vellum-cream":  { label: "Vellum Cream",  family: "paper",    familyLabel: "Math Paper" },
  "slate-chalk":   { label: "Slate Chalk",   family: "paper",    familyLabel: "Math Paper" },
};
const VALID_PAPERS = Object.keys(THEMES);
const VALID_MOTION = ["fluid", "reduced", "still"];

const bgCanvas = document.querySelector("[data-waves-canvas]");
const previewCanvas = document.querySelector("[data-preview-canvas]");
const bgWaves = bgCanvas ? createWaveCanvas(bgCanvas, root.dataset.paper || "iris", root.dataset.motion || "fluid") : null;
const previewWaves = previewCanvas ? createWaveCanvas(previewCanvas, root.dataset.paper || "iris", root.dataset.motion || "fluid") : null;
if (bgWaves) root.classList.add("webgl-ready");
if (previewWaves) root.classList.add("preview-webgl-ready");

function setPaper(paper) {
  if (!VALID_PAPERS.includes(paper)) return;
  const meta = THEMES[paper];
  root.dataset.paper = paper;
  root.dataset.family = meta.family;
  try { localStorage.setItem("postlinux-paper", paper); } catch {}
  bgWaves?.setPaper(paper);
  previewWaves?.setPaper(paper);
  for (const el of document.querySelectorAll("[data-pick-paper]")) {
    el.setAttribute("aria-checked", String(el.dataset.pickPaper === paper));
  }
  for (const el of document.querySelectorAll("[data-active-theme-name]")) el.textContent = meta.label;
  for (const el of document.querySelectorAll("[data-theme-upper]")) el.textContent = meta.label.toUpperCase();
  for (const el of document.querySelectorAll("[data-family-label]")) el.textContent = meta.familyLabel;
}

function setMotion(motion) {
  if (!VALID_MOTION.includes(motion)) return;
  root.dataset.motion = motion;
  try { localStorage.setItem("postlinux-motion", motion); } catch {}
  bgWaves?.setMotion(motion);
  previewWaves?.setMotion(motion);
  for (const el of document.querySelectorAll("[data-pick-motion]")) {
    el.setAttribute("aria-checked", String(el.dataset.pickMotion === motion));
  }
}

setPaper(root.dataset.paper || "iris");
setMotion(root.dataset.motion || "fluid");

document.addEventListener("click", (e) => {
  const p = e.target.closest("[data-pick-paper]");
  if (p) { setPaper(p.dataset.pickPaper); return; }
  const m = e.target.closest("[data-pick-motion]");
  if (m) { setMotion(m.dataset.pickMotion); return; }
});

// ------------------------------------------------------------------ live clock & date
const dateFmt = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });
function updateClocks() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const dStr = dateFmt.format(now);
  for (const el of document.querySelectorAll("[data-clock]")) el.textContent = `${hh}:${mm}`;
  for (const el of document.querySelectorAll("[data-date]")) el.textContent = dStr;
}
updateClocks();
setInterval(updateClocks, 15000);

// ------------------------------------------------------------------ screen mode: Desktop vs Sign in
const views = document.querySelectorAll("[data-screen]");
const tabs = document.querySelectorAll("[data-view-tab]");

function setScreen(name) {
  for (const v of views) v.classList.toggle("active", v.dataset.screen === name);
  for (const t of tabs) {
    if (t.getAttribute("role") === "tab") {
      t.setAttribute("aria-selected", String(t.dataset.viewTab === name));
    }
  }
  if (name === "desktop") previewWaves?.riseAgain();
}
for (const t of tabs) {
  t.addEventListener("click", () => setScreen(t.dataset.viewTab));
}

// ------------------------------------------------------------------ Desktop dock & frosted panes
const panes = [...document.querySelectorAll(".shell-pane[data-pane]")];
const dockBtns = [...document.querySelectorAll("[data-open-pane]")];
const ambientEl = document.querySelector("[data-ambient-clock]");
let activePane = null;

function openPane(name) {
  const next = activePane === name ? null : name;
  activePane = next;
  for (const p of panes) p.hidden = p.dataset.pane !== next;
  for (const b of dockBtns) {
    if (b.classList.contains("dock-btn")) b.dataset.active = String(b.dataset.openPane === next);
  }
  ambientEl?.classList.toggle("dimmed", Boolean(next));
  if (next === "search") {
    const input = document.querySelector(".pane-search-input");
    if (input) setTimeout(() => input.focus(), 40);
  }
}

for (const b of dockBtns) {
  b.addEventListener("click", () => openPane(b.dataset.openPane));
}
for (const c of document.querySelectorAll(".pane-close")) {
  c.addEventListener("click", () => openPane(null));
}

// Command Palette filter
const ITEMS = [
  { name: "Theme: Neon Concrete", suite: "Graffiti", note: "Dark poured concrete & neon lime", theme: "neon-concrete" },
  { name: "Theme: Vellum Cream", suite: "Math Paper", note: "Unit circle, sine & golden spiral", theme: "vellum-cream" },
  { name: "Theme: Solar Spray", suite: "Graffiti", note: "Sunlit concrete & cobalt stroke", theme: "solar-spray" },
  { name: "Theme: Slate Chalk", suite: "Math Paper", note: "Blackboard & chalk gold", theme: "slate-chalk" },
  { name: "Theme: Obsidian", suite: "Waves", note: "Silk dark waves & celestial motes", theme: "obsidian" },
  { name: "Atelier", suite: "Studio", note: "Ideas, souls and launchers" },
  { name: "Board (λ)", suite: "Academy", note: "Visual Sugar Syntax universes" },
  { name: "MINITRON", suite: "Workshop", note: "AI harness and living dock balloons" },
  { name: "CLI", suite: "System", note: "Monolito Shell-first terminal" },
  { name: "Money", suite: "Desk", note: "Personal ledger & dock glance" },
  { name: "Shell Settings", suite: "System", note: "8 themes, Theme Studio & pointer styles", pane: "control" },
];
const searchInput = document.querySelector(".pane-search-input");
const searchResults = document.querySelector(".pane-search-results");
function renderSearch(q = "") {
  if (!searchResults) return;
  const term = q.trim().toLowerCase();
  const list = term ? ITEMS.filter((a) => `${a.name} ${a.suite} ${a.note}`.toLowerCase().includes(term)) : ITEMS.slice(0, 5);
  searchResults.innerHTML = "";
  if (!list.length) {
    searchResults.innerHTML = `<div class="pane-search-row"><span>No matching command or app.</span><small>0</small></div>`;
    return;
  }
  for (const a of list) {
    const row = document.createElement(a.theme || a.pane ? "button" : "div");
    row.className = "pane-search-row";
    if (row.tagName === "BUTTON") {
      row.type = "button";
      row.style.cssText = "all:unset;box-sizing:border-box;cursor:pointer;display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:7px 10px;border-radius:10px;background:var(--pill-bg);font-size:13px;width:100%";
      row.addEventListener("click", () => {
        if (a.theme) setPaper(a.theme);
        if (a.pane) openPane(a.pane);
      });
    }
    row.innerHTML = `<span><strong>${a.name}</strong> · ${a.note}</span><small>${a.suite}</small>`;
    searchResults.append(row);
  }
}
renderSearch();
searchInput?.addEventListener("input", (e) => renderSearch(e.target.value));

// Calendar
const calGrid = document.querySelector("[data-cal-grid]");
const calMonth = document.querySelector("[data-cal-month]");
if (calGrid && calMonth) {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth(), today = now.getDate();
  calMonth.textContent = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(now);
  const dows = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const firstDow = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const cells = dows.map((d) => `<span class="dow">${d}</span>`);
  for (let i = 0; i < firstDow; i++) cells.push(`<span></span>`);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`<span class="day${d === today ? " today" : ""}">${d}</span>`);
  calGrid.innerHTML = cells.join("");
}

// Sign-in greeter demo
const signinForm = document.querySelector("[data-signin-form]");
const pwInput = document.querySelector("[data-pw-input]");
const pwEye = document.querySelector("[data-pw-eye]");
const signinBox = document.querySelector("[data-signin-box]");
const signinHint = document.querySelector("[data-signin-hint]");

pwEye?.addEventListener("click", () => {
  if (!pwInput) return;
  const show = pwInput.type === "password";
  pwInput.type = show ? "text" : "password";
  pwEye.setAttribute("aria-label", show ? "Hide password" : "Show password");
});

signinForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = (pwInput?.value || "").trim();
  if (!val || val.toLowerCase() === "guest") {
    if (pwInput) pwInput.value = "";
    if (signinHint) signinHint.textContent = "Password is \"guest\", or leave blank to enter.";
    setScreen("desktop");
  } else {
    if (signinHint) signinHint.textContent = "Wrong password — try \"guest\".";
    if (signinBox) {
      signinBox.classList.remove("shake");
      void signinBox.offsetWidth;
      signinBox.classList.add("shake");
    }
  }
});
