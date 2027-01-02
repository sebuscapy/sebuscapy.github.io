// Mide el propio sitio una vez por día y guarda el resultado en la tabla «medicoes», para los informes del panel.
// Todo gratis y sin datos de personas: rastreo de las páginas del sitemap, cabeceras, JobPosting, validador del W3C,
// accesibilidad (axe), errores de consola en tres navegadores, Lighthouse, textos sin traducir, dependencias y corridas de Actions.
// Los lunes (o si nunca se midió) abre una vez la portada de otros portales, respetando su robots.txt, para comparar la velocidad.
// Uso: SUPABASE_DB_URL=... node scripts/medir-sitio.mjs        (sin SUPABASE_DB_URL solo escribe medicion.json)
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { permitido } from './robots.mjs';
import PT from '../src/assets/js/pt.js';

const SITE = (process.env.SITE_URL || 'https://sebuscapy.github.io').replace(/\/$/, '');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 SeBuscaPYBot/1.0 lighthouse';
const dados = {}, problemas = [];
const parte = async (nome, f) => { const t = Date.now(); try { dados[nome] = await f(); console.log(`${nome}: ${Math.round((Date.now() - t) / 1000)} s`); } catch (e) { problemas.push(`${nome}: ${String(e.message).slice(0, 200)}`); console.log(`::warning::${nome}: ${e.message}`); } };
const pega = async (url, op = {}) => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000), ...op });
const entidades = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');
const mediana = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

// ---------- rastreo ----------
const html = new Map();
let vagas = [];
await parte('rastreio', async () => {
  const mapa = await (await pega(`${SITE}/sitemap.xml`)).text();
  const urls = [...mapa.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => entidades(m[1]));
  if (!urls.length) throw new Error('sitemap vacío');
  const robots = await pega(`${SITE}/robots.txt`), textoRobots = robots.ok ? await robots.text() : '';
  const erros = [], ms = [], enlaces = new Map();
  const r = { sitemap: urls.length, visitadas: 0, canonical_ok: 0, sem_canonical: 0, canonical_outro: 0, sem_titulo: 0, sem_descricao: 0, hreflang: 0, noindex: 0, robots: robots.ok && /Sitemap:/.test(textoRobots) };
  const fila = [...urls];
  const mira = async () => {
    for (let u; (u = fila.shift());) {
      const t = Date.now();
      let h = '';
      try { const x = await pega(u); if (!x.ok) { erros.push({ url: u.replace(SITE, ''), codigo: x.status, de: 'sitemap' }); continue; } h = await x.text(); } catch (e) { erros.push({ url: u.replace(SITE, ''), codigo: 0, de: 'sitemap' }); continue; }
      ms.push(Date.now() - t); html.set(u, h); r.visitadas++;
      const c = (h.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
      if (!c) r.sem_canonical++; else if (entidades(c) === u) r.canonical_ok++; else r.canonical_outro++;
      if (!/<title>[^<]{5,}<\/title>/.test(h)) r.sem_titulo++;
      if (!/<meta name="description" content="[^"]{20,}"/.test(h)) r.sem_descricao++;
      if (/hreflang=/.test(h)) r.hreflang++;
      if (/<meta name="robots" content="[^"]*noindex/.test(h)) r.noindex++;
      const base = new URL(u);
      for (const [, a] of h.matchAll(/<(?:a|link|script|img|source)\b[^>]*?\s(?:href|src)="([^"#]+)/g)) {
        let d; try { d = new URL(entidades(a), base); } catch { continue; }
        if (d.origin !== base.origin) continue;
        d.hash = ''; d.search = '';
        if (!enlaces.has(d.href)) enlaces.set(d.href, u.replace(SITE, '') || '/');
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, mira));
  const resto = [...enlaces].filter(([u]) => !html.has(u));
  r.links = enlaces.size;
  const confere = async () => { for (let x; (x = resto.shift());) { const [u, de] = x; try { const k = await pega(u, { method: 'HEAD' }); if (!k.ok) erros.push({ url: u.replace(SITE, ''), codigo: k.status, de }); } catch { erros.push({ url: u.replace(SITE, ''), codigo: 0, de }); } } };
  await Promise.all(Array.from({ length: 8 }, confere));
  vagas = urls.filter((u) => /\/vacancia\/[^/]+\/$/.test(u));
  return { ...r, ms: mediana(ms), erros_n: erros.length, erros: erros.slice(0, 30) };
});

// ---------- JobPosting: campos que Google exige o recomienda ----------
await parte('jobposting', async () => {
  const r = { paginas: 0, com: 0, validas: 0, vencidas: 0, problemas: {} };
  const nota = (m) => { r.problemas[m] = (r.problemas[m] || 0) + 1; };
  for (const u of vagas) {
    const h = html.get(u); if (!h) continue;
    r.paginas++;
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(([, t]) => { try { const x = JSON.parse(t); return Array.isArray(x) ? x : x['@graph'] || [x]; } catch { nota('JSON que não abre'); return []; } });
    const j = ld.find((x) => x['@type'] === 'JobPosting'); if (!j) continue;
    r.com++;
    const faltam = [];
    if (!j.title) faltam.push('sem title'); if (!j.description) faltam.push('sem description'); if (!j.datePosted) faltam.push('sem datePosted');
    if (!j.hiringOrganization?.name && typeof j.hiringOrganization !== 'string') faltam.push('sem hiringOrganization');
    if (!j.jobLocation && !(j.jobLocationType === 'TELECOMMUTE' && j.applicantLocationRequirements)) faltam.push('sem jobLocation');
    if (j.validThrough && new Date(j.validThrough) < new Date()) { r.vencidas++; faltam.push('prazo vencido'); }
    faltam.forEach(nota); if (!faltam.length) r.validas++;
    if (!j.validThrough) nota('recomendado: validThrough'); if (!j.employmentType) nota('recomendado: employmentType'); if (!j.baseSalary) nota('recomendado: baseSalary');
  }
  return r;
});

// ---------- cabeceras ----------
await parte('seguranca', async () => {
  const x = await pega(`${SITE}/`), h = await x.text(), admin = await (await pega(`${SITE}/admin/`)).text();
  const http = await pega(SITE.replace('https:', 'http:') + '/', { redirect: 'manual' }).catch(() => null);
  const robots = await (await pega(`${SITE}/robots.txt`)).text();
  const r = { itens: {
    'HTTPS com HSTS': !!x.headers.get('strict-transport-security'),
    'HTTP redireciona para HTTPS': !!http && http.status >= 300 && http.status < 400 && /^https:/.test(http.headers.get('location') || ''),
    'Política de conteúdo (CSP) na página': /http-equiv="Content-Security-Policy"/.test(h),
    'CSP sem script solto (unsafe-inline)': /script-src (?![^;"]*unsafe-inline)/.test(h),
    'Cabeçalho X-Content-Type-Options': !!x.headers.get('x-content-type-options'),
    'Cabeçalho contra moldura (X-Frame-Options ou frame-ancestors)': !!x.headers.get('x-frame-options') || /frame-ancestors/.test(x.headers.get('content-security-policy') || ''),
    'Painel fora dos buscadores (noindex)': /name="robots" content="noindex/.test(admin) && /Disallow: \/admin\//.test(robots),
    'Painel com CSP própria': /http-equiv="Content-Security-Policy"/.test(admin),
  } };
  try {
    const o = await (await pega(`https://observatory-api.mdn.mozilla.net/api/v2/scan?host=${new URL(SITE).host}`, { method: 'POST' })).json();
    if (o.grade) r.observatory = { nota: o.grade, pontos: o.score, falhas: o.tests_failed };
  } catch { /* sin Observatory hoy */ }
  return r;
});

// ---------- W3C ----------
const PAGINAS = ['/', '/vacancias.html', '/guia.html', '/empresas.html', '/enviar-curriculum.html', '/crear-curriculum.html'];
// El validador oficial en línea rechaza a GitHub Actions (403): se usa el mismo programa (Nu Html Checker, vnu-jar) en la máquina.
await parte('w3c', async () => {
  const { createRequire } = await import('node:module'), { mkdtemp } = await import('node:fs/promises'), { tmpdir } = await import('node:os');
  const jar = String(createRequire(import.meta.url)('vnu-jar')), dir = await mkdtemp(join(tmpdir(), 'w3c-')), arq = [];
  for (const [i, p] of PAGINAS.entries()) { const r = await pega(SITE + p); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); arq.push(join(dir, `${i}.html`)); await writeFile(arq[i], await r.text()); }
  const sale = execFileSync('sh', ['-c', 'exec java -jar "$@" 2>&1 >/dev/null', 'sh', jar, '--format', 'json', '--exit-zero-always', ...arq], { encoding: 'utf8', maxBuffer: 2e7, timeout: 90000 });
  const todos = JSON.parse(sale.slice(sale.search(/^\{/m))).messages.filter((x) => !/Content Security Policy/.test(x.message));   // la copia local no tiene la dirección del sitio
  return PAGINAS.map((p, i) => { const m = todos.filter((x) => x.url?.endsWith(`/${i}.html`)), er = m.filter((x) => x.type === 'error'); return { pag: p, erros: er.length, avisos: m.length - er.length, exemplos: [...new Set(er.map((x) => x.message))].slice(0, 5) }; });
});

// ---------- navegadores y axe ----------
const comVaga = [...PAGINAS, ...(vagas[0] ? [vagas[0].replace(SITE, '')] : [])];
await parte('navegadores', async () => {
  const pw = await import('playwright').then((m) => m.default || m), { readFileSync } = await import('node:fs'), { createRequire } = await import('node:module');
  let axeJs = null; try { axeJs = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'); } catch { problemas.push('axe-core no instalado'); }
  const out = [], axe = [];
  for (const nome of ['chromium', 'firefox', 'webkit']) {
    let b; try { b = await pw[nome].launch(); } catch { problemas.push(`${nome}: no se pudo abrir`); continue; }
    const r = { nome, paginas: 0, erros: [] };
    const ctx = await b.newContext({ bypassCSP: nome === 'chromium', userAgent: undefined, locale: 'es-PY', viewport: { width: 390, height: 844 } });
    for (const p of comVaga) {
      const g = await ctx.newPage();
      g.on('pageerror', (e) => r.erros.push({ pag: p, msg: String(e.message).slice(0, 160) }));
      g.on('console', (m) => { if (m.type() === 'error') r.erros.push({ pag: p, msg: m.text().slice(0, 160) }); });
      try {
        await g.goto(SITE + p, { waitUntil: 'load', timeout: 45000 }); await g.waitForTimeout(1500); r.paginas++;
        if (nome === 'chromium' && axeJs) {
          await g.evaluate(axeJs);
          const v = await g.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then((x) => ({ passam: x.passes.length, rever: x.incomplete.length, violacoes: x.violations.map((y) => ({ id: y.id, impacto: y.impact, ajuda: y.help, n: y.nodes.length })) })));
          axe.push({ pag: p, ...v });
        }
      } catch (e) { r.erros.push({ pag: p, msg: `não abriu: ${String(e.message).slice(0, 100)}` }); }
      await g.close();
    }
    await b.close(); r.erros_n = r.erros.length; r.erros = r.erros.slice(0, 15); out.push(r);
  }
  if (axe.length) dados.axe = axe;
  if (!out.length) throw new Error('ningún navegador abrió');
  return out;
});

// ---------- Lighthouse ----------
let chrome = null;
const VOLTAS = Number(process.env.MEDIR_VOLTAS) || 3;   // en el celular vale la medición del medio
async function farol(url, disp, { completo = true } = {}) {
  const [{ default: lighthouse, desktopConfig }, chromeLauncher] = await Promise.all([import('lighthouse'), import('chrome-launcher')]);
  chrome ||= await chromeLauncher.launch({ chromePath: process.env.CHROME_PATH, chromeFlags: ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage'] });
  // El nombre «lighthouse» en el navegador evita que estas visitas entren en las estadísticas del sitio.
  const r = await lighthouse(url, { port: chrome.port, output: 'json', logLevel: 'error', ...(completo ? { emulatedUserAgent: UA } : { onlyCategories: ['performance'] }) }, disp === 'computador' ? desktopConfig : undefined);
  const l = r.lhr, n = (k) => (l.categories[k]?.score == null ? null : Math.round(l.categories[k].score * 100)), v = (k) => l.audits[k]?.numericValue ?? null;
  if (l.runtimeError) throw new Error(l.runtimeError.code);
  return { disp, perf: n('performance'), ...(completo ? { a11y: n('accessibility'), bp: n('best-practices'), seo: n('seo'), falhas: ['accessibility', 'seo', 'best-practices'].flatMap((c) => l.categories[c].auditRefs.filter((a) => l.audits[a.id].score === 0 && a.weight > 0).map((a) => l.audits[a.id].title)).slice(0, 12) } : {}),
    lcp: Math.round(v('largest-contentful-paint')), cls: Math.round(v('cumulative-layout-shift') * 1000) / 1000, tbt: Math.round(v('total-blocking-time')), peso: Math.round(v('total-byte-weight') / 1024), ttfb: Math.round(v('server-response-time')) };
}
await parte('lighthouse', async () => {
  const out = [];
  for (const p of ['/', '/vacancias.html', ...comVaga.slice(-1)]) for (const d of ['celular', 'computador']) {
    const voltas = []; for (let i = 0; i < (d === 'celular' ? VOLTAS : 1); i++) voltas.push(await farol(SITE + p, d));
    voltas.sort((a, b) => a.perf - b.perf); out.push({ pag: p.startsWith('/vacancia/') ? 'página de vaga' : p, ...voltas[Math.floor(voltas.length / 2)] });
  }
  return out;
});

// ---------- textos sin traducir ----------
await parte('i18n', async () => {
  const chaves = new Map();
  const nota = (t, f) => { const k = entidades(t).trim(); if (k && /[a-záéíóúñ]{2}/i.test(k) && !chaves.has(k)) chaves.set(k, f); };
  const anda = async (d) => { for (const e of await readdir(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) { if (e.name !== 'admin') await anda(f); } else if (e.name.endsWith('.html')) {
    const h = await readFile(f, 'utf8');
    for (const [, t] of h.matchAll(/<[a-z0-9]+\b[^>]*\sdata-i18n(?:="")?(?=[\s>])[^>]*>([^<{]*)</g)) nota(t, e.name);
    for (const [at, da] of [['placeholder', 'ph'], ['aria-label', 'aria'], ['alt', 'alt'], ['title', 'title']]) for (const [tag] of h.matchAll(new RegExp(`<[^>]*\\sdata-i18n-${da}\\b[^>]*>`, 'g'))) { const m = tag.match(new RegExp(`\\s${at}="([^"{]*)"`)); if (m) nota(m[1], e.name); }
  } else if (e.name.endsWith('.js') && !/^(admin|pt\.js|demo-data|api\.js)/.test(e.name)) {
    const j = await readFile(f, 'utf8');
    for (const [, , t] of j.matchAll(/(?<![\w.$])(t|I)\('((?:[^'\\\n]|\\.)+)'\)/g)) nota(t.replace(/\\'/g, "'"), e.name);
  } } };
  await anda(new URL('../src', import.meta.url).pathname);
  const faltam = [...chaves].filter(([k]) => PT[k] === undefined);
  return { chaves: chaves.size, dicionario: Object.keys(PT).length, faltam_n: faltam.length, faltam: faltam.slice(0, 30).map(([texto, onde]) => ({ texto: texto.slice(0, 120), onde })), pt_proprias: [...html.keys()].filter((u) => u.startsWith(`${SITE}/pt/`)).length };
});

// ---------- dependencias y corridas ----------
await parte('dependencias', async () => {
  let s; try { s = execFileSync('npm', ['audit', '--json', '--omit=dev'], { encoding: 'utf8', maxBuffer: 1e7 }); } catch (e) { s = e.stdout; }
  const v = JSON.parse(s).metadata?.vulnerabilities; if (!v) throw new Error('npm audit sin respuesta');
  return { criticas: v.critical, altas: v.high, moderadas: v.moderate, baixas: v.low };
});
if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) await parte('actions', async () => {
  const api = async (p) => { const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/${p}`, { headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } }); if (!r.ok) throw new Error(`GitHub ${r.status}`); return r.json(); };
  const out = [], desde = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  for (const w of (await api('workflows?per_page=100')).workflows.filter((x) => x.state === 'active' && x.path.startsWith('.github/'))) {
    const conta = async (st) => (await api(`workflows/${w.id}/runs?status=${st}&created=%3E%3D${desde}&per_page=1`));
    const [ok, falha, todas] = [await conta('success'), await conta('failure'), await api(`workflows/${w.id}/runs?status=completed&per_page=1`)];
    const u = todas.workflow_runs[0];
    if (u) out.push({ nome: w.name, ok: ok.total_count, falhas: falha.total_count, ultima: u.created_at, conclusao: u.conclusion });
  }
  return out;
});

// ---------- guardar ----------
const lh = dados.lighthouse || [], media = (k, d) => { const l = lh.filter((x) => (!d || x.disp === d) && x[k] != null); return l.length ? Math.round(l.reduce((s, x) => s + x[k], 0) / l.length) : null; };
dados.resumo = { perf: media('perf', 'celular'), perf_computador: media('perf', 'computador'), a11y: media('a11y'), bp: media('bp'), seo: media('seo'), ms: dados.rastreio?.ms ?? null, erros: dados.rastreio?.erros_n ?? null };

let db = null;
if (process.env.SUPABASE_DB_URL) {
  const { default: pg } = await import('pg');
  db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: process.env.SUPABASE_DB_URL.includes('localhost') ? false : { rejectUnauthorized: false } });
  await db.connect();
}
// Otros portales: solo la portada, una lectura por semana. La lista está en la base, junto con el resto del comparativo.
const lista = db ? (await db.query(`select dados->'portais' p from relatorio_textos where chave = 'comparativo'`)).rows[0]?.p || [] : [];
const recente = db && (await db.query(`select 1 from medicoes where dados ? 'concorrentes' and dia > current_date - 6`)).rowCount;
if (lista.length && !recente) await parte('concorrentes', async () => {
  const out = [];
  for (const c of lista) {
    if (!/^https:\/\//.test(c.url || '')) continue;
    if (c.nao_medir) { out.push({ nome: c.nome, motivo: 'não medido: fica fora da leitura automática' }); continue; }
    if (!(await permitido(c.url))) { out.push({ nome: c.nome, motivo: 'o robots.txt do site não permite' }); continue; }
    try { out.push({ nome: c.nome, ...(await farol(c.url, 'celular', { completo: false })) }); } catch (e) { out.push({ nome: c.nome, motivo: `não abriu no teste (${String(e.message).slice(0, 60)})` }); }
  }
  return out;
});
await chrome?.kill();
dados.problemas = problemas;
if (db) {
  // Si una parte falló hoy pero ya había salido bien en otra corrida del mismo día, se conserva.
  await db.query(`insert into medicoes (dia, dados) values ((now() at time zone 'America/Asuncion')::date, $1) on conflict (dia) do update set dados = medicoes.dados || excluded.dados, atualizado_em = now()`, [JSON.stringify(dados)]);
  await db.query(`delete from medicoes where dia < current_date - 400`);
  await db.end();
} else await writeFile('medicion.json', JSON.stringify(dados, null, 1));
console.log(JSON.stringify({ resumo: dados.resumo, problemas }));
process.exit(0);
