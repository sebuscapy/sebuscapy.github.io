// Páginas de empleo de las empresas que no tienen datos ordenados: saca el texto con los enlaces numerados, para que la IA diga qué
// vacancias hay. Si la página se arma con JavaScript, la abre con un navegador sin ventana. Siempre con el nombre del robô y respetando
// robots.txt: si un sitio no deja leer, no se insiste por otro camino.
import { createHash } from 'node:crypto';
import { permitido, UA } from './robots.mjs';
import { aTexto } from './texto-anuncio.mjs';

export const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Imágenes que pueden ser avisos de vacantes: lo dice el texto alternativo o la carpeta. Logos, banderas e íconos no.
const AVISO = /vacan|b[uú]squeda|empleo|rrhh|recursos.?humanos|postul|convocat|selecci[oó]n|trabaj|contrata|advertis|vaga/i, ADORNO = /logo|icon|flag|bandera|banner|brand|currency|region\/|favicon|\.svg/i;
export function imagenesDeAviso(html, base, max = 12) {
  const l = new Map();
  for (const m of String(html).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ').matchAll(/<img\b[^>]*>/gi)) {
    const at = (k) => (m[0].match(new RegExp(`\\s${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')) || []).slice(1).find((x) => x != null) || '';
    const src = [at('data-src'), at('src')].find((x) => x && !x.startsWith('data:')); let u;
    try { u = new URL(src.replace(/&amp;/g, '&'), base); } catch { continue; }
    if (/^https?:$/.test(u.protocol) && AVISO.test(`${at('alt')} ${u.pathname}`) && !ADORNO.test(`${at('alt')} ${u.pathname}`) && l.size < max) l.set(u.href, aTexto(at('alt')).slice(0, 120));
  }
  return [...l].map(([url, alt]) => ({ url, alt }));
}
export function textoConEnlaces(html, base, max = 24000) {
  const enlaces = [null], n = new Map();
  const limpio = String(html).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template|select|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a\b([^>]*)>/gi, (_, at) => {
      const href = (at.match(/href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i) || []).slice(1).find((x) => x != null);
      let u; try { u = new URL(href.replace(/&amp;/g, '&'), base); } catch { return ' '; }
      if (!/^https?:$/.test(u.protocol) || /(^|\.)(facebook|instagram|twitter|x|linkedin|youtube|tiktok|google|wa|whatsapp)\.(com|me)$/.test(u.hostname)) return ' ';
      if (!n.has(u.href)) { n.set(u.href, enlaces.length); enlaces.push(u.href); }
      return ` [${n.get(u.href)}] `;
    });
  return { texto: aTexto(limpio).slice(0, max), enlaces, imagenes: imagenesDeAviso(html, base) };
}
// Cambia solo si cambia lo que se lee: los números de enlace, las fechas relativas y los contadores no cuentan.
export const huella = (texto) => createHash('sha256').update(norm(texto.replace(/\[\d+\]/g, ' ').replace(/hace \d+ \S+/gi, ' '))).digest('hex').slice(0, 32);
const util = (t) => t.replace(/\[\d+\]/g, '').length;

let nav = null;
export async function cerrarNavegador() { await nav?.close().catch(() => {}); nav = null; }
const plazo = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('el navegador tardó demasiado')), ms); })]).finally(() => clearTimeout(t)); };
export const conNavegador = (url) => plazo(abrirEnNavegador(url), 75000);
async function abrirEnNavegador(url) {
  const { chromium } = await import('playwright-core');
  nav ||= await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' });
  const ctx = await nav.newContext({ userAgent: UA, locale: 'es-PY', extraHTTPHeaders: { 'Accept-Language': 'es-PY,es;q=0.9' } });
  try {
    const p = await ctx.newPage();
    await p.route('**/*', async (r) => {   // las consultas de datos también respetan robots.txt; imágenes y videos no hacen falta
      const t = r.request().resourceType();
      if (['image', 'media', 'font'].includes(t) || (['fetch', 'xhr', 'document'].includes(t) && !(await permitido(r.request().url()).catch(() => false)))) return r.abort();
      return r.continue();
    });
    const resp = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (resp && !resp.ok()) throw new Error(`HTTP ${resp.status()} en ${url}`);
    await p.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
    await p.waitForTimeout(1500);
    return { html: await p.content(), final: p.url() };
  } finally { await ctx.close().catch(() => {}); }
}
const DESAFIO = /just a moment|verify you are human|verifica que eres humano|checking your browser|captcha-delivery|attention required|access denied|(acceso|acci[oó]n)[^.]{0,80}bloquead/i;
// Devuelve { texto, enlaces, modo }. Error con .bloqueado si el sitio no deja leer.
export async function leerSitio(url, baixar) {
  let r = null, falla = null;
  try { r = textoConEnlaces(await baixar(url), url); } catch (err) { falla = err; if (err.robots || /HTTP (401|403|406|451)/.test(err.message)) throw Object.assign(err, { bloqueado: true }); if (/HTTP (404|410)/.test(err.message)) throw err; }
  let modo = 'simple';
  if (!r || util(r.texto) < 900 || /\{\s*"\w+"\s*:/.test(r.texto) || !/vacan|emple|puesto|cargo|convocatoria|postul|job|vaga|oportunidad/i.test(r.texto)) {
    try { const b = await conNavegador(url), x = textoConEnlaces(b.html, b.final); if (!r || util(x.texto) > util(r.texto) || /\{\s*"\w+"\s*:/.test(r.texto)) { r = x; modo = 'navegador'; } }
    catch (err) { if (!r) throw /HTTP (401|403|406|451)/.test(err.message) ? Object.assign(err, { bloqueado: true }) : falla || err; }
  }
  if (util(r.texto) < 3000 && DESAFIO.test(r.texto)) throw Object.assign(new Error(`el sitio pide comprobar que no es un robot: ${url}`), { bloqueado: true });
  return { ...r, modo };
}
// En una página con varias vacancias, el pedazo que habla de una: desde su cargo hasta unas líneas después.
export function recorte(texto, cargo, antes = 150, despues = 1400) {
  const lineas = texto.replace(/\[\d+\] ?/g, '').split('\n'), i = lineas.findIndex((l) => ` ${norm(l)} `.includes(` ${norm(cargo)} `));
  if (i < 0) return texto.slice(0, 1500);
  return `${lineas.slice(0, i).join('\n').slice(-antes)}\n${lineas.slice(i).join('\n').slice(0, despues)}`.trim();
}
// Enlace «Trabajá con nosotros» en la página inicial de una empresa.
const EMPLEO = /trabaj[aáe]\s?(r\s)?(con|en) (nosotros|\w+)|trabaja-?con|bolsa de (trabajo|empleo)|vacan(te|cia)|empleos?\b|oportunidades laborales|carreras?\b|careers|jobs\b|talento|un[ií]te|[uú]nete|sumate/i;
export function enlaceEmpleo(html, base) {
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const t = aTexto(m[2]).slice(0, 80); let u; try { u = new URL(m[1].replace(/&amp;/g, '&'), base); } catch { continue; }
    if (/^https?:$/.test(u.protocol) && !/facebook|instagram|linkedin|youtube|wa\.me|whatsapp/.test(u.hostname) && (EMPLEO.test(t) || /trabaj|vacan|emple[oa]|careers|talento/i.test(u.pathname))) return u.href;
  }
  return null;
}
