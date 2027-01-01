// Cómo se busca una palabra en las vacancias. La misma regla en el sitio, el chat, el boletín y los avisos del celular.
// Primero la frase tal cual; si ninguna vacancia la tiene, todas las palabras, en cualquier orden y campo («vendedora luque»).
import { norm } from './lib.js';

const VACIAS = new Set('de del la el las los un una en para por con sin al y e o a da do das dos no na em para com ou que'.split(' '));
// «vendedora» y «vendedores» encuentran «Vendedor/a»; «cajera» y «cajeros», «Cajero/a».
export const raiz = (w) => w.replace(/^(.{3,}(?:d|t|s)or)(?:a|as|es)$/i, '$1').replace(/^(.{2,}er)(?:o|a|os|as|es)$/i, '$1').replace(/^(.{5,}[^s])s$/i, '$1');
export function palabras(q) {
  const todas = String(q || '').replace(/[%*,()_\\"]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const utiles = todas.filter((w) => w.length > 1 && !VACIAS.has(norm(w)));
  return [...new Set((utiles.length ? utiles : todas).map(raiz))].slice(0, 6);
}
// Las remotas de otros sitios no cuentan como de una ciudad.
const textos = (j) => [j.title, j.area, j.description, j.company_name, j.modality === 'remoto' ? '' : j.city].map(norm);
export function conPalabra(vacancias, q) {
  if (!String(q || '').trim()) return vacancias;
  const frase = norm(q).trim().replace(/\s+/g, ' '), exactas = / /.test(frase) ? vacancias.filter((j) => textos(j).some((x) => x.includes(frase))) : [];
  if (exactas.length) return exactas;
  const ws = palabras(q).map(norm);
  return ws.length ? vacancias.filter((j) => { const t = textos(j); return ws.every((w) => t.some((x) => x.includes(w))); }) : [];
}
