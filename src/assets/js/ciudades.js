import { boot } from './app.js';
import { loadCities } from './cities.js';
import { counts } from './api.js';
import { t, applyI18n } from './i18n.js';
import { $, $$, esc, norm } from './lib.js';

boot({ page: 'ciudades' });
const py = await loadCities();
let c = { cities: {} };
try { c = await counts(); } catch {}
const COLORS = ['#F76707', '#C2255C', '#0C8599', '#5F3DC4', '#F59F00', '#10204A'];
const st = { q: '', region: 'all', solo: false, open: new Set() };

function render() {
  const q = norm(st.q.trim());
  let shown = 0;
  const html = Object.keys(py.PY).map((d, i) => {
    const inRegion = st.region === 'all' || (st.region === 'occ' ? py.OCC.includes(d) : !py.OCC.includes(d));
    if (!inRegion) return '';
    const deptHit = q && norm(d).includes(q);
    const list = py.PY[d].filter((n) => (!q || deptHit || norm(n).includes(q)) && (!st.solo || c.cities?.[n]));
    if (!list.length) return '';
    shown += list.length;
    const cap = d === py.CAPITAL; const open = q || st.open.has(d);
    return `<section class="dept-card ${open ? 'open' : ''}"><div class="head" style="border-top-color:${COLORS[i % COLORS.length]}">
      <span style="flex:1;min-width:0"><h2>${esc(cap ? 'Asunción' : d)}</h2><span class="muted" style="font-size:13px">${cap ? esc(t('Distrito Capital')) : `${py.PY[d].length} ${esc(t('ciudades'))}, ${esc(t('capital'))} ${esc(py.PY[d][0])}`}</span></span>
      <button class="dept-toggle btn btn-line btn-sm" type="button" data-d="${esc(d)}" aria-expanded="${!!open}" aria-label="${esc(t('Mostrar ciudades de'))} ${esc(d)}">${open ? '▴' : '▾'}</button></div>
      <ul>${list.map((n) => { const k = c.cities?.[n] || 0; return `<li><a href="vacancias.html?c=${encodeURIComponent(n)}" style="color:${k ? '#10204A' : '#5B6478'};font-weight:${n === py.PY[d][0] ? 700 : 500}"><span>${esc(n)}${!cap && n === py.PY[d][0] ? ` <span class="tag tag-teal" style="font-size:11px;padding:2px 8px">${esc(t('capital'))}</span>` : ''}</span>${k ? `<span style="color:#C2410C;font-weight:600;font-size:13px">${k}</span>` : ''}</a></li>`; }).join('')}</ul></section>`;
  }).join('');
  $('#deptos').innerHTML = html; $('#deptos').style.minHeight = '';
  $('#vacio').hidden = !!html;
  $('#conteo').textContent = q ? `${shown} ${t(shown === 1 ? 'ciudad coincide' : 'ciudades coinciden')}` : st.solo ? `${shown} ${t('ciudades con vacancias ahora')}` : st.region === 'all' ? t('263 ciudades en 17 departamentos y el Distrito Capital') : `${shown} ${t('ciudades')}`;
}
$('#filtro').addEventListener('input', (e) => { st.q = e.target.value; render(); });
$('#solo').addEventListener('change', (e) => { st.solo = e.target.checked; render(); });
$('#regiones').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (!b) return; st.region = b.dataset.r; $$('#regiones button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); render(); });
$('#deptos').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; st.open.has(b.dataset.d) ? st.open.delete(b.dataset.d) : st.open.add(b.dataset.d); render(); });
document.addEventListener('langchange', render);
render();
