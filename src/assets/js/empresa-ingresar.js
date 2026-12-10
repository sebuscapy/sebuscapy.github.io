import { boot, loggedIn } from './app.js';
import { signIn, resetPassword, updatePassword, session } from './api.js';
import { mountCaptcha } from './captcha.js';
import { t } from './i18n.js';
import { $, esc } from './lib.js';

boot({ page: 'empresas' });
const f = $('#ingresar');
const captcha = mountCaptcha($('#captcha'));
const say = (id, cls, txt) => { $(id).innerHTML = txt ? `<div class="alert ${cls}">${esc(txt)}</div>` : ''; };

if (new URLSearchParams(location.search).has('nueva') || location.hash.includes('type=recovery')) {
  f.hidden = true; $('#nueva').hidden = false;
} else if (loggedIn() && !new URLSearchParams(location.search).has('expirada')) {
  location.replace('panel.html');
}
f.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!f.checkValidity()) { say('#msg', 'alert-err', t('Completá tu correo y contraseña.')); return; }
  const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    await signIn(f.email.value.trim(), f.password.value, captcha.token());
    location.href = 'panel.html';
  } catch (err) {
    captcha.reset(); btn.disabled = false;
    const m = String(err?.message || '');
    say('#msg', 'alert-err', /confirm/i.test(m) ? t('Todavía no confirmaste tu correo. Buscá el enlace que te enviamos.') : t('Correo o contraseña incorrectos.'));
  }
});
$('#olvide').addEventListener('click', async () => {
  const email = f.email.value.trim();
  if (!email) { say('#msg', 'alert-err', t('Escribí tu correo y tocá de nuevo «Olvidé mi contraseña».')); f.email.focus(); return; }
  try { await resetPassword(email, captcha.token()); say('#msg', 'alert-ok', t('Si el correo está registrado, te enviamos un enlace para elegir una contraseña nueva.')); }
  catch { say('#msg', 'alert-err', t('No se pudo enviar el correo. Probá de nuevo en unos minutos.')); }
});
$('#nueva').addEventListener('submit', async (e) => {
  e.preventDefault();
  const p = e.target.password.value;
  if (p.length < 8 || !/[A-Za-zÀ-ÿ]/.test(p) || !/[0-9]/.test(p)) { say('#msg2', 'alert-err', t('Mínimo 8 caracteres, con letras y números.')); return; }
  try { await session(); await updatePassword(p); location.href = 'panel.html'; }
  catch { say('#msg2', 'alert-err', t('El enlace venció. Pedí uno nuevo desde «Olvidé mi contraseña».')); }
});
