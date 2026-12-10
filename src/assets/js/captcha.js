// Verificación contra robots (Cloudflare Turnstile). Si no hay clave configurada, no se muestra.
import { CONFIG, DEMO } from './config.js';
export function mountCaptcha(el) {
  let token = null;
  if (!CONFIG.TURNSTILE_SITE_KEY || DEMO || !el) return { token: () => null, reset() {} };
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.async = true;
  let id = null;
  s.onload = () => { id = window.turnstile.render(el, { sitekey: CONFIG.TURNSTILE_SITE_KEY, language: document.documentElement.dataset.lang === 'pt' ? 'pt-BR' : 'es', callback: (t) => { token = t; }, 'expired-callback': () => { token = null; } }); };
  document.head.appendChild(s);
  return { token: () => token, reset() { token = null; if (window.turnstile && id !== null) window.turnstile.reset(id); } };
}
