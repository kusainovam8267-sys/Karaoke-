/* LyriLingo service worker: приём файлов через «Поделиться» (Web Share Target).
   Приложение не кешируется — всегда грузится свежая версия. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith(
      (async () => {
        try {
          const form = await event.request.formData();
          const file = form.getAll("audio").find((f) => f && typeof f !== "string");
          if (file) {
            const cache = await caches.open("lyrilingo-share");
            await cache.put(
              "/shared-audio",
              new Response(file, {
                headers: { "Content-Type": file.type || "audio/mpeg", "X-File-Name": encodeURIComponent(file.name || "audio.mp3") },
              }),
            );
          }
        } catch (e) {
          /* откроем главную в любом случае */
        }
        return Response.redirect("/?shared=1", 303);
      })(),
    );
  }
});
