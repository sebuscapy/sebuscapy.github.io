// Mis vacancias: lo que la persona guarda, marca u oculta queda solo en este navegador (nada va a la base).
import { storage } from './lib.js';

const K = 'sebuscapy-mis', KO = 'sebuscapy-ocultas', MAX = 300;
export const ESTADOS = [['guardada', 'Guardada'], ['postulada', 'Me postulé'], ['entrevista', 'Entrevista'], ['oferta', 'Me ofrecieron el puesto'], ['no', 'No quedé']];
const leer = (k, vacio) => { try { const v = JSON.parse(storage(k) || 'null'); return v && typeof v === 'object' && Array.isArray(v) === Array.isArray(vacio) ? v : vacio; } catch { return vacio; } };
const escribir = (k, v) => { storage(k, JSON.stringify(v)); return storage(k) === JSON.stringify(v); };   // false: el navegador no deja guardar

export const mias = () => leer(K, {});
export const mia = (slug) => mias()[slug] || null;
export const ocultas = () => leer(KO, []).filter((x) => typeof x === 'string');

// j: { slug, title, empresa, lugar }. Se guarda un resumen para poder mostrarla cuando ya esté cerrada.
export function marcar(j, estado = 'guardada') {
  const m = mias();
  if (!m[j.slug] && Object.keys(m).length >= MAX) return false;
  const antes = m[j.slug] || {};
  m[j.slug] = { title: j.title || antes.title || '', empresa: j.empresa || antes.empresa || '', lugar: j.lugar || antes.lugar || '', estado, desde: antes.estado === estado ? antes.desde : Date.now() };
  return escribir(K, m);
}
export function quitar(slug) { const m = mias(); delete m[slug]; return escribir(K, m); }
export function ocultar(slug) { return escribir(KO, [...new Set([...ocultas(), slug])].slice(-MAX)); }
export function mostrar(slug) { return escribir(KO, slug ? ocultas().filter((x) => x !== slug) : []); }
export function borrarTodo() { return escribir(K, {}) && escribir(KO, []); }
