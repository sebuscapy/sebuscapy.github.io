// Imagen (1200x1200) de un post de LinkedIn con 5 vacancias elegidas (data/linkedin-lote.json).
// Uso: node scripts/linkedin-lote-img.mjs lote-2027-01-01-nuevas
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const HERE = dirname(fileURLToPath(import.meta.url));
const post = JSON.parse(await readFile(join(HERE, '../data/linkedin-lote.json'), 'utf8')).posts.find((p) => p.chave === process.argv[2]);
if (!post) { console.error('No existe ese post en data/linkedin-lote.json'); process.exit(1); }
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rosette = (await readFile(join(HERE, '../src/partials/rosette.svg.txt'), 'utf8')).replaceAll('#D5DBEA', '#2A3B6E').replace(/stroke="#10204A" stroke-width="2.5"/g, 'stroke="#FFFFFF" stroke-width="2.5"');
const D = 'font-family="Bricolage Grotesque" font-weight="800"', S = 'font-family="Instrument Sans" font-weight="600"';
const fila = (v, i) => `<g transform="translate(64 ${470 + i * 128})"><rect width="1072" height="112" rx="20" fill="#22315A" stroke="#33436F"/><rect x="20" y="24" width="64" height="64" rx="14" fill="#F76707"/><text x="52" y="68" text-anchor="middle" ${D} font-size="34" fill="#10204A">${i + 1}</text><text x="108" y="50" ${S} font-size="35" fill="#FFFFFF">${esc(v.cargo)}</text><text x="108" y="88" ${S} font-size="26" fill="#C5CDE2">${esc(v.empresa)} · ${esc(v.cidade)}</text></g>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <rect width="1200" height="1200" fill="#10204A"/>
  <g transform="translate(850 -120)">${rosette}</g>
  <g transform="translate(64 64)"><rect width="56" height="56" rx="12" fill="#F76707"/><circle cx="24.5" cy="24.5" r="12.3" fill="#FFFFFF" stroke="#10204A" stroke-width="4.4"/><path d="M33.7 33.7 43.8 43.8" stroke="#10204A" stroke-width="6.1" stroke-linecap="round"/><rect x="18.4" y="21.9" width="12.3" height="8.8" rx="1.8" fill="#10204A"/><text x="74" y="40" ${D} font-size="36" fill="#FFFFFF">Se Busca <tspan fill="#FFA94D">PY</tspan></text></g>
  <rect x="64" y="176" width="190" height="50" rx="25" fill="#F76707"/><text x="159" y="210" text-anchor="middle" ${S} font-size="27" fill="#10204A">${esc(post.selo)}</text>
  ${post.titulo.map((t, i) => `<text x="64" y="${310 + i * 76}" ${D} font-size="72" fill="#FFFFFF" letter-spacing="-2">${esc(t)}</text>`).join('')}
  ${post.cartao.map(fila).join('\n  ')}
  <text x="64" y="1152" ${S} font-size="29" fill="#FFFFFF">Postulate gratis en <tspan fill="#FFA94D">sebuscapy.github.io</tspan></text>
  <text x="1136" y="1152" text-anchor="end" ${S} font-size="25" fill="#C5CDE2">Nunca pagues para conseguir empleo</text>
</svg>`;
const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Instrument Sans' };
await writeFile(join(HERE, '../src/assets/img/linkedin', post.imagem), new Resvg(svg, { font, fitTo: { mode: 'width', value: 1200 } }).render().asPng());
console.log(`Imagen: ${post.imagem}`);
