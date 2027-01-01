// Creador de currículum: todo pasa en el navegador. Nada se manda a ningún lado; solo queda guardado si la persona lo pide.
import { boot } from './app.js';
import { t, lang, applyI18n } from './i18n.js';
import { $, $$, esc, storage, toast } from './lib.js';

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

let d0 = null;
try { d0 = JSON.parse(storage(CLAVE) || 'null'); } catch { /* dato roto: se empieza de cero */ }
if (d0) { for (const k of ['idioma', 'nombre', 'cargo', 'telefono', 'correo', 'ciudad', 'enlace', 'perfil', 'habilidades', 'idiomas', 'referencias']) if (typeof d0[k] === 'string') form.elements[k].value = d0[k]; form.recordar.checked = true; }
else form.idioma.value = lang() === 'pt' ? 'pt' : 'es';
for (const tipo of ['exp', 'est']) { const l = Array.isArray(d0?.[tipo]) ? d0[tipo] : []; (l.length ? l : [{}]).forEach((x) => fila(tipo, x || {})); }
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
  pintar();
});
