// Español (por defecto) y portugués. El texto en español es la clave.
import { storage } from './lib.js';
import PT from './pt.js';
import { salaryLabel } from './salary.js';

export function lang() { return document.documentElement.dataset.lang || 'es'; }
export function t(es) { return lang() === 'pt' ? (PT[es] ?? es) : es; }

export function applyI18n(root = document) {
  const pt = lang() === 'pt';
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    if (!el.dataset.es) el.dataset.es = el.textContent.trim();
    el.textContent = pt ? (PT[el.dataset.es] ?? el.dataset.es) : el.dataset.es;
  });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    if (!el.dataset.esPh) el.dataset.esPh = el.getAttribute('placeholder') || '';
    el.setAttribute('placeholder', pt ? (PT[el.dataset.esPh] ?? el.dataset.esPh) : el.dataset.esPh);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    if (!el.dataset.esAria) el.dataset.esAria = el.getAttribute('aria-label') || '';
    el.setAttribute('aria-label', pt ? (PT[el.dataset.esAria] ?? el.dataset.esAria) : el.dataset.esAria);
  });
  root.querySelectorAll('[data-salary]').forEach((el) => {
    el.textContent = pt ? salaryLabel(el.dataset.salary, (es) => PT[es] ?? es) : el.dataset.salary;
  });
  root.querySelectorAll('[data-date]').forEach((el) => {
    const d = new Date(el.dataset.date);
    if (!isNaN(d)) el.textContent = d.toLocaleDateString(pt ? 'pt-BR' : 'es-PY', { day: 'numeric', month: 'long' });
  });
  document.documentElement.lang = pt ? 'pt-BR' : 'es-PY';
  document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang())));
}

export function initLang() {
  const q = new URLSearchParams(location.search).get('lang');
  const saved = q || storage('sebuscapy-lang') || ((navigator.language || '').startsWith('pt') ? 'pt' : 'es');
  document.documentElement.dataset.lang = saved === 'pt' ? 'pt' : 'es';
  applyI18n();
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.lang button[data-lang]');
    if (!b) return;
    document.documentElement.dataset.lang = b.dataset.lang;
    storage('sebuscapy-lang', b.dataset.lang);
    applyI18n();
    document.dispatchEvent(new CustomEvent('langchange'));
  });
}
