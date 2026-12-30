const STATIC_CACHE = 'caltrac-static-v2';
const PHOTO_MODEL_CACHE = 'caltrac-photo-model-v1';
const SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './pwa-icon.svg',
  './food-references.txt',
  './food-estimator-references.txt'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('caltrac-static-') && key !== STATIC_CACHE)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isPhotoModelAsset(url) {
  if (url.hostname === 'cdn.jsdelivr.net') {
    return url.pathname.includes('/@tensorflow/tfjs@4.22.0/')
      || url.pathname.includes('/@tensorflow-models/mobilenet@2.1.1/');
  }
  if (url.hostname === 'tfhub.dev') {
    return url.pathname.includes('/google/imagenet/mobilenet_v2_100_224/classification/');
  }
  return url.hostname === 'storage.googleapis.com'
    && (url.pathname.includes('mobilenet_v2_100_224') || url.pathname.includes('tfhub-lite-models'));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith(
        fetch(request).then((response) => {
          if (response.ok) {
            event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.put(request, response.clone())).catch(() => {}));
          }
          return response;
        }).catch(() => caches.match(new URL('./index.html', self.registration.scope)))
      );
      return;
    }

    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.put(request, response.clone())).catch(() => {}));
        }
        return response;
      }))
    );
    return;
  }

  if (!isPhotoModelAsset(url)) return;
  event.respondWith(
    caches.open(PHOTO_MODEL_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') {
        event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
      }
      return response;
    })
  );
});
