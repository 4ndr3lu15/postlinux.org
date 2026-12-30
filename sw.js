// The gate that stood here is gone (2026-12-30): whoever has its worker still gets this one, which clears up and leaves.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  indexedDB.deleteDatabase("gate");
  await self.registration.unregister();
  for (const page of await self.clients.matchAll({ type: "window" })) page.navigate(page.url);
})()));
