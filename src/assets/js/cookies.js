// Cookies propias del sitio. Ninguna es de publicidad ni de otras empresas.
//   sbpy_cookies       necesaria   lo que la persona eligió en el aviso
//   sbpy_sesion        necesaria   solo si pidió NO mantener la sesión abierta: se borra al cerrar el navegador
//   sbpy_preferencias  con permiso idioma y ciudad
//   sbpy_visitas       con permiso fecha de la primera y de la última visita; nunca un identificador
// La llave de la sesión NO va en una cookie: viajaría con cada página al hospedaje del sitio. Queda en el navegador (api.js).
import { CONFIG } from './config.js';
const VERSION = '1', DIAS = 180;   // si cambia para qué se usan, subir VERSION: el aviso vuelve a preguntar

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
// Dos sesiones separadas en el navegador: la de las empresas y la del equipo (/admin/). Ninguna página lee la otra.
// Es solo orden: lo que protege los datos es el rol de la cuenta y el código del celular, que se controlan en la base.
const AREAS = { empresa: { llave: `sb-${new URL(CONFIG.SUPABASE_URL || 'https://demo.local').hostname.split('.')[0]}-auth-token`, corta: 'sbpy-sesion-corta' }, equipo: { llave: 'sbpy-equipo-auth-token', corta: 'sbpy-equipo-corta' } };
const AQUI = /^\/admin(\/|$)/.test(location.pathname) ? AREAS.equipo : AREAS.empresa;
export const LLAVE_SESION = AQUI.llave;
const abierta = (a) => { try { return !!JSON.parse(localStorage.getItem(a.llave) || 'null')?.refresh_token; } catch { return false; } };
export const sesionEmpresa = () => abierta(AREAS.empresa);
export const sesionEquipo = () => abierta(AREAS.equipo);   // para no contar las visitas del equipo

const quitar = (a) => Object.keys(localStorage).filter((k) => k.startsWith(a.llave) || k === a.corta).forEach((k) => localStorage.removeItem(k));
// La cookie es una sola: se borra cuando ninguna de las dos sesiones la necesita.
const soltarCookie = () => { if (!Object.values(AREAS).some((a) => localStorage.getItem(a.corta))) borrar('sbpy_sesion'); };
export function borrarSesion() {
  try { quitar(AQUI); soltarCookie(); } catch { /* sin acceso al almacenamiento */ }
}
// Al ingresar. Sin «mantener», la sesión vale mientras exista la cookie, que el navegador borra al cerrarse.
export function mantenerSesion(si) {
  try {
    if (si) { localStorage.removeItem(AQUI.corta); soltarCookie(); return; }
    poner('sbpy_sesion', '1');
    localStorage.setItem(AQUI.corta, '1');
  } catch { /* sin acceso al almacenamiento */ }
}
try {
  // Antes las dos sesiones usaban la misma llave: la del equipo pasa a la suya, sin pedir que ingrese de nuevo.
  if (localStorage.getItem('sebuscapy-admin') === '1' && abierta(AREAS.empresa)) {
    if (!abierta(AREAS.equipo)) {
      localStorage.setItem(AREAS.equipo.llave, localStorage.getItem(AREAS.empresa.llave));
      if (localStorage.getItem(AREAS.empresa.corta)) localStorage.setItem(AREAS.equipo.corta, '1');
    }
    quitar(AREAS.empresa);
  }
  localStorage.removeItem('sebuscapy-admin');
  // Antes de usar una sesión guardada: si era solo para aquella vez y el navegador se cerró, se termina.
  if (!leer('sbpy_sesion')) Object.values(AREAS).filter((a) => localStorage.getItem(a.corta)).forEach(quitar);
} catch { /* sin acceso al almacenamiento */ }
