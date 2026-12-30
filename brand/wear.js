// A sheet that wears Shell's themes. In the page:
//   <article data-paper="maresia" data-day="maresia" data-night="vaga-lume">   the paper, and which one by day and night
//   <button data-wear="iris">                      choose a theme
//   <picture data-worn="assets/shell/{}">          a picture of the theme in hand; {}-tall.webp is a phone's
//   <button data-see="app-music" data-for="app">   show another picture in <picture id="app">
const sheet = document.querySelector('[data-day]');
const all = (what) => [...document.querySelectorAll(what)];
const papers = all('[data-wear]'), sights = all('[data-see]');
const tall = matchMedia('(max-width: 760px)');

// The next picture fades in over the one that is there, once it has arrived.
function show(old, path, alt) {
  if (old.querySelector('img').getAttribute('src') === `${path}.webp`) return old;
  const next = old.cloneNode(true), img = next.querySelector('img');
  next.className = 'coming';
  next.querySelector('source').srcset = `${path}-tall.webp`;
  img.alt = alt; img.loading = 'eager'; img.src = `${path}.webp`;
  old.removeAttribute('id'); old.removeAttribute('data-worn');
  old.after(next);
  img.decode().catch(() => {}).then(() => {
    next.getBoundingClientRect();
    next.className = '';
    setTimeout(() => old.remove(), 700);
  });
  return next;
}
const press = (buttons, chosen) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === chosen)));
const bring = (path) => { new Image().src = `${path}${tall.matches ? '-tall' : ''}.webp`; };

function wear(paper) {
  sheet.dataset.paper = paper;
  const button = papers.find((b) => b.dataset.wear === paper);
  press(papers, button);
  for (const p of all('[data-worn]')) {
    const img = p.querySelector('img');
    img.dataset.alt ??= img.alt;                             // "… in the theme {}"
    const next = show(p, p.dataset.worn.replace('{}', paper), img.dataset.alt.replace(/theme [^:]*/, `theme ${button?.textContent ?? paper}`));
    next.querySelector('img').dataset.alt = img.dataset.alt;
  }
}
for (const b of papers) {
  b.addEventListener('click', () => wear(b.dataset.wear));
  b.addEventListener('pointerenter', () => all('[data-worn]').forEach((p) => bring(p.dataset.worn.replace('{}', b.dataset.wear))), { once: true });
}
for (const b of sights) {
  const group = sights.filter((s) => s.dataset.for === b.dataset.for);
  if (b === group[0]) press(group, b);
  b.addEventListener('click', () => { press(group, b); show(document.getElementById(b.dataset.for), `assets/shell/${b.dataset.see}`, b.dataset.alt); });
  b.addEventListener('pointerenter', () => bring(`assets/shell/${b.dataset.see}`), { once: true });
}
wear(matchMedia('(prefers-color-scheme: dark)').matches ? sheet.dataset.night : sheet.dataset.day);
