// Offline app shell + daily reminder for "Thank You Today"
const CACHE = 'tyt-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'tyt-state').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // pages: network first so updates arrive, cache when offline
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      const copy = r.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return r;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  // everything else (three.js, fonts, icons): cache first, then network
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  })));
});

const pad = n => String(n).padStart(2, '0');
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

async function remindIfDue() {
  const c = await caches.open('tyt-state');
  const res = await c.match('state');
  if (!res) return;
  const st = await res.json();
  const today = todayKey();
  if (st.full === today || st.notified === today) return;
  const [h, m] = (st.remind || '20:00').split(':').map(Number);
  const now = new Date();
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
  await self.registration.showNotification(st.title || 'ขอบคุณวันนี้', {
    body: st.body || 'ถึงเวลาจดเรื่องดีๆ ของวันนี้แล้ว', icon: 'icon-192.png', badge: 'icon-192.png', tag: 'daily'
  });
  await c.put('state', new Response(JSON.stringify({ ...st, notified: today })));
}

// Android Chrome (installed app): the browser wakes this a few times a day
self.addEventListener('periodicsync', e => { if (e.tag === 'daily-reminder') e.waitUntil(remindIfDue()); });

// Ready for a push server later: a push with no payload just runs the same check
self.addEventListener('push', e => e.waitUntil(remindIfDue()));

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => 'focus' in x);
    return c ? c.focus() : self.clients.openWindow('./');
  }));
});
