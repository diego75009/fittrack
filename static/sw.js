// Service worker FitTrack : l'appli s'ouvre même sans réseau.
// Réseau d'abord (toujours la dernière version quand le PC répond), cache en secours si hors ligne ou trop lent.
const CACHE = 'fittrack-shell-v31';
const SHELL = ['/', '/media.js', '/zxing-browser.min.js', '/coach/01-base.js', '/coach/02-reglages.js', '/coach/03-accueil.js', '/coach/03-phases.js', '/coach/04-musculation.js', '/coach/05-seance.js', '/coach/06-bibliotheque.js', '/coach/07-programmes.js', '/coach/08-nutrition.js', '/coach/09-pages.js', '/coach/10-app.js', '/coach/11-chat.js', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'fittrack-exo').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // photos d'exercices : depuis le cache d'abord (elles ne changent jamais), pour la salle sans réseau
  if (e.request.method === 'GET' && u.origin === location.origin && u.pathname.startsWith('/exo/')) {
    // réessaie 2 fois si le réseau flanche (Wi-Fi, réveil du téléphone) avant d'abandonner
    const get = async (n) => { try { const r = await fetch(e.request.url, { cache: 'no-store' }); if (!r.ok && n) throw new Error(r.status); return r; }
      catch (err) { if (!n) throw err; await new Promise(z => setTimeout(z, 700)); return get(n - 1); } };
    e.respondWith(caches.open('fittrack-exo').then(async c => (await c.match(e.request, { ignoreSearch: true })) || get(2).then(r => { if (r.ok) c.put(e.request.url.split('?')[0], r.clone()); return r; })));
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin || !SHELL.includes(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const net = fetch(e.request, { cache: 'no-store' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const slow = new Promise(res => setTimeout(async () => res(await c.match(e.request, { ignoreSearch: true })), 2500));
    try { return await Promise.race([net, slow.then(r => r || net)]); }
    catch (err) { return (await c.match(e.request, { ignoreSearch: true })) || new Response('Hors ligne', { status: 503 }); }
  })());
});
