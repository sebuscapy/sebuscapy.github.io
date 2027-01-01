// Boletín de vacancias por correo: suscribirse, confirmar, cambiar filtros y darse de baja.
// Los enlaces de los correos traen ?confirmar=, ?cambiar= o ?salir= con el token de la persona.
// Confirmar y dar de baja piden un clic (los antivirus de correo abren los enlaces solos).
import { boot } from './app.js';
import { esc } from './lib.js';
import { t, lang } from './i18n.js';
import { toast } from './lib.js';
import { AREAS } from './job-view.js';
import { loadCities } from './cities.js';
import { iniciarAvisos } from './avisos.js';
import { newsletterInscrever, newsletterConfirmar, newsletterSair, newsletterPreferencias, newsletterAtualizar } from './api.js';

boot({ page: 'boletin' });
const $ = (s) => document.querySelector(s);
const form = $('#boletin-form');
const estado = $('#boletin-estado');
const q = new URLSearchParams(location.search);
const TOKEN = /^[0-9a-f-]{36}$/i.test(q.get('confirmar') || q.get('salir') || q.get('cambiar') || '') ? (q.get('confirmar') || q.get('salir') || q.get('cambiar')) : null;
const PRINCIPAIS = ['Asunción', 'Ciudad del Este', 'Encarnación', 'Luque', 'San Lorenzo', 'Fernando de la Mora', 'Lambaré', 'Capiatá', 'Limpio', 'Mariano Roque Alonso', 'Hernandarias', 'Presidente Franco', 'Minga Guazú', 'Pedro Juan Caballero', 'Coronel Oviedo', 'Villarrica'];
const caixa = (name, value, rotulo, marcado = false) => `<label class="check"><input type="checkbox" name="${name}" value="${esc(value)}" ${marcado ? 'checked' : ''}><span>${esc(rotulo)}</span></label>`;
const msg = (html, tipo = 'ok') => { estado.innerHTML = html ? `<div class="alert alert-${tipo}" style="margin-bottom:18px">${html}</div>` : ''; estado.scrollIntoView({ block: 'nearest' }); };

let nomes = new Set();
async function montarOpcoes(cidades = [], areas = []) {
  const py = await loadCities();
  nomes = new Set(py.ALL.map((c) => c.name));
  const extra = cidades.filter((c) => c !== 'Remoto' && !PRINCIPAIS.includes(c));
  $('#boletin-cidades').innerHTML = caixa('cidade', 'Remoto', t('Remoto o desde casa'), cidades.includes('Remoto'))
    + [...PRINCIPAIS, ...extra].filter((n) => nomes.has(n)).map((n) => caixa('cidade', n, n, cidades.includes(n))).join('');
  $('#boletin-lista-cidades').innerHTML = py.ALL.map((c) => `<option value="${esc(c.name)}">`).join('');
  $('#boletin-areas').innerHTML = AREAS.map((a) => caixa('area', a, t(a), areas.includes(a))).join('');
}
$('#boletin-add').addEventListener('click', () => {
  const v = $('#boletin-outra').value.trim();
  const nome = [...nomes].find((n) => n.toLowerCase() === v.toLowerCase());
  if (!nome) { toast(t('Elegí una ciudad de la lista.')); return; }
  const ja = form.querySelector(`input[name=cidade][value="${CSS.escape(nome)}"]`);
  if (ja) ja.checked = true; else $('#boletin-cidades').insertAdjacentHTML('beforeend', caixa('cidade', nome, nome, true));
  $('#boletin-outra').value = '';
});
const marcados = (name) => [...form.querySelectorAll(`input[name=${name}]:checked`)].map((i) => i.value);
const idioma = () => form.querySelector('input[name=lang]:checked')?.value || lang();
form.addEventListener('change', (e) => {
  if (e.target.name === 'cidade' && marcados('cidade').length > 30) { e.target.checked = false; toast(t('Podés elegir hasta 30 ciudades.')); }
});

async function inscrever(e) {
  e.preventDefault();
  const email = form.email.value.trim();
  if (!/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(email)) { toast(t('Revisá el correo.')); form.email.focus(); return; }
  const b = $('#boletin-enviar'); b.disabled = true;
  try {
    await newsletterInscrever(email, marcados('cidade'), marcados('area'), idioma(), form.palavra.value.trim());
    form.hidden = true;
    msg(`<span><strong style="display:block;font-size:16px">${esc(t('Revisá tu correo'))}</strong>${esc(t('Te mandamos un enlace para confirmar la suscripción. Si no lo ves en unos minutos, mirá en «Spam» o «Correo no deseado».'))}</span>`);
  } catch (err) {
    b.disabled = false;
    toast(t(/Correo/.test(err?.message || '') ? 'Revisá el correo.' : /Demasiadas/.test(err?.message || '') ? 'Demasiadas suscripciones. Probá de nuevo en una hora.' : 'No se pudo enviar. Probá de nuevo.'));
  }
}

async function confirmar() {
  form.hidden = true;
  msg(`<span style="display:flex;flex-direction:column;gap:12px;align-items:flex-start"><strong style="font-size:16px">${esc(t('Confirmá tu suscripción'))}</strong><button class="btn btn-orange" type="button" id="boletin-confirmar">${esc(t('Confirmar mi suscripción'))}</button></span>`, 'warn');
  $('#boletin-confirmar').addEventListener('click', async (ev) => {
    ev.currentTarget.disabled = true;
    try {
      const r = await newsletterConfirmar(TOKEN);
      msg(r === 'ok'
        ? `<span><strong style="display:block;font-size:16px">${esc(t('¡Listo! Ya estás suscripto/a.'))}</strong>${esc(t('El próximo boletín llega a las 06:00 o a las 18:00, cuando haya vacancias nuevas para vos.'))} <a href="?cambiar=${esc(TOKEN)}" style="font-weight:700">${esc(t('Cambiar ciudades o áreas'))}</a></span>`
        : esc(t('Este enlace ya no es válido. Podés suscribirte de nuevo.')), r === 'ok' ? 'ok' : 'warn');
      if (r !== 'ok') { form.hidden = false; await montarOpcoes(); }
    } catch { toast(t('No se pudo enviar. Probá de nuevo.')); ev.target.disabled = false; }
  });
}

async function sair() {
  form.hidden = true;
  msg(`<span style="display:flex;flex-direction:column;gap:12px;align-items:flex-start"><strong style="font-size:16px">${esc(t('¿Querés dejar de recibir el boletín?'))}</strong><span style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-danger" type="button" id="boletin-sair-sim">${esc(t('Sí, darme de baja'))}</button><button class="btn btn-line" type="button" id="boletin-sair-uma">${esc(t('Cancelar solo esta alerta'))}</button></span></span>`, 'warn');
  $('#boletin-sair-sim').addEventListener('click', (ev) => baixa(ev, true));
  $('#boletin-sair-uma').addEventListener('click', (ev) => baixa(ev, false));
}
async function baixa(ev, todas) {
  const b = ev.currentTarget; b.disabled = true;
  try {
    const r = await newsletterSair(TOKEN, todas);
    form.hidden = true;
    msg(r === 'ok' ? esc(t('Listo: te diste de baja y borramos tu correo. No vas a recibir más el boletín.')) : r === 'quedan' ? esc(t('Listo: cancelaste esta alerta. Las otras que tenés con este correo siguen activas.')) : esc(t('Este correo ya no estaba suscripto.')));
  } catch { toast(t('No se pudo enviar. Probá de nuevo.')); b.disabled = false; }
}

async function mudar() {
  let p = null;
  try { p = await newsletterPreferencias(TOKEN); } catch { /* sin conexión */ }
  if (!p) { msg(esc(t('Este enlace ya no es válido. Podés suscribirte de nuevo.')), 'warn'); await montarOpcoes(); form.addEventListener('submit', inscrever); return; }
  await montarOpcoes(p.cidades || [], p.areas || []);
  $('#boletin-titulo').textContent = t('Tus filtros del boletín'); form.palavra.value = p.palavra || '';
  $('#boletin-campo-email').hidden = true; $('#via-push').hidden = true; form.email.required = false;
  form.querySelector(`input[name=lang][value="${p.lang === 'pt' ? 'pt' : 'es'}"]`).checked = true;
  $('#boletin-enviar').textContent = t('Guardar cambios');
  $('#boletin-letra').hidden = true;
  $('#boletin-sair').hidden = false;
  $('#boletin-sair').addEventListener('click', (ev) => { if (confirm(t('¿Querés dejar de recibir el boletín?'))) baixa(ev, true); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('#boletin-enviar'); b.disabled = true;
    try { await newsletterAtualizar(TOKEN, marcados('cidade'), marcados('area'), idioma(), form.palavra.value.trim()); toast(t('Cambios guardados')); }
    catch { toast(t('No se pudo enviar. Probá de nuevo.')); }
    b.disabled = false;
  });
}

if (!TOKEN) iniciarAvisos($('#avisos'), () => ({ palavra: form.palavra.value.trim(), cidades: marcados('cidade'), areas: marcados('area') }));
if (TOKEN && q.has('confirmar')) confirmar();
else if (TOKEN && q.has('salir')) sair();
else if (TOKEN && q.has('cambiar')) mudar();
else { form.querySelector(`input[name=lang][value="${lang() === 'pt' ? 'pt' : 'es'}"]`).checked = true; montarOpcoes(q.getAll('c').slice(0, 30), q.getAll('area')); form.palavra.value = (q.get('q') || '').slice(0, 60); if (q.has('alerta')) { const h = $('#boletin-titulo'); h.dataset.es = 'Avisame de esta búsqueda'; h.textContent = t(h.dataset.es); } form.addEventListener('submit', inscrever); }
