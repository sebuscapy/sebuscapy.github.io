// Imagen (1200x1200) del post de LinkedIn sobre las empresas que reciben currículums. Los números salen de la lista.
// Uso: node scripts/linkedin-curriculum-img.mjs src/assets/img/linkedin/curriculum-2027-01-01.png
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { RUBROS } from '../src/assets/js/curriculum-view.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const destino = process.argv[2] || 'curriculum.png';
const lista = JSON.parse(await readFile(join(HERE, '../data/empresas-curriculum.json'), 'utf8'));
const rosette = (await readFile(join(HERE, '../src/partials/rosette.svg.txt'), 'utf8')).replaceAll('#D5DBEA', '#2A3B6E').replace(/stroke="#10204A" stroke-width="2.5"/g, 'stroke="#FFFFFF" stroke-width="2.5"');
const filas = Object.entries(RUBROS).map(([k, [nombre, color]]) => [nombre, color, lista.filter((e) => e.rubro === k).length]).filter(([, , n]) => n);
const D = 'font-family="Bricolage Grotesque" font-weight="800"';
const fila = ([nombre, color, n], i) => `<g transform="translate(64 ${500 + i * 82})"><rect width="1072" height="70" rx="18" fill="#FFFFFF"/><rect x="12" y="11" width="64" height="48" rx="12" fill="${color}"/><text x="44" y="45" text-anchor="middle" ${D} font-size="28" fill="#FFFFFF">${n}</text><text x="100" y="46" ${D} font-size="31" fill="#10204A">${nombre}</text></g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <rect width="1200" height="1200" fill="#10204A"/>
  <g transform="translate(850 -120)">${rosette}</g>
  <g transform="translate(64 64)"><rect width="56" height="56" rx="12" fill="#F76707"/><circle cx="24.5" cy="24.5" r="12.3" fill="#FFFFFF" stroke="#10204A" stroke-width="4.4"/><path d="M33.7 33.7 43.8 43.8" stroke="#10204A" stroke-width="6.1" stroke-linecap="round"/><rect x="18.4" y="21.9" width="12.3" height="8.8" rx="1.8" fill="#10204A"/><text x="74" y="40" ${D} font-size="36" fill="#FFFFFF">Se Busca <tspan fill="#FFA94D">PY</tspan></text></g>
  <text x="64" y="256" ${D} font-size="82" fill="#FFFFFF" letter-spacing="-2"><tspan fill="#FFA94D">${lista.length} empresas</tspan></text>
  <text x="64" y="342" ${D} font-size="82" fill="#FFFFFF" letter-spacing="-2">reciben tu currículum</text>
  <text x="64" y="420" font-family="Instrument Sans" font-weight="600" font-size="31" fill="#C5CDE2">Enlace directo al formulario o correo oficial de cada una</text>
  ${filas.map(fila).join('\n  ')}
  <text x="64" y="1140" font-family="Instrument Sans" font-weight="600" font-size="30" fill="#FFFFFF">Gratis en <tspan fill="#FFA94D">sebuscapy.github.io/enviar-curriculum.html</tspan></text>
</svg>`;
const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Instrument Sans' };
await writeFile(destino, new Resvg(svg, { font, fitTo: { mode: 'width', value: 1200 } }).render().asPng());
console.log(`Imagen: ${destino}`);
