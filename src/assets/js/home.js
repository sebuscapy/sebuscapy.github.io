import { boot } from './app.js';
import { listJobs, counts } from './api.js';
import { jobRow, AREAS, AREA_ICONS, areaIcon } from './job-view.js';
import { cityCombobox } from './cities.js';
import { t, applyI18n } from './i18n.js';
import { esc } from './lib.js';

boot({ page: 'inicio' });
// En la portada se muestran estas seis áreas.
const HOME_AREAS = ['Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila'];

// La tarjeta sobre el dibujo muestra la vacancia más nueva de verdad; sin vacancias, no aparece.
function showNewest(j) {
  const card = document.getElementById('ticket-vacancia');
  card.hidden = !j;
  if (!j) return;
  card.href = `vacancia/${encodeURIComponent(j.slug)}/`;
  const av = card.querySelector('.avatar'); const ic = areaIcon(j.area);
  av.style.background = ic.bg; av.innerHTML = ic.svg;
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
  document.getElementById('areas').innerHTML = HOME_AREAS.map((a) => [a, AREA_ICONS[a]]).map(([a, [bg, fg, d]]) =>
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
