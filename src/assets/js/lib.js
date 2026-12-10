// Utilidades comunes
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const base = () => document.documentElement.dataset.base || '/';

export function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// suspended_until: fecha, o 'infinity' si es definitiva.
export const isSuspended = (c) => c?.suspended_until === 'infinity' || (!!c?.suspended_until && new Date(c.suspended_until) > Date.now());

export function daysUntil(d) { return Math.ceil((new Date(d) - Date.now()) / 86400000); }
export function daysSince(d) { return Math.floor((Date.now() - new Date(d)) / 86400000); }

export function trafficSource() {
  const u = new URLSearchParams(location.search).get('utm_source');
  const known = ['google', 'whatsapp', 'facebook', 'instagram', 'linkedin'];
  if (u && known.includes(u.toLowerCase())) return u.toLowerCase();
  const r = document.referrer;
  if (!r) return 'directo';
  try {
    const h = new URL(r).hostname;
    if (h === location.hostname) return null; // navegación interna: no cuenta como visita nueva
    if (/google\./.test(h)) return 'google';
    if (/whatsapp|wa\.me/.test(h)) return 'whatsapp';
    if (/facebook|fb\./.test(h)) return 'facebook';
    if (/instagram/.test(h)) return 'instagram';
    if (/linkedin|lnkd/.test(h)) return 'linkedin';
    return 'otros';
  } catch { return 'otros'; }
}

export function debounce(fn, ms = 200) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export function storage(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { return null; }
}
