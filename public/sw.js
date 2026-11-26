/* VeriPago service worker — mínimo e intencionalmente conservador.
 * - Requisito de instalación de la PWA en Android/Chrome.
 * - NO cachea datos de pagos ni respuestas de la API (todo debe venir en vivo del servidor).
 * - Si no hay internet al abrir una página, muestra /offline.html.
 */
const CACHE = "veripago-shell-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon.svg", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Solo navegaciones GET: red primero, página offline si falla. Todo lo demás pasa directo.
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
});
