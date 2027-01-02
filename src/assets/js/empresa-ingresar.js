import './noframe.js';
import { boot, loggedIn } from './app.js';
import { signIn, resetPassword, updatePassword, session, signOut, myCompany, staffMembership } from './api.js';
import { mantenerSesion } from './cookies.js';
import { mountCaptcha } from './captcha.js';
import { t } from './i18n.js';
import { $, esc } from './lib.js';
import { vazada, AVISO_VAZADA } from './senha.js';

boot({ page: 'empresas' });
const f = $('#ingresar');
const captcha = mountCaptcha($('#captcha'));
const say = (id, cls, txt) => { $(id).innerHTML = txt ? `<div class="alert ${cls}">${esc(txt)}</div>` : ''; };
const FALLO = 'No pudimos completar la verificación de seguridad. Recargá la página o probá con Chrome o Edge.';
// Sin la verificación completa el servidor rechaza el pedido: avisar antes de enviarlo
const sinVerificar = () => {
  if (!captcha.missing()) return false;
  const fallo = captcha.failed();
  say('#msg', 'alert-err', t(fallo ? FALLO : 'Esperá la verificación de seguridad y probá de nuevo.'));
  if (fallo) captcha.reset();
  return true;
};

if (new URLSearchParams(location.search).has('nueva') || location.hash.includes('type=recovery')) {
  f.hidden = true; $('#nueva').hidden = false;
} else if (new URLSearchParams(location.search).get('cuenta') === 'otra') {
  say('#msg', 'alert-err', t('Esta cuenta no es de una empresa. Ingresá con el correo de tu empresa o creá una cuenta.'));
} else if (loggedIn() && !new URLSearchParams(location.search).has('expirada')) {
  location.replace('panel.html');
}
f.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!f.checkValidity()) { say('#msg', 'alert-err', t('Completá tu correo y contraseña.')); return; }
  if (sinVerificar()) return;
  const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    await signIn(f.email.value.trim(), f.password.value, captcha.token());
    mantenerSesion(f.mantener.checked);
    location.href = 'panel.html';
  } catch (err) {
    captcha.reset(); btn.disabled = false;
    const m = String(err?.message || '');
    say('#msg', 'alert-err', t(/captcha/i.test(m) ? FALLO : /confirm/i.test(m) ? 'Todavía no confirmaste tu correo. Buscá el enlace que te enviamos.' : 'Correo o contraseña incorrectos.'));
  }
});
$('#olvide').addEventListener('click', async () => {
  const email = f.email.value.trim();
  if (!email) { say('#msg', 'alert-err', t('Escribí tu correo y tocá de nuevo «Olvidé mi contraseña».')); f.email.focus(); return; }
  if (sinVerificar()) return;
  try { await resetPassword(email, captcha.token()); say('#msg', 'alert-ok', t('Si el correo está registrado, te enviamos un enlace para elegir una contraseña nueva.')); }
  catch (err) { say('#msg', 'alert-err', t(/captcha/i.test(String(err?.message)) ? FALLO : 'No se pudo enviar el correo. Probá de nuevo en unos minutos.')); }
  finally { captcha.reset(); } // cada verificación sirve para un solo pedido
});
$('#nueva').addEventListener('submit', async (e) => {
  e.preventDefault();
  const p = e.target.password.value;
  if (p.length < 8 || !/[A-Za-zÀ-ÿ]/.test(p) || !/[0-9]/.test(p)) { say('#msg2', 'alert-err', t('Mínimo 8 caracteres, con letras y números.')); return; }
  const btn = e.target.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
  const mala = await vazada(p); if (btn) btn.disabled = false;
  if (mala) { say('#msg2', 'alert-err', t(AVISO_VAZADA)); e.target.password.focus(); return; }
  try {
    if (await session() && !(await myCompany()) && await staffMembership()) { await signOut(); location.replace('ingresar.html?cuenta=otra'); return; }
    await updatePassword(p); location.href = 'panel.html';
  }
  catch { say('#msg2', 'alert-err', t('El enlace venció. Pedí uno nuevo desde «Olvidé mi contraseña».')); }
});
