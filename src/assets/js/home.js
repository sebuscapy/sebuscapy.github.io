import { boot } from './app.js';
import { listJobs, counts } from './api.js';
import { jobRow, AREAS } from './job-view.js';
import { cityCombobox } from './cities.js';
import { t, applyI18n } from './i18n.js';
import { esc } from './lib.js';

boot({ page: 'inicio' });
const AREA_ICONS = {
  'Compras y logística': ['#FFE8D6', '#C2410C', 'M3 4h2l2.4 11h10.2L20 7H6.2 M7.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M15.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0'],
  'Ventas': ['#FBE4EC', '#A61E4D', 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z M7.5 7.5h.01'],
  'Administración': ['#ECE6FB', '#5F3DC4', 'M7 4h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M9 9h6 M9 13h6 M9 17h4'],
  'Atención al cliente': ['#E3F4F6', '#0C6B7A', 'M4 15v-3a8 8 0 0 1 16 0v3 M4 15h3v5H5a1 1 0 0 1-1-1z M20 15h-3v5h2a1 1 0 0 0 1-1z'],
  'Tecnología': ['#E5EBFA', '#1E3A8A', 'M8 8l-4 4 4 4 M16 8l4 4-4 4 M13.5 5l-3 14'],
  'Producción y maquila': ['#FFF1CC', '#8F5A00', 'M3 21V10l6 4v-4l6 4V5h6v16z M7 17h2 M12 17h2 M17 17h2'],
};

// La tarjeta sobre el dibujo muestra la vacancia más nueva de verdad; sin vacancias, no aparece.
function showNewest(j) {
  const card = document.getElementById('ticket-vacancia');
  card.hidden = !j;
  if (!j) return;
  card.href = `vacancia/${encodeURIComponent(j.slug)}/`;
  card.querySelector('.avatar').textContent = ((j.company_name || j.title).replace(/[^\p{L}]/gu, '')[0] || '?').toUpperCase();
  card.querySelector('strong').textContent = j.title;
  card.querySelector('small').textContent = `${j.city}, ${j.company_name || t('Empresa confidencial')}`;
}

async function render() {
  const box = document.getElementById('recientes');
  try {
    const { rows } = await listJobs({ limit: 6 });
    showNewest(rows[0]);
    box.innerHTML = rows.length ? rows.map((j) => jobRow(j, '', t)).join('') : `<p class="muted" style="padding:22px">${esc(t('Todavía no hay vacancias publicadas. Volvé pronto.'))}</p>`;
  } catch (e) {
    box.innerHTML = `<p class="muted" style="padding:22px">${esc(t('No pudimos cargar las vacancias. Probá de nuevo en un momento.'))}</p>`;
  }
  let c = { cities: {}, areas: {} };
  try { c = await counts(); } catch {}
  document.getElementById('areas').innerHTML = Object.entries(AREA_ICONS).map(([a, [bg, fg, d]]) =>
    `<a href="vacancias.html?area=${encodeURIComponent(a)}" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:12px;text-decoration:none"><span style="flex:0 0 38px;height:38px;border-radius:11px;background:${bg};display:flex;align-items:center;justify-content:center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></span><span style="flex:1;font-weight:600;font-size:15px">${esc(t(a))}</span><span class="muted" style="font-size:13px">${c.areas?.[a] || ''}</span></a>`).join('');
  document.querySelectorAll('[data-count-city]').forEach((el) => {
    const n = c.cities?.[el.dataset.countCity] || 0;
    el.textContent = n ? `${n} ${t(n === 1 ? 'vacancia abierta' : 'vacancias abiertas')}` : t('Ver vacancias');
  });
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
