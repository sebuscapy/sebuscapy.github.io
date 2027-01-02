// Cookies propias del sitio. Ninguna es de publicidad ni de otras empresas.
//   sbpy_cookies       necesaria   lo que la persona eligió en el aviso
//   sbpy_sesion        necesaria   solo si pidió NO mantener la sesión abierta: se borra al cerrar el navegador
//   sbpy_preferencias  con permiso idioma y ciudad
//   sbpy_visitas       con permiso fecha de la primera y de la última visita; nunca un identificador
// La llave de la sesión NO va en una cookie: viajaría con cada página al hospedaje del sitio. Queda en el navegador (api.js).
const VERSION = '2', DIAS = 180;   // si cambia para qué se usan, subir VERSION: el aviso vuelve a preguntar

export function leer(nombre) {
  try {
    const x = document.cookie.split('; ').find((c) => c.startsWith(`${nombre}=`));
    return x ? decodeURIComponent(x.slice(nombre.length + 1)) : null;
  } catch { return null; }
}
export function poner(nombre, valor, dias) {
  try { document.cookie = `${nombre}=${encodeURIComponent(valor)}; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}${dias === undefined ? '' : `; Max-Age=${dias * 86400}`}`; } catch { /* sin cookies */ }
}
export const borrar = (nombre) => poner(nombre, '', 0);

// ---------- permiso ----------
export function permiso() {
  const m = /^(\d+)\.(p?)(v?)$/.exec(leer('sbpy_cookies') || '');
  return m && m[1] === VERSION ? { elegido: true, preferencias: !!m[2], visitas: !!m[3] } : { elegido: false, preferencias: false, visitas: false };
}
export function elegir({ preferencias, visitas }) {
  poner('sbpy_cookies', `${VERSION}.${preferencias ? 'p' : ''}${visitas ? 'v' : ''}`, DIAS);
  if (!preferencias) borrar('sbpy_preferencias');
  if (!visitas) borrar('sbpy_visitas');
  document.dispatchEvent(new CustomEvent('cookieschange'));
}

// ---------- preferencias ----------
export function preferencias() {
  const p = new URLSearchParams(permiso().preferencias ? leer('sbpy_preferencias') || '' : '');
  return { idioma: p.get('idioma'), ciudad: p.get('ciudad'), tipo: p.get('tipo') };
}
export function recordarPreferencias(cambios) {
  if (!permiso().preferencias) return;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...preferencias(), ...cambios })) if (v) p.set(k, String(v).slice(0, 80));
  poner('sbpy_preferencias', String(p), DIAS);
}

// ---------- sesión ----------
const CORTA = 'sbpy-sesion-corta';
export function borrarSesion() {
  try { Object.keys(localStorage).filter((k) => /^sb-.*-auth-token/.test(k)).forEach((k) => localStorage.removeItem(k)); localStorage.removeItem(CORTA); } catch { /* sin acceso al almacenamiento */ }
  borrar('sbpy_sesion');
}
// Al ingresar. Sin «mantener», la sesión vale mientras exista la cookie, que el navegador borra al cerrarse.
export function mantenerSesion(si) {
  try {
    if (si) { localStorage.removeItem(CORTA); borrar('sbpy_sesion'); return; }
    poner('sbpy_sesion', '1');
    localStorage.setItem(CORTA, '1');
  } catch { /* sin acceso al almacenamiento */ }
}
// Antes de usar la sesión guardada: si era solo para aquella vez y el navegador se cerró, se termina.
try { if (localStorage.getItem(CORTA) && !leer('sbpy_sesion')) borrarSesion(); } catch { /* sin acceso al almacenamiento */ }
