// Resumen para los canales de WhatsApp y Telegram. Sin dependencias del navegador: se prueba con node.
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
const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const wa = (s) => limpo(String(s || '').replace(/[*_~`]/g, ''));   // signos que WhatsApp usa para dar formato
const html = (s) => limpo(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lugar = (v) => (soloRemota(v) ? 'Remoto' : placeName(v.city));
const enlace = (v, base, origen) => `${base}/vacancia/${encodeURIComponent(v.slug)}/?utm_source=${origen}`;

export function textoWhatsapp(vagas, site) {
  const base = site.replace(/\/$/, '');
  return ['🔎 *Nuevas vacancias en Paraguay*', '',
    ...vagas.flatMap((v) => [`*${wa(v.title)}*`, [lugar(v), v.confidential ? '' : wa(v.company_name)].filter(Boolean).join(' · '), enlace(v, base, 'whatsapp'), '']),
    `Más vacancias: ${base}/vacancias.html?utm_source=whatsapp`, '', FRASE].join('\n');
}
// Pie de una foto en Telegram: hasta 1024 letras visibles, con el enlace en el propio cargo.
export function textoTelegram(vagas, site) {
  const base = site.replace(/\/$/, '');
  const arma = (l) => ['🔎 <b>Nuevas vacancias en Paraguay</b>', '',
    ...l.flatMap((v) => [`• <a href="${enlace(v, base, 'telegram')}">${html(v.title)}</a>`, `   ${[lugar(v), v.confidential ? '' : v.company_name].filter(Boolean).map(html).join(' · ')}`]),
    '', `<a href="${base}/vacancias.html?utm_source=telegram">Ver todas las vacancias</a>`, '', html(FRASE)].join('\n');
  const visible = (t) => t.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '_').length;
  let l = vagas, t = arma(l);
  while (visible(t) > 1000 && l.length > 1) { l = l.slice(0, -1); t = arma(l); }
  return { texto: t, vagas: l };
}
