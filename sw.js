/* Registro TAVI · Service worker
 * Guarda en caché SOLO los archivos de la aplicación (HTML, CSS, JS, librerías).
 * Nunca guarda respuestas del servidor (datos de pacientes). */
const VERSION = 'tavi-v1.0.0';
const APP_SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/config.js', 'js/schema.js', 'js/extractor.js', 'js/ui.js', 'js/demo.js', 'js/api.js', 'js/docs.js', 'js/admin.js', 'js/app.js',
  'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'vendor/mammoth/mammoth.browser.min.js',
  'img/icon-192.png', 'img/icon-512.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // API y terceros: siempre red
  // Red primero (para recibir actualizaciones); si no hay conexión, caché
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
