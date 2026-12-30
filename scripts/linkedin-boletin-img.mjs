// Imagen (1200x1200) del post de LinkedIn que invita a suscribirse al boletín por correo.
// Uso: node scripts/linkedin-boletin-img.mjs src/assets/img/linkedin/boletin-2026-12-30.png
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const HERE = dirname(fileURLToPath(import.meta.url));
const destino = process.argv[2] || 'boletin.png';
const rosette = await readFile(join(HERE, '../src/partials/rosette.svg.txt'), 'utf8');

const vagas = [
  ['Analista de compras', 'Asunción · Presencial', '#0C8599', 'Compras y logística'],
  ['Vendedor/a de campo', 'Ciudad del Este · Híbrido', '#C2255C', 'Ventas'],
  ['Recepcionista bilingüe', 'Encarnación · Pide portugués', '#7048E8', 'Atención al cliente'],
];
const linha = ([cargo, meta, cor, area], i) => {
  const y = 262 + i * 98;
  const w = Math.round(area.length * 10.4 + 28);
  return `<line x1="40" y1="${y - 20}" x2="600" y2="${y - 20}" stroke="#E4E8F1" stroke-width="2"/>
  <text x="40" y="${y + 16}" font-family="Bricolage Grotesque" font-weight="800" font-size="30" fill="#10204A">${cargo}</text>
  <text x="40" y="${y + 50}" font-family="Instrument Sans" font-weight="600" font-size="21" fill="#5B6478">${meta}</text>
  <rect x="${600 - w}" y="${y - 6}" width="${w}" height="32" rx="16" fill="${cor}" fill-opacity=".12"/>
  <text x="${600 - w + 14}" y="${y + 16}" font-family="Instrument Sans" font-weight="600" font-size="18" fill="${cor}">${area}</text>`;
};

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <rect width="1200" height="1200" fill="#10204A"/>
  <circle cx="1060" cy="140" r="330" fill="#F76707" fill-opacity=".08"/>
  <g transform="translate(850 -120) scale(1.0)">${rosette.replaceAll('#D5DBEA', '#2A3B6E').replace(/stroke="#10204A" stroke-width="2.5"/g, 'stroke="#FFFFFF" stroke-width="2.5"')}</g>
  <g transform="translate(64 64)"><rect width="56" height="56" rx="12" fill="#F76707"/><circle cx="24.5" cy="24.5" r="12.3" fill="#FFFFFF" stroke="#10204A" stroke-width="4.4"/><path d="M33.7 33.7 43.8 43.8" stroke="#10204A" stroke-width="6.1" stroke-linecap="round"/><rect x="18.4" y="21.9" width="12.3" height="8.8" rx="1.8" fill="#10204A"/>
    <text x="74" y="40" font-family="Bricolage Grotesque" font-weight="800" font-size="36" fill="#FFFFFF">Se Busca <tspan fill="#FFA94D">PY</tspan></text></g>
  <rect x="64" y="176" width="226" height="50" rx="25" fill="#F76707"/>
  <text x="88" y="210" font-family="Bricolage Grotesque" font-weight="800" font-size="25" fill="#10204A">Nuevo · Gratis</text>
  <text x="64" y="318" font-family="Bricolage Grotesque" font-weight="800" font-size="76" fill="#FFFFFF" letter-spacing="-2">Las vacancias</text>
  <text x="64" y="398" font-family="Bricolage Grotesque" font-weight="800" font-size="76" fill="#FFFFFF" letter-spacing="-2">nuevas, en <tspan fill="#FFA94D">tu correo</tspan></text>

  <g transform="translate(64 470)">
    <rect width="640" height="620" rx="28" fill="#FFFFFF"/>
    <path d="M0 28 a28 28 0 0 1 28 -28 h584 a28 28 0 0 1 28 28 v62 h-640z" fill="#1B2F63"/>
    <circle cx="40" cy="45" r="16" fill="#F76707"/>
    <text x="68" y="53" font-family="Instrument Sans" font-weight="600" font-size="22" fill="#FFFFFF">Boletín de Se Busca PY · 06:00</text>
    <text x="40" y="152" font-family="Bricolage Grotesque" font-weight="800" font-size="40" fill="#10204A">12 vacancias nuevas</text>
    <text x="40" y="196" font-family="Bricolage Grotesque" font-weight="800" font-size="40" fill="#10204A">para vos</text>
    ${vagas.map(linha).join('')}
    <rect x="40" y="538" width="250" height="56" rx="14" fill="#F76707"/>
    <text x="66" y="575" font-family="Bricolage Grotesque" font-weight="800" font-size="24" fill="#10204A">Ver las vacancias</text>
  </g>

  <g transform="translate(752 560)" font-family="Instrument Sans" font-weight="600">
    <rect width="384" height="122" rx="22" fill="#FFFFFF" fill-opacity=".08" stroke="#FFFFFF" stroke-opacity=".18"/>
    <circle cx="58" cy="61" r="26" fill="#FFA94D"/>
    <text x="104" y="54" font-size="22" fill="#C5CDE2">Todas las mañanas</text>
    <text x="104" y="92" font-family="Bricolage Grotesque" font-weight="800" font-size="36" fill="#FFFFFF">06:00</text>
    <g transform="translate(0 146)">
      <rect width="384" height="122" rx="22" fill="#FFFFFF" fill-opacity=".08" stroke="#FFFFFF" stroke-opacity=".18"/>
      <path d="M66 36 a27 27 0 1 0 14 48 a22 22 0 0 1 -14 -48z" fill="#91A7FF"/>
      <text x="104" y="54" font-size="22" fill="#C5CDE2">Todas las tardes</text>
      <text x="104" y="92" font-family="Bricolage Grotesque" font-weight="800" font-size="36" fill="#FFFFFF">18:00</text>
    </g>
    <g transform="translate(0 292)">
      <rect width="384" height="146" rx="22" fill="#0C8599" fill-opacity=".22" stroke="#3BC9DB" stroke-opacity=".45"/>
      <text x="28" y="48" font-size="23" fill="#FFFFFF">Elegí ciudades y áreas.</text>
      <text x="28" y="84" font-size="23" fill="#FFFFFF">Solo vacancias nuevas.</text>
      <text x="28" y="120" font-size="23" fill="#FFFFFF">Salís con un clic.</text>
    </g>
  </g>

  <text x="64" y="1150" font-family="Instrument Sans" font-weight="600" font-size="30" fill="#FFFFFF">Suscribite gratis en <tspan fill="#FFA94D">sebuscapy.github.io/boletin.html</tspan></text>
</svg>`;

const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Instrument Sans' };
await writeFile(destino, new Resvg(svg, { font, fitTo: { mode: 'width', value: 1200 } }).render().asPng());
console.log(`Imagen: ${destino}`);
