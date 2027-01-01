import { boot } from './app.js';
import { listJobs, counts, newsletterInscrever } from './api.js';
import { jobRow, AREA_ICONS, SIN_CIUDAD } from './job-view.js';
import { cityCombobox } from './cities.js';
import { t, applyI18n } from './i18n.js';
import { esc, toast } from './lib.js';

boot({ page: 'inicio' });
// En la portada se muestran estas seis áreas.
const HOME_AREAS = ['Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila'];

async function render() {
  const box = document.getElementById('recientes');
  try {
    const { rows } = await listJobs({ limit: 6 });
    box.innerHTML = rows.length ? rows.map((j) => jobRow(j, '', t)).join('') : `<p class="muted" style="padding:22px">${esc(t('Todavía no hay vacancias publicadas. Volvé pronto.'))}</p>`;
  } catch (e) {
    box.innerHTML = `<p class="muted" style="padding:22px">${esc(t('No pudimos cargar las vacancias. Probá de nuevo en un momento.'))}</p>`;
  }
  let c = { cities: {}, areas: {} };
  try { c = await counts(); } catch {}
  const tot = document.getElementById('ticket-total');
  if (tot) tot.textContent = c.total ? `${c.total} ${t(c.total === 1 ? 'vacancia abierta hoy' : 'vacancias abiertas hoy')}` : t('En las 263 ciudades');
  document.getElementById('areas').innerHTML = HOME_AREAS.map((a) => [a, AREA_ICONS[a]]).map(([a, [bg, fg, d]]) =>
    `<a href="vacancias.html?area=${encodeURIComponent(a)}" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:12px;text-decoration:none"><span style="flex:0 0 38px;height:38px;border-radius:11px;background:${bg};display:flex;align-items:center;justify-content:center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></span><span style="flex:1;font-weight:600;font-size:15px">${esc(t(a))}</span><span class="muted" style="font-size:13px">${c.areas?.[a] || ''}</span></a>`).join('');
  document.querySelectorAll('[data-count-city]').forEach((el) => {
    const n = c.cities?.[el.dataset.countCity] || 0;
    el.textContent = n ? `${n} ${t(n === 1 ? 'vacancia abierta' : 'vacancias abiertas')}` : t('Sin vacancias por ahora');
  });
  // Atajos: no se ofrece un filtro que hoy no trae nada, y las ciudades son las que más vacancias tienen.
  document.getElementById('chip-pt')?.toggleAttribute('hidden', c.portuguese === 0);
  const fijas = new Set([...document.querySelectorAll('[data-count-city]')].map((el) => el.dataset.countCity));
  const top = Object.entries(c.cities || {}).filter(([n]) => !fijas.has(n) && n !== SIN_CIUDAD).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 7);
  if (top.length) document.getElementById('ciudades-top').innerHTML = top.map(([n]) => `<a class="chip-pill" href="vacancias.html?ciudad=${encodeURIComponent(n)}">${esc(n)}</a>`).join('');
}
render();
document.addEventListener('langchange', render);

const form = document.getElementById('buscar');
const cityInput = document.getElementById('ciudad');
cityCombobox(cityInput, { root: '' });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const p = new URLSearchParams();
  const q = form.q.value.trim(); if (q) p.set('q', q);
  if (cityInput.value.trim()) { p.set('ciudad', cityInput.dataset.value || cityInput.value.trim()); if (cityInput.dataset.kind) p.set('tipo', cityInput.dataset.kind); }
  location.href = 'vacancias.html' + (p.toString() ? '?' + p : '');
});

// Boletín por correo: suscripción rápida (todas las ciudades y áreas; los filtros se eligen en boletin.html).
document.getElementById('boletin-rapido')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget; const email = f.email.value.trim();
  if (!/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(email)) { toast(t('Revisá el correo.')); f.email.focus(); return; }
  const b = f.querySelector('button'); b.disabled = true;
  try {
    await newsletterInscrever(email, [], [], document.documentElement.dataset.lang === 'pt' ? 'pt' : 'es');
    f.querySelector('div').hidden = true;
    document.getElementById('boletin-rapido-msg').innerHTML = `<div class="alert alert-ok"><span><strong style="display:block">${esc(t('Revisá tu correo'))}</strong>${esc(t('Te mandamos un enlace para confirmar la suscripción. Si no lo ves en unos minutos, mirá en «Spam» o «Correo no deseado».'))}</span></div>`;
  } catch (err) {
    b.disabled = false;
    toast(t(/Demasiadas/.test(err?.message || '') ? 'Demasiadas suscripciones. Probá de nuevo en una hora.' : 'No se pudo enviar. Probá de nuevo.'));
  }
});
