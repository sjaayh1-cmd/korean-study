const SHELL_CACHE = 'korean-study-v62-shell-1';
const RUNTIME_CACHE = 'korean-study-v62-runtime-1';
const APP_SHELL = [
  './', './index.html', './topik-vocabulary.html', './topik-library/index.html',
  './extra-learning.html', './manifest.webmanifest', './pwa.js', './browser-tts.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'
];
const CACHEABLE_EXTERNAL = url =>
  url.hostname === 'cdn.jsdelivr.net' ||
  (url.hostname === 'huggingface.co' && url.pathname.includes('/voices/'));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const obsolete = keys.filter(key => key === 'korean-study-v6-android-shell-1' || key === 'korean-study-v6-shell-1');
    await Promise.all(obsolete.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Cache the pinned browser runtime and the ten tiny voice embeddings.
  // The large ONNX model files are cached by Transformers.js itself.
  if (url.origin !== self.location.origin) {
    if (!CACHEABLE_EXTERNAL(url)) return;
    event.respondWith((async () => {
      const cache = await caches.open(url.pathname.includes('/voices/') ? 'korean-study-v62-voice-styles' : RUNTIME_CACHE);
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok && response.type !== 'opaque') await cache.put(request, response.clone());
        return response;
      } catch (error) {
        return cached || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.includes('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        return (await caches.match(request)) || (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const cache = await caches.open(SHELL_CACHE);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return Response.error();
    }
  })());
});
