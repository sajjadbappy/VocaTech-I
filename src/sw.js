/* VocaTech I offline app shell service worker. */
var CACHE_NAME = 'vocatech-i-shell-v13';
var ENTRY = './';
var ENTRY_INTEGRITY = '';
var SHELL_FILES = [ENTRY, './manifest.webmanifest', './icon.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];
var rootUrl = new URL('./', self.location.href).href;
var shellUrls = SHELL_FILES.map(function (file) { return new URL(file, self.location.href).href; });

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // A partial release must never evict a working offline installation.
      var files = ENTRY_INTEGRITY ? SHELL_FILES.slice(1) : SHELL_FILES;
      var assets = cache.addAll(files.map(function (file) {
        return new Request(new URL(file, self.location.href), { cache: 'reload' });
      }));
      if (!ENTRY_INTEGRITY) return assets;
      // A deployment can temporarily serve the preceding HTML at the same URL.
      // Verify this release before activation and keep navigation keys canonical.
      var entry = new URL(ENTRY, self.location.href);
      entry.searchParams.set('release', CACHE_NAME);
      var page = fetch(entry.href, {cache:'no-store', integrity:ENTRY_INTEGRITY, redirect:'error'})
        .then(function (response) {
          if (!response.ok) throw Error('Shell download failed');
          return cache.put(shellUrls[0], response);
        });
      return Promise.all([assets, page]);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) { return /^vocatech-i-shell-v\d+(-[a-f0-9]+)?$/.test(key) && key !== CACHE_NAME; }).map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') { return; }
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin || request.headers.has('authorization')) { return; }
  if (url.search && !/^\?view=(practice|vocabulary|archive|progress|search|settings)$/.test(url.search)) { return; }
  url.search = '';
  url.hash = '';
  if (request.mode === 'navigate' && (url.href === rootUrl + 'index.html' ||
      url.href === rootUrl + 'VocaTech%20I.html')) url.href = shellUrls[0];
  if (shellUrls.indexOf(url.href) < 0) { return; }
  event.respondWith(
    caches.match(url.href, { cacheName: CACHE_NAME }).then(function (hit) {
      if (hit) { return hit; }
      return fetch(request).then(function (response) {
        if (response && response.ok && !response.redirected && !/private|no-store/i.test(response.headers.get('Cache-Control') || '')) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(url.href, copy); });
        }
        return response;
      }).catch(function () {
        if (request.mode === 'navigate') {
          return caches.match(ENTRY, { cacheName: CACHE_NAME });
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
