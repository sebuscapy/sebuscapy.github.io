// Página pública de una empresa (verificada, o armada con anuncios públicos): todas sus vacancias abiertas.
// La página llega ya armada (sirve para Google); al abrirla, la lista se confirma en la base.
import { boot } from './app.js';
import { companyJobs, listJobs } from './api.js';
import { jobCard } from './job-view.js';
import { t, applyI18n } from './i18n.js';
import { $, esc, toast } from './lib.js';

boot({ page: 'vacancias' });
const box = $('#lista');
const root = document.documentElement.dataset.root || '/';
let jobs = null;

function render() {
  if (!jobs) return;
  box.innerHTML = jobs.map((j) => jobCard(j, root, t)).join('');
  $('#vacio').hidden = jobs.length > 0;
  $('#conteo').innerHTML = `${jobs.length} <span data-i18n>${esc(jobs.length === 1 ? 'vacancia abierta' : 'vacancias abiertas')}</span>`;
  applyI18n($('#conteo'));
}

$('#copiar')?.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href.split('#')[0]); toast(t('Enlace copiado')); }
  catch { window.prompt(t('Copiá el enlace:'), location.href); }
});
document.addEventListener('langchange', render);

// Si la base no responde, se deja la lista generada.
if (box) (box.dataset.publica ? listJobs({ empresa: box.dataset.empresa, limit: 100 }).then((r) => r.rows) : companyJobs(box.dataset.empresa)).then((rows) => { jobs = rows; render(); }).catch(() => {});
