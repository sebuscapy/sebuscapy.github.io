// Imagen de vista previa (1200x630) para cuando alguien comparte una vacancia por WhatsApp
import { soloRemota } from '../src/assets/js/job-view.js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOCS = { acepta_extranjeros: 'Acepta extranjeros', ayuda_tramites: 'Ayuda con trámites', cedula_py: 'Pide cédula paraguaya' };
const MOD = { presencial: 'Presencial', hibrido: 'Híbrido', remoto: 'Remoto' };

function wrap(text, max) {
  const words = text.split(/\s+/); const lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur);
  if (lines.length > 3) { lines.length = 3; lines[2] = lines[2].replace(/\s*\S*$/, '') + '…'; }
  return lines;
}

export function ogSvg({ title, chips = [], rosette, footer = 'Se Busca PY' }) {
  const size = title.length > 46 ? 56 : title.length > 28 ? 64 : 72;
  const lines = wrap(title, Math.floor(760 / (size * 0.52)));
  const chipX = []; let x = 64;
  const chipSvg = chips.map((c) => { const w = Math.round(c.length * 14.5 + 36); const s = `<rect x="${x}" y="0" width="${w}" height="48" rx="12" fill="#FFFFFF" fill-opacity=".12" stroke="#FFFFFF" stroke-opacity=".25"/><text x="${x + 18}" y="32" font-family="Instrument Sans" font-weight="600" font-size="25" fill="#FFFFFF">${esc(c)}</text>`; chipX.push(x); x += w + 12; return s; }).join('');
  const pillY = Math.max(136, 262 - (lines.length - 1) * size * 0.5 - size - 70); // debajo del logo
  const titleY = Math.max(262 - (lines.length - 1) * size * 0.5, pillY + 70 + size);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#10204A"/>
  <circle cx="1010" cy="300" r="360" fill="#F76707" fill-opacity=".10"/>
  <g transform="translate(730 20) scale(0.98)">${rosette.replaceAll('#D5DBEA', '#2A3B6E').replace(/stroke="#10204A" stroke-width="2.5"/g, 'stroke="#FFFFFF" stroke-width="2.5"')}</g>
  <rect x="0" y="0" width="760" height="630" fill="#10204A" fill-opacity=".55"/>
  <g transform="translate(64 56)"><rect width="56" height="56" rx="12" fill="#F76707"/><circle cx="24.5" cy="24.5" r="12.3" fill="#FFFFFF" stroke="#10204A" stroke-width="4.4"/><path d="M33.7 33.7 43.8 43.8" stroke="#10204A" stroke-width="6.1" stroke-linecap="round"/><rect x="18.4" y="21.9" width="12.3" height="8.8" rx="1.8" fill="#10204A"/>
    <text x="74" y="40" font-family="Bricolage Grotesque" font-weight="800" font-size="36" fill="#FFFFFF">Se Busca <tspan fill="#FFA94D">PY</tspan></text></g>
  <rect x="64" y="${pillY}" width="150" height="46" rx="23" fill="#F76707"/><text x="88" y="${pillY + 32}" font-family="Bricolage Grotesque" font-weight="800" font-size="24" fill="#10204A">Se busca</text>
  ${lines.map((l, i) => `<text x="64" y="${titleY + i * size * 1.02}" font-family="Bricolage Grotesque" font-weight="800" font-size="${size}" fill="#FFFFFF" letter-spacing="-1.5">${esc(l)}</text>`).join('')}
  <g transform="translate(0 ${titleY + (lines.length - 1) * size * 1.02 + 34})">${chipSvg}</g>
  <text x="64" y="560" font-family="Instrument Sans" font-weight="600" font-size="24" fill="#C5CDE2">Gratis para vos. Mirá cómo postularte</text>
  <text x="64" y="594" font-family="Instrument Sans" font-weight="600" font-size="24" fill="#FFFFFF">${esc(footer)}</text>
</svg>`;
}

export async function renderOgImages(jobs, OUT) {
  const { Resvg } = await import('@resvg/resvg-js');
  const rosette = await readFile(join(HERE, '../src/partials/rosette.svg.txt'), 'utf8');
  const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Instrument Sans' };
  const render = (svg) => new Resvg(svg, { font, fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  await mkdir(join(OUT, 'assets/img/og'), { recursive: true });
  await writeFile(join(OUT, 'assets/img/og-default.png'), render(ogSvg({ title: 'Trabajo en todo el Paraguay', chips: ['263 ciudades', 'Gratis', 'ES / PT'], rosette })));
  // Imagem dos posts de resumo do LinkedIn (várias vagas num post só).
  await writeFile(join(OUT, 'assets/img/og-resumo.png'), render(ogSvg({ title: 'Nuevas vacancias en Paraguay', chips: ['Todo el país', 'Gratis'], rosette })));
  const map = {};
  for (const j of jobs) {
    const chips = [soloRemota(j) ? '' : j.city === 'Ciudad no informada' ? 'Paraguay' : j.city, MOD[j.modality], DOCS[j.documents]].filter(Boolean).slice(0, 3);
    const file = `assets/img/og/${j.slug}.png`;
    await writeFile(join(OUT, file), render(ogSvg({ title: j.title, chips, rosette })));
    map[j.slug] = file;
  }
  return map;
}
