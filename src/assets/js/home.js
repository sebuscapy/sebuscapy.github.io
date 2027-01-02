import { boot } from './app.js';
import { listJobs, counts, portada, newsletterInscrever } from './api.js';
import { jobRow, areaIcon, SIN_CIUDAD } from './job-view.js';
import { cityCombobox } from './cities.js';
import { t, applyI18n } from './i18n.js';
import { esc, toast, storage } from './lib.js';
import { preferencias, recordarPreferencias } from './cookies.js';
import { mezclar, visitaAnterior, nuevasDesde } from './portada.js';

boot({ page: 'inicio' });
// Si la base no responde, quedan estas seis áreas.
const HOME_AREAS = ['Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila'];
const visita = visitaAnterior(storage('sebuscapy-visita'));
storage('sebuscapy-visita', visita.marca);

const plural = (n, uno, varios) => `<strong>${n}</strong> ${esc(t(n === 1 ? uno : varios))}`;
function novedades({ nuevas = {}, horas }) {
  const desde = nuevasDesde(horas, visita.antes), partes = [];
  if (nuevas.dia) {
    partes.push(plural(nuevas.dia, 'vacancia nueva en las últimas 24 horas', 'vacancias nuevas en las últimas 24 horas'));
    if (nuevas.empresas > 1 && nuevas.ciudades > 1) partes[0] += `, ${esc(t('de'))} ${nuevas.empresas} ${esc(t('empresas'))} ${esc(t('y'))} ${nuevas.ciudades} ${esc(t('ciudades'))}`;
  } else if (nuevas.semana) partes.push(plural(nuevas.semana, 'vacancia nueva esta semana', 'vacancias nuevas esta semana'));
  if (desde) partes.push(plural(desde, 'nueva desde tu última visita', 'nuevas desde tu última visita'));
  const el = document.getElementById('novedades');
  el.innerHTML = partes.map((x) => `<span>${x}</span>`).join('');
  el.hidden = !partes.length;
}
const fila = (href, icono, texto, n) => `<a href="${href}" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:12px;text-decoration:none">${icono}<span style="flex:1;min-width:0;overflow-wrap:anywhere;font-weight:600;font-size:15px">${esc(texto)}</span><span class="muted" style="font-size:13px">${n || ''}</span></a>`;
const cuadro = (bg, dentro) => `<span aria-hidden="true" style="flex:0 0 38px;height:38px;border-radius:11px;background:${bg};display:flex;align-items:center;justify-content:center">${dentro}</span>`;
function bloques(p) {
  const buscadas = p.buscadas || [], empresas = p.empresas || [];
  document.getElementById('buscadas').hidden = !buscadas.length;
  document.getElementById('buscadas-lista').innerHTML = buscadas.map((j) => jobRow(j, '', t)).join('');
  document.getElementById('contratan').hidden = empresas.length < 3;
  document.getElementById('contratan-lista').innerHTML = empresas.map((e) => fila(`vacancias.html?empresa=${encodeURIComponent(e.nombre)}`, cuadro('#10204A', `<b style="color:#fff">${esc((e.nombre.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase())}</b>`), e.nombre, e.n)).join('');
  // Atajos: las áreas y las ciudades que más interesan en los últimos 30 días; nunca uno sin vacancias.
  const a = p.atajos || {}, chip = (q, txt) => `<a class="chip" href="vacancias.html?${q}">${esc(txt)}</a>`;
  const chips = [...(a.areas || []).map((x) => chip(`area=${encodeURIComponent(x)}`, t(x))), ...(p.portugues ? [chip('pt=1', t('Bilingüe'))] : []), ...(a.ciudades || []).map((x) => chip(`ciudad=${encodeURIComponent(x)}`, x)), ...(p.remotas ? [chip('ciudad=Remoto', t('Remoto'))] : [])];
  if (a.areas?.length) document.getElementById('atajos').innerHTML = chips.join('');
  novedades(p);
}

async function render() {
  const box = document.getElementById('recientes');
  let p = null;
  try { p = await portada(); } catch { /* quedan las últimas publicadas y los atajos fijos */ }
  try {
    const rows = p?.vitrina?.length ? mezclar(p.vitrina, 6, Math.floor(Date.now() / 36e5)) : (await listJobs({ limit: 6 })).rows;
    box.innerHTML = rows.length ? rows.map((j) => jobRow(j, '', t)).join('') : `<p class="muted" style="padding:22px">${esc(t('Todavía no hay vacancias publicadas. Volvé pronto.'))}</p>`;
  } catch (e) {
    box.innerHTML = `<p class="muted" style="padding:22px">${esc(t('No pudimos cargar las vacancias. Probá de nuevo en un momento.'))}</p>`;
  }
  if (p) bloques(p);
  let c = { cities: {}, areas: {} };
  try { c = await counts(); } catch {}
  const tot = document.getElementById('ticket-total');
  if (tot) tot.textContent = c.total ? `${c.total} ${t(c.total === 1 ? 'vacancia abierta hoy' : 'vacancias abiertas hoy')}` : t('En las 263 ciudades');
  const areas = p?.areas?.length ? p.areas : HOME_AREAS.map((a) => ({ area: a, n: c.areas?.[a] }));
  document.getElementById('areas').innerHTML = areas.map(({ area, n }) => { const i = areaIcon(area, '20px'); return fila(`vacancias.html?area=${encodeURIComponent(area)}`, cuadro(i.bg, i.svg), t(area), n); }).join('');
  document.querySelectorAll('[data-count-city]').forEach((el) => {
    const n = c.cities?.[el.dataset.countCity] || 0;
    el.textContent = n ? `${n} ${t(n === 1 ? 'vacancia abierta' : 'vacancias abiertas')}` : t('Sin vacancias por ahora');
  });
  // Atajos: no se ofrece un filtro que hoy no trae nada, y las ciudades son las que más vacancias tienen.
  document.getElementById('chip-pt')?.toggleAttribute('hidden', c.portuguese === 0);   // atajo fijo, si la portada no respondió
  const fijas = new Set([...document.querySelectorAll('[data-count-city]')].map((el) => el.dataset.countCity));
  const top = Object.entries(c.cities || {}).filter(([n]) => !fijas.has(n) && n !== SIN_CIUDAD).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 7);
  if (top.length) document.getElementById('ciudades-top').innerHTML = top.map(([n]) => `<a class="chip-pill" href="vacancias.html?ciudad=${encodeURIComponent(n)}">${esc(n)}</a>`).join('');
}
render();
document.addEventListener('langchange', render);

const form = document.getElementById('buscar');
const cityInput = document.getElementById('ciudad');
cityCombobox(cityInput, { root: '' });
// Con permiso, la ciudad de la última búsqueda ya viene escrita; se puede borrar o cambiar.
const pref = preferencias();
if (pref.ciudad && !cityInput.value) {
  cityInput.value = pref.tipo === 'remote' ? t('Remoto o desde casa') : pref.tipo === 'dept' ? `${t('Todo')} ${pref.ciudad}` : pref.ciudad;
  Object.assign(cityInput.dataset, { picked: cityInput.value, kind: pref.tipo || 'city', value: pref.ciudad });
}
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const p = new URLSearchParams();
  const q = form.q.value.trim(); if (q) p.set('q', q);
  if (cityInput.value.trim()) { p.set('ciudad', cityInput.dataset.value || cityInput.value.trim()); if (cityInput.dataset.kind) p.set('tipo', cityInput.dataset.kind); }
  recordarPreferencias({ ciudad: p.get('ciudad'), tipo: p.get('tipo') });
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
