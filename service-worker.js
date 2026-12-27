// WW Pro-Calc Service Worker — v2 (v11.94)
// AUTO-VERSIONING: the worker reads currentVersion from the HTML and keeps one app cache per version.
// v2 changes:
//  • Activate no longer deletes the app cache (that left no offline copy on update day).
//    Old versions are still removed when a newer HTML is fetched.
//  • The folder link (…/WW-pro-calc/, any letter case) and links with ?query open the saved app offline.
//  • The app is saved under one clean address (Pro-3-19.html, no query).
//  • #8 photo reader files (Tesseract) are kept after first use, so photo read works offline.

const CACHE_PREFIX = 'ww-pro-calc-';
const TOOLS_CACHE = 'wwpc-tools-v1';
const TOOL_URLS = [
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/',
  'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/',
  'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/'
];

function scopePath() { return new URL(self.registration.scope).pathname; }       // e.g. /WW-pro-calc/
function appKey() { return new URL('Pro-3-19.html', self.registration.scope).href; } // the one clean address

self.addEventListener('install', function(event) { self.skipWaiting(); });

self.addEventListener('activate', function(event) {
  event.waitUntil(clients.claim());
});

self.addEventListener('message', function(event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function(event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // Photo reader files: keep after first use
  if (TOOL_URLS.some(function(p) { return req.url.indexOf(p) === 0; })) {
    event.respondWith(toolsCacheFirst(req));
    return;
  }

  if (url.origin !== self.location.origin) return;
  var path = url.pathname.toLowerCase(), scope = scopePath().toLowerCase();

  // The app page, or the folder link / index page (any letter case)
  var isApp = path.endsWith('/pro-3-19.html');
  var isFolder = path === scope || path === scope.replace(/\/$/, '') || path === scope + 'index.html' || path === '/';
  if (isApp || (isFolder && req.mode === 'navigate')) {
    event.respondWith(networkFirstHTML(req, isApp));
    return;
  }

  if (path.indexOf('manifest.json') !== -1 || path.indexOf('icon-') !== -1 || path.indexOf('favicon') !== -1) {
    event.respondWith(cacheFirst(req));
    return;
  }
  // Everything else: network only
});

// Newest saved copy of the app, from any app cache
function savedApp() {
  return caches.keys().then(function(keys) {
    var ours = keys.filter(function(k) { return k.indexOf(CACHE_PREFIX) === 0; }).reverse();
    var i = 0;
    function next() {
      if (i >= ours.length) return undefined;
      return caches.open(ours[i++]).then(function(c) { return c.match(appKey(), { ignoreSearch: true }); })
        .then(function(r) { return r || next(); });
    }
    return next();
  });
}

function networkFirstHTML(request, isApp) {
  return fetch(request, { cache: 'no-store' }).then(function(res) {
    if (!res || !res.ok) throw new Error('not ok');
    if (!isApp) return res; // folder link online: the redirect page, not cached
    var copy = res.clone();
    return copy.text().then(function(html) {
      var m = html.match(/var\s+currentVersion\s*=\s*['"]([^'"]+)['"]/);
      if (!m) return res;
      var name = CACHE_PREFIX + m[1];
      return caches.keys().then(function(keys) {
        return Promise.all(keys.filter(function(k) { return k.indexOf(CACHE_PREFIX) === 0 && k !== name; }).map(function(k) { return caches.delete(k); }));
      }).then(function() {
        return caches.open(name).then(function(c) {
          return c.put(appKey(), new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
        });
      }).then(function() { return res; }, function() { return res; });
    });
  }).catch(function() {
    return savedApp().then(function(r) { return r || Response.error(); });
  });
}

function cacheFirst(request) {
  return caches.match(request).then(function(cached) {
    if (cached) return cached;
    return fetch(request).then(function(res) {
      if (!res || !res.ok) return res;
      var copy = res.clone();
      return caches.keys().then(function(keys) {
        var ours = keys.filter(function(k) { return k.indexOf(CACHE_PREFIX) === 0; });
        return caches.open(ours.length ? ours[ours.length - 1] : CACHE_PREFIX + 'static');
      }).then(function(c) { return c.put(request, copy); }).then(function() { return res; }, function() { return res; });
    });
  });
}

function toolsCacheFirst(request) {
  return caches.open(TOOLS_CACHE).then(function(c) {
    return c.match(request, { ignoreVary: true }).then(function(hit) {
      if (hit) return hit;
      return fetch(request).then(function(res) {
        if (res && (res.ok || res.type === 'opaque')) c.put(request, res.clone()).catch(function() {});
        return res;
      });
    });
  });
}
