// Texto para el canal de WhatsApp. Sin dependencias del navegador: se prueba con node.
import { soloRemota, placeName } from './job-view.js';
import { FRASE } from './linkedin-post.js';

export const MAX_CANAL = 8;
// Una por empresa; primero las presenciales de ciudades distintas, después otras presenciales y al final las remotas.
export function elegir(vagas, max = MAX_CANAL) {
  const empresas = new Set(), ciudades = new Set(), una = [];
  for (const v of vagas) {
    const e = (v.confidential ? '' : v.company_name || '').toLowerCase().trim();
    if (e && empresas.has(e)) continue;
    if (e) empresas.add(e);
    una.push(v);
  }
  const grupo = (v) => { if (soloRemota(v)) return 2; if (ciudades.has(v.city)) return 1; ciudades.add(v.city); return 0; };
  return una.map((v, i) => [grupo(v), i, v]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map((x) => x[2]);
}
const limpo = (s) => String(s || '').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();   // signos que WhatsApp usa para dar formato
export function textoCanal(vagas, site) {
  const base = site.replace(/\/$/, '');
  return ['🔎 *Nuevas vacancias en Paraguay*', '',
    ...vagas.flatMap((v) => [`*${limpo(v.title)}*`, [soloRemota(v) ? 'Remoto' : placeName(v.city), v.confidential ? '' : limpo(v.company_name)].filter(Boolean).join(' · '), `${base}/vacancia/${encodeURIComponent(v.slug)}/?utm_source=whatsapp`, '']),
    `Más vacancias: ${base}/vacancias.html?utm_source=whatsapp`, '', FRASE].join('\n');
}
