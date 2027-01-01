import './noframe.js';
import { boot, loggedIn } from './app.js';
if (loggedIn()) location.replace('panel.html');
import { signUp } from './api.js';
import { cityCombobox } from './cities.js';
import { mountCaptcha } from './captcha.js';
import { t } from './i18n.js';
import { $, esc } from './lib.js';
import { vazada, AVISO_VAZADA } from './senha.js';

boot({ page: 'empresas' });
const f = $('#registro');
cityCombobox($('#ciudad'), { root: '../' });
const captcha = mountCaptcha($('#captcha'));
const msg = (cls, html) => { $('#msg').innerHTML = html ? `<div class="alert ${cls}">${html}</div>` : ''; };

f.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg('', '');
  const d = Object.fromEntries(new FormData(f));
  const errs = [];
  if (!f.checkValidity()) {
    f.querySelectorAll(':invalid').forEach((i) => i.setAttribute('aria-invalid', 'true'));
    if (!/^[0-9]{3,10}-[0-9]$/.test(d.ruc || '')) errs.push(t('Revisá el RUC: números, guion y dígito verificador (ej.: 80012345-6).'));
    if (!d.c1 || !d.c2 || !d.c3) errs.push(t('Marcá las tres casillas para continuar.'));
    if (!errs.length) errs.push(t('Completá los campos marcados.'));
    msg('alert-err', errs.map(esc).join('<br>'));
    f.querySelector(':invalid')?.focus();
    return;
  }
  const FALLO = 'No pudimos completar la verificación de seguridad. Recargá la página o probá con Chrome o Edge.';
  if (captcha.missing()) {
    const fallo = captcha.failed();
    msg('alert-err', esc(t(fallo ? FALLO : 'Esperá la verificación de seguridad y probá de nuevo.')));
    if (fallo) captcha.reset();
    return;
  }
  const btn = f.querySelector('button[type=submit]');
  btn.disabled = true; btn.textContent = t('Creando cuenta…');
  if (await vazada(d.password)) {
    btn.disabled = false; btn.textContent = t('Crear cuenta');
    msg('alert-err', esc(t(AVISO_VAZADA)));
    f.password.setAttribute('aria-invalid', 'true'); f.password.focus();
    return;
  }
  try {
    d.website = d.website ? (/^https?:\/\//.test(d.website) ? d.website : 'https://' + d.website) : '';
    await signUp(d, captcha.token());
    f.innerHTML = `<div class="alert alert-ok" role="status" style="font-size:16px"><span><strong style="display:block;font-size:18px;margin-bottom:6px">${esc(t('Revisá tu correo'))}</strong>${esc(t('Te enviamos un enlace a'))} <strong>${esc(d.email)}</strong>. ${esc(t('Si usaste el correo corporativo y los datos coinciden con el RUC, la cuenta se aprueba al confirmarlo. Si no, te escribimos por WhatsApp o por correo. Si el enlace no llega en unos minutos, mirá en la carpeta de spam.'))}</span></div>`;
  } catch (err) {
    captcha.reset();
    btn.disabled = false; btn.textContent = t('Crear cuenta');
    const m = String(err?.message || '');
    msg('alert-err', esc(/captcha/i.test(m) ? t(FALLO) : /registered|already/i.test(m) ? t('Ya existe una cuenta con ese correo. Ingresá o recuperá tu contraseña.') : /password/i.test(m) ? t('La contraseña es muy débil. Usá al menos 8 caracteres con letras y números.') : /rate|too many/i.test(m) ? t('Demasiados intentos. Esperá unos minutos y probá de nuevo.') : t('No se pudo crear la cuenta. Revisá los datos y probá de nuevo.')));
  }
});
