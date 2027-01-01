// Runs inside the service worker.

// Files and text that were shared with the installed app wait here until the page
// that opens takes them; see src/offline/shared.js.
self.addEventListener("fetch", (event) => {
  const { method, url } = event.request;
  if (method !== "POST" || new URL(url).pathname !== "/app/share") return;
  event.respondWith(
    (async () => {
      const form = await event.request.formData(),
        shared = form.getAll("files"),
        text = [form.get("title"), form.get("text")].filter(Boolean).join("\n");
      if (!shared.length && text)
        shared.push(new File([text], "", { type: "text/plain" }));
      const cache = await caches.open("pagevoice-shared");
      for (const [i, file] of shared.entries())
        await cache.put(
          `/shared/${i}`,
          new Response(file, {
            headers: { "X-Name": encodeURIComponent(file.name) },
          }),
        );
      return Response.redirect("/app/#shared", 303);
    })(),
  );
});

// A new version normally waits until the reader
// accepts it, so that a book in use is not interrupted. The introduction page has
// nothing to interrupt and no update button, so without an open reader the new
// version starts at once and refreshes that page.
const openPages = () =>
  self.clients.matchAll({ type: "window", includeUncontrolled: true });
const inReader = (page) => new URL(page.url).pathname.startsWith("/app");

self.addEventListener("install", (event) =>
  event.waitUntil(
    openPages().then((pages) => {
      if (self.registration.active && !pages.some(inReader))
        return self.skipWaiting();
    }),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      // Only pages that an earlier version served. There are none on a first
      // visit, so the page is not reloaded under someone who is reading it.
      const pages = await self.clients.matchAll({ type: "window" });
      // Not awaited: a page cannot load until this version is active.
      for (const page of pages)
        if (!inReader(page)) page.navigate(page.url).catch(() => {});
    })(),
  ),
);
