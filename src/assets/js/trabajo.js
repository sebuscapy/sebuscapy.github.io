// Página por ciudad o por área: llega ya armada (sirve para Google) y al abrirla la lista se confirma en la base.
// También la usa 404.html: si hoy la página no existe porque quedan pocas vacancias, manda al buscador con ese filtro.
import { boot } from './app.js';
import { listJobs } from './api.js';
import { jobCard, companySlug, AREAS } from './job-view.js';
import { EN_PAGINA } from './trabajo-view.js';
import { loadCities } from './cities.js';
import { t, applyI18n } from './i18n.js';
import { $, esc } from './lib.js';

const root = document.documentElement.dataset.root || '/';
const box = $('#lista');
if (box) {
  boot({ page: 'vacancias' });
  const { tipo, nombre } = box.dataset;
  let r = null;
  const render = () => {
    if (!r) return;
    box.innerHTML = r.rows.map((j) => jobCard(j, root, t)).join('');
    $('#conteo').innerHTML = `${r.total} <span data-i18n>${esc(r.total === 1 ? 'vacancia abierta' : 'vacancias abiertas')}</span>`;
    applyI18n($('#conteo'));
  };
  document.addEventListener('langchange', render);
  listJobs({ [tipo === 'ciudad' ? 'cities' : 'areas']: [nombre], limit: EN_PAGINA }).then((x) => { r = x; render(); }).catch(() => {});   // sin la base, queda la lista generada
} else if (document.getElementById('vacancia')) {
  const m = location.pathname.match(/\/trabajo\/(area\/)?([^/]+)\/?$/), q = new URLSearchParams();
  if (m?.[1]) { const a = AREAS.find((x) => companySlug(x) === m[2]); if (a) q.set('area', a); }
  else if (m?.[2] === 'remoto') q.set('ciudad', 'Remoto');
  else if (m) { const c = (await loadCities()).ALL.find((x) => companySlug(x.name) === m[2]); if (c) q.set('ciudad', c.name); }
  location.replace(`${root}vacancias.html${q.size ? `?${q}` : ''}`);
} else boot({ page: 'vacancias' });
