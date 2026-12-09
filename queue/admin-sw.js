/* Fluffle HQ app (admin.html): keeps HQ's own files on the phone so the app opens quickly and
   still opens when the signal drops. Sales, menu, stock and team never come from here: database
   calls go straight to Supabase. Network first, so a new version shows up the next time it opens. */
const CACHE = 'fluffle-hq-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('fluffle-hq-') && k !== CACHE).map(k => caches.delete(k))))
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
      .catch(() => caches.match(r, { ignoreSearch: r.mode === 'navigate' }).then(hit => hit || fetch(r)).catch(() => Response.error()))
  );
});
