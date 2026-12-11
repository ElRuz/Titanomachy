// Titanomachy service worker: makes repeat visits instant and lets bot games run with no internet.
// - The game page: network first (you always get the newest version), saved copy when offline.
// - Art in img/ has content-hashed names, so a saved copy never goes stale: cache first.
// - Other files (fight models, fonts, Firebase scripts): saved copy first, refreshed in the background.
// - Videos (rv/*.mp4) and the database are never cached here (streamed / live data).
const VER = 'tm-v4';                       // bump to drop every old cache
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png', 'cg.js', 'meta.js','privacy.html','audio/theme.mp3'];

self.addEventListener('install', e => {
  // save the app shell so the game opens offline from the first install
  e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // remove caches from older versions, then take control of open pages
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Save a good response (opaque cross-origin responses are fine for scripts/fonts)
const put = (req, res) => {
  if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(VER).then(c => c.put(req, copy)); }
  return res;
};

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                                   // writes go straight to the network
  const url = new URL(req.url);
  if (/\.mp4$/.test(url.pathname) || req.headers.has('range')) return; // videos stream normally
  if (/firestore|googleapis\.com\/(identitytoolkit|securetoken)|firebaseio/.test(url.href)) return; // live data / sign-in

  // The page itself: newest from the network, saved copy if offline
  if (req.mode === 'navigate') {
    // the 3D arena opens in a frame (also a navigation): keep it under its own key, never as the game page
    const key = url.origin === location.origin && /\/fight\//.test(url.pathname) ? 'fight/index.html' : 'index.html';
    e.respondWith(fetch(req).then(r => put(key, r)).catch(() => caches.match(key)));
    return;
  }
  // Hashed art: saved copy first (never changes), else download and save
  if (url.origin === location.origin && url.pathname.includes('/img/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => put(req, r))));
    return;
  }
  // Everything else we know: saved copy now, refresh it in the background
  const ours = url.origin === location.origin;
  const cdn = /fonts\.(googleapis|gstatic)\.com|gstatic\.com\/firebasejs/.test(url.href);
  if (ours || cdn) {
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(r => put(req, r)).catch(() => hit);
      return hit || net;
    }));
  }
});
