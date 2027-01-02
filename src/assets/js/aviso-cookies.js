// Aviso de cookies y ventana para elegir. Aceptar y rechazar cuestan lo mismo: un toque.
import { permiso, elegir, recordarPreferencias } from './cookies.js';
import { applyI18n, lang } from './i18n.js';
import { storage, base } from './lib.js';

let aviso = null, ventana = null;
const quitar = () => { aviso?.remove(); aviso = null; document.body.classList.remove('con-aviso-cookies'); };
function decidir(p) {
  elegir(p);
  if (p.preferencias && storage('sebuscapy-lang')) recordarPreferencias({ idioma: lang() });
  quitar();
}

export function abrirCookies() {
  if (!ventana) {
    ventana = document.createElement('dialog');
    ventana.className = 'cookies-ventana';
    ventana.setAttribute('aria-labelledby', 'cookies-titulo');
    ventana.innerHTML = `<form method="dialog">
      <h2 id="cookies-titulo" data-i18n>Elegí tus cookies</h2>
      <p data-i18n>Son pequeños datos que el sitio guarda en tu navegador. No usamos cookies de publicidad.</p>
      <label><input type="checkbox" checked disabled><span><strong data-i18n>Necesarias</strong><small data-i18n>Recuerdan lo que elijas acá y cierran tu sesión de empresa cuando pedís no mantenerla abierta.</small></span></label>
      <label><input type="checkbox" name="preferencias"><span><strong data-i18n>Preferencias</strong><small data-i18n>Recuerdan tu idioma y la última ciudad que buscaste.</small></span></label>
      <label><input type="checkbox" name="visitas"><span><strong data-i18n>Medir visitas</strong><small data-i18n>Nos dicen cuántas personas vuelven, desde qué ciudad aproximada entran, cuánto tiempo miran cada página y si el sitio carga rápido. No sabemos quién sos.</small></span></label>
      <div class="cookies-botones"><button class="btn btn-dark" value="guardar" data-i18n>Guardar</button><button class="btn btn-line" value="" data-i18n>Cancelar</button></div>
    </form>`;
    document.body.appendChild(ventana);
    ventana.addEventListener('close', () => {
      const f = ventana.querySelector('form');
      if (ventana.returnValue === 'guardar') decidir({ preferencias: f.preferencias.checked, visitas: f.visitas.checked });
    });
  }
  const f = ventana.querySelector('form'), p = permiso();
  f.preferencias.checked = p.preferencias; f.visitas.checked = p.visitas;
  ventana.returnValue = '';
  applyI18n(ventana);
  ventana.showModal();
}

export function iniciarAviso() {
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-cookies]')) { e.preventDefault(); abrirCookies(); } });
  // Quien ya le dijo a su navegador que no quiere que lo sigan (GPC) no recibe la pregunta: quedan solo las necesarias.
  if (permiso().elegido || navigator.globalPrivacyControl || !navigator.cookieEnabled) return;
  aviso = document.createElement('section');
  aviso.className = 'cookies-aviso';
  aviso.setAttribute('aria-label', 'Aviso de cookies'); aviso.setAttribute('data-i18n-aria', '');
  aviso.innerHTML = `<p><span data-i18n>¿Podemos usar cookies para recordar tu idioma y tu ciudad y contar cuántas personas vuelven y desde qué ciudad aproximada? Sin publicidad y sin saber quién sos.</span> <a href="${base()}legal.html#cookies" data-i18n>Sobre las cookies</a></p>
    <div class="cookies-botones"><button type="button" class="btn btn-dark btn-sm" data-c="si" data-i18n>Aceptar</button><button type="button" class="btn btn-dark btn-sm" data-c="no" data-i18n>Solo las necesarias</button><button type="button" class="btn btn-line btn-sm" data-cookies data-i18n>Elegir</button></div>`;
  aviso.addEventListener('click', (e) => { const c = e.target.closest('[data-c]')?.dataset.c; if (c) decidir({ preferencias: c === 'si', visitas: c === 'si' }); });
  document.body.appendChild(aviso);
  document.body.classList.add('con-aviso-cookies');
  applyI18n(aviso);
}
