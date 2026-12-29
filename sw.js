// Netz zuerst, sonst Kopie: App startet so auch ohne Empfang. Andere fremde Adressen bleiben unberührt.
// Der Cache-Speicher ist nur Zugabe: Klemmt er oder ist er voll, lädt alles aus dem Netz.
const DATEIEN = ['./', 'lib/zxing.min.js', 'icon.png', 'manifest.json', ...['Pflanze', 'Kaktus', 'Efeu', 'Perlen', 'Lampe', 'Booknook', 'Monstera', 'Orchidee', 'Ampel', 'Bogenhanf', 'Vase', 'Holz', 'Krone', 'Knauf', 'Leiste'].map(n => `deko/${n}.webp`)];
const mitFrist = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]);
const speicher = name => mitFrist(caches.open(name), 1000).catch(() => null);
const kopie = async (name, was, wie) => { const c = await speicher(name); return c && mitFrist(c.match(was, wie), 2000).catch(() => null); };
self.addEventListener('install', e => e.waitUntil(mitFrist(speicher('buecherregal').then(c => c?.addAll(DATEIEN)), 15000).catch(() => {}).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  // Cover, die die App als brauchbar abgelegt hat, kommen sofort vom Gerät
  if (e.request.destination === 'image' && /^https:\/\/(books\.google\.com|covers\.openlibrary\.org)\//.test(e.request.url))
    return e.respondWith(kopie('cover', e.request.url, { ignoreVary: true }).then(r => r || fetch(e.request)));
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => {
      if (r.ok) { const k = r.clone(); speicher('buecherregal').then(c => c?.put(e.request, k)).catch(() => {}); }
      return r;
    });
    const r = await mitFrist(net.catch(() => null), 3000);   // schwacher Empfang: nach 3 s Kopie
    return r?.ok ? r : await kopie('buecherregal', e.request) || r || net;
  })());
});
