// Verificación contra robots (Cloudflare Turnstile). Si no hay clave configurada, no se muestra.
import { CONFIG, DEMO } from './config.js';
export function mountCaptcha(el) {
  let token = null, failed = false;
  if (!CONFIG.TURNSTILE_SITE_KEY || DEMO || !el) return { token: () => null, missing: () => false, failed: () => false, reset() {} };
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.async = true;
  let id = null;
  const root = document.documentElement;
  s.onload = () => {
    id = window.turnstile.render(el, {
      sitekey: CONFIG.TURNSTILE_SITE_KEY,
      language: root.dataset.lang === 'pt' || /^pt/i.test(root.lang) ? 'pt-br' : 'es',
      callback: (t) => { token = t; failed = false; },
      'expired-callback': () => { token = null; },
      'error-callback': () => { token = null; failed = true; return true; },
    });
  };
  s.onerror = () => { failed = true; };
  document.head.appendChild(s);
  return {
    token: () => token,
    missing: () => !token,
    failed: () => failed,
    reset() { token = null; failed = false; if (window.turnstile && id !== null) window.turnstile.reset(id); },
  };
}
