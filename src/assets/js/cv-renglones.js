// De los pedacitos de texto de una página de PDF (con su posición) a renglones en el orden en que se leen, también con dos columnas.
import { titulo, fechas } from './cv-entender.js';

// its: [{ s, x, y, w, h }] con «y» de arriba hacia abajo. Devuelve [{ t, tam }].
function juntar(its) {
  const filas = [];
  for (const i of [...its].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const f = filas.at(-1);
    if (f && Math.abs(i.y - f.y) < Math.max(Math.min(i.h, f.h) * 0.45, 1.5)) { f.its.push(i); f.h = Math.max(f.h, i.h); } else filas.push({ y: i.y, h: i.h, its: [i] });
  }
  return filas.map((f) => {
    let t = '', fin = null; f.its.sort((a, b) => a.x - b.x);
    for (const i of f.its) {
      const hueco = fin == null ? 0 : i.x - fin;
      if (fin != null) t += hueco > i.h * 1.6 ? '\t' : hueco > i.h * 0.55 && /\S$/.test(t) ? '  ' : hueco > i.h * 0.14 && /\S$/.test(t) && /^\S/.test(i.s) ? ' ' : '';
      t += i.s; fin = Math.max(fin ?? -Infinity, i.x + i.w);
    }
    return { t, y: f.y, tam: f.h, x: f.its[0].x, its: f.its };
  }).filter((l) => l.t.trim());
}
const letras = (l) => l.reduce((n, i) => n + i.s.trim().length, 0);

// Busca una franja vertical vacía que separe dos columnas de texto. No corta cuando un lado son solo fechas o títulos.
function corte(its) {
  const x0 = Math.min(...its.map((i) => i.x)), x1 = Math.max(...its.map((i) => i.x + i.w)), ancho = x1 - x0;
  if (its.length < 14 || ancho < 200) return null;
  let mejor = null;
  for (let x = x0 + ancho * 0.2; x < x0 + ancho * 0.8; x += 3) {
    const cruzan = its.filter((i) => i.x < x - 1 && i.x + i.w > x + 1);
    if (cruzan.length > its.length * 0.12) continue;
    const izq = its.filter((i) => i.x + i.w <= x + 1), der = its.filter((i) => i.x >= x - 1);
    const a = letras(izq), b = letras(der); if (Math.min(a, b) < (a + b) * 0.12) continue;
    // Muchos renglones de la derecha tienen que empezar en el mismo lugar: así se ve una columna.
    const li = juntar(izq), ld = juntar(der); if (li.length < 5 || ld.length < 5) continue;
    const inicio = (ls) => { const c = {}; ls.forEach((l) => { const k = Math.round(l.x / 6); c[k] = (c[k] || 0) + 1; }); return Math.max(...Object.keys(c).map((k) => c[k] + (c[+k + 1] || 0))); };
    if (inicio(ld) < ld.length * 0.4) continue;
    const pobre = (ls) => ls.filter((l) => titulo(l.t) || (fechas(l.t, true) && l.t.length < 32)).length > ls.length * 0.6;
    if (pobre(li) || pobre(ld)) continue;
    const libre = Math.min(...der.map((i) => i.x)) - Math.max(...izq.map((i) => i.x + i.w));
    const p = -cruzan.length * 8 + Math.min(libre, 40); if (!mejor || p > mejor.p) mejor = { p, x, cruzan };
  }
  return mejor;
}

export function renglones(its) {
  const c = corte(its); if (!c) return juntar(its);
  // Lo que cruza la franja (un encabezado, por ejemplo) parte la hoja en tramos; cada tramo se lee por columnas.
  const cruza = juntar(c.cruzan), out = []; let desde = -Infinity;
  const tramo = (a, b) => { const z = its.filter((i) => !c.cruzan.includes(i) && i.y >= a && i.y < b); out.push(...juntar(z.filter((i) => i.x + i.w <= c.x + 1)), ...juntar(z.filter((i) => i.x >= c.x - 1))); };
  for (const l of cruza) { tramo(desde, l.y - l.tam * 0.4); out.push(l); desde = l.y - l.tam * 0.4; }
  tramo(desde, Infinity);
  return out;
}
// Los renglones seguidos con la letra más grande de la primera página: casi siempre el nombre.
export function masGrandes(ls) {
  const l = ls.filter((x) => /\p{L}{2}/u.test(x.t) && !titulo(x.t)), max = Math.max(0, ...l.map((x) => x.tam)), media = [...l].sort((a, b) => a.tam - b.tam)[l.length >> 1]?.tam || 0;
  if (max < media * 1.2) return [];
  const a = l.findIndex((x) => x.tam > max * 0.93), out = [];
  for (let i = a; i >= 0 && i < l.length && l[i].tam > max * 0.93 && out.length < 3; i += 1) out.push(l[i].t.trim());
  return out;
}
