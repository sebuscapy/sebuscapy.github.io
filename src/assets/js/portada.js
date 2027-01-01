// Reglas de la portada que cambia sola. Sin dependencias del navegador.
import { soloRemota } from './job-view.js';

// Elige «n» vacancias mezclando áreas y ciudades. Llegan una por empresa y de la más nueva a la más vieja.
// «turno» cambia cada hora: si hay muchas recientes, todas pasan por la vitrina.
export function mezclar(lista, n = 6, turno = 0, ahora = Date.now()) {
  const nuevas = lista.filter((j) => ahora - new Date(j.published_at) < 48 * 36e5);
  const base = nuevas.length > n ? nuevas : lista.slice(0, Math.max(n * 2, nuevas.length));
  const giro = base.length ? (turno * n) % base.length : 0;
  const cola = nuevas.length > n ? [...base.slice(giro), ...base.slice(0, giro)] : base;
  const lugar = (j) => (soloRemota(j) ? 'remoto' : j.city);
  const elegidas = [];
  for (const [porArea, porLugar] of [[1, 2], [2, 2], [2, 3], [n, n]]) {   // se afloja de a poco hasta completar
    for (const j of cola) {
      if (elegidas.length === n) break;
      if (elegidas.includes(j)) continue;
      if (elegidas.filter((x) => x.area === j.area).length < porArea && elegidas.filter((x) => lugar(x) === lugar(j)).length < porLugar) elegidas.push(j);
    }
  }
  return elegidas.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
}

// Marca de la última visita: una recarga en las horas siguientes no cuenta como visita nueva.
export function visitaAnterior(guardada, ahora = Date.now()) {
  let v = {};
  try { v = JSON.parse(guardada || '{}') || {}; } catch { /* marca rota: se empieza de nuevo */ }
  const antes = v.ultima && ahora - v.ultima > 4 * 36e5 ? v.ultima : v.antes || null;
  return { antes, marca: JSON.stringify({ ultima: ahora, antes }) };
}
// Publicadas desde esa visita, con las cantidades por hora que trae la base. Más de 45 días atrás no se informa.
export function nuevasDesde(horas, antes, ahora = Date.now()) {
  if (!antes || ahora - antes > 45 * 864e5) return 0;
  return Object.entries(horas || {}).reduce((t, [h, n]) => t + (+h > Math.floor(antes / 36e5) ? n : 0), 0);
}
