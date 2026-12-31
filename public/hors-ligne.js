// Service worker : permet d'installer ʻOhipa, de le consulter sans connexion et de recevoir ses notifications.
// Le réseau passe toujours en premier : une nouvelle version s'affiche dès qu'elle est en ligne. La copie ne sert qu'en secours.
const PAGE = 'ohipa-page-1', OFFRES = 'ohipa-offres-1', TEXTES = 'ohipa-textes-1';
const COQUILLE = ['/', '/style.css', '/theme.js', '/app.js', '/lecture.js', '/perso.js', '/affinite.js', '/postuler.js', '/alertes.js', '/logo.svg', '/manifeste.webmanifest', '/icone-192.png'];
const TEXTES_MAX = 100;   // dernières offres ouvertes, relisibles sans connexion

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(PAGE).then(c => c.addAll(COQUILLE)));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const nom of await caches.keys()) if (nom.startsWith('ohipa-') && ![PAGE, OFFRES, TEXTES].includes(nom)) await caches.delete(nom);
  await self.clients.claim();
})()));

async function garder(nom, cle, reponse) {
  const c = await caches.open(nom);
  if (nom === OFFRES && (await reponse.clone().text()).slice(0, 300).includes('"inchange":true')) return;   // réponse sans la liste
  await c.put(cle, reponse);
  if (nom === TEXTES) for (const vieux of (await c.keys()).slice(0, -TEXTES_MAX)) await c.delete(vieux);
}

async function repondre(e, nom, cle) {
  let r, echec;
  try { r = await fetch(e.request); } catch (x) { echec = x; }
  if (r?.ok) { e.waitUntil(garder(nom, cle, r.clone()).catch(() => {})); return r; }
  if (r && r.status < 502) return r;
  const copie = await (await caches.open(nom)).match(cle);
  if (!copie) { if (r) return r; throw echec; }
  const entetes = new Headers(copie.headers);
  entetes.set('X-Hors-Ligne', '1');
  return new Response(copie.body, { status: copie.status, headers: entetes });
}

self.addEventListener('fetch', e => {
  const { origin, pathname, search } = new URL(e.request.url);
  if (e.request.method !== 'GET' || origin !== location.origin) return;
  if (pathname === '/api/offres') e.respondWith(repondre(e, OFFRES, pathname));
  else if (pathname === '/api/lecture') e.respondWith(repondre(e, TEXTES, pathname + search));
  else if (COQUILLE.includes(pathname)) e.respondWith(repondre(e, PAGE, pathname));
});

// ---------------------------------------------------------------- notifications

self.addEventListener('push', e => {
  let m = {};
  try { m = e.data.json(); } catch { /* message illisible : on montre quand même quelque chose, le navigateur l'exige */ }
  e.waitUntil(self.registration.showNotification(m.titre ?? 'ʻOhipa', { body: m.texte ?? 'Ouvrez ʻOhipa pour voir les nouveautés.', icon: '/icone-192.png', lang: 'fr', tag: m.sujet, renotify: !!m.sujet, data: m }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const { cle, sujet } = e.notification.data ?? {};
  e.waitUntil((async () => {
    const [page] = await self.clients.matchAll({ type: 'window' });
    if (!page) return self.clients.openWindow(cle ? `/?offre=${encodeURIComponent(cle)}` : sujet === 'nouvelles' ? '/?pour-moi' : '/');
    await page.focus();
    page.postMessage({ cle, sujet });
  })());
});
