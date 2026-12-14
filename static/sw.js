// Service worker FitTrack : l'appli s'ouvre même sans réseau.
// Réseau d'abord (toujours la dernière version quand le PC répond), cache en secours si hors ligne ou trop lent.
const CACHE = 'fittrack-shell-v3';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !SHELL.includes(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const net = fetch(e.request, { cache: 'no-store' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const slow = new Promise(res => setTimeout(async () => res(await c.match(e.request, { ignoreSearch: true })), 2500));
    try { return await Promise.race([net, slow.then(r => r || net)]); }
    catch (err) { return (await c.match(e.request, { ignoreSearch: true })) || new Response('Hors ligne', { status: 503 }); }
  })());
});
