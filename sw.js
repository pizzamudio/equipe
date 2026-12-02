// Notifications du gérant : le push n'embarque pas de texte, on lit le dernier message sur le serveur.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let d = { title: 'Pizza Mudio', body: 'Nouvelle information à consulter.', url: '/', at: String(Date.now()) };
    try {
      const r = await fetch('/api.php?a=latest', { credentials: 'same-origin', cache: 'no-store' });
      const j = await r.json();
      if (j && j.ok && j.title) d = j;
    } catch (_) {}
    await self.registration.showNotification(d.title, {
      body: d.body, icon: '/assets/icon-192.png', badge: '/assets/icon-192.png', tag: 'eq-' + d.at, data: { url: d.url || '/' },
      requireInteraction: /^🚨/.test(d.title || ''), vibrate: /^🚨/.test(d.title || '') ? [300, 150, 300, 150, 600] : undefined, // alerte urgente : reste affichée jusqu'à ce qu'on la touche
    });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if (c.url.includes('/admin.html') && 'focus' in c) { await c.focus(); c.navigate && c.navigate(url); return; } }
    await self.clients.openWindow(url);
  })());
});

// Hors réseau : l'appli s'ouvre quand même (réseau d'abord, copie gardée seulement en secours ; jamais pour les données)
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('api.php')) return;
  e.respondWith((async () => {
    try { const n = await fetch(r); if (n && n.ok) { const c = await caches.open('eq-shell'); c.put(r, n.clone()); } return n; }
    catch (err) { const c = await caches.match(r, { ignoreSearch: false }) || await caches.match(r, { ignoreSearch: true }); if (c) return c; throw err; }
  })());
});
