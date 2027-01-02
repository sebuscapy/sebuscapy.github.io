// Compila el sitio en dist/: arma las páginas con cabecera y pie, genera una página por vacancia
// (con datos para Google y vista previa para WhatsApp), el sitemap y robots.txt.
// Uso: node scripts/build.mjs            (lee vacancias de Supabase)
//      DEMO=1 node scripts/build.mjs     (vacancias de ejemplo, para probar)
import { readFile, writeFile, mkdir, cp, rm, readdir, stat } from 'node:fs/promises';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { jobPageBody, jobJsonLd, esc, SIN_CIUDAD, titleWithPlace, jobText, hasFullDescription, soloRemota, companyPageBody, companySlug, hasCompanyPage, MIN_PAGINA, parecidas, parecidasBody } from '../src/assets/js/job-view.js';
import { canalesPortada, canalesInvitacion } from '../src/assets/js/canales.js';
import { mercadoBody } from '../src/assets/js/mercado-view.js';
import { paginasTrabajo, tituloTrabajo, descripcionTrabajo, trabajoBody, indiceTrabajoBody, migasLd } from '../src/assets/js/trabajo-view.js';
import { renderOgImages } from './og.mjs';
import { revisar, curriculumCards, rubroChips } from '../src/assets/js/curriculum-view.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src'), OUT = join(ROOT, 'dist');
const cfg = await readFile(join(SRC, 'assets/js/config.js'), 'utf8');
const pick = (k) => (cfg.match(new RegExp(`${k}: '([^']*)'`)) || [])[1] || '';
const SITE = (process.env.SITE_URL || pick('SITE_URL')).replace(/\/$/, '');
const BASE_PATH = new URL(SITE + '/').pathname; // '/' en sebuscapy.github.io
const SB_URL = process.env.SUPABASE_URL || pick('SUPABASE_URL');
const SB_KEY = process.env.SUPABASE_ANON_KEY || pick('SUPABASE_ANON_KEY');

const partial = async (n) => readFile(join(SRC, 'partials', n), 'utf8');
const P = { head: await partial('head.html'), header: await partial('header.html'), footer: await partial('footer.html'), flower: await partial('flower.txt'), rosette: await partial('rosette.svg.txt') };

// Empresas que reciben currículums sin publicar vacancias (enviar-curriculum.html)
const CV = revisar(JSON.parse(await readFile(join(ROOT, 'data/empresas-curriculum.json'), 'utf8')));

// Canales de WhatsApp y Telegram: solo enlaces oficiales; vacío = sin botón.
const CFG = await readFile(join(SRC, 'assets/js/config.js'), 'utf8');
const canal = (re, color, texto) => { const u = (CFG.match(re) || [])[1]; return u ? `<a class="btn btn-sm" href="${u}" target="_blank" rel="noopener" style="align-self:flex-start;background:${color};color:#fff" data-i18n>${texto}</a>` : ''; };
const CANAIS = canal(/WHATSAPP_CANAL:\s*'(https:\/\/(?:www\.)?whatsapp\.com\/channel\/[A-Za-z0-9]+)'/, '#0B7A4B', 'Seguinos en WhatsApp') + canal(/TELEGRAM_CANAL:\s*'(https:\/\/t\.me\/[A-Za-z0-9_]+)'/, '#1B6FA8', 'Seguinos en Telegram');

function fill(html, root) {
  return html
    .replaceAll('{{cv_total}}', CV.length).replace('{{cv_rubros}}', () => rubroChips(CV)).replace('{{cv_lista}}', () => curriculumCards(CV))
    .replace('<!--#head-->', P.head).replace('<!--#header-->', P.header).replace('<!--#footer-->', P.footer)
    .replaceAll('<!--#flower-->', P.flower).replaceAll('<!--#rosette-->', P.rosette)
    .replaceAll('href="{{root}}"', `href="${root || './'}"`) // un href vacío solo recarga la página actual
    .replaceAll('{{root}}', root).replaceAll('{{site}}', SITE)
    .replaceAll('{{canales}}', CANAIS).replace('{{canales_portada}}', canalesPortada).replace('{{canales_invitacion}}', canalesInvitacion)
    .replaceAll('{{year}}', new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Asuncion' }).format(new Date()));
}

// Política de contenido (CSP): el navegador solo ejecuta los archivos del sitio, el control contra robots de
// Cloudflare y los pocos scripts escritos en las propias plantillas. GitHub Pages no permite cabeceras, así que va
// en la página. Las huellas salen de la plantilla, antes de insertar texto escrito por las empresas.
function withCsp(html) {
  const hashes = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(([, attrs]) => !/\bsrc=|ld\+json/.test(attrs))
    .map(([, , code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  const csp = [
    "default-src 'self'",
    ["script-src 'self' https://challenges.cloudflare.com", ...hashes].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self'${SB_URL ? ' ' + new URL(SB_URL).origin : ''}${/type="password"/.test(html) ? ' https://api.pwnedpasswords.com' : ''}`,   // lista pública de contraseñas filtradas (senha.js)
    'frame-src https://challenges.cloudflare.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);
}

// Vista previa al compartir (WhatsApp, Facebook, LinkedIn, X): completa lo que la página no declara,
// a partir del <title>, la descripción y la dirección canónica.
function withSocial(html) {
  const get = (re) => (html.match(re) || [])[1] || '';
  const title = get(/<title>([^<]*)<\/title>/), desc = get(/<meta name="description" content="([^"]*)"/);
  const url = get(/<link rel="canonical" href="([^"]*)"/);
  const add = [];
  if (!/property="og:title"/.test(html) && title) add.push(`<meta property="og:title" content="${title}">`);
  if (!/property="og:description"/.test(html) && desc) add.push(`<meta property="og:description" content="${desc}">`);
  if (!/property="og:image"/.test(html)) add.push(`<meta property="og:image" content="${SITE}/assets/img/og-default.png">`);
  if (!/property="og:image:width"/.test(html)) add.push('<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">');
  if (!/property="og:url"/.test(html) && url) add.push(`<meta property="og:url" content="${url}">`);
  if (!/property="og:type"/.test(html)) add.push('<meta property="og:type" content="website">');
  if (!/name="twitter:card"/.test(html)) add.push('<meta name="twitter:card" content="summary_large_image">');
  return add.length ? html.replace('</head>', add.join('\n') + '\n</head>') : html;
}

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p)); else out.push(p);
  }
  return out;
}

async function fetchJobs() {
  if (process.env.DEMO) return (await import('../src/assets/js/demo-data.js')).DEMO_JOBS;
  if (!SB_URL || !SB_KEY) { console.warn('Sin Supabase configurado: no se generan páginas de vacancias.'); return []; }
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${SB_URL}/rest/v1/public_jobs?select=*&order=published_at.desc,id.asc`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, Range: `${from}-${from + 999}` } });
    if (!r.ok) throw new Error(`Supabase respondió ${r.status}: ${await r.text()}`);
    const page = await r.json(); rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const pages = [];
for (const f of await walk(SRC)) {
  const rel = relative(SRC, f);
  if (rel.startsWith('partials') || rel === '_vacancia.html' || rel === '_empresa.html' || rel === '_trabajo.html') continue;
  if (rel.startsWith('assets/js/') && rel.endsWith('.js')) continue;   // el JavaScript lo genera esbuild (más abajo), ya empaquetado
  const dest = join(OUT, rel);
  await mkdir(dirname(dest), { recursive: true });
  if (f.endsWith('.html')) {
    const depth = rel.split('/').length - 1;
    const root = rel === '404.html' ? BASE_PATH : '../'.repeat(depth);
    let html = withCsp(withSocial(fill(await readFile(f, 'utf8'), root)));
    if (rel === 'admin/index.html') html = html.replace('href="../site.webmanifest"', 'href="painel.webmanifest"').replace('apple-touch-icon.png', 'painel-180.png');   // el panel se instala como aplicación aparte
    await writeFile(dest, html);
    if (!/^(404|mis-vacancias|empresa\/panel|empresa\/ingresar|admin\/)/.test(rel)) pages.push(rel === 'index.html' ? '' : rel);
  } else {
    await cp(f, dest);
  }
}

// La biblioteca de Supabase se sirve desde el propio sitio, en la versión fijada en package.json.
await build({
  stdin: { contents: "export { createClient } from '@supabase/supabase-js';", resolveDir: ROOT },
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, logLevel: 'warning',
  banner: { js: '/* @supabase/supabase-js, licencia MIT, https://github.com/supabase/supabase-js */' },
  outfile: join(OUT, 'assets/js/vendor/supabase-js.js'),
});

// El JavaScript de las páginas se empaqueta y minifica: menos archivos y menos peso.
// app.js y vacancia.js también son entradas porque los usan scripts escritos en las plantillas.
await build({
  entryPoints: ['home', 'list', 'vacancia', 'ciudades', 'guia', 'boletin', 'curriculum', 'app', 'admin', 'empresa-ingresar', 'empresa-panel', 'empresa-registro', 'empresa-publica', 'trabajo', 'calculadora', 'mis-vacancias', 'crear-curriculum', 'postularse']
    .map((n) => join(SRC, `assets/js/${n}.js`)),
  outdir: join(OUT, 'assets/js'), bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'es2022',
  minify: true, logLevel: 'warning', chunkNames: 'p-[hash]',
  plugins: [{ name: 'vendor-externo', setup(b) { b.onResolve({ filter: /vendor\/supabase-js\.js$/ }, () => ({ path: './vendor/supabase-js.js', external: true })); } }],
});

// Lectura del currículum (crear-curriculum.html): los programas que leen PDF y fotos se sirven desde el propio sitio y corren en el
// dispositivo de la persona. Solo se bajan cuando alguien elige un archivo; los de reconocer fotos, solo si el archivo es una imagen.
{
  const V = join(OUT, 'assets/vendor/cv'), M = (p) => join(ROOT, 'node_modules', p);
  await mkdir(join(V, 'pdf-wasm'), { recursive: true });
  const { version } = JSON.parse(await readFile(M('pdfjs-dist/package.json'), 'utf8'));
  await cp(M('pdfjs-dist/legacy/build/pdf.worker.min.mjs'), join(V, `pdf.worker-${version}.js`));
  for (const f of ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm', 'jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']) await cp(M(`pdfjs-dist/wasm/${f}`), join(V, 'pdf-wasm', f));
  await cp(M('tesseract.js/dist/worker.min.js'), join(V, 'ocr-worker.js'));
  for (const t of ['', '-simd', '-relaxedsimd']) await cp(M(`tesseract.js-core/tesseract-core${t}-lstm.wasm.js`), join(V, `tesseract-core${t}-lstm.wasm.js`));
  for (const l of ['spa', 'por']) await cp(M(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`), join(V, `${l}.traineddata.gz`));
  await writeFile(join(V, 'LICENCIAS.txt'), 'pdf.js (Mozilla) y tesseract.js, tesseract.js-core: licencia Apache 2.0, https://www.apache.org/licenses/LICENSE-2.0\nDatos de idioma de Tesseract: Apache 2.0, https://github.com/tesseract-ocr/tessdata_best\nfflate: licencia MIT, https://github.com/101arrowz/fflate\n');
}

// Íconos (pestaña, iPhone, Android) a partir del favicon.svg
{
  const { Resvg } = await import('@resvg/resvg-js');
  const svg = await readFile(join(SRC, 'assets/img/favicon.svg'), 'utf8');
  for (const [name, size] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
    await writeFile(join(OUT, 'assets/img', name), new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());
  }
  const painel = svg.replace('fill="#F76707"', 'fill="#10204A"').replaceAll('stroke="#10204A"', 'stroke="#F76707"').replaceAll('<rect x="21" y="25" width="14" height="10" rx="2" fill="#10204A">', '<rect x="21" y="25" width="14" height="10" rx="2" fill="#F76707">').replace('rx="14"', 'rx="0"');
  for (const size of [180, 192, 512]) await writeFile(join(OUT, `assets/img/painel-${size}.png`), new Resvg(painel, { fitTo: { mode: 'width', value: size } }).render().asPng());
  await writeFile(join(OUT, 'admin/painel.webmanifest'), JSON.stringify({
    id: `${BASE_PATH}admin/`, name: 'Painel Se Busca PY', short_name: 'Painel PY', lang: 'pt-BR', start_url: `${BASE_PATH}admin/`, scope: `${BASE_PATH}admin/`, display: 'standalone', theme_color: '#10204A', background_color: '#F7F8FB',
    icons: [192, 512].map((t) => ({ src: `../assets/img/painel-${t}.png`, sizes: `${t}x${t}`, type: 'image/png' })),
  }) + '\n');
  await writeFile(join(OUT, 'site.webmanifest'), JSON.stringify({
    id: BASE_PATH, name: 'Se Busca PY: trabajo en Paraguay', short_name: 'Se Busca PY', description: 'Vacancias de todo el Paraguay. Postularte es gratis.', lang: 'es-PY', start_url: BASE_PATH, scope: BASE_PATH, display: 'standalone', theme_color: '#10204A', background_color: '#F7F8FB',
    icons: [{ src: 'assets/img/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'assets/img/icon-512.png', sizes: '512x512', type: 'image/png' }],
  }) + '\n');
}

// Una página por vacancia
const jobs = await fetchJobs();
// Empresas que no publican acá pero tienen tres anuncios públicos o más: se juntan en una página (con aviso de que no es la oficial).
const publicas = new Map();
for (const j of jobs.filter((x) => !x.verified && !x.confidential && x.company_name && !/confidencial|sin nombre|no informad/i.test(x.company_name))) {
  const slug = companySlug(j.company_name);
  if (!publicas.has(slug)) publicas.set(slug, { name: j.company_name, jobs: [] });
  publicas.get(slug).jobs.push(j);
}
for (const [slug, e] of publicas) {
  if (e.jobs.length < MIN_PAGINA || slug === 'empresa' || jobs.some((j) => hasCompanyPage(j) && companySlug(j.company_name) === slug)) publicas.delete(slug);
  else for (const j of e.jobs) j.pagina_empresa = true;
}
const tpl = withCsp(fill(await readFile(join(SRC, '_vacancia.html'), 'utf8'), '../../'));
const og = await renderOgImages(jobs, OUT).catch((e) => { console.warn('Imágenes para compartir: ' + e.message); return {}; });
// Duas vagas com o mesmo cargo e a mesma cidade teriam o mesmo título no Google: nesses casos o título leva a empresa.
const tituloBase = (j) => titleWithPlace(j).toLowerCase();
const repetidos = jobs.reduce((m, j) => m.set(tituloBase(j), (m.get(tituloBase(j)) || 0) + 1), new Map());
for (const j of jobs) {
  const url = `${SITE}/vacancia/${j.slug}/`;
  const company = j.confidential ? 'Empresa confidencial' : (j.company_name || '');
  const conLugar = titleWithPlace(j);
  const descr = `${conLugar}${company ? ` (${company})` : ''}. ${jobText(j).replace(/\s+/g, ' ').slice(0, 140)}`;
  // Todo se reemplaza en una sola pasada y con una función: así el texto que escribe la empresa nunca se vuelve a
  // interpretar como marcador ({{...}}) ni como patrón de reemplazo ($`, $&).
  const values = {
    title: esc(`${conLugar}${repetidos.get(tituloBase(j)) > 1 && company ? `, ${company}` : ''} | Se Busca PY`),
    description: esc(descr),
    og_title: esc(`Se busca: ${conLugar}`),
    og_image: og[j.slug] ? `${SITE}/${og[j.slug]}` : `${SITE}/assets/img/og-default.png`,
    url,
    jsonld: hasFullDescription(j) && (j.city !== SIN_CIUDAD || soloRemota(j)) ? jobJsonLd(j, SITE) : '',   // Google exige la ciudad
    body: jobPageBody(j, '../../', P.rosette) + parecidasBody(parecidas(j, jobs), '../../'),
  };
  const html = tpl.replace(/\{\{(title|description|og_title|og_image|url|jsonld|body)\}\}/g, (_, k) => values[k]);
  await mkdir(join(OUT, 'vacancia', j.slug), { recursive: true });
  await writeFile(join(OUT, 'vacancia', j.slug, 'index.html'), html.replace('<script type="application/ld+json"></script>\n', ''));
}

// Una página por empresa verificada con vacancias abiertas (empresas/<nombre>/). Las confidenciales no entran.
const porEmpresa = new Map();
for (const j of jobs.filter(hasCompanyPage)) {
  const slug = companySlug(j.company_name);
  if (!porEmpresa.has(slug)) porEmpresa.set(slug, { name: j.company_name, jobs: [] });
  porEmpresa.get(slug).jobs.push(j);
}
const tplEmpresa = withCsp(withSocial(fill(await readFile(join(SRC, '_empresa.html'), 'utf8'), '../../')));
for (const [slug, { name, jobs: list }] of [...porEmpresa, ...publicas]) {
  const publica = publicas.has(slug);
  const url = `${SITE}/empresas/${slug}/`;
  const n = list.length;
  const values = {
    title: esc(`Vacancias de ${name} en Paraguay | Se Busca PY`),
    description: esc(`${n} ${n === 1 ? 'vacancia abierta' : 'vacancias abiertas'} de ${name}${publica ? ' en Paraguay' : ', empresa verificada por Se Busca PY'}: ${list.slice(0, 3).map((j) => titleWithPlace(j)).join(', ')}${n > 3 ? ' y más' : ''}.`),
    url,
    body: companyPageBody(name, list, '../../', url, publica),
  };
  await mkdir(join(OUT, 'empresas', slug), { recursive: true });
  await writeFile(join(OUT, 'empresas', slug, 'index.html'), tplEmpresa.replace(/\{\{(title|description|url|body)\}\}/g, (_, k) => values[k]));
}

// Una página por ciudad y por área con tres vacancias o más, y la lista de todas (trabajo/). Se rehacen en cada publicación.
const paginas = paginasTrabajo(jobs);
const tplTrabajo = await readFile(join(SRC, '_trabajo.html'), 'utf8');
for (const p of [null, ...paginas]) {
  const ruta = p ? p.ruta : 'trabajo/', root = '../'.repeat(ruta.split('/').length - 1);
  const values = {
    title: esc(p ? tituloTrabajo(p) : 'Vacancias por ciudad y por área en Paraguay | Se Busca PY'),
    description: esc(p ? descripcionTrabajo(p) : 'Todas las ciudades y áreas con vacancias de trabajo abiertas hoy en Paraguay. Postularte es gratis.'),
    url: `${SITE}/${ruta}`,
    jsonld: JSON.stringify(migasLd(p, SITE)).replace(/</g, '\\u003c'),
    body: p ? trabajoBody(p, paginas, root) : indiceTrabajoBody(paginas, root, [...porEmpresa, ...publicas].map(([slug, e]) => ({ slug, ...e })).sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name))),
  };
  const html = withCsp(fill(tplTrabajo, root)).replace(/\{\{(title|description|url|jsonld|body)\}\}/g, (_, k) => values[k]);
  await mkdir(join(OUT, ruta), { recursive: true });
  await writeFile(join(OUT, ruta, 'index.html'), withSocial(html));
}

// Retrato del mercado: cuentas con las vacancias abiertas del sitio, al día en cada publicación.
{
  const values = {
    title: 'Retrato del mercado laboral en Paraguay: quién contrata y dónde | Se Busca PY',
    description: esc(`Qué áreas, ciudades y empresas tienen más vacancias abiertas hoy en Paraguay, según ${jobs.length} anuncios reunidos por Se Busca PY.`),
    url: `${SITE}/mercado/`,
    jsonld: JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: 'Retrato del mercado', item: `${SITE}/mercado/` }] }),
    body: mercadoBody(jobs, '../', new Map([...porEmpresa, ...publicas].map(([slug, e]) => [e.name, slug]))),
  };
  await mkdir(join(OUT, 'mercado'), { recursive: true });
  await writeFile(join(OUT, 'mercado/index.html'), withSocial(withCsp(fill(tplTrabajo, '../')).replace(/\{\{(title|description|url|jsonld|body)\}\}/g, (_, k) => values[k])));
}

// sitemap y robots
const today = new Date().toISOString().slice(0, 10);
const urls = [...pages.map((p) => ({ loc: `${SITE}/${p}` })),
  ...jobs.map((j) => ({ loc: `${SITE}/vacancia/${j.slug}/`, lastmod: String(j.updated_at || j.published_at || today).slice(0, 10) })),
  ...['trabajo/', ...paginas.map((p) => p.ruta)].map((r) => ({ loc: `${SITE}/${r}` })),
  { loc: `${SITE}/mercado/` }, ...[...porEmpresa.keys(), ...publicas.keys()].map((slug) => ({ loc: `${SITE}/empresas/${slug}/` }))];
await writeFile(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
// Posts del LinkedIn para el panel: fecha y vacancias de cada uno (un resumen lleva varias).
const publicadas = Object.values(JSON.parse(await readFile(join(ROOT, 'data/linkedin-publicadas.json'), 'utf8').catch(() => '{}')).publicadas || {});
const posts = new Map();
for (const p of publicadas) { if (!p.slug) continue; const k = p.resumo || p.slug; if (!posts.has(k)) posts.set(k, { em: p.em || null, ...(p.resumo ? { resumo: p.resumo } : {}), slugs: [] }); posts.get(k).slugs.push(p.slug); }
await writeFile(join(OUT, 'admin/linkedin.json'), JSON.stringify([...posts.values()]));
await writeFile(join(OUT, 'robots.txt'), `User-agent: *\nDisallow: /admin/\nDisallow: /empresa/panel.html\nSitemap: ${SITE}/sitemap.xml\n`);
await writeFile(join(OUT, '.nojekyll'), '');
console.log(`Listo: ${pages.length} páginas, ${jobs.length} vacancias, ${porEmpresa.size + publicas.size} páginas de empresa, ${paginas.length} páginas por ciudad y área, ${Object.keys(og).length} imágenes para compartir.`);
