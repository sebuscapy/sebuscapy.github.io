// Imagen (1200x1200) del post de LinkedIn que presenta los canales oficiales de WhatsApp y Telegram.
// Uso: node scripts/linkedin-canales-img.mjs src/assets/img/linkedin/canales-2027-01-02.png
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { ICONO } from '../src/assets/js/canales.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const rosette = (await readFile(join(HERE, '../src/partials/rosette.svg.txt'), 'utf8')).replaceAll('#D5DBEA', '#2A3B6E').replace(/stroke="#10204A" stroke-width="2.5"/g, 'stroke="#FFFFFF" stroke-width="2.5"');
const D = 'font-family="Bricolage Grotesque" font-weight="800"', S = 'font-family="Instrument Sans" font-weight="600"';
const ruta = (k) => ICONO(k).match(/ d="([^"]+)"/)[1];
const fila = (k, color, nombre, texto, y) => `<g transform="translate(64 ${y})"><rect width="1072" height="180" rx="28" fill="#FFFFFF"/><rect x="28" y="28" width="124" height="124" rx="28" fill="${color}"/><g transform="translate(54 54) scale(3)"><path d="${ruta(k)}" fill="#FFFFFF"/></g><text x="184" y="84" ${D} font-size="50" fill="#10204A">${nombre}</text><text x="184" y="132" ${S} font-size="31" fill="#3D4760">${texto}</text></g>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <rect width="1200" height="1200" fill="#10204A"/>
  <g transform="translate(850 -120)">${rosette}</g>
  <g transform="translate(64 64)"><rect width="56" height="56" rx="12" fill="#F76707"/><circle cx="24.5" cy="24.5" r="12.3" fill="#FFFFFF" stroke="#10204A" stroke-width="4.4"/><path d="M33.7 33.7 43.8 43.8" stroke="#10204A" stroke-width="6.1" stroke-linecap="round"/><rect x="18.4" y="21.9" width="12.3" height="8.8" rx="1.8" fill="#10204A"/><text x="74" y="40" ${D} font-size="36" fill="#FFFFFF">Se Busca <tspan fill="#FFA94D">PY</tspan></text></g>
  <text x="64" y="290" ${D} font-size="78" fill="#FFFFFF" letter-spacing="-2">Vacancias en tu</text>
  <text x="64" y="380" ${D} font-size="78" fill="#FFA94D" letter-spacing="-2">WhatsApp y Telegram</text>
  <text x="64" y="462" ${S} font-size="34" fill="#C5CDE2">Todos los días, de todo el Paraguay. Gratis y para todos.</text>
  ${fila('wa', '#0B7A4B', 'Canal de WhatsApp', 'Los demás seguidores no ven tu número', 550)}
  ${fila('tg', '#1B6FA8', 'Canal de Telegram', 't.me/sebuscapy', 760)}
  <text x="64" y="1040" ${S} font-size="32" fill="#FFFFFF">Los enlaces están en el texto de este post</text>
  <text x="64" y="1140" ${S} font-size="30" fill="#FFFFFF">Gratis en <tspan fill="#FFA94D">sebuscapy.github.io</tspan></text>
</svg>`;
const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Instrument Sans' };
await writeFile(process.argv[2], new Resvg(svg, { font, fitTo: { mode: 'width', value: 1200 } }).render().asPng());
