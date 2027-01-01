import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
setDefaultAutoSelectFamilyAttemptTimeout(5000);
// Revisión temporal: abre la página inicial de cada sitio de la lista y busca su página de empleo.
// Respeta robots.txt, lee pocas páginas públicas por sitio y solo escribe el resultado en el registro.
import { readFile } from 'node:fs/promises';
const UA = 'Mozilla/5.0 (compatible; SeBuscaPYBot/1.0; +https://sebuscapy.github.io)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const txt = (h) => h.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const cache = new Map();
const pide = (u) => fetch(u, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-PY,es;q=0.9' }, redirect: 'manual', signal: AbortSignal.timeout(40000) });
async function reglas(origin) {
  if (cache.has(origin)) return cache.get(origin);
  let out = [];
  let u = origin + '/robots.txt', r;
  for (let i = 0; i < 4; i++) { r = await pide(u); const l = r.headers.get('location'); if (r.status >= 300 && r.status < 400 && l) u = new URL(l, u).href; else break; }
  if (r.status >= 500) throw new Error(`robots.txt HTTP ${r.status}`);
  if (r.ok) {
    const gs = []; let a = null, ua = false;
    for (const ln of (await r.text()).split(/\r?\n/)) {
      const m = ln.replace(/#.*/, '').trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
      const k = m[1].toLowerCase(), v = m[2];
      if (k === 'user-agent') { if (!ua) gs.push(a = { uas: [], rs: [] }); a.uas.push(v.toLowerCase()); ua = true; continue; }
      ua = false; if (a && (k === 'allow' || k === 'disallow') && v) a.rs.push({ allow: k === 'allow', path: v });
    }
    out = (gs.find((g) => g.uas.some((x) => x !== '*' && x && 'sebuscapybot'.includes(x))) || gs.find((g) => g.uas.includes('*')) || { rs: [] }).rs;
  }
  cache.set(origin, out); return out;
}
const casa = (p, pat) => new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')).test(p);
async function abre(url) {
  for (let i = 0; i < 6; i++) {
    const u = new URL(url), p = u.pathname + u.search; let b = null;
    for (const r of await reglas(u.origin)) if (casa(p, r.path) && (!b || r.path.length > b.path.length || (r.path.length === b.path.length && r.allow))) b = r;
    if (b && !b.allow) throw new Error(`robots.txt no permite ${url}`);
    await sleep(1500);
    const r = await pide(url), l = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && l) { url = new URL(l, url).href; continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status} en ${url}`);
    return { url, h: await r.text() };
  }
  throw new Error('demasiadas redirecciones');
}
const EMP = /trabaj[aáeo]\w* (con|en|aqu)|trabaja|unite|[uú]nete|sumate|s[uú]mate|empleo|vacan|carrera|career|\bjobs?\b|postul|curr[ií]cul|talento|recursos humanos|rr\.?hh|oportunidades laborales|bolsa de trabajo|\bcv\b|concurso|convocatoria|work with|join/i;
const FUERA = /linkedin\.com|facebook|instagram|twitter|myworkdayjobs|whatsapp|wa\.me|\.(pdf|jpg|png|css|js|svg|webp)(\?|$)/i;
const enlaces = (h, base) => { const m = new Map(); for (const [, href, t] of h.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) { try { const u = new URL(href.replace(/&amp;/g, '&'), base); u.hash = ''; if (!m.has(u.href)) m.set(u.href, txt(t).slice(0, 80)); } catch { /* enlace inválido */ } } return [...m]; };
async function sitio(id, home) {
  const out = [`=== ${id} ${home}`]; let p = null;
  const b = new URL(home), sin = b.host.replace(/^www\./, '');
  for (const u of [home, `https://${sin}${b.pathname}${b.search}`, `http://${b.host}${b.pathname}`]) {
    try { p = await abre(u); break; } catch (e) { out.push(`  x ${u}: ${e.message}${e.cause ? ' ' + (e.cause.code || e.cause.message) : ''}`); if (/robots\.txt no permite/.test(e.message)) break; }
  }
  if (!p) return out.join('\n');
  const todos = enlaces(p.h, p.url);
  out.push(`  ok ${p.url} (${p.h.length}) ${todos.length} enlaces | ${txt((p.h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 90)}`);
  const c = todos.filter(([u, t]) => (EMP.test(t) || EMP.test(decodeURIComponent(new URL(u).pathname).replace(/[-_]/g, ' '))) );
  c.slice(0, 8).forEach(([u, t]) => out.push(`  > ${t} | ${u}`));
  if (p.h.length < 3000) out.push(`  html: ${p.h.slice(0, 1500)}`); out.push(`  texto: ${txt(p.h).slice(0, 300)}`); todos.slice(0, 45).forEach(([u, t]) => out.push(`  - ${t} | ${u}`));
  for (const [u] of c.filter(([u]) => /^http/.test(u) && !FUERA.test(u)).slice(0, 2)) {
    try {
      const q = await abre(u); out.push(`  [pagina] ${q.url}`, `    ${txt(q.h.replace(/<(header|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ')).slice(0, 1200)}`);
      const ya = new Set(todos.map(([x]) => x));
      enlaces(q.h, q.url).filter(([x]) => !ya.has(x)).slice(0, 25).forEach(([x, t]) => out.push(`    - ${t} | ${x}`));
    } catch (e) { out.push(`  [pagina] x ${u}: ${e.message}${e.cause ? ' ' + (e.cause.code || '') : ''}`); }
  }
  return out.join('\n');
}
const lista = (await readFile(new URL('../data/sitios-por-revisar.txt', import.meta.url), 'utf8')).trim().split('\n').map((l) => l.split(' '));
await Promise.all(Array.from({ length: 10 }, async () => { while (lista.length) { const [i, u] = lista.shift(); console.log(await sitio(i, u).catch((e) => `=== ${i} ${u}\n  x ${e.message}`)); } }));
