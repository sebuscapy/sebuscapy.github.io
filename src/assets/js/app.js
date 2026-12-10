// Arranque común de todas las páginas públicas
import { initLang, applyI18n } from './i18n.js';
import { trafficSource } from './lib.js';
import { track } from './api.js';
import { DEMO } from './config.js';

export function boot({ page } = {}) {
  initLang();
  const btn = document.querySelector('.menu-btn');
  const menu = document.getElementById('menu-movil');
  btn?.addEventListener('click', () => {
    const open = menu.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(open));
  });
  if (page) document.querySelectorAll(`[data-nav="${page}"]`).forEach((a) => a.setAttribute('aria-current', 'page'));
  if (DEMO && new URLSearchParams(location.search).has('demo')) {
    const b = document.createElement('div');
    b.style.cssText = 'background:#FFF4D6;color:#7A4B00;text-align:center;font-size:13px;font-weight:600;padding:6px';
    b.textContent = 'Modo demostración: vacancias de ejemplo';
    document.body.prepend(b);
  }
  const src = trafficSource();
  if (src) track('view', { page: location.pathname, source: src });
  return { applyI18n };
}
