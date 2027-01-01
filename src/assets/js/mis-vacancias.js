import { boot } from './app.js';
import { jobsBySlugs } from './api.js';
import { jobUrl, companyLabel, jobPlace, expiresLabel } from './job-view.js';
import { mias, marcar, quitar, ocultas, mostrar, borrarTodo, ESTADOS } from './mis.js';
import { t } from './i18n.js';
import { $, esc, toast } from './lib.js';

boot({ page: 'vacancias' });
let filtro = '', vivas = null;   // vivas: null mientras la base no respondió (no se afirma que algo cerró)

function render() {
  const todas = Object.entries(mias()).sort((a, b) => b[1].desde - a[1].desde);
  if (filtro && !todas.some(([, v]) => v.estado === filtro)) filtro = '';
  const chip = (k, txt, n) => `<button class="chip" type="button" data-f="${k}" aria-pressed="${filtro === k}">${esc(t(txt))} (${n})</button>`;
  $('#mis-filtros').innerHTML = todas.length ? chip('', 'Todas', todas.length) + ESTADOS.map(([k, txt]) => [k, txt, todas.filter(([, v]) => v.estado === k).length]).filter((x) => x[2]).map((x) => chip(...x)).join('') : '';
  $('#mis-lista').innerHTML = todas.filter(([, v]) => !filtro || v.estado === filtro).map(([slug, v]) => {
    const j = vivas?.get(slug), cerrada = vivas && !j;
    const titulo = esc(j?.title || v.title || slug);
    return `<article class="panel mia" data-slug="${esc(slug)}"><div class="mia-txt"><h2><a href="${esc(jobUrl({ slug }, ''))}">${titulo}</a></h2>
      <p class="muted">${esc([j ? companyLabel(j, t) : v.empresa, j ? jobPlace(j, t) : v.lugar].filter(Boolean).join(' · '))}</p>
      <p class="mia-est">${cerrada ? `<span class="tag">${esc(t('Ya no está publicada'))}</span>` : j ? esc(expiresLabel(j.expires_at, t)) : ''}</p></div>
      <div class="mia-acc"><label><span class="sr-only">${esc(t('Estado'))}: ${titulo}</span><select class="input">${ESTADOS.map(([k, txt]) => `<option value="${k}" ${k === v.estado ? 'selected' : ''}>${esc(t(txt))}</option>`).join('')}</select></label>
      <button class="btn btn-line btn-sm" type="button" data-quitar aria-label="${esc(t('Quitar'))}: ${titulo}">${esc(t('Quitar'))}</button></div></article>`;
  }).join('') || `<div class="empty"><strong>${esc(t('Todavía no guardaste ninguna vacancia'))}</strong><span>${esc(t('Tocá «Guardar» en la lista o en la página de una vacancia.'))}</span><a class="btn btn-dark" href="vacancias.html">${esc(t('Buscar vacancias'))}</a></div>`;
  const o = ocultas().length, pie = $('#mis-pie');
  pie.style.display = o || todas.length ? 'flex' : 'none';
  pie.innerHTML = (o ? `<button class="btn btn-line btn-sm" type="button" data-mostrar>${esc(t('Volver a mostrar las ocultas'))} (${o})</button>` : '') + (todas.length || o ? `<button class="btn btn-danger btn-sm" type="button" data-borrar>${esc(t('Borrar todo'))}</button>` : '');
}
const cargar = () => { const s = Object.keys(mias()); return s.length ? jobsBySlugs(s).then((r) => { vivas = new Map(r.map((j) => [j.slug, j])); render(); }).catch(() => {}) : null; };

document.addEventListener('click', (e) => {
  const f = e.target.closest('[data-f]'), slug = e.target.closest('[data-slug]')?.dataset.slug;
  if (f) { filtro = f.dataset.f; render(); $(`[data-f="${filtro}"]`)?.focus(); }
  else if (e.target.closest('[data-quitar]')) { quitar(slug); render(); toast(t('Vacancia quitada')); }
  else if (e.target.closest('[data-mostrar]')) { mostrar(); render(); toast(t('Las ocultas vuelven a aparecer')); }
  else if (e.target.closest('[data-borrar]')) {
    const b = e.target.closest('[data-borrar]');
    if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = t('Tocá otra vez para borrar todo'); return; }
    borrarTodo(); render();
  }
});
$('#mis-lista').addEventListener('change', (e) => { const s = e.target.closest('[data-slug]')?.dataset.slug; if (s && e.target.matches('select')) { marcar({ slug: s }, e.target.value); render(); toast(t('Cambios guardados')); } });
document.addEventListener('langchange', render);
render();
cargar();
