// Aplicación del panel: solo muestra los avisos del equipo y abre la pestaña que corresponde. No guarda páginas ni datos.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* aviso vacío */ }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Painel Se Busca PY', { body: d.texto || '', icon: '../assets/img/painel-192.png', lang: 'pt-BR', tag: d.grupo || 'painel', renotify: true, data: { aba: /^[a-z]{2,10}$/.test(d.aba || '') ? d.aba : 'inicio' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(`./#${e.notification.data?.aba || 'inicio'}`, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (l) => {
    const c = l.find((x) => x.url.startsWith(self.registration.scope));
    if (!c) return self.clients.openWindow(url);
    c.postMessage({ aba: e.notification.data?.aba });
    return c.focus();
  }));
});
