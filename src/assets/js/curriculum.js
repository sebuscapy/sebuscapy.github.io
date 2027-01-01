// Empresas que reciben currículums: búsqueda, filtro por rubro, correo listo para enviar y enlace para compartir.
import { boot } from './app.js';
import { $, $$, norm, toast, debounce } from './lib.js';
import { t } from './i18n.js';
import { track } from './api.js';
import { ASUNTO, mailto } from './curriculum-view.js';

boot({ page: 'curriculum' });
const tarjetas = $$('.cv-card');
const buscar = $('#cv-buscar');
const dialogo = $('#d-correo');
let rubro = '';

function filtrar() {
  const q = norm(buscar.value.trim());
  let n = 0;
  tarjetas.forEach((c) => { c.hidden = !((!rubro || c.dataset.rubro === rubro) && norm(c.dataset.empresa).includes(q)); if (!c.hidden) n += 1; });
  $$('[data-filtro]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filtro === rubro)));
  $('#cv-conteo').textContent = `${n} ${t(n === 1 ? 'empresa' : 'empresas')}`;
  $('#cv-vacio').hidden = n > 0;
}
buscar.addEventListener('input', debounce(filtrar, 120));
document.addEventListener('langchange', filtrar);
filtrar();

// Cada clic cuenta una vez por visita, con la empresa en la dirección (no hay vacancia asociada).
const contados = new Set();
function contar(id) {
  if (contados.has(id)) return;
  contados.add(id);
  track('apply', { page: `/enviar-curriculum.html#${id}` });
}

function abrirCorreo(empresa, correo) {
  const to = encodeURIComponent(correo), su = encodeURIComponent(ASUNTO);
  $('#t-correo').textContent = empresa;
  $('#correo').textContent = correo;
  $('#asunto').textContent = ASUNTO;
  $('#copiar-correo').textContent = t('Copiar correo');
  $('#m-gmail').href = `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}`;
  $('#m-outlook').href = `https://outlook.live.com/mail/0/deeplink/compose?to=${to}&subject=${su}`;
  $('#m-yahoo').href = `https://compose.mail.yahoo.com/?to=${to}&subject=${su}`;
  $('#m-app').href = mailto(correo);
  dialogo.showModal();
}

async function compartir(tarjeta) {
  const url = `${location.origin}${location.pathname}${tarjeta ? `#${tarjeta.id}` : ''}`;
  const text = tarjeta ? `${tarjeta.dataset.empresa}: ${t('recibe currículums')}` : t('Empresas que reciben currículums en Paraguay');
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ title: text, text, url }); } catch { /* la persona cerró el menú */ }
    return;
  }
  try { await navigator.clipboard.writeText(url); toast(t('Enlace copiado')); } catch { window.prompt(t('Copiá el enlace:'), url); }
}

document.addEventListener('click', async (e) => {
  const filtro = e.target.closest('[data-filtro]');
  if (filtro) { rubro = rubro === filtro.dataset.filtro ? '' : filtro.dataset.filtro; filtrar(); return; }
  const tarjeta = e.target.closest('.cv-card');
  const enlace = e.target.closest('[data-cv]');
  if (enlace) {
    contar(tarjeta.id);
    if (enlace.dataset.correo && dialogo?.showModal) { e.preventDefault(); abrirCorreo(tarjeta.dataset.empresa, enlace.dataset.correo); }
    return;
  }
  if (e.target.closest('[data-compartir]')) { compartir(tarjeta); return; }
  if (e.target === dialogo) dialogo.close();
});
$('#copiar-correo').addEventListener('click', async (e) => {
  const boton = e.currentTarget;
  try { await navigator.clipboard.writeText($('#correo').textContent); boton.textContent = t('Correo copiado'); }
  catch { getSelection().selectAllChildren($('#correo')); } // sin permiso: queda seleccionado
});
