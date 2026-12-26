// Opens a sealed site in the visitor's browser: every request of this place is answered from `sealed/`, decrypted with
// the key the gate kept (tools/seal/seal.mjs says how it's made). Without a key it steps aside and the gate shows.
const PIECE = 1 << 20, TAG = 16;
let key, manifest, asked = 0;

const store = () => new Promise((yes, no) => {
  const r = indexedDB.open("gate", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("keys");
  r.onsuccess = () => yes(r.result);
  r.onerror = () => no(r.error);
});
async function kept() {
  const db = await store();
  return new Promise((yes, no) => {
    const r = db.transaction("keys").objectStore("keys").get("key");
    r.onsuccess = () => { db.close(); yes(r.result); };
    r.onerror = () => { db.close(); no(r.error); };
  });
}

const iv = (nonce, i) => { const v = new Uint8Array(12); v.set(nonce); new DataView(v.buffer).setUint32(8, i); return v; };
const piece = (id, nonce, i, total, bytes) => crypto.subtle.decrypt(
  { name: "AES-GCM", iv: iv(nonce, i), additionalData: new TextEncoder().encode(`${id}|${i}|${total}`) }, key, bytes);

/** The words of one sealed part, a piece at a time, as they come. */
async function* opened(id, size) {
  const answer = await fetch(`/sealed/${id}`);
  if (!answer.ok) throw new Error(`${id}: ${answer.status}`);
  const total = Math.max(1, Math.ceil(size / PIECE));
  const reader = answer.body.getReader();
  let held = [], have = 0, nonce, i = 0;
  const take = (n) => {
    const out = new Uint8Array(n);
    let at = 0;
    while (at < n) {
      const first = held[0], room = Math.min(first.length, n - at);
      out.set(first.subarray(0, room), at);
      at += room;
      if (room === first.length) held.shift(); else held[0] = first.subarray(room);
    }
    have -= n;
    return out;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (value) { held.push(value); have += value.length; }
    if (!nonce && have >= 8) nonce = take(8);
    while (nonce && i < total) {
      const long = (i < total - 1 ? PIECE : size - (total - 1) * PIECE) + TAG;
      if (have < long) break;
      yield new Uint8Array(await piece(id, nonce, i, total, take(long)));
      i++;
    }
    if (done) break;
  }
  if (i < total) throw new Error(`${id}: cut short`);
}

async function read(fresh) {
  key ??= await kept().catch(() => undefined);
  if (!key) return undefined;
  if (manifest && !fresh || manifest && Date.now() - asked < 5000) return manifest;
  const answer = await fetch("/sealed/index", { cache: "no-cache" }).catch(() => undefined);
  if (!answer?.ok) return manifest;
  const bytes = new Uint8Array(await answer.arrayBuffer()), nonce = bytes.subarray(0, 8), sealed = bytes.subarray(8);
  const total = Math.ceil(sealed.length / (PIECE + TAG)), out = [];
  try {
    for (let i = 0; i < total; i++) out.push(await piece("index", nonce, i, total, sealed.subarray(i * (PIECE + TAG), (i + 1) * (PIECE + TAG))));
  } catch {
    // Another password since: the gate asks for it.
    key = manifest = undefined;
    return undefined;
  }
  manifest = JSON.parse(await new Blob(out).text());
  asked = Date.now();
  return manifest;
}

async function answer(request) {
  const url = new URL(request.url);
  const page = request.mode === "navigate";
  const all = await read(page);
  if (!all) return fetch(request);
  let name = decodeURIComponent(url.pathname);
  if (name.endsWith("/")) name += "index.html";
  let status = 200, file = all[name];
  if (!file && all[`${name}/index.html`]) return Response.redirect(`${url.pathname}/${url.search}`, 301);
  if (!file) {
    // The open files (the icon) are asked of the host.
    if (!page) return fetch(request);
    [status, file, name] = [404, all["/404.html"] ?? all["/index.html"], "/404.html"];
  }
  const words = (async function* () { for (const [id, size] of file.parts) yield* opened(id, size); })();
  const body = new ReadableStream({
    async pull(to) {
      try {
        const { done, value } = await words.next();
        if (done) to.close(); else to.enqueue(value);
      } catch (e) { to.error(e); }
    },
    cancel: () => words.return(),
  });
  const headers = { "content-type": file.type, "content-length": String(file.size), "cache-control": "no-store", "x-robots-tag": "noindex" };
  if (/\.(zip|gz|qcow2|xz|tar)$/.test(name)) headers["content-disposition"] = `attachment; filename="${name.split("/").pop()}"`;
  return new Response(body, { status, headers });
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  // The gate says a key was kept, or that it was let go.
  key = manifest = undefined;
  e.waitUntil(read(true).then((all) => e.ports[0]?.postMessage(!!all)));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET" || url.pathname.startsWith("/sealed/") || url.pathname === "/sw.js") return;
  e.respondWith(answer(e.request));
});
