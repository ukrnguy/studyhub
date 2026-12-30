// App-shell cache. Data itself is cached by Firestore's offline persistence.
const CACHE = 'studyhub-shell-v143';
const SHELL = ['/', '/index.html', '/app.js', '/render.js', '/courses.js', '/review.js', '/midterm.js', '/midterm-view.js', '/midterm-ui.js', '/cold.js', '/cold-ui.js', '/voice.js', '/neglect.js', '/scene.js', '/ui.js', '/rewards.js', '/drop.js', '/chest.js', '/media/clips.json', '/styles.css', '/premium.css', '/v2.css', '/scenic.css', '/story.js', '/story/files.js', '/day.js', '/order.js', '/v2.js', '/pager.js', '/roam.js', '/torque.js', '/torque-body.js', '/torque-close.js', '/torque-room.js', '/torque-hats.js', '/torque-parcel.js', '/torque-traces.js', '/holiday.js', '/manifest.webmanifest', '/icons/app-192.png', '/fonts/bricolage.woff2', '/fonts/inter-tight.woff2', '/fonts/instrument.woff2', '/ascent/core.js', '/ascent/tex.js', '/ascent/tiles.js', '/vendor/katex/katex.min.js', '/vendor/katex/katex.min.css', '/vendor/katex/fonts/KaTeX_AMS-Regular.woff2', '/vendor/katex/fonts/KaTeX_Main-Bold.woff2', '/vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2', '/vendor/katex/fonts/KaTeX_Main-Italic.woff2', '/vendor/katex/fonts/KaTeX_Main-Regular.woff2', '/vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2', '/vendor/katex/fonts/KaTeX_Math-Italic.woff2', '/vendor/katex/fonts/KaTeX_Size1-Regular.woff2', '/vendor/katex/fonts/KaTeX_Size2-Regular.woff2', '/vendor/katex/fonts/KaTeX_Size3-Regular.woff2', '/vendor/katex/fonts/KaTeX_Size4-Regular.woff2', '/finals/finals.js', '/finals/finals.css', '/finals/core.js', '/finals/scan.js', '/idle.js', '/clock.js', '/float.js', '/fonts/ibm-plex-mono-latin-400-normal.woff2', '/fonts/ibm-plex-mono-latin-600-normal.woff2', '/ascent/game.js', '/ascent/rocket.js', '/ascent/ascent.css', '/fonts/barlow-condensed-latin-500-normal.woff2', '/fonts/barlow-condensed-latin-700-normal.woff2', '/ascent/deepsky.js', '/media/ascent/jupiter.webp', '/media/ascent/saturn.webp', '/media/ascent/neptune.webp', '/media/ascent/moon.webp', '/media/ascent/mars.webp', '/media/ascent/earth.webp', '/media/ascent/earth-limb.webp', '/ascent/vehicle.js', '/ascent/sound.js', '/media/ascent/rocket-sun.webp', '/media/ascent/rocket-sky.webp', '/media/ascent/rocket-glow.webp'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'studyhub-story').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const sdk = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  if (!sameOrigin && !sdk) return;            // auth + database traffic goes straight to the network
  if (url.pathname.startsWith('/__/')) return; // Firebase reserved paths
  if (url.pathname.startsWith('/story/') && url.pathname.endsWith('.bin')) return; // story.js keeps these itself
  if (url.pathname.endsWith('.mp4')) return;   // video: the browser streams and caches it itself

  if (sdk) {                                   // versioned files: cache first
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
    return;
  }
  e.respondWith(                               // shell: network first, cached copy when offline
    // Always ask the server whether the file changed, so the page and its scripts never come from different versions.
    fetch(req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(req, { cache: 'no-cache' })).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('/index.html')))
  );
});

// Push alerts sent by the sync job (data-only messages).
self.addEventListener('push', (e) => {
  let d = {};
  try { const j = e.data.json(); d = j.data || j.notification || {}; } catch { /* no payload */ }
  e.waitUntil(self.registration.showNotification(d.title || 'StudyHub', { body: d.body || '', icon: '/icons/app-192.png', badge: '/icons/app-192.png', tag: d.tag || 'studyhub' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('/'))));
});
