// Service worker mínimo: hace la app instalable. No guarda nada en caché, así las actualizaciones llegan siempre.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<meta charset=utf-8><meta name=viewport content="width=device-width"><body style="font:17px -apple-system,sans-serif;padding:20vh 28px;text-align:center"><h2>Sin conexión con el Facturador</h2><p>El computador está apagado o sin internet. Inténtalo de nuevo en un momento.</p>',
    {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}})));
});
