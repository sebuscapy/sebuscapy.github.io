// Avisos en el celular. No guarda páginas ni intercepta pedidos: solo muestra el aviso que llega y abre la dirección que trae.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* aviso vacío */ }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Se Busca PY', { body: d.texto || '', icon: 'assets/img/icon-192.png', lang: d.lang || 'es', tag: 'vacancias', renotify: true, data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope);
  if (url.origin !== self.location.origin) return;   // solo páginas del sitio
  e.waitUntil(self.clients.openWindow(url.href));
});
