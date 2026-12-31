// Drives postlinux.org: Shell's real living WebGL paper behind the page, synchronized with all twelve themes,
// desktop/sign-in pictures, and app previews.
import { livingPaper } from "./paper.js?v=84d61045d8";

const sheet = document.querySelector("[data-day]");
const all = (sel) => [...document.querySelectorAll(sel)];
const themeButtons = all("[data-wear]");
const appButtons = all("[data-see]");
const tall = matchMedia("(max-width: 760px)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function crossfade(old, path, alt) {
  if (!old) return null;
  if (old.querySelector("img")?.getAttribute("src") === `${path}.webp`) return old;
  const next = old.cloneNode(true);
  const img = next.querySelector("img");
  next.className = "coming";
  const src = next.querySelector("source");
  if (src) src.srcset = `${path}-tall.webp`;
  img.alt = alt;
  img.loading = "eager";
  img.src = `${path}.webp`;
  old.removeAttribute("id");
  old.removeAttribute("data-worn");
  old.after(next);
  img.decode().catch(() => {}).then(() => {
    next.getBoundingClientRect();
    next.className = "";
    setTimeout(() => old.remove(), 700);
  });
  return next;
}

const pressAll = (buttons, key, attr) =>
  buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[attr] === key)));

const preload = (path) => {
  new Image().src = `${path}${tall.matches ? "-tall" : ""}.webp`;
};

let shader = null;
let current = matchMedia("(prefers-color-scheme: dark)").matches ? sheet.dataset.night : sheet.dataset.day;
try {
  const saved = localStorage.getItem("postlinux.theme");
  if (saved && themeButtons.some((b) => b.dataset.wear === saved)) current = saved;
} catch {}

function wear(paper, remember = false) {
  current = paper;
  sheet.dataset.paper = paper;
  pressAll(themeButtons, paper, "wear");
  const label = themeButtons.find((b) => b.dataset.wear === paper)?.textContent ?? paper;
  for (const pic of all("[data-worn]")) {
    const img = pic.querySelector("img");
    img.dataset.alt ??= img.alt;
    const next = crossfade(pic, pic.dataset.worn.replace("{}", paper), img.dataset.alt.replace(/theme [^:]*/, `theme ${label}`));
    if (next) next.querySelector("img").dataset.alt = img.dataset.alt;
  }
  if (shader) shader.wear(paper).catch(() => {});
  if (remember) {
    try { localStorage.setItem("postlinux.theme", paper); } catch {}
  }
}

for (const b of themeButtons) {
  b.addEventListener("click", () => wear(b.dataset.wear, true));
  b.addEventListener("pointerenter", () => {
    all("[data-worn]").forEach((p) => preload(p.dataset.worn.replace("{}", b.dataset.wear)));
  }, { once: true });
}

for (const b of appButtons) {
  const group = appButtons.filter((s) => s.dataset.for === b.dataset.for);
  if (b === group[0]) b.setAttribute("aria-pressed", "true");
  b.addEventListener("click", () => {
    group.forEach((s) => s.setAttribute("aria-pressed", String(s === b)));
    crossfade(document.getElementById(b.dataset.for), `assets/shell/${b.dataset.see}`, b.dataset.alt);
  });
  b.addEventListener("pointerenter", () => preload(`assets/shell/${b.dataset.see}`), { once: true });
}

wear(current, false);

// Start Shell's real WebGL living paper shader behind the page
const canvas = document.getElementById("paper");
if (canvas) {
  fetch(new URL("papers/papers.json", import.meta.url))
    .then((r) => r.ok ? r.json() : null)
    .then(async (book) => {
      if (!book?.papers?.[current]) return;
      shader = await livingPaper(canvas, book, {
        paper: current,
        motion: reduced.matches ? "still" : "fluid",
      });
      if (!shader) return;
      reduced.addEventListener("change", () => shader.motion(reduced.matches ? "still" : "fluid"));
      // Keep the shader calm while reading deep in the folio, breathing when near the hero
      const checkScroll = () => shader.bare(scrollY < innerHeight * 0.75);
      addEventListener("scroll", checkScroll, { passive: true });
      checkScroll();
    })
    .catch(() => {});
}
