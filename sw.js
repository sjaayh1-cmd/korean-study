const SHELL_CACHE = 'korean-study-v62-shell-rollback-3';
const RUNTIME_CACHE = 'korean-study-v62-runtime-2';
const APP_SHELL = [
  './', './index.html', './topik-vocabulary.html',
  './extra-learning.html', './manifest.webmanifest', './pwa.js?v=6.2.5-r3', './browser-tts.js?v=6.2.5-r3'
];
const CACHEABLE_EXTERNAL = url =>
  url.hostname === 'cdn.jsdelivr.net' ||
  (url.hostname === 'huggingface.co' && url.pathname.includes('/voices/'));

async function fetchVoiceResource(request) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(request);
      if (attempt === 1 || ![408, 502, 503, 504].includes(response.status)) return response;
      if (response.body) await response.body.cancel();
    } catch (error) {
      if (attempt === 1 || request.signal.aborted || self.navigator.onLine === false) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 800));
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(APP_SHELL.map(path => new Request(new URL(path, self.location.href), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const obsolete = keys.filter(key => ['korean-study-v6-android-shell-1', 'korean-study-v6-shell-1', 'korean-study-v62-shell-1', 'korean-study-v62-shell-2', 'korean-study-v62-shell-3', 'korean-study-v62-shell-4', 'korean-study-v62-shell-5', 'korean-study-v62-shell-6', 'korean-study-v62-shell-7', 'korean-study-v62-shell-8', 'korean-study-v62-shell-rollback-1', 'korean-study-v62-shell-rollback-2'].includes(key));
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
    const model = url.hostname === 'huggingface.co' &&
      url.pathname.startsWith('/open-world-group/Supertonic-3-ONNX/resolve/');
    if (!CACHEABLE_EXTERNAL(url) && !model) return;
    if (model && !url.pathname.includes('/voices/')) {
      event.respondWith(fetchVoiceResource(request));
      return;
    }
    event.respondWith((async () => {
      const cache = await caches.open(url.pathname.includes('/voices/') ? 'korean-study-v62-voice-styles' : RUNTIME_CACHE);
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;
      try {
        const response = await fetchVoiceResource(request);
        if (response && response.ok && response.type !== 'opaque') await cache.put(request, response.clone());
        return response;
      } catch (error) {
        return cached || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.includes('/api/') || url.pathname.slice(url.pathname.lastIndexOf('/') + 1).startsWith('voice-pack-')) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        return (await (await caches.open(SHELL_CACHE)).match(request)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return Response.error();
    }
  })());
});
