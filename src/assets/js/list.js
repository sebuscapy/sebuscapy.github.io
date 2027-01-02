// Lista de vacancias con filtros (la dirección guarda los filtros, así se puede compartir)
import { boot, loggedIn } from './app.js';
import { sesionEquipo } from './cookies.js';
import { recordarPreferencias } from './cookies.js';
import { listJobs, counts, registrarBusca } from './api.js';
import { jobCard, AREAS, SIN_CIUDAD, cityLabel, companyLabel, jobPlace } from './job-view.js';
import { mias, mia, marcar, quitar, ocultas, ocultar, mostrar } from './mis.js';
import { cityCombobox, loadCities, matchCities, citiesFromChoice } from './cities.js';
import { t, applyI18n } from './i18n.js';
import { $, $$, esc, debounce, toast, storage } from './lib.js';

boot({ page: 'vacancias' });
const P = new URLSearchParams(location.search);
const py = await loadCities();
const state = {
  q: P.get('q') || '',
  cities: P.getAll('c'),
  areas: P.getAll('area'),
  modality: P.getAll('mod'),
  docs: P.getAll('doc'),
  jornada: P.getAll('jor'),
  pt: P.has('pt'),
  dias: ['1', '3', '7'].includes(P.get('dias')) ? +P.get('dias') : 0,
  empresa: P.get('empresa') || '',   // llega desde «Empresas con más vacancias»
  openDept: null,
  offset: 0,
};
if (P.get('ciudad')) state.cities = [...new Set([...state.cities, ...citiesFromChoice(py, P.get('tipo') || 'city', P.get('ciudad'))])];

const form = $('#buscar');
form.q.value = state.q;
const cityInput = $('#ciudad');
const combo = await cityCombobox(cityInput, { root: '', onPick: (it) => { state.cities = citiesFromChoice(py, it.kind, it.value); run(); } });

// Áreas
$('#f-areas').innerHTML = AREAS.map((a) => `<label class="check"><input type="checkbox" name="area" value="${esc(a)}" ${state.areas.includes(a) ? 'checked' : ''}><span data-i18n>${esc(a)}</span></label>`).join('');
$$('input[name=mod]').forEach((i) => { i.checked = state.modality.includes(i.value); });
$$('input[name=doc]').forEach((i) => { i.checked = state.docs.includes(i.value); });
$$('input[name=jor]').forEach((i) => { i.checked = state.jornada.includes(i.value); });
$('input[name=pt]').checked = state.pt;
const marcarDias = () => $$('input[name=dias]').forEach((i) => { i.checked = i.value === String(state.dias || ''); });
marcarDias();
applyI18n($('#filtros'));
// Los filtros de idioma y documentos que hoy no traen ninguna vacancia se ocultan (salvo que ya estén marcados).
counts().then((c) => {
  const ocultar = (i, n) => { if (n === 0 && !i.checked) i.closest('label').hidden = true; };
  ocultar($('input[name=pt]'), c.portuguese);
  if (c.docs) $$('input[name=doc]').forEach((i) => ocultar(i, c.docs[i.value] || 0));
  $$('#filtros fieldset').forEach((f) => { const l = [...f.querySelectorAll('input[name=pt], input[name=doc]')]; if (l.length && l.every((i) => i.closest('label').hidden)) f.hidden = true; });
}).catch(() => {});

// La última búsqueda con palabra, ciudad o área queda en este navegador y se ofrece al volver sin filtros.
const ULTIMA = 'sebuscapy-ultima', entro = [...P.keys()].some((k) => k !== 'demo' && k !== 'lang' && !k.startsWith('utm_'));
const anterior = storage(ULTIMA) || '';
function etiqueta(qs) { const p = new URLSearchParams(qs), c = p.getAll('c'), a = p.getAll('area'); return [p.get('q'), c.length > 2 ? `${c.length} ${t('ciudades')}` : c.map((x) => (x === 'Remoto' ? t('Remoto') : cityLabel(x, t))).join(', '), a.length > 2 ? `${a.length} ${t('áreas')}` : a.map((x) => t(x)).join(', ')].filter(Boolean).join(' · '); }
function recordar(p) {
  if (state.cities.length === 1) recordarPreferencias({ ciudad: state.cities[0], tipo: state.cities[0] === 'Remoto' ? 'remote' : 'city' });
  if (p.has('q') || p.has('c') || p.has('area')) storage(ULTIMA, String(p));
  const a = $('#ultima'), ver = !entro && !String(p) && etiqueta(anterior);
  a.hidden = !ver; if (ver) { a.href = `vacancias.html?${anterior}`; a.textContent = `${t('Tu última búsqueda')}: ${ver}`; }
}
function syncUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set('q', state.q);
  state.cities.forEach((c) => p.append('c', c));
  state.areas.forEach((a) => p.append('area', a));
  state.modality.forEach((m) => p.append('mod', m));
  state.docs.forEach((d) => p.append('doc', d));
  state.jornada.forEach((d) => p.append('jor', d));
  if (state.pt) p.set('pt', '1');
  if (state.dias) p.set('dias', state.dias);
  if (state.empresa) p.set('empresa', state.empresa);
  history.replaceState(null, '', 'vacancias.html' + (p.toString() ? '?' + p : ''));
  recordar(p);
}

// Filtro de ciudades: seleccionadas, búsqueda y lista por departamento
function renderCities() {
  const sel = $('#sel-ciudades');
  const many = state.cities.length > 6;
  sel.innerHTML = (many ? state.cities.slice(0, 5) : state.cities).map((c) => `<button type="button" class="sel-chip" data-rm="${esc(c)}" aria-label="${esc(t('Quitar'))} ${esc(c)}">${esc(c === 'Remoto' ? t('Remoto') : cityLabel(c, t))} ×</button>`).join('') +
    (many ? `<button type="button" class="sel-chip" data-rm="*">+${state.cities.length - 5} ×</button>` : '');
  const q = $('#buscar-ciudad').value;
  const box = $('#ciudades-res');
  if (q.trim()) {
    const m = matchCities(py, q, 12);
    box.innerHTML = m.cities.length ? m.cities.map((c) => `<label class="check" style="padding:3px 0"><input type="checkbox" data-city="${esc(c.name)}" ${state.cities.includes(c.name) ? 'checked' : ''}><span style="display:flex;flex-direction:column"><span>${esc(c.name)}</span><small class="muted">${esc(c.dept)}</small></span></label>`).join('')
      : `<span class="muted" style="font-size:14px">${esc(t('Ninguna ciudad coincide. Revisá cómo se escribe.'))}</span>`;
  } else {
    box.innerHTML = `<label class="check"><input type="checkbox" data-city="Remoto" ${state.cities.includes('Remoto') ? 'checked' : ''}><span data-i18n>Remoto o desde casa</span></label>
      <label class="check"><input type="checkbox" data-city="${SIN_CIUDAD}" ${state.cities.includes(SIN_CIUDAD) ? 'checked' : ''}><span data-i18n>${SIN_CIUDAD}</span></label>
      <span class="muted" style="font-size:13px;font-weight:600;margin-top:6px;display:block" data-i18n>Por departamento</span>
      <div class="dept-acc" style="margin-top:6px">${Object.keys(py.PY).map((d) => {
        const on = py.PY[d].filter((n) => state.cities.includes(n)).length; const open = state.openDept === d;
        return `<div><button type="button" data-dept="${esc(d)}" aria-expanded="${open}"><span style="flex:1">${esc(d === py.CAPITAL ? 'Asunción' : d)}</span><span class="muted" style="font-size:12px;font-weight:500">${on ? `${on} / ` : ''}${py.PY[d].length}</span><span aria-hidden="true" style="transform:rotate(${open ? 180 : 0}deg)">▾</span></button>${open ? `<div class="cities">${py.PY[d].map((n) => `<label class="check" style="font-size:14px"><input type="checkbox" data-city="${esc(n)}" ${state.cities.includes(n) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div>` : ''}</div>`;
      }).join('')}</div><a href="ciudades.html" style="font-size:14px;font-weight:600;display:inline-block;margin-top:8px" data-i18n>Ver la lista completa de ciudades</a>`;
  }
  applyI18n(box);
}
$('#sel-ciudades').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; state.cities = b.dataset.rm === '*' ? [] : state.cities.filter((c) => c !== b.dataset.rm); run(); });
$('#ciudades-res').addEventListener('click', (e) => { const b = e.target.closest('[data-dept]'); if (!b) return; state.openDept = state.openDept === b.dataset.dept ? null : b.dataset.dept; renderCities(); });
$('#ciudades-res').addEventListener('change', (e) => { const c = e.target.dataset.city; if (!c) return; state.cities = e.target.checked ? [...state.cities, c] : state.cities.filter((x) => x !== c); run(); });
$('#buscar-ciudad').addEventListener('input', debounce(renderCities, 120));

$('#filtros').addEventListener('change', (e) => {
  if (e.target.dataset.city !== undefined) return;
  state.areas = $$('input[name=area]:checked').map((i) => i.value);
  state.modality = $$('input[name=mod]:checked').map((i) => i.value);
  state.docs = $$('input[name=doc]:checked').map((i) => i.value);
  state.jornada = $$('input[name=jor]:checked').map((i) => i.value);
  state.pt = $('input[name=pt]').checked;
  state.dias = +$('input[name=dias]:checked').value;
  run();
});
$('#limpiar').addEventListener('click', () => { Object.assign(state, { q: '', cities: [], areas: [], modality: [], docs: [], jornada: [], pt: false, dias: 0, empresa: '' }); form.q.value = ''; cityInput.value = ''; $$('#filtros input[type=checkbox]').forEach((i) => { i.checked = false; }); marcarDias(); run(); });
form.addEventListener('submit', (e) => {
  e.preventDefault(); state.q = form.q.value.trim();
  const v = combo.value(); if (cityInput.value.trim()) state.cities = citiesFromChoice(py, v.kind, v.value);
  run();
});
$('#ver-filtros').addEventListener('click', (e) => { const f = $('#filtros'); const o = f.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(o)); });

// Para saber qué vacancias faltan: cada búsqueda se anota una vez por visita, sin nada de la persona.
// Espera un momento, así no cuentan los filtros de paso.
const anotadas = new Set();
let espera = 0;
function anotarBusca(total) {
  clearTimeout(espera);
  const ciudad = state.cities.length === 1 ? state.cities[0] : '', clave = `${state.q.toLowerCase()}|${ciudad}`;
  // Con otros filtros puestos, «sin resultados» no dice que falten vacancias de esa búsqueda.
  if ((!state.q && !ciudad) || state.areas.length || state.modality.length || state.docs.length || state.jornada.length || state.pt || state.dias || state.empresa || state.cities.length > 1 || anotadas.has(clave) || loggedIn() || sesionEquipo()) return;
  espera = setTimeout(() => { anotadas.add(clave); registrarBusca(state.q, ciudad, total, document.documentElement.dataset.lang === 'pt' ? 'pt' : 'es'); }, 1500);
}
let last = [];
// Cada vacancia con «Guardar» y «No me interesa». Las ocultas no se muestran, pero se avisa cuántas son.
function pintarLista() {
  const fuera = new Set(ocultas()), guardadas = mias(), visibles = last.filter((j) => !fuera.has(j.slug)), n = last.length - visibles.length;
  $('#resultados').innerHTML = visibles.map((j) => {
    const g = guardadas[j.slug];
    return `<div class="job-item" data-slug="${esc(j.slug)}">${jobCard(j, '', t)}<div class="job-acts"><button type="button" data-guardar aria-pressed="${!!g}" aria-label="${esc(t(g ? 'Guardada' : 'Guardar'))}: ${esc(j.title)}">${esc(t(g ? 'Guardada' : 'Guardar'))}</button><button type="button" data-ocultar aria-label="${esc(t('No me interesa'))}: ${esc(j.title)}">${esc(t('No me interesa'))}</button></div></div>`;
  }).join('');
  const o = $('#ocultas');
  o.hidden = !n;
  o.innerHTML = n ? `${n} ${esc(t(n === 1 ? 'vacancia oculta en esta lista.' : 'vacancias ocultas en esta lista.'))} <button type="button" class="enlace" data-mostrar>${esc(t('Volver a mostrar'))}</button>` : '';
  contarMias();
}
function contarMias() { const n = Object.keys(mias()).length; $('#mis-n').textContent = n ? ` (${n})` : ''; }
// La alerta por correo entiende cargo, ciudades, remoto y áreas: se llevan esos filtros al boletín.
function enlaceAviso() {
  const p = new URLSearchParams({ alerta: '1' });
  if (state.q) p.set('q', state.q);
  const c = state.cities.filter((x) => x !== SIN_CIUDAD);
  if (!c.length && state.modality.length === 1 && state.modality[0] === 'remoto') c.push('Remoto');
  c.forEach((x) => p.append('c', x));
  state.areas.forEach((a) => p.append('area', a));
  $('#avisarme').href = `boletin.html?${p}`;
}
let pedido = 0;   // si la persona cambia los filtros antes de la respuesta, solo el último pedido pinta la lista
async function run(append = false) {
  const mio = ++pedido;
  if (!append) state.offset = 0;
  syncUrl(); renderCities(); enlaceAviso(); contarMias();
  $('#ocultas').hidden = true;
  const emp = $('#sel-empresa');
  emp.hidden = !state.empresa;
  emp.innerHTML = state.empresa ? `<button type="button" class="sel-chip" aria-label="${esc(t('Quitar'))} ${esc(state.empresa)}">${esc(state.empresa)} ×</button>` : '';
  const res = $('#resultados');
  if (!append) res.innerHTML = `<p class="muted">${esc(t('Buscando…'))}</p>`;
  try {
    const { rows, total } = await listJobs({ ...state, limit: 20 });
    if (mio !== pedido) return;
    last = append ? [...last, ...rows] : rows;
    if (!append) anotarBusca(total);
    const where = state.cities.length ? (state.cities.length <= 3 ? state.cities.map((c) => (c === 'Remoto' ? t('Remoto') : cityLabel(c, t))).join(', ') : `${state.cities.length} ${t('ciudades')}`) : t('todo el país');
    $('#titulo').textContent = `${total} ${t(total === 1 ? 'vacancia en' : 'vacancias en')} ${where}`;
    if (!last.length) {
      const first = py.ALL.find((c) => state.cities.includes(c.name));
      res.innerHTML = `<div class="empty"><strong>${esc(t('Todavía no hay vacancias con estos filtros'))}${state.cities.length && state.cities.length <= 3 ? ` ${esc(t('en'))} ${esc(where)}` : ''}</strong><span>${esc(t('Publicamos vacancias nuevas todos los días. Mientras tanto, mirá las de otras ciudades.'))}</span>
        <div style="display:flex;flex-wrap:wrap;gap:10px">${first && first.dept !== py.CAPITAL && state.cities.length < py.PY[first.dept].length ? `<button class="btn btn-dark" type="button" data-dept-all="${esc(first.dept)}">${esc(t('Ver vacancias en'))} ${esc(first.dept)}</button>` : ''}<button class="btn btn-ghost" type="button" data-all>${esc(t('Ver todo el país'))}</button></div></div>`;
    } else {
      pintarLista();
    }
    $('#mas').hidden = last.length >= total;
  } catch (e) {
    if (mio !== pedido) return;
    res.innerHTML = `<div class="empty"><strong>${esc(t('No pudimos cargar las vacancias'))}</strong><span>${esc(t('Revisá tu conexión y probá de nuevo.'))}</span></div>`;
  }
  res.style.minHeight = ''; // el alto reservado evita que el pie salte mientras carga
}
$('#ocultas').addEventListener('click', (e) => { if (e.target.closest('[data-mostrar]')) { last.forEach((j) => mostrar(j.slug)); pintarLista(); } });
$('#resultados').addEventListener('click', (e) => {
  const slug = e.target.closest('[data-slug]')?.dataset.slug, j = slug && last.find((x) => x.slug === slug);
  if (j && e.target.closest('[data-guardar]')) {
    const ok = mia(slug) ? quitar(slug) : marcar({ slug, title: j.title, empresa: companyLabel(j, t), lugar: jobPlace(j, t) });
    toast(t(!ok ? 'Este navegador no deja guardar.' : mia(slug) ? 'Guardada en este navegador' : 'Vacancia quitada'));
    pintarLista(); $(`[data-slug="${CSS.escape(slug)}"] [data-guardar]`)?.focus();
    return;
  }
  if (j && e.target.closest('[data-ocultar]')) { ocultar(slug); pintarLista(); $('#ocultas [data-mostrar]')?.focus({ preventScroll: true }); return; }
  const d = e.target.closest('[data-dept-all]'); if (d) { state.cities = py.PY[d.dataset.deptAll]; run(); }
  if (e.target.closest('[data-all]')) { state.cities = []; cityInput.value = ''; run(); }
});
$('#sel-empresa').addEventListener('click', (e) => { if (e.target.closest('button')) { state.empresa = ''; run(); } });
$('#mas').addEventListener('click', () => { state.offset = last.length; run(true); });
document.addEventListener('langchange', () => run());
run();
