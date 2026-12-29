// Netz zuerst, sonst Kopie: App startet so auch ohne Empfang. Andere fremde Adressen bleiben unberührt.
const DATEIEN = ['./', 'logik.js', 'app.js', 'lib/zxing.min.js', 'icon.png', 'manifest.json'];
self.addEventListener('install', e => e.waitUntil(caches.open('buecherregal').then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  // Cover, die die App als brauchbar abgelegt hat, kommen sofort vom Gerät
  if (e.request.destination === 'image' && /^https:\/\/(books\.google\.com|covers\.openlibrary\.org)\//.test(e.request.url))
    return e.respondWith(caches.open('cover').then(c => c.match(e.request.url, { ignoreVary: true })).then(r => r || fetch(e.request)));
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open('buecherregal');
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const r = await Promise.race([net.catch(() => null), new Promise(ok => setTimeout(ok, 3000))]);   // schwacher Empfang: nach 3 s Kopie
    return r || await c.match(e.request) || net;
  })());
});
