// Lee el archivo del currículum (PDF, Word, LibreOffice, texto o foto) en el propio dispositivo: el archivo nunca se envía.
// Se baja recién cuando la persona elige un archivo, para no hacer más pesada la página.
import { renglones, masGrandes } from './cv-renglones.js';

const VENDOR = new URL('../vendor/cv/', import.meta.url).href;
const MAX_MB = 15, MAX_PAG = 6, MAX_PAG_FOTO = 3;
export class ErrorCv extends Error { constructor(motivo) { super(motivo); this.motivo = motivo; } }

const empieza = (b, s) => [...s].every((c, i) => b[i] === c.charCodeAt(0));
async function tipoDe(file) {
  const b = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), n = file.name.toLowerCase();
  if (new TextDecoder('latin1').decode(b).includes('%PDF-')) return 'pdf';
  if (empieza(b, 'PK')) return 'zip';
  if (b[0] === 0xd0 && b[1] === 0xcf) return 'doc';
  if (empieza(b, '{\\rtf')) return 'doc';
  if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/.test(n)) return 'foto';
  if (/\.(txt|md)$/.test(n) || file.type === 'text/plain') return 'txt';
  return null;
}

// Devuelve { texto, grandes, foto }. avisar(fase, avance de 0 a 1) cuenta cómo va.
export async function leerArchivo(file, { idioma = 'es', avisar = () => {} } = {}) {
  if (!file.size) throw new ErrorCv('vacio');
  if (file.size > MAX_MB * 1048576) throw new ErrorCv('grande');
  const tipo = await tipoDe(file);
  avisar('leer', 0);
  if (tipo === 'pdf') return leerPdf(file, idioma, avisar);
  if (tipo === 'zip') return leerZip(file);
  if (tipo === 'txt') return { texto: await leerTxt(file), grandes: [] };
  if (tipo === 'foto') return reconocer([await aCanvas(file)], idioma, avisar);
  throw new ErrorCv(tipo === 'doc' ? 'doc' : 'tipo');
}

async function leerTxt(file) {
  const b = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

// ---------- PDF ----------
async function leerPdf(file, idioma, avisar) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = `${VENDOR}pdf.worker-${pdfjs.version}.js`;
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: `${VENDOR}pdf-wasm/`, enableXfa: false, isEvalSupported: false, verbosity: 0 });
  try {
    let doc;
    try { doc = await tarea.promise; } catch (e) { throw new ErrorCv(e?.name === 'PasswordException' ? 'clave' : 'roto'); }
    const ls = []; let grandes = []; const n = Math.min(doc.numPages, MAX_PAG);
    for (let p = 1; p <= n; p += 1) {
      const pag = await doc.getPage(p), v = pag.getViewport({ scale: 1 });
      const its = (await pag.getTextContent()).items.filter((i) => i.str && i.str.trim() && Math.abs(i.transform[1]) < Math.abs(i.transform[0] || 1) * 0.2).map((i) => {
        const [x, y] = v.convertToViewportPoint(i.transform[4], i.transform[5]), h = Math.hypot(i.transform[2], i.transform[3]) || i.height || 10;
        return { s: i.str, x, y, w: i.width, h };
      });
      const r = its.length ? renglones(its) : [];
      if (p === 1) grandes = masGrandes(r);
      ls.push(...r.map((l) => l.t)); avisar('leer', p / n);
    }
    const texto = ls.join('\n');
    if ((texto.match(/\p{L}/gu) || []).length >= 80) return { texto, grandes };
    // Casi sin letras: es un escaneo. Se dibuja cada página y se reconoce como una foto.
    const hojas = [];
    for (let p = 1; p <= Math.min(doc.numPages, MAX_PAG_FOTO); p += 1) {
      const pag = await doc.getPage(p), base = pag.getViewport({ scale: 1 }), v = pag.getViewport({ scale: Math.min(1800 / base.width, 3.5) });
      const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
      await pag.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise; hojas.push(c);
    }
    return await reconocer(hojas, idioma, avisar);
  } finally { tarea.destroy().catch(() => {}); }
}

// ---------- Word (.docx) y LibreOffice (.odt) ----------
async function leerZip(file) {
  const { unzip, strFromU8 } = await import('fflate');
  const QUIERO = /^(word\/(document|header\d*)\.xml|content\.xml)$/;
  const z = await new Promise((ok, mal) => { file.arrayBuffer().then((b) => unzip(new Uint8Array(b), { filter: (f) => QUIERO.test(f.name) && f.originalSize < 30e6 }, (e, d) => (e ? mal(new ErrorCv('roto')) : ok(d))), mal); });
  const xml = (k) => { const d = new DOMParser().parseFromString(strFromU8(z[k]), 'application/xml'); if (d.querySelector('parsererror')) throw new ErrorCv('roto'); return d; };
  if (z['word/document.xml']) return { texto: [...Object.keys(z).filter((k) => /header/.test(k)).sort(), 'word/document.xml'].map((k) => docx(xml(k).documentElement)).join('\n'), grandes: [] };
  if (z['content.xml']) return { texto: odt(xml('content.xml').documentElement), grandes: [] };
  throw new ErrorCv('tipo');
}
// Recorre el documento: un renglón por párrafo; los cuadros de texto van aparte y las celdas de una misma fila, juntas si son cortas.
function docx(raiz) {
  const bloques = (el) => { const out = []; for (const h of el.children) out.push(...bloque(h)); return out; };
  function bloque(el) {
    const n = el.localName;
    if (n === 'p') return parrafo(el);
    if (n === 'tbl') return [...el.children].filter((f) => f.localName === 'tr').flatMap((f) => fila([...f.children].flatMap((c) => (c.localName === 'tc' ? [bloques(c)] : []))));
    if (n === 'Fallback' || n === 'del' || n === 'instrText') return [];
    return bloques(el);
  }
  function parrafo(p) {
    let t = ''; const aparte = [];
    const ver = (el) => {
      for (const h of el.children) {
        const n = h.localName;
        if (n === 't') t += h.textContent; else if (n === 'tab' && h.parentNode.localName === 'r') t += '\t'; else if (n === 'br' || n === 'cr') t += '\n';
        else if (n === 'txbxContent') aparte.push(...bloques(h)); else if (n === 'noBreakHyphen') t += '-'; else if (!['Fallback', 'del', 'instrText', 'pPr', 'rPr'].includes(n)) ver(h);
      }
    };
    ver(p);
    const lista = [...p.children].find((h) => h.localName === 'pPr' && [...h.children].some((x) => x.localName === 'numPr'));
    return [...(t.trim() ? t.split('\n').map((l, i) => (lista && !i ? `• ${l}` : l)) : []), ...aparte];
  }
  return bloques(raiz).join('\n');
}
function fila(celdas) {
  const con = celdas.filter((c) => c.length);
  return con.length > 1 && con.every((c) => c.length === 1 && c[0].length < 90) ? [con.map((c) => c[0]).join('\t')] : con.flat();
}
function odt(raiz) {
  const out = [];
  const texto = (el) => [...el.childNodes].map((n) => (n.nodeType === 3 ? n.data : n.localName === 'tab' ? '\t' : n.localName === 'line-break' ? '\n' : n.localName === 's' ? ' ' : n.nodeType === 1 && !['text-box', 'annotation'].includes(n.localName) ? texto(n) : '')).join('');
  const ver = (el, lista) => {
    for (const h of el.children) {
      const n = h.localName;
      if (n === 'p' || n === 'h') { const t = texto(h); if (t.trim()) out.push(lista ? `• ${t}` : t); h.querySelectorAll('*').forEach((x) => { if (x.localName === 'text-box') ver(x, false); }); } else if (n === 'table-row') {
        const antes = out.length, celdas = []; for (const c of h.children) { const d = out.length; ver(c, false); celdas.push(out.splice(d)); } out.splice(antes, 0, ...fila(celdas));
      } else if (n !== 'tracked-changes') ver(h, lista || n === 'list');
    }
  };
  ver(raiz, false);
  return out.join('\n');
}

// ---------- fotos ----------
async function aCanvas(file) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new ErrorCv(/hei[cf]/i.test(file.name + file.type) ? 'heic' : 'roto'); }
  const e = Math.min(2400 / Math.max(img.width, img.height), 2.5), c = document.createElement('canvas');
  c.width = Math.round(img.width * e); c.height = Math.round(img.height * e);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); img.close();
  return c;
}
// Lo reconocido, palabra por palabra con su lugar, pasa por el mismo armado de renglones y columnas que un PDF.
function palabrasDe(bloques) {
  const its = [];
  for (const l of (bloques || []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines)) {
    const h = l.bbox.y1 - l.bbox.y0; let a = null;
    for (const w of l.words.filter((x) => x.text.trim() && x.confidence > 20)) {
      if (a && w.bbox.x0 - (a.x + a.w) < h * 0.9) { a.s += ` ${w.text}`; a.w = w.bbox.x1 - a.x; } else its.push(a = { s: w.text, x: w.bbox.x0, y: l.bbox.y1, w: w.bbox.x1 - w.bbox.x0, h });
    }
  }
  return its;
}
// La arroba es lo que peor se reconoce.
const arroba = (s) => s.replace(/([\w.+-]{3,})\s*(?:@|[QO0]A|\(?[QO0aG]\)|[©®Q])\s*((?:gmail|hotmail|outlook|yahoo|icloud|live|mail)\s?\.\s?com)/gi, '$1@$2');
async function reconocer(hojas, idioma, avisar) {
  let w = null, p = 0; avisar('foto', 0);
  try {
    const { createWorker } = (await import('tesseract.js')).default;
    w = await createWorker(idioma === 'pt' ? 'por' : 'spa', 1, { workerPath: `${VENDOR}ocr-worker.js`, corePath: VENDOR.replace(/\/$/, ''), langPath: VENDOR.replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none',
      logger: (m) => { if (m.status === 'recognizing text') avisar('foto', (p + m.progress) / hojas.length); }, errorHandler: () => {} });
    const out = [];
    let grandes = [];
    for (; p < hojas.length; p += 1) {
      const ls = renglones(palabrasDe((await w.recognize(hojas[p], {}, { text: true, blocks: true })).data.blocks));
      if (!p) grandes = masGrandes(ls);
      out.push(...ls.map((l) => l.t));
    }
    const texto = arroba(out.join('\n'));
    if ((texto.match(/\p{L}/gu) || []).length < 40) throw new ErrorCv('borrosa');
    return { texto, grandes, foto: true };
  } catch (e) { throw e instanceof ErrorCv ? e : new ErrorCv('ocr'); } finally { w?.terminate(); }
}
