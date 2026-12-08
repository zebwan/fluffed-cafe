/* Fluffed staff app: keeps the board's own files on the tablet, so the app still opens
   when the Wi-Fi drops. Queue data never comes from here: database calls go straight
   to Supabase, and the board shows "reconnecting" until they work again.
   Network first, so a new version shows up the next time the app opens. */
const CACHE = 'fq-staff-v2';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('fq-staff-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(r)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
        return res;
      })
      // offline: the last copy we have (any ?b= for the page itself)
      .catch(() => caches.match(r, { ignoreSearch: r.mode === 'navigate' }).then(hit => hit || fetch(r)).catch(() => Response.error()))
  );
});
