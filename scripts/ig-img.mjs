// Imágenes para Instagram (1080x1350, JPEG: es el único formato que acepta). Una por vacancia reciente y la portada del carrusel.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { soloRemota, placeName, MODALITY } from '../src/assets/js/job-view.js';
import { salaryLabel } from '../src/assets/js/salary.js';
import { elegir } from '../src/assets/js/canal-post.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Las letras de estas fuentes no traen emojis: se quitan para que no salgan cuadrados.
const limpio = (s) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ').trim();
function renglones(texto, max, filas) {
  const r = []; let cur = '';
  for (const w of limpio(texto).split(' ')) { if (cur && (cur + ' ' + w).length > max) { r.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) r.push(cur);
  if (r.length > filas) { r.length = filas; r[filas - 1] = r[filas - 1].slice(0, max - 1).replace(/\s+\S*$/, '') + '…'; }
  return r.map((l) => (l.length > max + 2 ? l.slice(0, max) + '…' : l));
}
const D = 'font-family="Bricolage Grotesque" font-weight="800"', S = 'font-family="Instrument Sans" font-weight="600"';
const LOGO = `<g transform="translate(72 72) scale(1.25)"><rect width="56" height="56" rx="12" fill="#F76707"/><circle cx="24.5" cy="24.5" r="12.3" fill="#FFFFFF" stroke="#10204A" stroke-width="4.4"/><path d="M33.7 33.7 43.8 43.8" stroke="#10204A" stroke-width="6.1" stroke-linecap="round"/><rect x="18.4" y="21.9" width="12.3" height="8.8" rx="1.8" fill="#10204A"/><text x="74" y="40" ${D} font-size="36" fill="#FFFFFF">Se Busca <tspan fill="#FFA94D">PY</tspan></text></g>`;
const marco = (rosette, dentro) => `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#10204A"/><g transform="translate(700 -210)">${rosette.replaceAll('#D5DBEA', '#2A3B6E').replace(/stroke="#10204A" stroke-width="2.5"/g, 'stroke="#FFFFFF" stroke-width="2.5"')}</g>${LOGO}${dentro}</svg>`;

export function slideVacancia(j, rosette) {
  const titulo = renglones(j.title, 21, 4), tam = 84, y0 = 460;
  const filas = [
    ['Empresa', j.confidential ? 'Confidencial' : j.company_name],
    ['Lugar', soloRemota(j) ? 'Remoto' : [placeName(j.city), MODALITY[j.modality]].filter(Boolean).join(', ')],
    ['Salario', j.salary ? salaryLabel(j.salary, (x) => x) : ''],
  ].filter((f) => f[1]);
  const base = y0 + (titulo.length - 1) * tam * 1.04 + 70;
  return marco(rosette, `
  <rect x="72" y="300" width="210" height="62" rx="31" fill="#F76707"/><text x="177" y="342" text-anchor="middle" ${D} font-size="33" fill="#10204A">Se busca</text>
  ${titulo.map((l, i) => `<text x="72" y="${y0 + i * tam * 1.04}" ${D} font-size="${tam}" fill="#FFFFFF" letter-spacing="-2">${esc(l)}</text>`).join('')}
  ${filas.map(([k, v], i) => `<g transform="translate(72 ${base + i * 122})"><rect width="936" height="104" rx="22" fill="#22315A"/><text x="32" y="40" ${S} font-size="25" fill="#FFA94D">${k}</text><text x="32" y="80" ${S} font-size="35" fill="#FFFFFF">${esc(renglones(v, 46, 1)[0])}</text></g>`).join('')}
  <text x="72" y="1224" ${S} font-size="34" fill="#FFFFFF">Postulate gratis: enlace en el perfil</text>
  <text x="72" y="1276" ${S} font-size="29" fill="#C5CDE2">Nunca pagues por conseguir un empleo</text>`);
}
export const portada = (rosette) => marco(rosette, `
  <text x="72" y="700" ${D} font-size="124" fill="#FFFFFF" letter-spacing="-4">Nuevas</text>
  <text x="72" y="822" ${D} font-size="124" fill="#FFA94D" letter-spacing="-4">vacancias</text>
  <text x="72" y="944" ${D} font-size="124" fill="#FFFFFF" letter-spacing="-4">en Paraguay</text>
  <g transform="translate(72 1020)"><rect width="330" height="92" rx="46" fill="#F76707"/><text x="44" y="60" ${D} font-size="40" fill="#10204A">Deslizá</text><path d="M216 46h66 M260 24l24 22-24 22" stroke="#10204A" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
  <text x="72" y="1224" ${S} font-size="34" fill="#FFFFFF">Postularte es gratis</text>
  <text x="72" y="1276" ${S} font-size="29" fill="#C5CDE2">Enlace en el perfil: sebuscapy.github.io</text>`);

export async function imagenesInstagram(jobs, OUT, max = 100) {
  const { Resvg } = await import('@resvg/resvg-js');
  const rosette = await readFile(join(HERE, '../src/partials/rosette.svg.txt'), 'utf8');
  const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false };
  const jpg = (svg) => { const r = new Resvg(svg, { font, fitTo: { mode: 'width', value: 1080 } }).render(); return jpeg.encode({ data: r.pixels, width: r.width, height: r.height }, 88).data; };
  const pasta = join(OUT, 'assets/img/ig');
  await mkdir(pasta, { recursive: true });
  await writeFile(join(pasta, 'portada.jpg'), jpg(portada(rosette)));
  const nuevas = jobs.filter((j) => Date.now() - new Date(j.published_at) < 72 * 3600e3).sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  const lista = elegir(nuevas, max);
  for (const j of lista) await writeFile(join(pasta, `${j.slug}.jpg`), jpg(slideVacancia(j, rosette)));
  return lista.length;
}
