// Notifications du gérant : le push n'embarque pas de texte, on lit le dernier message sur le serveur.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let d = { title: 'Pizza Mudio', body: 'Nouvelle information à consulter.', url: '/admin.html', at: String(Date.now()) };
    try {
      const r = await fetch('/api.php?a=latest', { credentials: 'same-origin', cache: 'no-store' });
      const j = await r.json();
      if (j && j.ok && j.title) d = j;
    } catch (_) {}
    await self.registration.showNotification(d.title, {
      body: d.body, icon: '/assets/icon-192.png', badge: '/assets/icon-192.png', tag: 'eq-' + d.at, data: { url: d.url || '/admin.html' },
    });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/admin.html';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if (c.url.includes('/admin.html') && 'focus' in c) { await c.focus(); c.navigate && c.navigate(url); return; } }
    await self.clients.openWindow(url);
  })());
});
