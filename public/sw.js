// POSTULA · service worker de notificaciones (alertas de empleo y convocatorias)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'POSTULA', body: e.data ? e.data.text() : '' }; }
  const destino = new URL(d.url || './', self.registration.scope);
  if (destino.origin !== self.location.origin) destino.href = self.registration.scope;
  e.waitUntil(self.registration.showNotification(d.title || 'POSTULA', {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    lang: 'es-PE',
    icon: new URL('icono-192.png', self.registration.scope).href,
    badge: new URL('icono-notificacion.png', self.registration.scope).href,
    data: { url: destino.href }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of ventanas) {
      if (w.url.startsWith(self.registration.scope) && 'focus' in w) {
        try { await w.navigate(url); } catch (err) {}
        return w.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
