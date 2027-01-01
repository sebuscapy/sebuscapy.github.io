// Avisos de vacancias nuevas en este dispositivo (web push), sin correo ni cuenta.
import { pushChave, pushInscrever, pushSair } from './api.js';
import { t, lang } from './i18n.js';
import { esc, toast, storage } from './lib.js';

const CLAVE = 'sebuscapy-avisos';
const iOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const sirve = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (b64) => Uint8Array.from(atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const registro = () => navigator.serviceWorker.getRegistration('./');

// filtros(): lo que la persona marcó en el formulario del boletín.
export async function iniciarAvisos(box, filtros) {
  let activa = null;
  const pintar = () => {
    const f = JSON.parse(storage(CLAVE) || 'null'), resumen = f && [f.palavra, ...(f.cidades || []).map((c) => (c === 'Remoto' ? t('Remoto') : c)), ...(f.areas || []).map((a) => t(a))].filter(Boolean).join(', ');
    box.innerHTML = !sirve()
      ? `<p>${esc(t(iOS() && !instalada() ? 'En iPhone: tocá Compartir, elegí «Agregar a inicio» y abrí Se Busca PY desde ese ícono. Ahí podés activar los avisos.' : 'Este navegador no permite avisos. Probá en Chrome, o recibí las vacancias por correo.'))}</p>`
      : Notification.permission === 'denied'
        ? `<p>${esc(t('Los avisos están bloqueados para este sitio. Activalos en los permisos del navegador y volvé a probar.'))}</p>`
        : activa
          ? `<p><strong>${esc(t('Avisos activados en este dispositivo.'))}</strong> ${esc(t('Te avisan de:'))} ${esc(resumen || t('todas las vacancias nuevas'))}.</p><div class="row" style="gap:10px"><button class="btn btn-dark btn-sm" type="button" data-push="activar">${esc(t('Usar los filtros de arriba'))}</button><button class="btn btn-line btn-sm" type="button" data-push="salir">${esc(t('Desactivar avisos'))}</button></div>`
          : `<button class="btn btn-dark" type="button" data-push="activar" style="align-self:flex-start">${esc(t('Activar avisos en este dispositivo'))}</button>`;
  };
  try { activa = sirve() ? await (await registro())?.pushManager.getSubscription() : null; } catch { /* sin permiso */ }
  pintar();
  document.addEventListener('langchange', pintar);
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-push]'); if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.push === 'salir') {
        await pushSair(activa.endpoint); await activa.unsubscribe(); activa = null; storage(CLAVE, '');
        toast(t('Avisos desactivados'));
      } else {
        if ((await Notification.requestPermission()) !== 'granted') { pintar(); toast(t('Sin tu permiso no podemos avisarte.')); return; }
        const clave = await pushChave();
        if (!clave) throw new Error('sin clave');
        await navigator.serviceWorker.register('sw.js');
        const reg = await navigator.serviceWorker.ready;
        activa = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) }));
        const f = filtros();
        await pushInscrever(activa, { ...f, lang: lang() });
        storage(CLAVE, JSON.stringify(f));
        toast(t('Listo: te avisamos cuando haya vacancias nuevas.'));
      }
      pintar();
    } catch (err) {
      b.disabled = false;
      toast(t(/Demasiadas/.test(err?.message || '') ? 'Demasiadas suscripciones. Probá de nuevo en una hora.' : 'No se pudieron activar los avisos en este navegador. Podés recibirlas por correo.'));
    }
  });
}
