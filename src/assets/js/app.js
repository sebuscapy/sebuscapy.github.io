// Arranque común de todas las páginas públicas
import { initLang, applyI18n, t } from './i18n.js';
import { trafficSource, storage } from './lib.js';
import { track } from './api.js';
import { DEMO, CONFIG } from './config.js';
import { iniciarAviso } from './aviso-cookies.js';
import { iniciarMedicion } from './medicion.js';

// La sesión de la empresa queda guardada en este navegador hasta que toque «Salir».
export function loggedIn() {
  try {
    const ref = new URL(CONFIG.SUPABASE_URL).hostname.split('.')[0];
    const v = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`) || 'null');
    return !!(v && v.refresh_token);
  } catch { return false; }
}
// Con la sesión abierta, «Ingresar» y «Publicar vacancia» llevan al panel en vez de al formulario.
function sessionLinks() {
  if (!loggedIn()) { storage('sebuscapy-admin', ''); return; }
  const admin = storage('sebuscapy-admin') === '1';
  const label = admin ? 'Panel de administración' : 'Mi panel';
  document.querySelectorAll('a[href$="empresa/ingresar.html"], a[href$="empresa/registro.html"]').forEach((a) => {
    const login = a.getAttribute('href').endsWith('ingresar.html');
    a.setAttribute('href', a.getAttribute('href').replace(/empresa\/(ingresar|registro)\.html$/, admin ? 'admin/' : 'empresa/panel.html'));
    if (login) { a.textContent = label; a.dataset.es = label; a.setAttribute('data-i18n', ''); }
  });
}

// Instalar como aplicación: el botón aparece solo cuando el navegador lo permite.
let instalador = null;
const verInstalar = () => document.querySelectorAll('[data-instalar]').forEach((b) => { b.hidden = !instalador; });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalador = e; verInstalar(); });
addEventListener('appinstalled', () => { instalador = null; verInstalar(); });
document.addEventListener('click', (e) => { if (!e.target.closest?.('[data-instalar]') || !instalador) return; const i = instalador; instalador = null; i.prompt(); verInstalar(); });

// Menú de arriba: cada título abre su lista al pasar el mouse; con el dedo o el teclado, al tocar. Un clic de mouse en el título entra a la página.
function menuArriba() {
  const grupos = [...document.querySelectorAll('.nav-grupo')];
  let tactil = false, espera;
  const abrir = (g) => { clearTimeout(espera); grupos.forEach((x) => { x.classList.toggle('abierto', x === g); x.querySelector('.nav-flecha').setAttribute('aria-expanded', String(x === g)); }); };
  document.addEventListener('pointerdown', (e) => { tactil = e.pointerType !== 'mouse'; if (!e.target.closest?.('.nav-grupo')) abrir(null); }, true);
  document.addEventListener('keydown', (e) => {
    tactil = false;
    const g = grupos.find((x) => x.classList.contains('abierto'));
    if (e.key !== 'Escape' || !g) return;
    if (g.contains(document.activeElement)) g.querySelector('.nav-flecha').focus();
    abrir(null);
  });
  grupos.forEach((g) => {
    const abierto = () => g.classList.contains('abierto');
    g.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') abrir(g); });
    g.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { clearTimeout(espera); espera = setTimeout(() => { if (abierto()) abrir(null); }, 220); } });
    g.addEventListener('focusout', (e) => { if (e.relatedTarget && !g.contains(e.relatedTarget) && abierto()) abrir(null); });
    // e.detail es 0 con el teclado; con el mouse la lista ya está abierta y el clic no debe cerrarla.
    g.querySelector('.nav-flecha').addEventListener('click', (e) => abrir((tactil || e.detail === 0) && abierto() ? null : g));
    g.querySelector('.nav-titulo').addEventListener('click', (e) => { if (tactil && e.detail !== 0) { e.preventDefault(); abrir(abierto() ? null : g); } });
  });
  // Marca la página actual dentro de las listas.
  const limpio = (u) => u.replace(/(index)?\.html$/, '');
  document.querySelectorAll('.nav-panel a, .mobile-nav details a').forEach((a) => {
    if (a.hash || limpio(a.pathname) !== limpio(location.pathname)) return;
    a.setAttribute('aria-current', 'page');
    a.closest('.nav-grupo')?.querySelector('.nav-titulo').classList.add('actual');
    const d = a.closest('details'); if (d) d.open = true;
  });
}

export function boot({ page } = {}) {
  sessionLinks();
  initLang();
  const btn = document.querySelector('.menu-btn');
  const menu = document.getElementById('menu-movil');
  const setMenu = (open) => { menu.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); btn.dataset.esAria = open ? 'Cerrar menú' : 'Abrir menú'; btn.setAttribute('aria-label', t(btn.dataset.esAria)); };
  btn?.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu?.classList.contains('open')) { setMenu(false); btn.focus(); } });
  document.addEventListener('click', (e) => { if (menu?.classList.contains('open') && !menu.contains(e.target) && !btn.contains(e.target)) setMenu(false); });
  menuArriba();
  if (page) document.querySelectorAll(`[data-nav="${page}"]`).forEach((a) => a.setAttribute('aria-current', 'page'));
  if (DEMO && new URLSearchParams(location.search).has('demo')) {
    const b = document.createElement('div');
    b.style.cssText = 'background:#FFF4D6;color:#7A4B00;text-align:center;font-size:13px;font-weight:600;padding:6px';
    b.textContent = 'Modo demostración: vacancias de ejemplo';
    document.body.prepend(b);
  }
  const src = trafficSource();
  if (src) try { sessionStorage.setItem('sbpy-origen', src); } catch { /* sin almacenamiento */ }   // solo de dónde vino la visita; se borra al cerrar la pestaña
  if (src) track('view', { page: location.pathname, source: src });
  let origen = src; try { origen = sessionStorage.getItem('sbpy-origen') || src; } catch { /* sin almacenamiento */ }
  iniciarAviso();
  iniciarMedicion({ fuente: origen, perfil: loggedIn() ? 'empresa' : 'persona' });
  // Asistente automático (chat): se carga después de la página, sin frenar nada.
  const chat = () => import('./chat.js').then((m) => m.iniciarChat()).catch(() => {});
  const contacto = () => import('./chat.js').then((m) => m.abrirContacto()).catch(() => {});
  document.addEventListener('click', (e) => { if (e.target.closest?.('a[href$="#contacto"]')) { e.preventDefault(); contacto(); } });
  if (location.hash === '#contacto') contacto();
  if ('requestIdleCallback' in window) requestIdleCallback(chat, { timeout: 3000 }); else setTimeout(chat, 1500);
  return { applyI18n };
}
