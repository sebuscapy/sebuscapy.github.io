// Creador de currículum: todo pasa en el navegador, también la lectura del archivo que sube la persona y la comparación con las
// vacancias. El currículum no se manda a ningún lado; solo queda guardado si la persona lo pide. Lo único que sale, y solo si toca el
// botón, es «me sirve / no me sirve» (dos claves de oficio) o el nombre de un oficio que el sitio no conoce.
import { boot } from './app.js';
import { t, lang, applyI18n } from './i18n.js';
import { $, $$, esc, storage, toast } from './lib.js';
import { listJobs, cvAprendido, cvVotar, cvEnsenar } from './api.js';
import { loadCities } from './cities.js';
import { jobCard } from './job-view.js';
import { entender } from './cv-entender.js';
import { recomendar } from './cv-vacancias.js';
import { conceptos } from './cv-oficios.js';

boot({ page: 'guia' });
const CLAVE = 'sebuscapy-cv';
const TIT = {
  es: { perfil: 'Presentación', exp: 'Experiencia', est: 'Estudios y cursos', habilidades: 'Conocimientos', idiomas: 'Idiomas', referencias: 'Referencias', nombre: 'Tu nombre y apellido', vacio: 'Empezá a escribir y tu currículum aparece acá.' },
  pt: { perfil: 'Apresentação', exp: 'Experiência', est: 'Formação e cursos', habilidades: 'Conhecimentos', idiomas: 'Idiomas', referencias: 'Referências', nombre: 'Seu nome e sobrenome', vacio: 'Comece a escrever e seu currículo aparece aqui.' },
};
const CAMPOS = {
  exp: [['puesto', 'Puesto', 80], ['lugar', 'Empresa y ciudad', 100], ['desde', 'Desde', 30, 'Ej.: marzo de 2023'], ['hasta', 'Hasta', 30, 'Ej.: actual'], ['detalle', 'Qué hacías (una tarea por línea)', 700]],
  est: [['puesto', 'Carrera, curso o nivel', 100], ['lugar', 'Institución', 100], ['desde', 'Desde', 30, 'Ej.: 2021'], ['hasta', 'Hasta', 30, 'Ej.: 2024, en curso']],
};
const MAX = 8;
const form = $('#cv-form'), hoja = $('#cv-hoja');

function fila(tipo, d = {}) {
  const caja = $(`#cv-${tipo}`);
  if (caja.children.length >= MAX) return null;
  const el = document.createElement('div');
  el.className = 'cv-fila'; el.dataset.tipo = tipo;
  el.innerHTML = `${CAMPOS[tipo].map(([k, txt, max, ej]) => `<label class="f${k === 'detalle' || k === 'puesto' || k === 'lugar' ? ' ancho' : ''}"><span data-i18n>${esc(txt)}</span>${k === 'detalle' ? `<textarea data-k="${k}" rows="3" maxlength="${max}"></textarea>` : `<input class="input" data-k="${k}" maxlength="${max}" autocomplete="off"${ej ? ` placeholder="${esc(ej)}" data-i18n-ph` : ''}>`}</label>`).join('')}<button class="btn btn-line btn-sm" type="button" data-sacar data-i18n>Quitar</button>`;
  el.querySelectorAll('[data-k]').forEach((i) => { i.value = d[i.dataset.k] || ''; });
  caja.append(el); applyI18n(el);
  return el;
}
const leer = () => {
  const d = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]));
  for (const tipo of ['exp', 'est']) d[tipo] = $$(`#cv-${tipo} .cv-fila`).map((f) => Object.fromEntries($$('[data-k]', f).map((i) => [i.dataset.k, i.value.trim()]))).filter((x) => Object.values(x).some(Boolean));
  return d;
};
const lineas = (s) => String(s || '').split('\n').map((x) => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);

function pintar() {
  const d = leer(), T = TIT[d.idioma] || TIT.es, sec = (k, dentro) => (dentro ? `<section><h2>${T[k]}</h2>${dentro}</section>` : '');
  const fechas = (x) => [x.desde, x.hasta].filter(Boolean).join(' – ');
  const items = (l) => l.map((x) => `<div class="cv-item"><div class="cv-cab"><strong>${esc(x.puesto || x.lugar)}</strong><span>${esc(fechas(x))}</span></div>${x.puesto && x.lugar ? `<p class="cv-lugar">${esc(x.lugar)}</p>` : ''}${lineas(x.detalle).length ? `<ul>${lineas(x.detalle).map((y) => `<li>${esc(y)}</li>`).join('')}</ul>` : ''}</div>`).join('');
  const lista = (s, cls = '') => (lineas(s).length ? `<ul class="${cls}">${lineas(s).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  const contacto = [d.telefono, d.correo, d.ciudad, d.enlace].map((x) => (x || '').trim()).filter(Boolean);
  const hay = contacto.length || d.nombre || d.cargo || d.perfil || d.exp.length || d.est.length || d.habilidades || d.idiomas || d.referencias;
  hoja.lang = d.idioma === 'pt' ? 'pt-BR' : 'es-PY';
  hoja.innerHTML = `<header><h1>${esc(d.nombre.trim() || T.nombre)}</h1>${d.cargo.trim() ? `<p class="cv-cargo">${esc(d.cargo)}</p>` : ''}${contacto.length ? `<p class="cv-contacto">${contacto.map(esc).join(' &nbsp;|&nbsp; ')}</p>` : ''}</header>
    ${hay ? '' : `<p class="cv-vacio">${T.vacio}</p>`}
    ${sec('perfil', lineas(d.perfil).map((x) => `<p>${esc(x)}</p>`).join(''))}${sec('exp', items(d.exp))}${sec('est', items(d.est))}${sec('habilidades', lista(d.habilidades, 'cv-dos'))}${sec('idiomas', lista(d.idiomas, 'cv-dos'))}${sec('referencias', lista(d.referencias))}`;
  if (form.recordar.checked) storage(CLAVE, JSON.stringify(d)); else olvidar();
  return d;
}
function olvidar() { try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } }

const TEXTOS = ['idioma', 'nombre', 'cargo', 'telefono', 'correo', 'ciudad', 'enlace', 'perfil', 'habilidades', 'idiomas', 'referencias'];
function poner(d) {
  for (const k of TEXTOS) if (typeof d?.[k] === 'string') form.elements[k].value = d[k];
  for (const tipo of ['exp', 'est']) { $(`#cv-${tipo}`).innerHTML = ''; const l = Array.isArray(d?.[tipo]) ? d[tipo] : []; (l.length ? l : [{}]).forEach((x) => fila(tipo, x || {})); }
}
let d0 = null;
try { d0 = JSON.parse(storage(CLAVE) || 'null'); } catch { /* dato roto: se empieza de cero */ }
poner(d0);
if (d0) form.recordar.checked = true; else form.idioma.value = lang() === 'pt' ? 'pt' : 'es';
pintar();

form.addEventListener('input', pintar);
form.addEventListener('click', (e) => {
  const mas = e.target.closest('[data-agregar]'), menos = e.target.closest('[data-sacar]');
  if (mas) { const f = fila(mas.dataset.agregar); if (f) f.querySelector('input').focus(); else toast(t('Con ocho alcanza: un currículum corto se lee mejor.')); }
  if (menos) { menos.closest('.cv-fila').remove(); pintar(); }
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const d = pintar();
  if (!d.nombre.trim()) { toast(t('Escribí tu nombre y apellido.')); form.nombre.focus(); return; }
  if (!d.telefono.trim() && !d.correo.trim()) { toast(t('Poné un teléfono o un correo para que te puedan llamar.')); form.telefono.focus(); return; }
  // El nombre del archivo sale del título de la página.
  const antes = document.title;
  document.title = `${d.idioma === 'pt' ? 'Curriculo' : 'Curriculum'} ${d.nombre.trim()}`;
  addEventListener('afterprint', () => { document.title = antes; }, { once: true });
  window.print();
});
$('#cv-borrar').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = t('Tocá otra vez para borrar todo'); setTimeout(() => { delete b.dataset.seguro; b.textContent = t('Borrar todo'); }, 4000); return; }
  olvidar(); const idioma = form.idioma.value; form.reset(); form.idioma.value = idioma;
  for (const tipo of ['exp', 'est']) { $(`#cv-${tipo}`).innerHTML = ''; fila(tipo); }
  pintar(); limpiarLectura();
});

// ---------- subir un currículum ----------
const estado = $('#cv-estado'), archivo = $('#cv-archivo'), zona = $('#cv-subir');
const MOTIVO = {
  vacio: 'Ese archivo está vacío. Elegí otro.',
  grande: 'El archivo pesa más de 15 MB. Guardalo más liviano o sacale una foto.',
  doc: 'Ese formato de Word es antiguo. Abrilo y guardalo como PDF o .docx, y subilo de nuevo.',
  tipo: 'No podemos leer ese tipo de archivo. Subí un PDF, un Word (.docx) o una foto.',
  clave: 'El PDF tiene contraseña. Guardá una copia sin contraseña y subila.',
  roto: 'No pudimos abrir el archivo: puede estar dañado. Probá guardarlo de nuevo como PDF.',
  heic: 'Tu navegador no abre fotos HEIC. Mandá la foto como JPG o hacé una captura de pantalla.',
  borrosa: 'No pudimos leer la foto. Sacala de frente, con buena luz y sin sombras, una hoja por vez.',
  ocr: 'No pudimos leer la foto en este aparato. Probá con el currículum en PDF o Word.',
  nada: 'Leímos el archivo, pero no reconocimos los datos de un currículum. Podés completar los campos a mano.',
  red: 'No se pudo bajar el lector. Revisá tu conexión y probá de nuevo.',
};
let antes = null, turno = 0, ver = null;   // ver(): vuelve a escribir el estado si cambia el idioma
const mostrar = (fn) => { ver = fn; estado.hidden = !fn; estado.innerHTML = fn ? fn() : ''; };
const contar = (n, uno, varios) => `${n} ${t(n === 1 ? uno : varios)}`;
function limpiarLectura() { turno += 1; antes = null; misAfin = {}; misFactores = {}; ocultas = new Set(); gustaron = new Set(); zona.classList.remove('leyendo'); mostrar(null); hallazgos = null; pintarVacancias(); }

async function subir(file) {
  if (!file) return;
  const mio = ++turno, vale = () => mio === turno;
  const avance = (fase, p) => {
    if (!vale()) return;
    const txt = () => `<p>${esc(t(fase === 'foto' ? 'Leyendo la foto. Puede tardar un minuto o dos: no cierres la página.' : 'Leyendo tu currículum…'))}</p><progress max="1" value="${p || 0.03}"></progress>`;
    const barra = estado.querySelector('progress');
    if (barra && zona.dataset.fase === fase) barra.value = p; else { zona.dataset.fase = fase; mostrar(txt); }
  };
  zona.classList.add('leyendo'); delete zona.dataset.fase; avance('leer', 0);
  let motivo = null;
  try {
    let lector; try { lector = await import('./cv-leer.js'); } catch { throw Object.assign(new Error(), { motivo: 'red' }); }
    const r = await lector.leerArchivo(file, { idioma: lang(), avisar: avance });
    if (!vale()) return;
    const { datos, sobran } = entender(r.texto, { grandes: r.grandes, ciudades: (await loadCities()).ALL.map((c) => c.name) });
    if (!vale()) return;
    if (![datos.nombre, datos.correo, datos.telefono, datos.perfil, datos.habilidades].some(Boolean) && !datos.exp.length && !datos.est.length) throw Object.assign(new Error(), { motivo: 'nada' });
    antes = leer(); poner(datos); pintar();
    mostrar(() => {
      const si = [datos.nombre && t('nombre'), (datos.telefono || datos.correo) && t('contacto'), datos.cargo && t('cargo'), datos.exp.length && contar(datos.exp.length, 'trabajo', 'trabajos'), datos.est.length && contar(datos.est.length, 'estudio o curso', 'estudios y cursos'), datos.habilidades && t('conocimientos'), datos.idiomas && t('idiomas')].filter(Boolean);
      const no = [!datos.nombre && t('tu nombre'), !datos.telefono && t('tu teléfono'), !datos.correo && t('tu correo'), !datos.cargo && t('el cargo que buscás'), !datos.exp.length && t('tu experiencia'), !datos.ciudad && t('tu ciudad')].filter(Boolean);
      return `<p><strong>${esc(t('Listo, completamos los campos.'))}</strong> ${esc(t('Encontramos'))}: ${esc(si.join(', '))}.</p>${no.length ? `<p>${esc(t('No encontramos'))}: ${esc(no.join(', '))}.</p>` : ''}${sobran.exp + sobran.est ? `<p>${esc(t('Dejamos los ocho primeros de cada lista: un currículum corto se lee mejor.'))}</p>` : ''}<p>${esc(t('Revisá cada campo: la lectura es automática y puede equivocarse.'))}</p><div class="row" style="gap:8px"><a class="btn btn-dark btn-sm" href="#cv-vacancias">${esc(t('Ver vacancias para vos'))}</a><button class="btn btn-line btn-sm" type="button" data-deshacer>${esc(t('Deshacer'))}</button></div>`;
    });
    buscarVacancias();
  } catch (e) { motivo = MOTIVO[e?.motivo] ? e.motivo : /import|fetch|load/i.test(e?.message || '') ? 'red' : 'roto'; }
  if (!vale()) return;
  if (motivo) mostrar(() => `<p class="cv-error">${esc(t(MOTIVO[motivo]))}</p>`);
  zona.classList.remove('leyendo');
}
archivo.addEventListener('change', () => { const f = archivo.files[0]; subir(f); archivo.value = ''; });
zona.addEventListener('click', (e) => { if (e.target.closest('[data-deshacer]') && antes) { poner(antes); pintar(); limpiarLectura(); toast(t('Volvimos a lo que tenías.')); } });
for (const ev of ['dragenter', 'dragover']) zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('encima'); });
for (const ev of ['dragleave', 'drop']) zona.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || !zona.contains(e.relatedTarget)) zona.classList.remove('encima'); });
zona.addEventListener('drop', (e) => subir(e.dataTransfer?.files?.[0]));

// ---------- vacancias para el perfil ----------
// Se piden todas las abiertas, iguales para cualquiera, y se comparan acá: el sitio no se entera de qué dice el currículum.
let aprendido = null, misAfin = {}, misFactores = {}, ocultas = new Set(), gustaron = new Set(), ensenados = new Set();
const traerAprendido = () => (aprendido ??= Promise.race([cvAprendido(), new Promise((ok) => setTimeout(ok, 6000))]).catch(() => null));
let todas = null, hallazgos = null;   // hallazgos: { lista, ciudad } | 'cargando' | 'error' | 'falta'
function traerVacancias() {
  return (todas ??= (async () => {
    const out = [];
    for (;;) { const { rows, total } = await listJobs({ limit: 1000, offset: out.length }); out.push(...rows); if (!rows.length || out.length >= total) return out; }
  })().catch((e) => { todas = null; throw e; }));
}
const cerca = $('#cv-cerca'), listaVac = $('#cv-lista');
async function buscarVacancias(ev) {
  const mio = turno; if (ev !== 'callado') { hallazgos = 'cargando'; pintarVacancias(); }
  try {
    const [jobs, py, general] = await Promise.all([traerVacancias(), loadCities(), traerAprendido()]);
    if (mio !== turno) return;
    const depto = new Map(py.ALL.map((c) => [c.key, c.dept === py.CAPITAL ? 'Central' : c.dept])),   // Asunción y Central son una sola zona para ir a trabajar
       clave = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), d = leer();
    const ciudad = py.ALL.find((c) => c.key === clave(d.ciudad))?.name || '';
    // Lo aprendido con todos, más lo que esta persona ya contestó recién.
    const suma = { ...general, afinidad: { ...general?.afinidad }, factores: { ...general?.factores } };
    for (const [k, v] of Object.entries(misAfin)) suma.afinidad[k] = (suma.afinidad[k] || 0) + v;
    for (const [k, v] of Object.entries(misFactores)) suma.factores[k] = Math.max(suma.factores[k] || 1, v);
    const lista = recomendar(d, jobs.filter((j) => !ocultas.has(j.slug)), { aprendido: suma, deptoDe: (c) => depto.get(clave(c)) || null, cerca: !!ciudad && cerca.querySelector('input').checked });
    const falta = !d.cargo.trim() && !d.exp.length && !d.est.length && !d.habilidades.trim() && !d.perfil.trim();
    const raros = [...new Set([d.cargo, ...d.exp.map((e) => e.puesto)].map((s) => String(s || '').trim().replace(/\s+/g, ' ')))].filter((s) => s.length > 2 && /^[\p{L}/().,ºª-]+( [\p{L}/().,ºª-]+){0,6}$/u.test(s) && s.length <= 60 && !conceptos(s).length && !ensenados.has(s)).slice(0, 3);
    hallazgos = falta ? 'falta' : { lista, ciudad, raros };
  } catch { hallazgos = 'error'; }
  pintarVacancias();
}
function pintarVacancias() {
  const h = hallazgos, hay = h && typeof h === 'object';
  cerca.hidden = !(hay && h.ciudad);
  if (hay && h.ciudad) cerca.querySelector('span').textContent = `${t('Solo cerca de')} ${h.ciudad} ${t('o remotas')}`;
  if (!h) { listaVac.innerHTML = ''; return; }
  if (!hay) { listaVac.innerHTML = `<p class="muted">${esc(t({ cargando: 'Buscando vacancias…', error: 'No pudimos traer las vacancias. Revisá tu conexión y probá de nuevo.', falta: 'Completá al menos el cargo que buscás o subí tu currículum.' }[h]))}</p>`; return; }
  const pie = `<p class="row" style="gap:10px;margin:16px 0 0"><a class="btn btn-line" href="vacancias.html" target="_blank">${esc(t('Ver todas las vacancias'))}</a><a class="btn btn-line" href="boletin.html" target="_blank">${esc(t('Avisarme cuando haya nuevas'))}</a></p>`;
  const clase = h.raros.length ? `<div class="cv-ensenar"><p><strong>${esc(t('El robot todavía no conoce este trabajo.'))}</strong> ${esc(t('Si querés, enseñáselo para que mejore las sugerencias. Se manda solo el nombre del trabajo, sin ningún dato tuyo. Lo clasifica la inteligencia artificial gratuita de Google, que puede usar ese nombre para mejorar sus productos.'))}</p><div class="row" style="gap:8px">${h.raros.map((r) => `<button class="btn btn-line btn-sm" type="button" data-ensenar="${esc(r)}">${esc(t('Enseñar'))} «${esc(r)}»</button>`).join('')}</div></div>` : '';
  if (!h.lista.length) { listaVac.innerHTML = `${clase}<p>${esc(t('Hoy no encontramos vacancias que se parezcan a tu perfil. Probá con otro cargo o pedí que te avisemos cuando aparezcan.'))}</p>${pie}`; return; }
  const aviso = (a) => { const m = /^pide (\d+)$/.exec(a); return m ? `${t('Pide')} ${contar(+m[1], 'año de experiencia', 'años de experiencia')}` : t(a); };
  const ESTUDIA = { 1: 'Pide secundaria completa', 2: 'Pide formación técnica', 3: 'Pide estudios universitarios', 4: 'Pide título universitario' };
  const cruce = ({ experiencia: x, estudios: e, lugar }) => [x && x.anos >= 0.5 && `${t('Experiencia')}: ${Math.round(x.anos) > 1 ? contar(Math.round(x.anos), 'año en', 'años en') : t('un año en')} ${t(x.oficio)}`, e && e.que === 'carrera' && `${t('Estudios')}: ${t(e.carrera)}`, e && e.que === 'alcanza' && t('Tus estudios alcanzan'), lugar && t({ ciudad: 'En tu ciudad', depto: 'Cerca de tu ciudad', remoto: 'Trabajo remoto', lejos: 'Queda en otra zona' }[lugar])].filter(Boolean);
  const voto = (j) => (gustaron.has(j.slug) ? `<p class="cv-voto">${esc(t('Gracias, lo tendremos en cuenta.'))}</p>` : `<p class="cv-voto" data-slug="${esc(j.slug)}"><span>${esc(t('¿Te sirve esta sugerencia?'))}</span><button class="chip" type="button" data-voto="sirve">${esc(t('Sí, me sirve'))}</button><button class="chip" type="button" data-voto="no">${esc(t('No me sirve'))}</button></p>`);
  listaVac.innerHTML = `${clase}<p class="muted">${esc(contar(h.lista.length, 'vacancia parecida a tu perfil', 'vacancias parecidas a tu perfil'))}. ${esc(t('Es una sugerencia automática: leé cada anuncio antes de postularte.'))}</p><p class="muted">${esc(t('Tus respuestas mejoran las sugerencias. Si tocás un botón, se mandan solo el oficio de tu perfil, el de la vacancia y tu respuesta: nada de tu currículum.'))}</p>${h.lista.map((r) => { const { j, mucho, motivos, avisos } = r; return `<div class="cv-vac">${jobCard(j, '', t)}<p class="cv-motivo"><span class="tag ${mucho ? 'tag-ok' : ''}">${esc(t(mucho ? 'Coincide mucho' : 'Coincide en parte'))}</span>${motivos.length ? `<span>${esc(t('Por tu perfil en'))} ${esc(motivos.map((m) => t(m)).join(', '))}</span>` : ''}${cruce(r).map((x) => `<span>${esc(x)}</span>`).join('')}${r.estudios?.que === 'falta' ? `<span class="cv-aviso">${esc(t(ESTUDIA[r.estudios.pide]))}</span>` : ''}${avisos.map((a) => `<span class="cv-aviso">${esc(aviso(a))}</span>`).join('')}</p>${voto(j)}</div>`; }).join('')}${pie}`;
  // En otra pestaña: al volver, el currículum sigue como estaba.
  listaVac.querySelectorAll('a.job-card').forEach((a) => { a.target = '_blank'; });
}
const NO = [['oficio', 'No es lo mío'], ['lejos', 'Queda lejos'], ['nivel', 'Pide más experiencia'], ['estudios', 'Pide otros estudios']];
listaVac.addEventListener('click', (e) => {
  const en = e.target.closest('[data-ensenar]');
  if (en) { const f = en.dataset.ensenar; ensenados.add(f); cvEnsenar(f).catch(() => {}); hallazgos.raros = hallazgos.raros.filter((x) => x !== f); pintarVacancias(); toast(t('¡Gracias! El robot lo va a estudiar.')); return; }
  const b = e.target.closest('[data-voto]'), caja = b?.closest('[data-slug]'), r = caja && hallazgos.lista?.find((x) => x.j.slug === caja.dataset.slug);
  if (!r) return;
  const v = b.dataset.voto;
  if (v === 'no') { caja.innerHTML = `<span>${esc(t('¿Por qué?'))}</span>${NO.map(([k, txt]) => `<button class="chip" type="button" data-voto="${k}">${esc(t(txt))}</button>`).join('')}`; caja.querySelector('button').focus(); return; }
  if (r.par) cvVotar(r.par.perfil, r.par.vaga, v).catch(() => {});
  const par = r.par && `${r.par.perfil}>${r.par.vaga}`;
  if (v === 'sirve') { gustaron.add(r.j.slug); if (par) misAfin[par] = Math.min((misAfin[par] || 0) + 2, 6); pintarVacancias(); return; }   // sin reordenar: la lista no salta
  ocultas.add(r.j.slug);
  if (v === 'oficio') { if (par) misAfin[par] = Math.max((misAfin[par] || 0) - 5, -15); } else misFactores[v] = Math.min((misFactores[v] || 1) + 0.5, 2.5);
  toast(t('Listo, ajustamos las sugerencias.')); buscarVacancias('callado');
});
$('#cv-buscar-vac').addEventListener('click', buscarVacancias);
cerca.querySelector('input').addEventListener('change', buscarVacancias);
document.addEventListener('langchange', () => { if (ver) mostrar(ver); pintarVacancias(); });
// Con internet lenta se puede elegir el archivo antes de que cargue esta parte: se lee igual.
if (archivo.files[0]) { subir(archivo.files[0]); archivo.value = ''; }
