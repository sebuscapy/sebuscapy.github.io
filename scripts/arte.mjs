// Arte de las publicaciones: el robô combina tonos, motivos, dibujos y composiciones, así las imágenes no salen todas iguales.
// Todo sale de la vacancia (su dirección decide la combinación): la misma vacancia da siempre la misma imagen. Sin servicios de afuera ni costo.
// Para enseñarle más: agregar un tono en TONOS, un motivo en MOTIVOS o un dibujo en DIBUJOS (caja de 400x400) y nombrarlo en PALABRAS o POR_AREA.
import { readFileSync } from 'node:fs';
import { fraseDelDia, numeroDia } from './frases.mjs';
import { soloRemota, placeName, MODALITY } from '../src/assets/js/job-view.js';
import { salaryLabel } from '../src/assets/js/salary.js';

const NOCHE = '#10204A';
// fondo/texto/suave: el papel y las letras. acento/sobre: etiquetas y lo que va escrito encima. panel: detrás del dibujo. a/b: colores del dibujo. oscuro: trazos y logo sobre el panel.
export const TONOS = {
  noche: { fondo: NOCHE, texto: '#FFFFFF', suave: '#C5CDE2', acento: '#F76707', sobre: NOCHE, panel: '#FFC078', a: '#F76707', b: '#3B6FD8', oscuro: NOCHE },
  naranja: { fondo: '#F76707', texto: NOCHE, suave: '#14234B', acento: NOCHE, sobre: '#FFFFFF', panel: '#FFE0B8', a: '#F76707', b: '#12808F', oscuro: NOCHE },
  crema: { fondo: '#FFF4E0', texto: '#10204A', suave: '#4A4536', acento: '#C2410C', sobre: '#FFFFFF', panel: '#F9B572', a: '#C2410C', b: '#2B7A3D', oscuro: '#10204A' },
  lapacho: { fondo: '#FBD5E5', texto: '#5C0F34', suave: '#74304F', acento: '#A61E4D', sobre: '#FFFFFF', panel: '#F58DB5', a: '#A61E4D', b: '#F2A900', oscuro: '#4A0A29' },
  selva: { fondo: '#0B4F3C', texto: '#FFFFFF', suave: '#C4E3D6', acento: '#FFD43B', sobre: '#0B3B2E', panel: '#7CD6A6', a: '#F2B705', b: '#E8590C', oscuro: '#07382A' },
  rio: { fondo: '#D2F0F4', texto: '#0B3C49', suave: '#2A5560', acento: '#0C6B7A', sobre: '#FFFFFF', panel: '#6CCBD8', a: '#F76707', b: '#0C6B7A', oscuro: '#0B3C49' },
  uva: { fondo: '#3B1F6B', texto: '#FFFFFF', suave: '#D5C9EE', acento: '#FFC94D', sobre: '#2A1450', panel: '#BBA2F5', a: '#FFC94D', b: '#E64980', oscuro: '#2A1450' },
  mango: { fondo: '#FFCB3D', texto: '#3A2400', suave: '#573A08', acento: '#A32A18', sobre: '#FFFFFF', panel: '#FF9F45', a: '#C4321C', b: '#1F6F8B', oscuro: '#3A2400' },
  yerba: { fondo: '#E4F3D3', texto: '#1F3D12', suave: '#3E5932', acento: '#3B6E1E', sobre: '#FFFFFF', panel: '#A5D16F', a: '#3B6E1E', b: '#E8590C', oscuro: '#1F3D12' },
  ladrillo: { fondo: '#7A1F14', texto: '#FFFFFF', suave: '#F3CFC6', acento: '#FFB84D', sobre: '#4F1109', panel: '#F4A58A', a: '#C2361F', b: '#FFCF70', oscuro: '#4F1109' },
  cobalto: { fondo: '#1B52C4', texto: '#FFFFFF', suave: '#DCE7FF', acento: '#FFE066', sobre: '#0D2F78', panel: '#9CC2FF', a: '#F76707', b: '#1B52C4', oscuro: '#0D2F78' },
  grafito: { fondo: '#22262F', texto: '#FFFFFF', suave: '#C9CED8', acento: '#7CE0C3', sobre: '#14332A', panel: '#BFE9DC', a: '#12906F', b: '#FF8A5B', oscuro: '#22262F' },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Las letras de estas fuentes no traen emojis: se quitan para que no salgan cuadrados.
const limpio = (s) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ').trim();
const numero = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
const azar = (semilla) => { let s = numero(semilla) || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const mezcla = (x, y, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(x.slice(i, i + 2), 16) * (1 - k) + parseInt(y.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

// Ancho real de cada letra, leído de la propia fuente: así ningún cargo se sale de la imagen.
function medidor(archivo) {
  const b = readFileSync(new URL(`./fonts/${archivo}`, import.meta.url)), t = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) t[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(t.head + 18), nh = b.readUInt16BE(t.hhea + 34), glifo = new Map();
  for (let i = 0; i < b.readUInt16BE(t.cmap + 2); i++) {
    const s = t.cmap + b.readUInt32BE(t.cmap + 8 + i * 8);
    if (b.readUInt16BE(s) !== 4) continue;
    const n = b.readUInt16BE(s + 6) / 2;
    for (let k = 0; k < n; k++) {
      const fin = b.readUInt16BE(s + 14 + k * 2), ini = b.readUInt16BE(s + 16 + n * 2 + k * 2), d = b.readUInt16BE(s + 16 + n * 4 + k * 2), pr = s + 16 + n * 6 + k * 2, ro = b.readUInt16BE(pr);
      for (let c = ini; c <= fin && c < 65535; c++) { const g = ro ? b.readUInt16BE(pr + ro + (c - ini) * 2) : c; if (g || !ro) glifo.set(c, (g + d) & 65535); }
    }
  }
  return (s, tam) => [...s].reduce((w, c) => w + b.readUInt16BE(t.hmtx + 4 * Math.min(glifo.get(c.codePointAt(0)) ?? 0, nh - 1)), 0) * tam / em;
}
const ancho = { D: medidor('Bricolage-ExtraBold.ttf'), S: medidor('InstrumentSans-SemiBold.ttf') };
const TIPO = { D: 'font-family="Bricolage Grotesque" font-weight="800"', S: 'font-family="Instrument Sans" font-weight="600"' };
const corta = (s, max, tam, f) => { if (ancho[f](s, tam) <= max) return s; let r = s; while (r && ancho[f](r + '…', tam) > max) r = r.slice(0, -1); return r.replace(/[\s,.;:–—-]+$/, '') + '…'; };
function parte(texto, max, tam, f) {
  const r = []; let cur = '';
  for (const w of texto.split(' ')) { const j = cur ? cur + ' ' + w : w; if (cur && ancho[f](j, tam) > max) { r.push(cur); cur = w; } else cur = j; }
  return [...r, cur];
}
// El tamaño más grande con el que el cargo entra en los renglones y el alto disponibles.
function titular(texto, max, alto, filas, mayor, menor) {
  const s = limpio(texto);
  for (let tam = mayor; tam >= menor; tam -= 2) { const r = parte(s, max, tam, 'D'); if (r.length <= filas && r.length * tam * 1.04 <= alto && r.every((l) => ancho.D(l, tam) <= max)) return { r, tam }; }
  const n = Math.max(1, Math.min(filas, Math.floor(alto / (menor * 1.04)))), r = parte(s, max, menor, 'D');
  const q = r.slice(0, n); if (r.length > n) q[n - 1] = corta(r.slice(n - 1).join(' '), max, menor, 'D');
  return { r: q.map((l) => corta(l, max, menor, 'D')), tam: menor };
}

const R = (x, y, w, h, rx, f, mas = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" ${mas}/>`;
const C = (x, y, r, f, mas = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${mas}/>`;
const P = (d, f, mas = '') => `<path d="${d}" fill="${f}" ${mas}/>`;
const L = (d, s, w = 10) => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const G = (t, x) => `<g transform="${t}">${x}</g>`;
const veces = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const engranaje = (x, y, r, f, hueco, n = 9) => G(`translate(${x} ${y})`, veces(n, (i) => G(`rotate(${(i * 360) / n})`, R(-r * 0.17, -r * 1.24, r * 0.34, r * 0.5, r * 0.06, f))) + C(0, 0, r, f) + C(0, 0, r * 0.42, hueco));
const hoja = (x, y, g, e, f) => G(`translate(${x} ${y}) rotate(${g}) scale(${e})`, P('M0 0C-34-30-34-86 0-124C34-86 34-30 0 0z', f));

// Dibujos en una caja de 400x400. t: a y b son los colores vivos, o el oscuro, w el blanco, p el del panel de atrás.
export const DIBUJOS = {
  camion: ({ a, b, o, w }) => R(28, 120, 220, 160, 16, a) + R(50, 146, 84, 10, 5, w) + R(50, 168, 130, 10, 5, w) + P('M260 170h62c8 0 14 4 18 11l28 47c3 5 4 9 4 14v38H260z', w) + P('M282 190h36l22 40h-58z', b) + R(20, 276, 360, 18, 9, o) + [96, 306].map((x) => C(x, 298, 38, o) + C(x, 298, 16, w)).join(''),
  cajas: ({ a, b, o, w }) => R(50, 210, 150, 140, 10, a) + R(205, 210, 150, 140, 10, b) + R(128, 64, 150, 140, 10, w) + [[107, 210, a], [262, 210, b]].map(([x, y]) => R(x, y, 36, 50, 2, o)).join('') + R(185, 64, 36, 50, 2, o) + L('M76 322h46M232 322h46M154 178h46', o, 8) + R(30, 350, 346, 14, 7, o),
  tienda: ({ a, b, o, w }) => R(64, 176, 272, 180, 8, w) + veces(6, (i) => P(`M${52 + i * 49.5} 84h49.5v82a24.7 24.7 0 0 1-49.5 0z`, i % 2 ? w : a)) + R(52, 66, 297, 24, 10, o) + R(92, 224, 112, 84, 8, b) + R(232, 224, 72, 132, 8, o) + C(290, 292, 6, w) + L('M112 288l44-44', w, 8) + R(36, 352, 328, 14, 7, o),
  etiqueta: ({ a, b, o, w }) => G('rotate(-14 200 200)', P('M70 110h150l124 90a14 14 0 0 1 0 22l-124 90H70a20 20 0 0 1-20-20V130a20 20 0 0 1 20-20z', a) + C(296, 211, 15, w) + L('M100 178h96M100 214h66M100 250h96', w, 14)) + L('M316 182c50-16 40-92-8-104', o, 9) + C(88, 86, 30, b) + C(330, 330, 20, b),
  megafono: ({ a, b, o, w }) => G('rotate(-10 200 200)', P('M96 160l182-84v244L96 236z', a) + R(54, 156, 62, 84, 18, o) + R(270, 62, 28, 272, 14, w) + P('M110 242h52l22 92a14 14 0 0 1-14 17h-28a14 14 0 0 1-14-11z', b)) + L('M330 128l38-26M344 190h46M334 252l38 22', o, 13),
  caja: ({ a, b, o, w }) => R(60, 236, 280, 116, 16, a) + P('M92 160h216l24 80H68z', b) + R(196, 62, 110, 70, 10, o) + R(210, 76, 82, 42, 4, w) + R(242, 130, 18, 34, 0, o) + veces(3, (f) => veces(4, (i) => R(108 + i * 34 - f * 4, 176 + f * 20, 22, 12, 4, w))) + R(92, 268, 216, 54, 8, w) + C(200, 295, 9, o) + P('M104 76h62v86h-62z', w) + L('M118 98h34M118 118h34M118 138h20', o, 6),
  carpeta: ({ a, b, o, w }) => P('M50 110a16 16 0 0 1 16-16h88l28 32h152a16 16 0 0 1 16 16v60H50z', o) + G('rotate(-5 200 160)', R(88, 76, 210, 200, 10, w) + L('M118 116h110M118 144h150M118 172h130', b, 10)) + P('M34 190h332l-22 148a18 18 0 0 1-18 16H74a18 18 0 0 1-18-16z', a) + R(150, 248, 100, 34, 8, w),
  calculadora: ({ a, b, o, w }) => G('rotate(8 250 200)', R(164, 60, 196, 282, 22, o) + R(186, 84, 152, 58, 8, w) + veces(4, (f) => veces(3, (i) => R(186 + i * 54, 160 + f * 42, 44, 32, 8, f === 3 && i === 2 ? a : b)))) + G('rotate(-9 110 220)', R(40, 130, 150, 200, 10, w) + [60, 96, 40].map((h, i) => R(62 + i * 38, 300 - h, 26, h, 4, [a, b, o][i])).join('') + L('M62 162h90', o, 8)),
  agenda: ({ a, b, o, w }) => R(54, 82, 292, 272, 24, w) + P('M54 150v-44a24 24 0 0 1 24-24h244a24 24 0 0 1 24 24v44z', a) + R(112, 52, 20, 62, 10, o) + R(268, 52, 20, 62, 10, o) + veces(3, (f) => veces(5, (i) => R(80 + i * 50, 174 + f * 54, 38, 38, 8, f === 1 && i === 3 ? a : f * 5 + i > 12 ? w : mezcla(b, w, 0.55)))) + L('M238 247l9 9 17-19', w, 7),
  auricular: ({ a, b, o, w }) => L('M84 232v-32a116 116 0 0 1 232 0v32', o, 26) + R(56, 206, 66, 108, 26, a) + R(278, 206, 66, 108, 26, a) + L('M312 312c0 34-34 46-76 46', o, 14) + R(192, 342, 56, 32, 16, b) + P('M148 168h104a16 16 0 0 1 16 16v54a16 16 0 0 1-16 16h-50l-28 26v-26h-26a16 16 0 0 1-16-16v-54a16 16 0 0 1 16-16z', w) + [170, 200, 230].map((x) => C(x, 211, 8, o)).join(''),
  globos: ({ a, b, o, w }) => P('M70 74h180a26 26 0 0 1 26 26v98a26 26 0 0 1-26 26H138l-52 46v-46H70a26 26 0 0 1-26-26v-98a26 26 0 0 1 26-26z', a) + L('M82 124h152M82 160h104', w, 14) + P('M190 184h142a26 26 0 0 1 26 26v86a26 26 0 0 1-26 26h-10v44l-50-44h-82a26 26 0 0 1-26-26v-86a26 26 0 0 1 26-26z', w) + P('M261 302c-34-22-50-38-50-58a25 25 0 0 1 50-8 25 25 0 0 1 50 8c0 20-16 36-50 58z', b) + C(330, 96, 16, o) + C(368, 128, 9, o),
  portatil: ({ a, b, o, w }) => R(66, 84, 268, 190, 18, o) + R(84, 102, 232, 154, 6, w) + P('M30 284h340l-18 36a16 16 0 0 1-14 8H62a16 16 0 0 1-14-8z', a) + R(158, 284, 84, 12, 6, o) + L('M150 148l-34 31 34 31M250 148l34 31-34 31', b, 14) + L('M216 140l-32 78', a, 14),
  ventanas: ({ a, b, o, w }) => R(40, 70, 240, 190, 16, w) + P('M40 110V86a16 16 0 0 1 16-16h208a16 16 0 0 1 16 16v24z', o) + [62, 84, 106].map((x, i) => C(x, 90, 7, [a, b, w][i])).join('') + L('M66 142h80M88 170h120M88 198h70M66 226h60', b, 11) + R(168, 170, 196, 166, 16, a) + R(168, 170, 196, 34, 12, o) + L('M222 242l-24 24 24 24M310 242l24 24-24 24', w, 12) + L('M276 234l-20 64', w, 12),
  nube: ({ a, b, o, w }) => P('M110 218a66 66 0 0 1 6-131 92 92 0 0 1 172 20 58 58 0 0 1 6 111z', w) + L('M200 190v-66M170 150l30-30 30 30', a, 14) + [84, 200, 316].map((x, i) => L(`M${x} 290v-${i === 1 ? 56 : 26}${i === 1 ? '' : `h${i ? -60 : 60}v-30`}`, o, 9) + R(x - 42, 288, 84, 62, 12, i === 1 ? a : b) + L(`M${x - 20} 319h40`, w, 9)).join(''),
  fabrica: ({ a, b, o, w }) => R(286, 70, 46, 160, 4, o) + C(300, 48, 18, w) + C(330, 30, 13, w) + P('M36 350V200l84 52v-52l84 52v-52l84 52v-40h76v138z', a) + veces(4, (i) => R(66 + i * 74, 284, 42, 34, 5, i % 2 ? b : w)) + R(24, 346, 352, 16, 8, o),
  engranajes: ({ a, b, o, w, p }) => engranaje(154, 168, 92, a, p, 10) + C(154, 168, 18, o) + engranaje(286, 276, 62, o, p, 8) + C(286, 276, 12, b) + engranaje(304, 104, 36, w, p, 7),
  costura: ({ a, b, o, w }) => P('M60 120a26 26 0 0 1 26-26h214a40 40 0 0 1 40 40v152h-78V182H150v30a14 14 0 0 1-14 14h-28a14 14 0 0 1-14-14v-30h-8a26 26 0 0 1-26-26z', a) + R(28, 284, 344, 50, 14, o) + L('M122 226v56', w, 7) + C(302, 168, 30, w) + C(302, 168, 11, o) + R(196, 50, 46, 44, 6, b) + R(188, 42, 62, 10, 5, o) + R(188, 86, 62, 10, 5, o) + L('M196 72C160 60 130 76 122 120', b, 5) + P('M28 284h170c-20-22-50-10-74-18s-66-10-96 18z', w),
  planta: ({ a, o, w }) => C(300, 104, 46, w) + P('M20 300c60-34 120-34 180-12s120 18 180-8v84H20z', o) + [90, 200, 310].map((x, i) => L(`M${x} ${300 + (i % 2) * 6}V${i === 1 ? 150 : 210}`, w, 9) + hoja(x, i === 1 ? 236 : 272, -52, i === 1 ? 0.84 : 0.6, a) + hoja(x, i === 1 ? 226 : 264, 52, i === 1 ? 0.84 : 0.6, a) + hoja(x, i === 1 ? 168 : 222, 0, i === 1 ? 0.8 : 0.55, w)).join(''),
  botiquin: ({ a, b, o, w }) => L('M150 122V94a22 22 0 0 1 22-22h56a22 22 0 0 1 22 22v28', o, 20) + R(44, 120, 312, 222, 30, w) + R(44, 216, 312, 26, 0, b) + C(200, 229, 74, a) + P('M180 186h40v23h23v40h-23v23h-40v-23h-23v-40h23z', w),
  corazon: ({ a, b, o, w }) => P('M200 348C94 274 40 216 40 150a82 82 0 0 1 160-26 82 82 0 0 1 160 26c0 66-54 124-160 198z', a) + L('M36 208h92l26-54 42 104 30-70 14 20h124', w, 14) + P('M306 42h28v24h24v28h-24v24h-28V94h-24V66h24z', o) + C(74, 76, 14, b),
  libros: ({ a, b, o, w }) => R(50, 292, 300, 54, 10, a) + R(70, 302, 280, 34, 4, w) + R(74, 236, 266, 54, 10, o) + R(74, 246, 246, 34, 4, w) + R(58, 180, 270, 54, 10, b) + R(78, 190, 250, 34, 4, w) + P('M200 52l134 54-134 54L66 106z', o) + P('M126 134v30c40 24 108 24 148 0v-30l-74 30z', a) + L('M318 112v48', a, 8) + C(318, 166, 10, a),
  pizarra: ({ a, b, o, w }) => R(40, 66, 320, 208, 14, a) + R(56, 82, 288, 176, 6, o) + L('M92 210l44-76 44 76M108 184h56', w, 11) + C(262, 170, 38, 'none', `stroke="${b}" stroke-width="11"`) + L('M262 170h38M262 170v-38', b, 9) + R(70, 270, 260, 14, 7, w) + L('M128 284l-30 76M272 284l30 76', o, 14),
  casco: ({ a, b, o, w }) => P('M62 246a138 138 0 0 1 276 0z', a) + P('M164 100a14 14 0 0 1 14-14h44a14 14 0 0 1 14 14v94h-72z', w) + R(36, 240, 328, 34, 17, o) + veces(5, (i) => R(36 + i * 68, 296, 58, 26, 4, i % 2 ? b : w)) + veces(4, (i) => R(70 + i * 68, 328, 58, 26, 4, i % 2 ? w : b)),
  grua: ({ a, b, o, w }) => R(104, 76, 34, 274, 4, a) + veces(6, (i) => L(`M108 ${112 + i * 40}l26-28M108 ${84 + i * 40}l26 28`, w, 4)) + R(36, 84, 330, 24, 6, a) + P('M104 84l17-46 17 46z', o) + L('M121 44L330 86M121 44L48 86', o, 5) + R(36, 104, 46, 42, 4, o) + L('M312 108v76', o, 6) + R(262, 184, 100, 50, 6, b) + R(200, 268, 150, 84, 4, w) + veces(3, (i) => R(216 + i * 44, 288, 28, 28, 3, o)) + R(24, 346, 352, 16, 8, o),
  plato: ({ a, b, o, w }) => C(200, 210, 118, w) + C(200, 210, 84, mezcla(b, w, 0.6)) + P('M200 148c44 0 62 34 54 66s-40 52-74 42-50-38-40-66 26-42 60-42z', a) + C(178, 200, 12, w) + C(216, 220, 9, w) + hoja(232, 196, 40, 0.34, o) + L('M44 92v66a22 22 0 0 0 44 0V92M66 92v234', o, 13) + P('M340 90c-30 10-36 60-30 116h22v118a8 8 0 0 0 16 0V98a8 8 0 0 0-8-8z', o),
  terere: ({ a, b, o, w }) => L('M214 130l64-96h24', o, 13) + P('M92 126h186l-22 206a22 22 0 0 1-22 20h-98a22 22 0 0 1-22-20z', a) + P('M99 190h172l-6 56H105z', w) + veces(5, (i) => P(`M${116 + i * 31} 218l14-18 14 18-14 18z`, i % 2 ? b : o)) + R(82, 108, 206, 34, 17, o) + C(146, 104, 22, b) + C(184, 96, 26, b) + C(226, 104, 20, b) + hoja(330, 352, 8, 1, b) + hoja(330, 352, 50, 0.7, o) + hoja(330, 352, -34, 0.7, w),
  cama: ({ a, b, o, w }) => R(40, 110, 320, 120, 22, o) + R(70, 168, 116, 60, 20, w) + R(214, 168, 116, 60, 20, w) + R(28, 216, 344, 96, 22, a) + R(28, 250, 344, 20, 0, b) + R(48, 306, 22, 44, 6, o) + R(330, 306, 22, 44, 6, o) + L('M200 42v24M164 56l12 18M236 56l-12 18', w, 10),
  maletin: ({ a, b, o, w }) => L('M146 124V96a20 20 0 0 1 20-20h68a20 20 0 0 1 20 20v28', o, 20) + R(40, 120, 320, 220, 28, a) + P('M40 148a28 28 0 0 1 28-28h264a28 28 0 0 1 28 28v44c-100 46-220 46-320 0z', b) + R(174, 196, 52, 52, 12, w) + C(200, 222, 9, o),
  lupa: ({ a, b, o, w }) => G('rotate(-7 170 190)', R(50, 60, 210, 270, 16, w) + C(104, 120, 28, b) + L('M150 108h80M150 134h54M80 182h150M80 212h150M80 242h100', mezcla(o, w, 0.55), 10)) + L('M298 292l56 56', o, 32) + C(244, 238, 76, o) + C(244, 238, 54, a) + L('M218 240l18 19 34-40', w, 13),
  noche: ({ a, b, o, w }) => C(200, 200, 150, o) + P('M236 92a88 88 0 1 0 64 148 104 104 0 0 1-64-148z', w) + [[300, 130, 9], [130, 110, 6], [110, 190, 8], [270, 90, 5]].map(([x, y, r]) => C(x, y, r, b)).join('') + P('M40 350V274h56v-40h62v40h46v-64h74v64h40v-24h46v100z', a) + [[56, 292], [116, 256], [222, 232], [248, 264], [304, 292], [172, 300]].map(([x, y]) => R(x, y, 16, 20, 3, w)).join(''),
  herramientas: ({ a, b, o, w }) => G('rotate(45 200 200)', R(178, 130, 44, 240, 20, a) + P('M170 34v54l30 22 30-22V34a66 66 0 1 1-60 0z', a) + C(200, 342, 9, w)) + G('rotate(-45 200 200)', R(180, 196, 40, 168, 18, b) + R(192, 62, 16, 140, 4, o) + P('M184 30h32l-4 40h-24z', o)),
  limpieza: ({ a, b, o, w }) => L('M300 40L222 214', o, 15) + P('M186 196l76 34-26 116c-44 8-92-14-116-50z', b) + L('M166 246l56 82M196 230l34 106', o, 5) + P('M60 220h110l-12 116a14 14 0 0 1-14 12H86a14 14 0 0 1-14-12z', a) + L('M62 222c6-62 98-62 106 0', o, 8) + [[92, 120, 24], [142, 84, 15], [330, 250, 20], [352, 300, 11]].map(([x, y, r]) => C(x, y, r, w)).join(''),
  pincel: ({ a, b, o, w }) => P('M196 60c90 0 156 58 156 132 0 50-38 64-76 60-34-4-50 16-36 44 14 30-10 50-44 50C110 346 44 284 44 204S110 60 196 60z', w) + [[118, 160, a], [188, 116, b], [266, 138, o], [106, 236, b], [168, 292, a]].map(([x, y, c]) => C(x, y, 25, c)).join('') + G('rotate(38 290 240)', R(278, 60, 24, 180, 10, o) + P('M274 236h32c8 42-6 60-16 84-10-24-24-42-16-84z', a)),
  cartera: ({ a, b, o, w }) => R(44, 108, 300, 220, 26, a) + R(84, 72, 220, 130, 10, w) + L('M112 104h96M112 130h60', b, 10) + C(264, 118, 22, b) + P('M44 168h300v134a26 26 0 0 1-26 26H70a26 26 0 0 1-26-26z', a) + R(258, 216, 112, 62, 18, o) + C(290, 247, 11, w) + C(92, 330, 32, b) + C(92, 330, 18, w),
  pais: ({ a, b, o, w }) => C(200, 190, 146, w) + L('M62 150c80 26 196 26 276 0M62 232c80-26 196-26 276 0M200 46c-76 84-76 204 0 290M200 46c76 84 76 204 0 290', mezcla(b, w, 0.45), 8) + P('M200 88a78 78 0 0 1 78 78c0 58-78 142-78 142s-78-84-78-142a78 78 0 0 1 78-78z', a) + C(200, 166, 32, w) + R(130, 346, 140, 16, 8, o),
};
// Dibujos de los mensajes positivos.
Object.assign(DIBUJOS, {
  sol: ({ a, b, o, w }) => veces(7, (i) => G(`translate(200 210) rotate(${i * 30 - 90})`, R(-9, -172, 18, 46, 9, i % 2 ? w : a))) + C(200, 210, 98, a) + P('M20 300c60-46 120-46 180 0s120 46 180 0v60H20z', b) + P('M20 330c60-30 120-30 180 0s120 30 180 0v40H20z', o),
  montana: ({ a, b, o, w }) => C(92, 96, 40, a) + P('M20 350L158 130l74 118 40-60 108 162z', o) + P('M158 130l-42 67 24 14 20-18 22 20 18-14z', w) + P('M150 350l122-162 108 162z', b) + L('M272 188V78', o, 9) + P('M276 78h74l-20 24 20 24h-74z', a) + L('M60 350c60-10 30-50 90-58s40-46 84-52', w, 7),
  escalera: ({ a, b, o, w }) => [0, 1, 2, 3].map((i) => R(40 + i * 80, 290 - i * 62, 80, 64 + i * 62, 6, [b, a, b, a][i]) + R(40 + i * 80, 290 - i * 62, 80, 14, 4, w)).join('') + R(24, 348, 352, 14, 7, o) + P('M320 18l11 24 26 3-19 18 5 26-23-13-23 13 5-26-19-18 26-3z', o),
  trebol: ({ a, b, o, w }) => L('M204 210c10 70 40 110 74 138', o, 16) + [0, 90, 180, 270].map((g) => G(`translate(200 184) rotate(${g + 45})`, P('M0-4C-30-34-66-54-58-92c6-30 42-36 58-10 16-26 52-20 58 10 8 38-28 58-58 88z', g % 180 ? a : b) + L('M0-18v-46', w, 5))).join('') + C(200, 184, 12, w),
  puerta: ({ a, b, o, w }) => R(86, 44, 228, 306, 10, o) + R(108, 66, 184, 284, 4, w) + C(200, 190, 46, b) + P('M108 300c50-40 120-50 184-20v70H108z', mezcla(b, w, 0.5)) + P('M108 66l110 30v262l-110-8z', a) + C(198, 240, 10, w) + R(40, 346, 320, 14, 7, o),
  estrella: ({ a, b, o, w }) => P('M200 40l46 100 109 13-81 74 22 108-96-54-96 54 22-108-81-74 109-13z', a) + L('M200 96l24 56 60 8', w, 12) + [[66, 90, 14, b], [340, 84, 20, o], [350, 300, 13, b], [52, 290, 18, w]].map(([x, y, r, c]) => C(x, y, r, c)).join(''),
  cohete: ({ a, b, o, w }) => G('rotate(35 200 200)', P('M200 30c56 46 70 120 52 206H148C130 150 144 76 200 30z', w) + P('M200 30c26 22 43 49 51 80H149c8-31 25-58 51-80z', a) + C(200, 156, 27, o) + C(200, 156, 15, b) + P('M146 176l-44 54v44l50-38zM254 176l44 54v44l-50-38z', a) + R(160, 236, 80, 20, 6, o) + P('M172 262h56c2 40-14 62-28 90-14-28-30-50-28-90z', b)) + [[70, 90, 9], [320, 300, 11], [110, 50, 6], [350, 210, 7]].map(([x, y, r]) => C(x, y, r, w)).join(''),
  semilla: ({ a, b, o, w }) => P('M104 244h192l-22 98a18 18 0 0 1-18 14H144a18 18 0 0 1-18-14z', a) + R(88, 220, 224, 40, 12, o) + L('M200 220V112', b, 12) + hoja(200, 176, -62, 0.98, b) + hoja(200, 146, 58, 1.05, w) + C(84, 82, 30, a),
  blanco: ({ a, b, o, w }) => C(190, 216, 140, a) + C(190, 216, 106, w) + C(190, 216, 72, b) + C(190, 216, 36, w) + L('M190 216L330 76', o, 12) + P('M310 96l4-46 36-32 6 36 36 6-34 38z', o),
  trofeo: ({ a, b, o, w }) => L('M122 92H70c0 62 24 98 72 104M278 92h52c0 62-24 98-72 104', o, 16) + P('M112 62h176c4 96-20 164-88 176-68-12-92-80-88-176z', a) + P('M200 92l14 30 33 4-24 23 6 32-29-16-29 16 6-32-24-23 33-4z', w) + R(184, 236, 32, 54, 4, o) + R(130, 286, 140, 60, 10, b) + R(108, 338, 184, 18, 8, o),
  brujula: ({ a, b, o, w }) => C(200, 206, 150, o) + C(200, 206, 120, w) + [0, 90, 180, 270].map((g) => G(`rotate(${g} 200 206)`, R(194, 98, 12, 26, 5, o))).join('') + G('rotate(38 200 206)', P('M200 116l28 90h-56z', a) + P('M200 296l28-90h-56z', b)) + C(200, 206, 13, o) + R(178, 26, 44, 34, 10, a),
  portafolio: ({ a, b, o, w }) => G('rotate(-6 200 200)', R(84, 44, 232, 308, 18, w) + R(84, 44, 232, 86, 18, a) + C(140, 130, 38, o) + C(140, 130, 29, b) + L('M200 158h86M112 200h174M112 232h174M112 264h110', mezcla(o, w, 0.55), 11)) + C(304, 308, 50, b) + L('M282 310l16 16 30-34', w, 13),
});
// El cargo manda; si no dice nada conocido, decide el área.
const PALABRAS = [
  [/\b(chofer|conductor|repartidor|reparto|delivery|transporte|flota|motorista|driver)/, ['camion']],
  [/\b(costur|textil|confeccion|modista|overl)/, ['costura']],
  [/\b(agro|agronom|ganader|jardin|vivero|rural|tractor|granja|semilla)/, ['planta']],
  [/\b(cajer)/, ['caja']],
  [/\b(sereno|guardia|vigilan|seguridad fisica|nocturn)/, ['noche']],
  [/\b(limpieza|domestic|mucam|lavander|maestranza|housekeep)/, ['limpieza']],
  [/\b(electric|mecanic|plomer|soldad|mantenimiento|refrigeracion|tornero)/, ['herramientas', 'engranajes']],
  [/\b(disen|design|creativ|letrista|artist|video|foto)/, ['pincel']],
  [/\b(hotel|recepcionista de hotel|turismo|hospedaje)/, ['cama']],
  [/\b(mozo|cociner|chef|panader|barista|gastronom|restaurant|ayudante de cocina)/, ['plato', 'terere']],
  [/\b(contab|contad|financ|tesorer|cobran|impuest|accountant|credito|riesgo)/, ['calculadora', 'cartera']],
  [/\b(marketing|comunicacion|contenido|redes sociales|publicidad|community|sdr)/, ['megafono', 'globos']],
  [/\b(cloud|devops|datos|data|redes|infraestructura|network)/, ['nube', 'portatil']],
  [/\b(deposito|almacen|repositor|stock|logistica|inventario)/, ['cajas', 'camion']],
];
const POR_AREA = {
  'Compras y logística': ['camion', 'cajas', 'etiqueta'], 'Ventas': ['tienda', 'etiqueta', 'megafono', 'cartera'], 'Administración': ['carpeta', 'calculadora', 'agenda'], 'Atención al cliente': ['auricular', 'globos'],
  'Tecnología': ['portatil', 'ventanas', 'nube'], 'Producción y maquila': ['fabrica', 'engranajes', 'costura'], 'Salud': ['botiquin', 'corazon'], 'Educación': ['libros', 'pizarra'],
  'Construcción': ['casco', 'grua', 'herramientas'], 'Gastronomía y turismo': ['plato', 'terere', 'cama'], 'Otros': ['maletin', 'lupa', 'pais'],
};
const GENERALES = ['lupa', 'megafono', 'pais', 'maletin', 'terere', 'agenda', 'globos', 'tienda'];

// Motivos del fondo: (ancho, alto, color, azar).
export const MOTIVOS = {
  puntos: (w, h, c) => veces(Math.ceil(h / 46), (f) => veces(Math.ceil(w / 46) + 1, (i) => C(i * 46 + (f % 2) * 23, f * 46 + 12, 4 + 7 * (f * 46 / h), c))),
  rayos: (w, h, c) => { const x = w / 2, y = h * 0.62, r = w + h; return veces(16, (i) => { const g = (i * Math.PI) / 8, d = Math.PI / 16; return P(`M${x} ${y}L${x + r * Math.cos(g)} ${y + r * Math.sin(g)}L${x + r * Math.cos(g + d)} ${y + r * Math.sin(g + d)}z`, c); }); },
  aopoi: (w, h, c) => veces(Math.ceil(h / 90), (f) => veces(Math.ceil(w / 90) + 1, (i) => G(`translate(${i * 90 + (f % 2) * 45} ${f * 90 + 30})`, (f + i) % 2 ? L('M-14-14L14 14M14-14L-14 14', c, 6) : P('M0-30L30 0 0 30-30 0z M0-14L-14 0 0 14 14 0z', c, 'fill-rule="evenodd"')))),
  ondas: (w, h, c) => veces(Math.ceil(h / 54) + 1, (f) => L(`M-60 ${f * 54}${veces(Math.ceil(w / 120) + 1, () => 'q30-34 60 0t60 0')}`, c, 9)),
  cuartos: (w, h, c, z) => veces(Math.ceil(h / 110), (f) => veces(Math.ceil(w / 110), (i) => (z() < 0.3 ? '' : G(`translate(${i * 110 + 55} ${f * 110 + 55}) rotate(${Math.floor(z() * 4) * 90})`, z() < 0.25 ? C(0, 0, 26, c) : P('M-55-55h110a110 110 0 0 1-110 110z', c))))),
  confeti: (w, h, c, z) => veces(Math.round((w * h) / 11000), () => G(`translate(${Math.round(z() * w)} ${Math.round(z() * h)}) rotate(${Math.round(z() * 180)})`, [R(-18, -5, 36, 10, 5, c), C(0, 0, 9, c), P('M0-14L14 11H-14z', c), L('M-16 0q8-14 16 0t16 0', c, 6)][Math.floor(z() * 4)])),
  flores: (w, h, c, z) => veces(Math.ceil(h / 150), (f) => veces(Math.ceil(w / 150) + 1, (i) => G(`translate(${i * 150 + (f % 2) * 75} ${f * 150 + 60}) rotate(${Math.round(z() * 72)})`, veces(5, (k) => G(`rotate(${k * 72})`, P('M0-8C-26-22-24-56 0-60C24-56 26-22 0-8z', c)))))),
  rayas: (w, h, c) => veces(Math.ceil((w + h) / 84), (i) => P(`M${i * 84} 0h36L${i * 84 + 36 - h} ${h}h-36z`, c)),
  colinas: (w, h, c) => veces(5, (i) => L(`M0 ${h * (0.3 + i * 0.16)}C${w * 0.25} ${h * (0.06 + i * 0.16)} ${w * 0.45} ${h * (0.52 + i * 0.16)} ${w * 0.7} ${h * (0.28 + i * 0.16)}S${w * 0.95} ${h * (0.2 + i * 0.16)} ${w} ${h * (0.3 + i * 0.16)}`, c, 16)),
  arcos: (w, h, c) => veces(Math.ceil(h / 100) + 1, (f) => veces(Math.ceil(w / 200) + 1, (i) => [84, 54, 24].map((r) => C(i * 200 + (f % 2) * 100, f * 100, r, 'none', `stroke="${c}" stroke-width="11"`)).join(''))),
  nanduti: (w, h, c) => { const e = Math.max(w, h) * 0.62; return G(`translate(${w / 2} ${h / 2})`, veces(7, (i) => C(0, 0, (e / 7) * (i + 1), 'none', `stroke="${c}" stroke-width="4"`)) + veces(36, (i) => G(`rotate(${i * 10})`, L(`M${e / 7} 0H${e}`, c, 3) + `<ellipse cx="${e * 0.72}" cy="0" rx="${e * 0.13}" ry="${e * 0.045}" fill="${c}"/>` + (i % 2 ? '' : `<ellipse cx="${e * 0.36}" cy="0" rx="${e * 0.1}" ry="${e * 0.03}" fill="${c}"/>`)))); },
};

const NT = Object.keys(TONOS), NM = Object.keys(MOTIVOS);
const sinTilde = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Nombre del tono de una vacancia: los robôs lo usan para no publicar dos seguidas del mismo color.
export const tonoDe = (slug) => NT[numero(`tono ${slug}`) % NT.length];
export function estilo(j) {
  const n = (k, m) => numero(`${k} ${j.slug}`) % m, op = PALABRAS.find(([r]) => r.test(sinTilde(j.title)))?.[1] || POR_AREA[j.area] || POR_AREA.Otros;
  return { tono: tonoDe(j.slug), motivo: NM[n('motivo', NM.length)], dibujo: op[n('dibujo', op.length)], forma: n('forma', 4), semilla: j.slug };
}
// Los resúmenes giran entre 24 imágenes: pasan por todos los tonos antes de repetir uno.
export const RESUMENES = 24;
const TITULOS = ['Nuevas vacancias en Paraguay', '¿Buscás trabajo? Mirá lo nuevo', 'Tu próximo trabajo puede estar acá', 'Vacancias nuevas en todo el país', 'Encontrá trabajo en tu ciudad'];
const estiloResumen = (i) => ({ tono: NT[(i * 5) % NT.length], motivo: NM[(i * 4 + 1) % NM.length], dibujo: GENERALES[(i * 3) % GENERALES.length], forma: (i + Math.floor(i / 4)) % 4, semilla: `resumen ${i}` });
// Qué resumen toca ahora: cambia tres veces por día (mañana, siesta y tarde, hora de Paraguay). «salto» separa un canal de otro.
export function resumenDeTurno(salto = 0, ahora = Date.now()) {
  const d = new Date(ahora - 3 * 3600e3), h = d.getUTCHours();
  return (Math.floor(d / 86400e3) * 3 + (h < 12 ? 0 : h < 17 ? 1 : 2) + salto) % RESUMENES + 1;
}

const logo = (x, y, color, pieza, e = 1) => G(`translate(${x} ${y}) scale(${e})`, `${R(0, 0, 56, 56, 12, pieza)}${C(24.5, 24.5, 12.3, '#FFFFFF', `stroke="${pieza === NOCHE ? '#F76707' : NOCHE}" stroke-width="4.4"`)}<path d="M33.7 33.7 43.8 43.8" stroke="${pieza === NOCHE ? '#F76707' : NOCHE}" stroke-width="6.1" stroke-linecap="round"/>${R(18.4, 21.9, 12.3, 8.8, 1.8, NOCHE)}<text x="74" y="40" ${TIPO.D} font-size="36" fill="${color}">Se Busca PY</text>`);
const texto = (s, x, y, tam, color, f = 'S', mas = '') => `<text x="${x}" y="${y}" ${TIPO[f]} font-size="${tam}" fill="${color}" ${mas}>${esc(s)}</text>`;
const bloque = (T, x, y, color) => T.r.map((l, i) => texto(l, x, Math.round(y + T.tam * 0.82 + i * T.tam * 1.04), T.tam, color, 'D')).join('');
const altoDe = (T) => T.r.length * T.tam * 1.04;
const etiqueta = (s, x, y, tam, fondo, color) => { const w = ancho.D(s, tam) + tam * 1.3; return { w, svg: R(x, y, Math.round(w), Math.round(tam * 1.8), Math.round(tam * 0.9), fondo) + texto(s, Math.round(x + tam * 0.65), Math.round(y + tam * 1.24), tam, color, 'D') }; };
let marca = 0;
const recorte = (forma, dentro) => { const id = `r${++marca}`; return `<clipPath id="${id}">${forma}</clipPath><g clip-path="url(#${id})">${dentro}</g>`; };
const zona = (x, y, w, h, rx, color, motivo, colorMotivo, z) => recorte(R(x, y, w, h, rx, '#000'), R(x, y, w, h, 0, color) + G(`translate(${x} ${y})`, MOTIVOS[motivo](w, h, colorMotivo, z)));
const dibujo = (nombre, x, y, lado, p) => G(`translate(${x} ${y}) scale(${lado / 400})`, DIBUJOS[nombre]({ a: p.a, b: p.b, o: p.oscuro, w: '#FFFFFF', p: p.panel }));
const svg = (w, h, x) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${x}</svg>`;

// Imagen apaisada (1200x630): WhatsApp, Telegram, LinkedIn y cuando alguien comparte el enlace.
export function apaisada({ e, titulo, chips = [], sello = 'Se busca', pie = 'Gratis para vos. Mirá cómo postularte' }) {
  const p = TONOS[e.tono], z = azar(e.semilla), W = 1200, H = 630, izq = e.forma === 3, x = izq ? 470 : 64, w = [660, 590, 630, 680][e.forma];
  const claro = mezcla(p.panel, '#FFFFFF', 0.28), tenue = mezcla(p.fondo, p.panel, 0.16), pieza = e.tono === 'naranja' ? NOCHE : '#F76707';
  let s;
  if (e.forma === 1) s = R(0, 0, W, H, 0, p.fondo) + recorte(C(1000, 315, 340, '#000'), R(640, 0, 560, H, 0, p.panel) + G('translate(640 0)', MOTIVOS[e.motivo](560, H, claro, z))) + dibujo(e.dibujo, 790, 125, 380, p);
  else if (e.forma === 2) s = zona(0, 0, W, H, 0, p.panel, e.motivo, claro, z) + R(28, 28, 732, H - 56, 36, p.fondo) + dibujo(e.dibujo, 782, 125, 390, p);
  else s = R(0, 0, W, H, 0, p.fondo) + zona(izq ? 0 : 780, 0, 420, H, 0, p.panel, e.motivo, claro, z) + dibujo(e.dibujo, izq ? 25 : 805, 130, 370, p);
  const T = titular(titulo, w, 250, 4, 84, 42), sel = etiqueta(sello, x, 144, 26, p.acento, p.sobre), alto = altoDe(T), y = 210 + Math.max(0, (250 - alto) * 0.35);
  let cx = x; const fila = chips.map((c) => { const t = corta(limpio(c), 420, 26, 'S'), a = Math.round(ancho.S(t, 26) + 36); if (cx + a > x + w) return ''; const r = R(cx, 0, a, 50, 14, tenue) + texto(t, cx + 18, 34, 26, p.texto); cx += a + 12; return r; }).join('');
  return svg(W, H, s + logo(x, 56, p.texto, pieza) + sel.svg + bloque(T, x, y, p.texto) + G(`translate(0 ${Math.round(y + alto + 22)})`, fila) + texto(pie, x, 582, 25, p.suave));
}

// Imagen vertical: publicación (1080x1350) o historia (1080x1920, sin nada importante arriba ni abajo, donde Instagram pone sus botones).
export function vertical({ e, titulo, filas = [], sello = 'Se busca', pie = [], alto: H = 1350, desliza = false }) {
  const p = TONOS[e.tono], z = azar(e.semilla), W = 1080, hist = H > 1500, arriba = hist ? 260 : 64, abajo = hist ? H - 350 : H - 64, x = 72, w = 936;
  const claro = mezcla(p.panel, '#FFFFFF', 0.28), tenue = mezcla(p.fondo, p.panel, 0.16), pieza = e.tono === 'naranja' ? NOCHE : '#F76707';
  const pies = (color, suave) => (desliza ? G(`translate(${x} ${abajo - 176})`, R(0, 0, 330, 84, 42, p.acento) + texto('Deslizá', 42, 56, 40, p.sobre, 'D') + `<path d="M216 42h66 M260 20l24 22-24 22" stroke="${p.sobre}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`) : '')
    + texto(pie[0] || '', x, abajo - 40, 34, color) + texto(pie[1] || '', x, abajo, 28, suave);
  const fin = abajo - (desliza ? 210 : 96);
  const ficha = (xx, y, a, h = 92) => filas.map(([k, v], i) => G(`translate(${xx} ${Math.round(y + i * (h + 12))})`, R(0, 0, a, h, 20, tenue) + texto(k, 26, 35, 23, p.suave) + texto(corta(limpio(v), a - 52, 33, 'S'), 26, 73, 33, p.texto))).join('');
  const altoFichas = filas.length * 104;
  // El dibujo arriba y el texto abajo: en un recuadro (0) o a sangre con la hoja de color encima (2).
  if (e.forma === 0 || e.forma === 2) {
    const hoja2 = e.forma === 2, libre = fin - altoFichas - 20, y0 = arriba + (hoja2 ? 0 : 100);
    const T = titular(titulo, w, hist ? 420 : 330, 4, filas.length ? 92 : 124, 54), ty = libre - altoDe(T) - 12, corte = Math.round(ty - 74), altoPanel = corte - y0, lado = Math.min(hist ? 640 : 480, altoPanel - (hoja2 ? 110 : 40));
    const s = hoja2
      ? zona(0, 0, W, corte + 80, 0, p.panel, e.motivo, claro, z) + P(`M0 ${corte + 50}a50 50 0 0 1 50-50h${W - 100}a50 50 0 0 1 50 50V${H}H0z`, p.fondo) + logo(x, arriba, p.oscuro, '#F76707', 1.25)
      : R(0, 0, W, H, 0, p.fondo) + zona(x, y0, w, altoPanel, 44, p.panel, e.motivo, claro, z) + logo(x, arriba, p.texto, pieza, 1.25);
    const dx = (W - lado) / 2, dy = hoja2 ? corte - lado - 8 : y0 + (altoPanel - lado) / 2;
    return svg(W, H, s + dibujo(e.dibujo, dx, dy, lado, p) + etiqueta(sello, x + (hoja2 ? 0 : 28), corte - 32, 34, p.acento, p.sobre).svg + bloque(T, x, ty, p.texto) + ficha(x, libre + 10, w) + pies(p.texto, p.suave));
  }
  // Título grande arriba y el dibujo en un círculo que se sale de la hoja.
  if (e.forma === 1) {
    const r = 290, cy = abajo - 84 - r, cx = W - 150, ancha = 548, lado = 360;
    const ty = arriba + 200, y = fin - altoFichas, T = titular(titulo, w, Math.min(cy - r, y) - ty - 20, 5, 124, 54);
    return svg(W, H, zona(0, 0, W, H, 0, p.fondo, e.motivo, mezcla(p.fondo, p.panel, 0.07), z) + C(cx, cy, r, p.panel) + C(cx, cy, r - 22, 'none', `stroke="${claro}" stroke-width="6"`) + dibujo(e.dibujo, 676, cy - lado / 2, lado, p)
      + logo(x, arriba, p.texto, pieza, 1.25) + etiqueta(sello, x, arriba + 112, 34, p.acento, p.sobre).svg + bloque(T, x, ty, p.texto) + ficha(x, y, ancha) + pies(p.texto, p.suave));
  }
  // Cartel: dibujo y datos arriba, el cargo en un bloque de color abajo.
  const T = titular(titulo, w, hist ? 520 : 400, 4, 116, 54), by = Math.round(abajo - 96 - (desliza ? 110 : 0) - altoDe(T) - 10), corte = by - 62, y0 = arriba + 110, hueco = corte - y0, lado = Math.min(filas.length ? 440 : 640, hueco - 60);
  const suaveA = mezcla(p.acento, p.sobre, 0.86), dx = filas.length ? 36 : (W - lado) / 2, pf = { ...p, acento: p.sobre, sobre: p.acento };
  const pies2 = (desliza ? G(`translate(${x} ${abajo - 176})`, R(0, 0, 330, 84, 42, pf.acento) + texto('Deslizá', 42, 56, 40, pf.sobre, 'D') + `<path d="M216 42h66 M260 20l24 22-24 22" stroke="${pf.sobre}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`) : '') + texto(pie[0] || '', x, abajo - 40, 34, p.sobre) + texto(pie[1] || '', x, abajo, 28, suaveA);
  const col = filas.map(([k, v], i) => { const t = parte(limpio(v), 500, 38, 'S'), dos = t.length > 2 ? [t[0], corta(t.slice(1).join(' '), 500, 38, 'S')] : t; return { k, dos: dos.map((l) => corta(l, 500, 38, 'S')) }; });
  let yy = y0 + (hueco - col.reduce((n, c) => n + 60 + c.dos.length * 44, 0)) / 2 + 20;
  const datos = col.map((c) => { const s = texto(c.k, 510, yy, 26, p.oscuro) + c.dos.map((l, i) => texto(l, 510, yy + 42 + i * 44, 38, p.oscuro)).join(''); yy += 60 + c.dos.length * 44; return s; }).join('');
  return svg(W, H, zona(0, 0, W, corte + 10, 0, p.panel, e.motivo, mezcla(p.panel, '#FFFFFF', filas.length ? 0.16 : 0.28), z) + R(0, corte, W, H - corte, 0, p.acento) + logo(x, arriba, p.oscuro, '#F76707', 1.25) + dibujo(e.dibujo, dx, y0 + (hueco - lado) / 2, lado, p) + datos
    + etiqueta(sello, x, corte - 32, 34, p.fondo === p.acento ? p.oscuro : p.fondo, p.texto).svg + bloque(T, x, by, p.sobre) + pies2);
}

const empresa = (j) => (j.confidential || /confidencial/i.test(j.company_name || '') ? 'Confidencial' : j.company_name);
const datosDe = (j) => [['Empresa', empresa(j)], ['Lugar', soloRemota(j) ? 'Remoto' : [placeName(j.city), MODALITY[j.modality]].filter(Boolean).join(', ')], ['Salario', j.salary ? salaryLabel(j.salary, (x) => x) : '']].filter((f) => f[1]);
const DOCS = { acepta_extranjeros: 'Acepta extranjeros', ayuda_tramites: 'Ayuda con trámites', cedula_py: 'Pide cédula paraguaya' };
const PIE = ['Postulate gratis: enlace en el perfil', 'Nunca pagues por conseguir un empleo'];
export const vacanciaApaisada = (j) => apaisada({ e: estilo(j), titulo: j.title, chips: [soloRemota(j) ? '' : placeName(j.city), MODALITY[j.modality], DOCS[j.documents]].filter(Boolean) });
export const vacanciaPost = (j) => vertical({ e: estilo(j), titulo: j.title, filas: datosDe(j), pie: PIE });
export const vacanciaHistoria = (j) => vertical({ e: estilo(j), titulo: j.title, filas: datosDe(j), pie: PIE, alto: 1920 });
export const resumenApaisado = (n) => apaisada({ e: estiloResumen(n - 1), titulo: TITULOS[(n - 1) % TITULOS.length], sello: 'Todos los días', chips: ['Todo el país', 'Gratis'], pie: 'sebuscapy.github.io' });
export const resumenPortada = (n) => vertical({ e: estiloResumen(n - 1), titulo: TITULOS[(n - 1) % TITULOS.length], sello: 'Todos los días', pie: ['Postularte es gratis', 'Enlace en el perfil: sebuscapy.github.io'], desliza: true });
// Aviso propio (pedidos del panel): presentar el Instagram, los canales o una herramienta. La semilla decide la combinación.
export function avisoArte({ titulo, sello, dibujo: d, semilla, pie }, alto = 1350) {
  const n = (k, m) => numero(`${k} ${semilla}`) % m;
  return vertical({ e: { tono: tonoDe(semilla), motivo: NM[n('motivo', NM.length)], dibujo: DIBUJOS[d] ? d : GENERALES[n('dibujo', GENERALES.length)], forma: n('forma', 4), semilla }, titulo, sello: sello || 'Se Busca PY', pie, alto });
}
// Mensaje positivo del día, con la medida de cada red: cuadrada (1080) para WhatsApp, 1350 para Telegram y 1920 para las historias.
export function fraseArte(dia, alto = 1350) {
  const f = fraseDelDia(dia), n = numeroDia(dia), formas = alto < 1200 ? [0, 2, 3] : [0, 1, 2, 3];
  return vertical({ e: { tono: NT[(n * 5) % NT.length], motivo: NM[(n * 4) % NM.length], dibujo: f.dibujo, forma: formas[n % formas.length], semilla: dia }, titulo: f.titulo, sello: 'Para vos', alto,
    pie: ['Mensaje del día', alto > 1500 ? 'Vacancias nuevas: enlace en el perfil' : 'sebuscapy.github.io'] });
}
