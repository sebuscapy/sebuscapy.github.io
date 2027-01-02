// Robô de vacancias de Se Busca PY: corre en GitHub Actions (gratis), sin depender de nadie.
// Lee fuentes públicas que lo permiten (respeta robots.txt), arma cada vacancia con un texto propio
// (nunca copia la descripción) y la carga en la base. Después abre cada anuncio y una IA gratis escribe un resumen propio
// con las tareas y los requisitos (función texto-vaga); si no puede, queda el texto corto y se intenta en otra corrida. Tiene memoria: antes de empezar lee las reglas de
// robo_regras (lo que Claude y el equipo le enseñaron y lo que aprendió solo de las correcciones),
// y al terminar deja en robo_execucoes lo que hizo y lo que no entendió, para que Claude le enseñe.
//
// Uso: SUPABASE_DB_URL=... node scripts/robo-vagas.mjs        (ROBO_ENSAIO=true: no escribe vacancias)
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { MINIMO } from '../src/assets/js/calculo.js';
import { permitido, UA } from './robots.mjs';
import { cerrarNavegador, enlaceEmpleo, huella, leerSitio, recorte } from './pagina-empresa.mjs';
import { avisarEquipe, avisoResultado } from './avisa-equipe.mjs';
import { profesor } from './professor-pedir.mjs';
import { deHimalayas, textoAnuncio, urlHimalayas } from './texto-anuncio.mjs';

const ENSAIO = process.env.ROBO_ENSAIO === 'true';
const DIAS = Number(process.env.ROBO_DIAS ?? 20);          // antigüedad máxima de la vacancia
const MAX_TOTAL = Number(process.env.ROBO_MAX ?? 150);      // vacancias nuevas por corrida
const MAX_EMPRESAS = Number(process.env.ROBO_MAX_EMPRESAS ?? 100);  // ídem, para los sitios propios de las empresas (cuenta aparte)
const DIAS_EMPRESA = 90;                                    // en el sitio de la empresa, lo que sigue en la lista sigue abierto
const SOLO_TEXTOS = process.env.ROBO_SO_TEXTOS === 'true';    // no busca vacancias nuevas: solo mejora los textos
const MAX_TEXTOS = Number(process.env.ROBO_TEXTOS || (ENSAIO ? 20 : 200));   // resúmenes con IA por día (cada uno usa 2 a 4 pedidos del cupo gratis)
const PAUSA_IA_MS = 9000;                                   // el cupo gratis permite 15 pedidos por minuto
const SITIOS_IA = process.env.ROBO_SITIOS_IA !== 'false';      // páginas de empresas sin datos ordenados: las lee el profesor (Gemini)
const MAX_REVISTOS = Number(process.env.ROBO_REVISTOS ?? 10);   // sitios sin página de empleo que se vuelven a mirar por corrida
const PAUSA_MS = Number(process.env.ROBO_PAUSA_MS ?? 2500); // entre pedidos al mismo sitio
const AREAS = ['Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila', 'Salud', 'Educación', 'Construcción', 'Gastronomía y turismo', 'Otros'];

const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: process.env.SUPABASE_DB_URL?.includes('localhost') ? false : { rejectUnauthorized: false } });
await db.connect();
const q = (sql, p = []) => db.query(sql, p).then((r) => r.rows);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const exec = (await q(`insert into robo_execucoes (modo) values ($1) returning id`, [ENSAIO ? 'ensaio' : 'real']))[0].id;
const resumo = {}, pendentes = [], erros = [];
const ia = profesor(q, { max: 70 });
// Lo que el panel muestra en vivo. Si no se puede escribir, la búsqueda sigue igual.
const avance = { fase: 'lendo', feitos: 0, total: 0, agora: null, sitios: [] };
const avisa = (o = {}) => q(`update robo_execucoes set andamento = $2, erros = $3 where id = $1`, [exec, JSON.stringify(Object.assign(avance, o, { em: new Date().toISOString() })), erros.slice(0, 100)]).catch(() => {});
const conta = (fonte, k, n = 1) => { resumo[fonte] ||= {}; resumo[fonte][k] = (resumo[fonte][k] || 0) + n; };

// ---------------------------------------------------------------- memoria
const regras = await q(`select id, tipo, padrao, valor from robo_regras where ativo`);
const usadas = new Set();
const regra = (tipo) => regras.filter((r) => r.tipo === tipo);
const mapa = (tipo) => new Map(regra(tipo).map((r) => [r.padrao, r]));
const AREA_TITULO = mapa('area_titulo'), CIDADE = mapa('cidade'), TITULO = mapa('titulo'), IGN_EMPRESA = mapa('ignorar_empresa');
const re = (s) => { try { return new RegExp(s, 'i'); } catch { erros.push(`regla con expresión inválida: ${s}`); return null; } };
const AREA_RE = regra('area').map((r) => ({ r, re: re(r.padrao) })).filter((x) => x.re);
const IGN_TITULO = regra('ignorar_titulo').map((r) => ({ r, re: re(r.padrao) })).filter((x) => x.re);
const FONTES_OFF = new Set(regra('fonte_off').map((r) => r.padrao));
const usa = (r) => r && usadas.add(r.id);

// Sitios propios de las empresas: las que faltan en la tabla se agregan; lo que ya está (revisado por Claude o el equipo) no se toca.
try {
  const sitios = JSON.parse(await readFile(new URL('../data/empresas-sitios.json', import.meta.url), 'utf8'));
  await q(`insert into empresas_sitios (empresa, sitio, vacancias, lectura, nota, revisado_em) select e, s, v, l, n, case when l <> 'pendiente' then now() end
    from jsonb_to_recordset($1) x(empresa text, sitio text, vacancias text, lectura text, nota text), lateral (select x.empresa e, x.sitio s, x.vacancias v, x.lectura l, x.nota n) y on conflict (empresa) do nothing`, [JSON.stringify(sitios)]);
} catch (err) { erros.push(`lista de empresas: ${err.message}`); }

const cidades = (await q(`select name from cities`)).map((r) => r.name);
const CIDADE_POR_NORM = new Map(cidades.map((c) => [norm(c), c]));

// Lo que ya está en la base (45 días): mismo enlace o mismo cargo+empresa+ciudad no entra de nuevo.
const ja = await q(`select source_url, title, source_company, city, lower(title)||'|'||lower(coalesce(source_company,''))||'|'||lower(city) k from jobs where created_at > now() - interval '45 days' or status = 'published'`);
const URLS = new Set(ja.map((r) => r.source_url).filter(Boolean)), CHAVES = new Set(ja.map((r) => r.k));
// La misma vacancia puede venir de LinkedIn con otro nombre de empresa («Grupo Chacomer» / «Chacomer»): mismo cargo y ciudad + una palabra propia en común.
const GENERICAS = new Set('banco grupo cooperativa empresa compania paraguay paraguaya paraguayo del de la el los las sa saeca srl seguros shopping supermercado supermercados casa laboratorio laboratorios universidad sanatorio frigorifico'.split(' '));
const palavras = (e) => norm(e).split(' ').filter((w) => w.length > 2 && !GENERICAS.has(w));
const MESMAS = new Map();
const cargoBase = (t) => norm(limpaSucursal(String(t).replace(/\/(?:a|o|as|os|ra)\b|\((?:a|o|as|os)\)/gi, '')));   // «Vendedor/a de Motos - CDE» = «Vendedor de Motos»
const anota = (titulo, empresa, cidade) => { const k = `${cargoBase(titulo)}|${norm(cidade)}`; MESMAS.set(k, [...(MESMAS.get(k) || []), ...palavras(empresa)]); };
const repetida = (titulo, empresa, cidade) => { const ya = MESMAS.get(`${cargoBase(titulo)}|${norm(cidade)}`) || []; return palavras(empresa).some((w) => ya.includes(w)); };

// ---------------------------------------------------------------- robots.txt y pedidos
const ultimo = new Map();
const paginas = new Map();   // páginas ya leídas en esta corrida: el resumen no las pide de nuevo
async function baixar(url) {
  if (paginas.has(url)) return paginas.get(url);
  if (!(await permitido(url))) throw Object.assign(new Error(`robots.txt no permite ${url}`), { robots: true });
  const host = new URL(url).host, espera = (ultimo.get(host) || 0) + (host === 'py.mipleo.com' ? 7000 : PAUSA_MS) - Date.now();
  if (espera > 0) await sleep(espera);
  ultimo.set(host, Date.now());
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-PY,es;q=0.9' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${url}`);
  const h = await r.text(); paginas.set(url, h);
  return h;
}
const txt = (h) => String(h ?? '').replace(/<!--.*?-->/gs, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#(x[0-9a-f]+|\d+);/gi, (m, n) => { const c = /^x/i.test(n) ? parseInt(n.slice(1), 16) : +n; return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ' '; }).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// «hace 7 h», «ayer», «hace 5 días», «hace 2 semanas», «24 dic» → días de antigüedad (aprox.)
function diasDesde(rel) {
  const s = norm(rel);
  if (/hora|min|\bh\b|hoy|recien/.test(s)) return 0;
  if (/ayer/.test(s)) return 1;
  let m = s.match(/(\d+)\s*dia/); if (m) return +m[1];
  m = s.match(/(\d+)\s*semana/); if (m) return 7 * m[1];
  m = s.match(/(\d+)\s*mes/); if (m) return 30 * m[1];
  if (/semana/.test(s)) return 7;
  if (/mes/.test(s)) return 30;
  return null;
}

// ---------------------------------------------------------------- fuentes
// Busco Trabajo Paraguay: tarjetas en /ofertas?pagina=N (robots.txt permite /ofertas y prohíbe /ofertas/*/ir, que no se lee).
async function* buscoTrabajo(fonte) {
  for (let pag = 1; pag <= (fonte.paginas || 10); pag++) {
    const h = await baixar(`https://buscotrabajoparaguay.com/ofertas${pag > 1 ? `?pagina=${pag}` : ''}`);
    const cards = h.split('<article class="of-tarjeta"').slice(1);
    if (!cards.length) break;
    let velhas = 0;
    for (const c of cards) {
      const a = c.match(/class="of-enlace" href="(\/ofertas\/[^"]+)">([\s\S]*?)<\/a>/); if (!a) continue;
      const datos = [...c.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => txt(x[1]));
      const dias = diasDesde(datos[datos.length - 1] || '');
      if (dias != null && dias > DIAS) { velhas++; continue; }
      const url = 'https://buscotrabajoparaguay.com' + a[1];
      yield {
        url, titulo: txt(a[2]), empresa: txt((c.match(/class="of-empresa">([\s\S]*?)<\/p>/) || [])[1]),
        cidade: datos[0] || '', modalidade: datos.find((d) => /presencial|remoto|h[ií]brido/i.test(d)) || '',
        dias, apply: url + '/ir', origem: txt((c.match(/class="of-origen">([\s\S]*?)<\/span>/) || [])[1]),
      };
    }
    if (velhas === cards.length) break;   // página entera con vacancias viejas: no hace falta seguir
  }
}

// Fuentes con datos estructurados (schema.org JobPosting): lista de enlaces + página de cada vacancia.
function jobPosting(h) {
  for (const m of h.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]);
      const todos = [j, ...(Array.isArray(j) ? j : []), ...(j['@graph'] || [])].flat();
      const jp = todos.find((x) => x && (x['@type'] === 'JobPosting' || (Array.isArray(x['@type']) && x['@type'].includes('JobPosting'))));
      if (jp) return jp;
    } catch { /* JSON roto: se ignora */ }
  }
  return null;
}
// Jornada completa por menos que el salario mínimo (el mismo valor de la calculadora del sitio).
function pagaMenos(jp) {
  const s = jp.baseSalary, v = s?.value ?? {}, n = Number(v.maxValue ?? v.value ?? v.minValue ?? (typeof v === 'object' ? NaN : v));
  return /^(PYG|GS)/i.test(s?.currency || v.currency || '') && /^(MONTH|)$/i.test(v.unitText || '') && n > 100000 && n < MINIMO && !/PART/i.test([jp.employmentType].flat().join());
}
async function* jsonld(fonte) {
  const vistos = new Set();
  for (const lista of fonte.listas || [fonte.sitemap]) {
    const h = await baixar(lista);
    const base = new URL(lista).origin, padrao = new RegExp(fonte.enlace);
    let enlaces;
    if (fonte.sitemap) {
      // sitemap.xml: vacancias cambiadas en los últimos DIAS días, las más nuevas primero
      enlaces = [...h.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({ loc: (m[1].match(/<loc>([^<]+)<\/loc>/) || [])[1], mod: (m[1].match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] }))
        .filter((x) => x.loc && padrao.test(new URL(x.loc).pathname) && (!x.mod || Date.now() - Date.parse(x.mod) <= DIAS * 864e5))
        .sort((a, b) => (b.mod || '').localeCompare(a.mod || '')).map((x) => x.loc);
    } else {
      enlaces = [...new Set([...h.matchAll(/href="([^"#]+)"/g)].map((m) => m[1]).filter((u) => padrao.test(u)))];
    }
    for (const e of enlaces.slice(0, fonte.max || 40)) {
      const url = new URL(e, base).href.split('?')[0];
      if (vistos.has(url) || URLS.has(url)) { conta(fonte.id, 'ya_estaban'); continue; }
      vistos.add(url);
      let jp;
      try { jp = jobPosting(await baixar(url)); } catch (err) { if (/HTTP (403|429)/.test(err.message)) { erros.push(`${fonte.id}: el sitio limitó la lectura; sigue en la próxima corrida`); return; } if (!err.robots) erros.push(`${fonte.id}: ${err.message}`); continue; }
      if (!jp) { conta(fonte.id, 'sin_datos'); continue; }
      const loc = [jp.jobLocation].flat()[0]?.address || jp.hiringOrganization?.address || {};
      const pais = String(loc.addressCountry?.name || loc.addressCountry || jp.applicantLocationRequirements?.name || '').toUpperCase();
      if (pais && !/^(PY|PARAGUAY)$/.test(pais)) { conta(fonte.id, 'fuera_de_paraguay'); continue; }
      const dias = jp.datePosted ? Math.floor((Date.now() - Date.parse(jp.datePosted)) / 864e5) : null;
      const aberta = jp.validThrough && Date.parse(jp.validThrough) > Date.now();
      if (dias != null && dias > DIAS && !(aberta && dias <= 45)) { conta(fonte.id, 'vieja'); continue; }   // más de 20 días solo si el aviso sigue abierto (hasta 45)
      if (jp.validThrough && !aberta) { conta(fonte.id, 'vencida'); continue; }
      if (fonte.minimo && pagaMenos(jp)) { conta(fonte.id, 'menos_que_el_minimo'); continue; }
      yield {
        url: jp.url || url, titulo: txt(jp.title), empresa: txt(jp.hiringOrganization?.name), cidade: loc.addressLocality || loc.addressRegion || '',
        modalidade: jp.jobLocationType === 'TELECOMMUTE' ? 'remoto' : '', dias, validThrough: jp.validThrough, apply: jp.url || url,
      };
    }
  }
}

// Sitio propio de una empresa: lista de vacancias + página de cada una. Entiende schema.org en JSON-LD (Selenios, Bizneo…),
// en microdatos (SuccessFactors) y las páginas de Hiring Room. La lista también dice qué vacancias siguen abiertas.
const fechaSF = (s) => { const d = s ? Date.parse(s) : NaN; return Number.isNaN(d) ? null : new Date(d).toISOString(); };
function microdatos(h) {
  const m = (p) => txt((h.match(new RegExp(`itemprop="${p}"[^>]*content="([^"]*)"`)) || [])[1]);
  const titulo = txt((h.match(/itemprop="title"[^>]*>([\s\S]*?)<\/span>/) || [])[1]) || m('title');
  if (!titulo || !m('datePosted')) return null;
  return { title: titulo, datePosted: fechaSF(m('datePosted')), validThrough: fechaSF(m('validThrough')), jobLocation: { address: { addressLocality: m('addressLocality'), addressRegion: m('addressRegion'), addressCountry: m('addressCountry') } } };
}
function hiringRoom(h) {
  const titulo = txt((h.match(/<meta property='og:title' content='Oportunidad de Empleo: ([^']*)'/) || [])[1]);
  if (!titulo) return null;
  const t = txt(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' '));
  const lugar = [...h.matchAll(/hr-Location-pin[^>]*>\s*<\/i>([\s\S]*?)<\//g)].map((x) => txt(x[1])).find(Boolean) || (t.match(/Actualizar mi perfil.*?Compartir (?:--> )?(.{0,200}?), Paraguay/) || [])[1]?.replace(titulo, '') || '';
  return { title: titulo, dias: diasDesde((t.match(/Hace \d+ (?:horas?|d[ií]as?|semanas?|mes(?:es)?)|Hoy|Ayer/i) || [])[0] || ''), mod: (t.match(/\b(Presencial|Remoto|H[ií]brido)\b/) || [])[0] || '', jobLocation: { address: { addressLocality: lugar, addressCountry: /Paraguay/.test(t) ? 'PY' : '' } } };
}
// «Chofer Corporativo (para Ciudad del Este)»: la ciudad sale del cargo; si nombra dos, vale la primera.
function ciudadEntreParentesis(t) {
  const m = t.match(/^(.*\S)\s*\((?:para|en) ([^()]+)\)$/i); if (!m) return { titulo: t };
  const n = norm(m[2].split(/\s+y\s+|,|\//)[0]).replace(/^ciuad /, 'ciudad '), c = CIDADE_POR_NORM.get(n);
  return c ? { titulo: m[1], ciudad: c } : { titulo: t };
}
async function* sitioEmpresa(fonte) {
  const padrao = new RegExp(fonte.enlace), abiertas = new Set();
  for (const lista of fonte.listas) {
    const h = (await baixar(lista)).replace(/\\\//g, '/').replace(/&amp;/g, '&');
    for (const m of h.matchAll(/["'](https?:\/\/[^"'\s<>\\]+|\/[^"'\s<>\\]+)\\?["']/g)) {
      try { const u = new URL(m[1], lista); u.hash = ''; u.search = ''; if (u.host === new URL(lista).host && padrao.test(u.pathname)) abiertas.add(u.href); } catch { /* no es un enlace */ }
    }
  }
  fonte.abiertas = abiertas;
  conta(fonte.id, 'en_la_lista', abiertas.size);
  for (const url of [...abiertas].slice(0, fonte.max || 120)) {
    if (URLS.has(url)) { conta(fonte.id, 'ya_estaban'); continue; }
    let jp;
    try { const h = await baixar(url); jp = jobPosting(h) || microdatos(h) || hiringRoom(h); } catch (err) { if (!err.robots) erros.push(`${fonte.id}: ${err.message}`); continue; }
    if (!jp) { conta(fonte.id, 'sin_datos'); continue; }
    const loc = [jp.jobLocation].flat()[0]?.address || {};
    const pais = norm(loc.addressCountry?.name || loc.addressCountry);
    if (!fonte.solo_paraguay && !/^(py|pry)$|paraguay/.test(pais)) { conta(fonte.id, pais ? 'fuera_de_paraguay' : 'sin_pais'); continue; }
    const dias = jp.dias ?? (jp.datePosted ? Math.floor((Date.now() - Date.parse(jp.datePosted)) / 864e5) : null);
    if (jp.validThrough && Date.parse(jp.validThrough) < Date.now()) { conta(fonte.id, 'vencida'); continue; }
    if (dias != null && dias > DIAS_EMPRESA) { conta(fonte.id, 'vieja'); continue; }
    const { titulo, ciudad: delCargo } = ciudadEntreParentesis(txt(jp.title));
    yield {
      url, titulo, empresa: fonte.empresa, cidade: delCargo || [loc.addressLocality, loc.addressRegion].filter(Boolean).join(', ') || fonte.ciudad || '',
      modalidade: jp.jobLocationType === 'TELECOMMUTE' ? 'remoto' : (jp.mod || ''), dias, validThrough: jp.validThrough, apply: url, propia: true,
    };
  }
}
// Página de empleo sin datos ordenados: la IA dice qué vacancias abiertas hay (con controles y segunda lectura, en professor-ia).
// Si la página no cambió desde la última vez, vale lo que ya se leyó y no se gasta cupo.
const HOY = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
const esParaguay = (s) => s.solo_paraguay ?? (/\.py$/.test(new URL(s.vacancias).hostname) || /paraguay/i.test(s.vacancias));
// Avisos publicados como imagen: se bajan (con robots.txt y el ritmo de siempre) y los lee Gemini.
async function bajarImagen({ url, alt }) {
  if (!(await permitido(url))) return null;
  await sleep(PAUSA_MS);
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  const mime = (r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || !/^image\/(png|jpeg|webp)$/.test(mime)) return null;
  const b = Buffer.from(await r.arrayBuffer()), m = Date.parse(r.headers.get('last-modified') || '');
  return b.length < 8000 || b.length > 4e6 ? null : { mime, datos: b.toString('base64'), alt, fecha: m ? new Date(m).toISOString().slice(0, 10) : '' };
}
async function leerImagenes(s, imagenes) {
  const ims = (await Promise.all(imagenes.map((x) => bajarImagen(x).catch(() => null)))).filter(Boolean), l = [], descartadas = [];
  for (let i = 0; i < ims.length; i += 4) {
    const r = await ia.preguntar('imagenes', { empresa: s.empresa, hoy: HOY, solo_paraguay: esParaguay(s), imagenes: ims.slice(i, i + 4) });
    if (!r) throw new Error(`la IA no respondió (${ia.uso.ultima || 'cupo de la corrida'})`);
    l.push(...r.vacancias); descartadas.push(...r.descartadas);
  }
  return { vacancias: l, descartadas };
}
const ranura = (t) => norm(t).replace(/ /g, '-').slice(0, 80);
async function leerConIA(s) {
  const pag = await leerSitio(s.vacancias, baixar), h = huella(pag.texto + (pag.imagenes || []).map((x) => ` ${x.url}`).join(''));
  if (s.huella === h && s.leidas) return { pag, vacancias: s.leidas.filter((v) => !v.cierre || v.cierre >= HOY), igual: true };
  if (ia.parada('pagina')) return { pag, vacancias: s.leidas || [], sinCupo: true };
  const r = await ia.preguntar('pagina', { empresa: s.empresa, texto: pag.texto, hoy: HOY, solo_paraguay: esParaguay(s) });
  if (!r) throw new Error(`la IA no respondió (${ia.uso.ultima || 'cupo de la corrida'})`);
  if (!r.vacancias.length && pag.imagenes?.length) { const x = await leerImagenes(s, pag.imagenes); r.vacancias = x.vacancias.map((v) => ({ ...v, enlace: 0 })); r.descartadas = [...(r.descartadas || []), ...x.descartadas]; }
  const veces = new Map(); for (const v of r.vacancias) veces.set(v.enlace, (veces.get(v.enlace) || 0) + 1);
  const vacancias = r.vacancias.map((v) => {
    const u = v.enlace && pag.enlaces[v.enlace], propio = u && veces.get(v.enlace) === 1 && u.replace(/[#?].*$/, '') !== s.vacancias.replace(/[#?].*$/, '');
    return { cargo: v.cargo, ciudad: v.ciudad, pais: v.pais, cierre: v.cierre, url: propio ? u : `${s.vacancias.split('#')[0]}#${ranura(`${v.cargo} ${v.ciudad}`)}`, propio: !!propio, ...(v.texto ? { texto: v.texto } : {}) };
  });
  if (!ENSAIO) await q(`update empresas_sitios set huella = $2, leidas = $3, leido_em = now() where id = $1`, [s.id, h, JSON.stringify(vacancias)]);
  return { pag, vacancias, descartadas: r.descartadas };
}
async function* sitioConIA(fonte) {
  const s = fonte.sitio;
  if (ia.parada('pagina') && !(s.leidas && s.huella)) { conta(fonte.id, 'sin_cupo_de_ia'); return; }   // queda para la próxima corrida
  let lec;
  try { lec = await leerConIA(s); } catch (err) {
    if (err.bloqueado) {   // el sitio no deja leer: queda para Claude, no se insiste
      conta(fonte.id, 'bloqueado');
      if (!ENSAIO) await q(`update empresas_sitios set lectura = 'claude', nota = left('El sitio no deja leer al robô: ' || $2, 500), revisado_em = now() where id = $1`, [s.id, err.message]);
    }
    throw err;
  }
  if (lec.sinCupo) { conta(fonte.id, 'sin_cupo_de_ia'); return; }
  conta(fonte.id, 'en_la_lista', lec.vacancias.length);
  if (lec.igual) conta(fonte.id, 'sin_cambios');
  if (ENSAIO) sitiosVistos.push({ empresa: s.empresa, url: s.vacancias, modo: lec.pag.modo, letras: lec.pag.texto.length, vacancias: lec.vacancias, descartadas: lec.descartadas, muestra: lec.pag.texto.slice(0, 700) });
  // Sigue abierta la que figura en la lista leída o, si la IA la pasó por alto, la que la página todavía nombra.
  const t = norm(lec.pag.texto.replace(/\[\d+\]/g, ' '));
  const antes = await q(`select source_url, ingest_meta->>'titulo' titulo from jobs where status = 'published' and ingest = 'robo' and ingest_meta->>'fonte' = $1`, [fonte.id]);
  fonte.abiertas = new Set([...lec.vacancias.map((v) => v.url), ...antes.filter((a) => a.titulo && ` ${t} `.includes(` ${norm(a.titulo)} `)).map((a) => a.source_url)]);
  fonte.leida = true;
  for (const v of lec.vacancias) {
    if (URLS.has(v.url)) { conta(fonte.id, 'ya_estaban'); continue; }
    let jp = null, texto = '', url = v.url, apply = v.url;
    if (v.propio) {
      try { const h = await baixar(v.url); jp = jobPosting(h) || microdatos(h) || hiringRoom(h); texto = textoAnuncio(h, jp); } catch { /* la página de la vacancia no se pudo leer: alcanza con la lista */ }
      if (!jp && !` ${norm(texto)} `.includes(` ${norm(v.cargo)} `)) { url = `${s.vacancias.split('#')[0]}#${ranura(`${v.cargo} ${v.ciudad}`)}`; if (URLS.has(url)) { conta(fonte.id, 'ya_estaban'); continue; } fonte.abiertas.add(url); texto = ''; }   // el enlace lleva a un formulario
      if (jp?.validThrough && Date.parse(jp.validThrough) < Date.now()) { conta(fonte.id, 'vencida'); continue; }
      if (jp?.datePosted && Date.now() - Date.parse(jp.datePosted) > DIAS_EMPRESA * 864e5) { conta(fonte.id, 'vieja'); continue; }
      const pais = norm([jp?.jobLocation].flat()[0]?.address?.addressCountry?.name || [jp?.jobLocation].flat()[0]?.address?.addressCountry);
      if (pais && !/^(py|pry)$|paraguay/.test(pais)) { conta(fonte.id, 'fuera_de_paraguay'); continue; }
    }
    if (!esParaguay(s) && !/paraguay|^py$/i.test(v.pais) && !/paraguay/i.test(`${jp ? JSON.stringify(jp.jobLocation ?? '') : ''} ${texto}`)) { conta(fonte.id, 'fuera_de_paraguay'); continue; }   // portal mundial: tiene que decir Paraguay
    texto ||= v.texto || recorte(lec.pag.texto, v.cargo);
    const loc = [jp?.jobLocation].flat()[0]?.address || {};
    const { titulo, ciudad: delCargo } = ciudadEntreParentesis(v.cargo);
    yield { url, titulo, empresa: s.empresa, cidade: delCargo || v.ciudad || [loc.addressLocality, loc.addressRegion].filter(Boolean).join(', ') || s.sede || '', modalidade: '', dias: 0, validThrough: v.cierre || jp?.validThrough, apply, propia: true, texto };
  }
}
const sitiosVistos = [];
const GENERICO = /banco de (talento|dato|cv|curr)|base de datos general|(postulaci[oó]n|candidatura) espont[aá]nea|talent (pool|community)|cv a base|no encontraste/i;   // no es una vacancia

const FONTES = [
  { id: 'buscotrabajo', nome: 'Busco Trabajo Paraguay', tipo: 'buscotrabajo', paginas: 15, max_novas: 120 },
  { id: 'emple', nome: 'emple.app', tipo: 'jsonld', sitemap: 'https://emple.app/sitemap.xml', enlace: '^/vacante/[^/?#]+-\\d+$', max: 80, max_novas: 25 },
  { id: 'toptrabajos', nome: 'TopTrabajos', tipo: 'jsonld', listas: ['https://www.toptrabajos.com/py/empleos'], enlace: '^/py/empleos/[^/?#]+-[A-Za-z0-9]{6,}$', max: 40, max_novas: 20 },
  { id: 'mipleo', nome: 'Mipleo', tipo: 'jsonld', listas: ['https://py.mipleo.com/ofertas-de-trabajo/', ...[2, 3, 4].map((n) => `https://py.mipleo.com/ofertas-de-trabajo?pag=${n}`)], enlace: '^(https://py\\.mipleo\\.com)?/ofertas-de-trabajo/oferta-de-trabajo-en-(?!extranjero)[^/]+/[^/]+-\\d+\\.html$', max: 30, max_novas: 25, minimo: true },
];
for (const r of regra('fonte')) {   // fuentes nuevas enseñadas por Claude: valor = {"nome","tipo":"jsonld","listas":[...],"enlace":"regex"}
  // sitio de una empresa: {"tipo":"empresa","empresa":"Nombre","listas":["URL de la lista"],"enlace":"regex del camino","max_novas":12,"solo_paraguay":true si la empresa publica solo de Paraguay,"ciudad":"si el sitio no la dice","sede":"ciudad de la casa central"}
  try { const f = JSON.parse(r.valor); if (f.tipo === 'empresa' && Array.isArray(f.listas) && f.enlace && f.empresa) { FONTES.push({ ...f, id: r.padrao, nome: `Sitio de ${f.empresa}` }); usa(r); } else if (f.tipo === 'jsonld' && (Array.isArray(f.listas) || f.sitemap) && f.enlace) { FONTES.push({ ...f, id: r.padrao }); usa(r); } else erros.push(`fuente ${r.padrao}: configuración incompleta`); }
  catch { erros.push(`fuente ${r.padrao}: JSON inválido`); }
}

if (SITIOS_IA && !SOLO_TEXTOS) {
  const filas = await q(`select * from empresas_sitios where lectura = any($1) and vacancias is not null order by revisado_em nulls first, id`, [ENSAIO && process.env.ROBO_SITIOS_CLAUDE === 'true' ? ['ia', 'claude'] : ['ia']]);
  for (const s of filas) FONTES.push({ id: `sitio-${s.id}`, nome: `Sitio de ${s.empresa}`.slice(0, 120), tipo: 'ia', sitio: s, empresa: s.empresa, max_novas: 30 });
}

// ---------------------------------------------------------------- interpretar
const AREA_PALAVRAS = [
  ['Compras y logística', /compra|comprador|abastec|suministr|logistic|almac[eé]n|deposit|inventari|stock|comercio exterior|comex|importac|exportac|aduan|despach|chofer|conductor|reparto|repartidor|transporte|flota|supply|procurement|picker|reponedor|montacarg|operador logistic/],
  ['Ventas', /venta|vendedor|comercial|ejecutivo de cuenta|key account|asesor comercial|promotor|telemarketing|closer|business development|\bsdr\b|\bbdr\b|e ?commerce|trade marketing|merchandis|marketing|campa[nñ]a|growth/],
  ['Atención al cliente', /atencion al cliente|cliente|call center|contact center|recepcion|cajer|customer|soporte al cliente|servicio al cliente|anfitri/],
  ['Administración', /administrativ|administracion|contab|contador|auditor|finanz|tesorer|cobranz|factur|recursos humanos|rrhh|talento|seleccion|nomina|payroll|legal|abogad|secretari|asistente ejecutiv|gestor de tramites|tramite|analista financier|impuest|credito/],
  ['Producción y maquila', /produccion|empaque|empaquetad|faena|frigorific|operari|operador de maquina|manufactur|planta|maquila|ensambl|calidad|mantenimiento|mecanic|electricist|tecnico industrial|soldador|tornero|ingenier[oa] de procesos|industrial/],
  ['Tecnología', /desarrollador|developer|programador|software|sistemas|\bti\b|\bit\b|informatic|datos|data|analytics|business intelligence|\bbi\b|devops|cloud|front ?end|back ?end|full ?stack|\bqa\b|tester|ciberseguridad|seguridad informatica|redes|soporte tecnico|helpdesk|\berp\b|\bsap\b|\bux\b|\bui\b|machine learning|inteligencia artificial/],
  ['Salud', /medic|enfermer|farmac|bioquimic|odontolog|kinesiolog|nutricion|psicolog|salud|clinic|laboratorio|visitador medico/],
  ['Educación', /docente|profesor|maestr|educador|tutor|instructor|capacitador|pedagog/],
  ['Construcción', /construccion|obra|arquitect|ingenier[oa] civil|albanil|electricidad de obra|plomer|topograf|capataz/],
  ['Gastronomía y turismo', /cocin|chef|mozo|camarer|barista|gastronom|restaurante|hotel|turismo|bartender|panader|pasteler|reservas|viajes/],
];
function area(titulo) {
  const r1 = AREA_TITULO.get(norm(titulo)); if (r1 && AREAS.includes(r1.valor)) { usa(r1); return { area: r1.valor }; }
  for (const { r, re: x } of AREA_RE) if (x.test(titulo) && AREAS.includes(r.valor)) { usa(r); return { area: r.valor }; }
  const n = norm(titulo);
  for (const [a, x] of AREA_PALAVRAS) if (x.test(n)) return { area: a };
  return { area: 'Otros', duvida: true };
}
function cidade(bruta, remoto) {
  const n = norm(String(bruta).replace(/,?\s*(paraguay|py)\s*$/i, ''));
  const r = CIDADE.get(n);
  if (r) { usa(r); return r.valor === 'ignorar' ? { ignorar: true } : { cidade: r.valor }; }
  if (CIDADE_POR_NORM.has(n)) return { cidade: CIDADE_POR_NORM.get(n) };
  for (const p of String(bruta).split(',').map(norm)) { const x = p !== 'paraguay' && CIDADE.get(p); if (x && x.valor !== 'ignorar') { usa(x); return { cidade: x.valor }; } }   // «Distrito Capital, Región Oriental»
  const partes = n.split(' ');   // «Asunción Centro», «Luque Central» → primera ciudad conocida dentro del texto
  for (let i = partes.length; i > 0; i--) for (let j = 0; j + i <= partes.length; j++) { const c = CIDADE_POR_NORM.get(partes.slice(j, j + i).join(' ')); if (c) return { cidade: c }; }
  if (remoto) return { cidade: 'Asunción' };
  return { cidade: null };
}
// Un cargo escrito todo en mayúsculas pasa a «Cargo normal»; las siglas conocidas quedan como están.
const EN_MAYUSCULAS = new Set('RRHH RMA IT TI BI QA SQL SAP ERP CRM UX UI PHP SEO PYMES CDE PY CEO CNC GPS TIC'.split(' '));
const sinGritar = (t) => { if (t.length < 6 || /\p{Ll}/u.test(t) || EN_MAYUSCULAS.has(t)) return t; const m = t.split(/(?<=[\s/()-])/).map((w) => (EN_MAYUSCULAS.has(w.trim().replace(/[()/,-]/g, '')) ? w : w.toLowerCase())).join(''); return m[0].toUpperCase() + m.slice(1); };
// Saca del cargo lo que no es cargo: «– Híbrido (Asunción, Paraguay)», «- Asunción, Paraguay (Presencial)», «- Curuguaty».
function limpaTitulo(t) {
  let s = t.replace(/^\([^)]{2,20}\)\s*[-–—]?\s*/, '').replace(/\s*[–—-]\s*(h[ií]brido|remoto|presencial)\b.*$/i, '').replace(/\s*\((presencial|remoto|h[ií]brido)\)\s*$/i, '')
    .replace(/\s*[-–—|]\s*[^-–—|]*,\s*paraguay\s*(\([^)]*\))?\s*$/i, '').trim();
  const m = s.match(/^(.*\S)\s*[-–—|]\s*([^-–—|]+)$/);
  if (m && CIDADE_POR_NORM.has(norm(m[2]))) s = m[1];
  return s || t;
}
// «Mecánico de Taller - Madame Lynch», «Vendedor/a de Motos - CDE»: la sucursal o la sigla de la ciudad no es parte del cargo.
const SUCURSAL = /^(casa )?central$|^(cde|mra|sz|encar|pjc|pedro j caballero|fdo de la mora|(\d+|cuatro) mojones|madame lynch|cd \w+)( \d+)?$|^(zona|sucursal|sede|suc|km|agencia|base) |\bkm \d/;
function limpaSucursal(t) {
  const m = t.match(/^(.*\S)\s+[-–—|]\s*([^–—|]+)$/); if (!m) return t;
  const n = norm(m[2]), sinNum = n.replace(/ \d+$/, '');
  return SUCURSAL.test(n) || CIDADE_POR_NORM.has(sinNum) || CIDADE.has(sinNum) ? m[1] : t;
}
// «Vendedor de Motos - Caazapá»: en el sitio de la empresa, la ciudad del cargo vale más que la dirección cargada en el portal.
function cidadeDoTitulo(t, sede) {
  const m = t.match(/\s[-–—|]\s*([^–—|]+)$/); if (!m) return null;
  if (sede && norm(m[1]) === 'casa central') return sede;
  const n = norm(m[1]).replace(/^(zona|sucursal|sede|suc|agencia) /, '').replace(/ \d+$/, ''), r = CIDADE.get(n);
  return CIDADE_POR_NORM.get(n) || SIGLAS[n] || (r && r.valor !== 'ignorar' && n !== 'paraguay' && n !== 'remoto' ? r.valor : null);
}
const semEmpresa = (t, e) => { const i = norm(t).lastIndexOf(' ' + norm(e)); return i > 0 && /^( (sae|sa|saeca|srl))?$/.test(norm(t).slice(i + 1 + norm(e).length)) ? t.replace(new RegExp(`\\s*[-–—|(]?\\s*${e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s.A-Z)]*$`, 'i'), '') || t : t; };   // «… - Central CHACOMER SAE»
const SIGLAS = { cde: 'Ciudad del Este', mra: 'Mariano Roque Alonso', encar: 'Encarnación', pjc: 'Pedro Juan Caballero', 'pedro j caballero': 'Pedro Juan Caballero', 'fdo de la mora': 'Fernando de la Mora' };
const modalidade = (m, titulo) => /remot|teletrab|home office|desde casa/i.test(m + ' ' + titulo) ? 'remoto' : /h[ií]brid/i.test(m + ' ' + titulo) ? 'hibrido' : 'presencial';
const MOD_TXT = { presencial: '', hibrido: ', con modalidad híbrida', remoto: ', con trabajo remoto' };

// ---------------------------------------------------------------- correr
for (const r of ja) anota(r.title, r.source_company, r.city);
let novas = 0, novasEmpresas = 0;
const fechadas = [], inserir = [], sinCiudad = [], daFonte = {};
// Decide qué hacer con una vacancia leída. Devuelve false cuando la fuente ya llegó a su tope en esta corrida.
function procesar(fonte, v, ciudadIA) {
  if (v.propia && GENERICO.test(v.titulo)) { conta(fonte.id, 'no_es_vacancia'); return true; }
  if ((v.propia ? novasEmpresas >= MAX_EMPRESAS : novas >= MAX_TOTAL) || (daFonte[fonte.id] || 0) >= (fonte.max_novas || MAX_TOTAL)) { conta(fonte.id, 'tope_por_corrida'); return false; }
  if (URLS.has(v.url)) { conta(fonte.id, 'ya_estaban'); return true; }
  if (!v.titulo || v.titulo.length < 3) { conta(fonte.id, 'sin_cargo'); return true; }
  const rt = TITULO.get(v.titulo); if (rt) usa(rt);
  const titulo = (rt?.valor || (v.propia ? sinGritar(limpaSucursal(limpaTitulo(semEmpresa(v.titulo, v.empresa)))) : sinGritar(limpaTitulo(v.titulo)))).slice(0, 120);
  const empresa = v.empresa?.slice(0, 120);
  if (!empresa) { conta(fonte.id, 'sin_empresa'); return true; }
  const ie = IGN_EMPRESA.get(norm(empresa).replace(/\b(s ?a ?e ?c ?a|s ?a|s ?r ?l|ltda)\b/g, '').trim()) || IGN_EMPRESA.get(norm(empresa));
  if (ie) { usa(ie); conta(fonte.id, 'empresa_ignorada'); return true; }
  const it = IGN_TITULO.find((x) => x.re.test(titulo)); if (it) { usa(it.r); conta(fonte.id, 'cargo_ignorado'); return true; }
  const mod = modalidade(v.modalidade, v.titulo);
  const dt = v.propia && cidadeDoTitulo(v.titulo, fonte.sede), c = ciudadIA ? { cidade: ciudadIA } : dt ? { cidade: dt } : cidade(v.cidade, mod === 'remoto');
  if (c.ignorar) { conta(fonte.id, 'ciudad_ignorada'); return true; }
  if (!c.cidade) { conta(fonte.id, 'ciudad_desconocida'); sinCiudad.push({ fonte, v, titulo }); return true; }
  const chave = `${titulo.toLowerCase()}|${empresa.toLowerCase()}|${c.cidade.toLowerCase()}`;
  if (CHAVES.has(chave) || (v.propia && repetida(titulo, empresa, c.cidade))) { conta(fonte.id, 'ya_estaban'); return true; }
  const a = area(titulo);
  if (a.duvida) pendentes.push({ tipo: 'area', titulo, empresa, url: v.url });
  const descricao = `${empresa} busca personal para el puesto de «${titulo}»${mod === 'remoto' ? '' : ` en ${c.cidade}`}${MOD_TXT[mod]}. Vacancia publicada en ${v.propia ? 'el sitio de empleo de la propia empresa' : fonte.nome}: las funciones, los requisitos y la postulación están en el anuncio original.`;
  const validade = v.validThrough && Date.parse(v.validThrough) > Date.now() ? new Date(Math.min(Date.parse(v.validThrough), Date.now() + 30 * 864e5)) : new Date(Date.now() + (v.propia ? 21 : Math.max(3, 21 - (v.dias ?? 0))) * 864e5);
  URLS.add(v.url); CHAVES.add(chave); anota(titulo, empresa, c.cidade); if (v.propia) novasEmpresas++; else novas++; daFonte[fonte.id] = (daFonte[fonte.id] || 0) + 1;
  inserir.push({ fonte, v, titulo, empresa, cidade: c.cidade, mod, area: a.area, descricao, validade });
  return true;
}
if (process.env.ROBO_SOLO) FONTES.splice(0, FONTES.length, ...FONTES.filter((f) => process.env.ROBO_SOLO.split(',').includes(f.id)));   // pruebas: solo algunas fuentes
avance.total = SOLO_TEXTOS ? 0 : FONTES.filter((f) => !FONTES_OFF.has(f.id)).length;
const REAL = !ENSAIO && !SOLO_TEXTOS;
// Si alguien pidió esta búsqueda en el panel, le avisa al celular que empezó; las del horario avisan solo el resultado.
if (REAL && (await q(`select 1 from robo_pedidos where pedido_em > now() - interval '15 minutes' limit 1`).catch(() => [])).length) await avisarEquipe(q, { titulo: 'Busca de vagas iniciada', texto: `Lendo ${avance.total} sites. O resultado chega aqui.`, aba: 'robo', grupo: 'busca' });
for (const fonte of SOLO_TEXTOS ? [] : FONTES) {
  if (FONTES_OFF.has(fonte.id)) { conta(fonte.id, 'fuente_desactivada'); continue; }
  const sitio = { id: fonte.id, n: fonte.empresa || fonte.nome || fonte.id }, antesErros = erros.length, antesNovas = inserir.length;
  await avisa({ agora: sitio.n });
  const gen = { buscotrabajo: buscoTrabajo, empresa: sitioEmpresa, ia: sitioConIA }[fonte.tipo]?.(fonte) || jsonld(fonte);
  try {
    for await (const v of gen) { conta(fonte.id, 'leidas'); if (!procesar(fonte, v)) break; }
  } catch (err) {
    erros.push(`${fonte.id}: ${err.message}`);
  }
  // Sitio de empresa leído entero: lo que salió de la lista se cerró; lo que sigue y está por vencer se renueva (hasta 90 días, si el aviso no trae plazo).
  if ((fonte.abiertas?.size || fonte.leida) && !ENSAIO) {
    const lista = [...fonte.abiertas];
    const f = await q(`update jobs set status = 'expired', admin_note = 'robô: salió del sitio de la empresa' where status = 'published' and ingest = 'robo' and ingest_meta->>'fonte' = $1 and not (source_url = any($2)) returning id`, [fonte.id, lista]);
    const n = await q(`update jobs set expires_at = now() + interval '14 days' where status = 'published' and ingest = 'robo' and ingest_meta->>'fonte' = $1 and source_url = any($2) and expires_at < now() + interval '4 days' and created_at > now() - interval '90 days' and ingest_meta->>'plazo' is null returning id`, [fonte.id, lista]);
    if (f.length) { conta(fonte.id, 'cerradas', f.length); fechadas.push(...f); }
    if (n.length) conta(fonte.id, 'renovadas', n.length);
  }
  avance.sitios.push({ ...sitio, h: new Date().toISOString(), novas: inserir.length - antesNovas, lista: resumo[fonte.id]?.en_la_lista, cerradas: resumo[fonte.id]?.cerradas, erro: erros.length > antesErros || undefined });
  avance.feitos++;
}
await avisa({ agora: null, fase: 'conferindo' });

// Ciudad que el robô no entendió: el profesor la busca en el anuncio. Solo vale si el texto la nombra y existe en la lista de ciudades.
// Lo que ya se buscó sin éxito en las últimas corridas no se pregunta de nuevo.
const yaBuscadas = new Set((await q(`select distinct p->>'url' u from (select pendentes from robo_execucoes where modo = 'real' and fim is not null and resumo ? 'professor' order by id desc limit 6) e, jsonb_array_elements(pendentes) p where p->>'tipo' = 'cidade'`)).map((r) => r.u));
for (const x of sinCiudad.filter((x) => yaBuscadas.has(x.v.url))) pendentes.push({ tipo: 'cidade', texto: x.v.cidade, titulo: x.titulo, url: x.v.url });
const porUbicar = sinCiudad.filter((x) => !yaBuscadas.has(x.v.url));
for (let i = 0; i < porUbicar.length; i += 12) {
  const lote = porUbicar.slice(i, i + 12);
  const datos = lote.map(({ v, titulo }, n) => { const h = paginas.get(v.url); return { i: n, cargo: v.titulo || titulo, dato: v.cidade || '', texto: (v.texto || (h ? textoAnuncio(h, jobPosting(h)) : '')).slice(0, 1500) }; });
  const r = await ia.preguntar('ubicar', { vacancias: datos });
  for (const [n, { fonte, v, titulo }] of lote.entries()) {
    const c = CIDADE_POR_NORM.get(norm(r?.ciudades?.find((x) => x.i === n)?.ciudad));
    if (!c) { pendentes.push({ tipo: 'cidade', texto: v.cidade, titulo, url: v.url }); continue; }
    conta(fonte.id, 'ciudad_por_el_profesor'); procesar(fonte, v, c);
    // El dato de la fuente nombraba la ciudad de una forma que el robô no conocía: queda aprendido.
    if (!ENSAIO && norm(v.cidade) && norm(v.cidade).includes(norm(c)) && norm(v.cidade).length <= 80) await q(`insert into robo_regras (tipo, padrao, valor, origem, nota) values ('cidade', $1, $2, 'gemini', 'la encontró en el anuncio') on conflict (tipo, padrao) do nothing`, [norm(v.cidade), c]);
  }
}

// Sitios sin página de empleo conocida: por turnos, mira si ahora tienen una y, si muestra vacancias, pasa a leerla siempre.
if (SITIOS_IA && !SOLO_TEXTOS && !ENSAIO) {
  const turno = ia.parada('pagina') ? [] : await q(`select * from empresas_sitios where lectura in ('pendiente', 'sin_pagina', 'formulario') and (revisado_em is null or revisado_em < now() - interval '30 days') order by revisado_em nulls first, id limit $1`, [MAX_REVISTOS]);
  for (const s of turno) {
    let lectura = s.lectura, vacancias = s.vacancias, nota = s.nota, leidas = null;
    await avisa({ fase: 'procurando', agora: s.empresa });
    try {
      vacancias ||= enlaceEmpleo(await baixar(s.sitio), s.sitio);
      if (!vacancias) { lectura = 'sin_pagina'; nota = 'Sin página de empleo a la vista'; }
      else {
        const l = await leerConIA({ ...s, vacancias, huella: null }); leidas = l.vacancias.length;
        if (leidas) { lectura = 'ia'; nota = `El robô encontró ${leidas} vacancias; las lee desde la próxima corrida`; }
        else { lectura = 'formulario'; nota = 'Tiene página de empleo, sin vacancias a la vista'; }
      }
    } catch (err) {
      if (ia.uso.seguidas || ia.parada('pagina')) break;   // sin IA no se decide nada: queda para la próxima
      lectura = err.bloqueado || err.robots ? 'bloqueado' : lectura; nota = `No se pudo leer: ${err.message}`;
    }
    conta('sitios_revistos', leidas ? 'con_vacancias' : 'sin_vacancias');
    await q(`update empresas_sitios set lectura = $2, vacancias = $3, nota = left($4, 500), revisado_em = now() where id = $1`, [s.id, lectura, vacancias, nota]);
  }
}
await cerrarNavegador();

let cargadas = 0, bloqueadas = 0, revision = 0;
await avisa({ fase: 'publicando', agora: null });
for (const x of inserir) {
  const bloq = (await q(`select job_blocked($1, null, $2, $3, $4) b`, [x.empresa, x.v.apply, x.v.url, x.fonte.nome]))[0].b;
  if (bloq) { bloqueadas++; conta(x.fonte.id, 'lista_no_publicar'); continue; }
  if (ENSAIO) { console.log(`[ensayo] ${x.titulo} | ${x.empresa} | ${x.cidade} | ${x.area} | ${x.v.url}`); conta(x.fonte.id, 'cargaria'); continue; }
  try {
    const r = await q(`insert into jobs (source, status, source_name, source_url, source_company, title, area, city, modality, description, apply_url, expires_at, ingest, ingest_meta)
      values ('daily', 'published', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'robo', $11) returning id, flags`,
      [x.fonte.nome, x.v.url, x.empresa, x.titulo, x.area, x.cidade, x.mod, x.descricao, x.v.apply, x.validade.toISOString(),
       JSON.stringify({ fonte: x.fonte.id, titulo: x.v.titulo, empresa: x.v.empresa, cidade: x.v.cidade, dias: x.v.dias, plazo: x.v.validThrough || undefined })]);
    if (!r.length) { bloqueadas++; conta(x.fonte.id, 'lista_no_publicar'); continue; }
    if (r[0].flags?.length) { await q(`update jobs set status = 'review', admin_note = 'robô: palabras de alerta' where id = $1`, [r[0].id]); revision++; conta(x.fonte.id, 'a_revision'); }
    cargadas++; conta(x.fonte.id, 'cargadas');
  } catch (err) { erros.push(`${x.fonte.id} «${x.titulo}»: ${err.message}`); conta(x.fonte.id, 'error_al_cargar'); }
}

for (const s of avance.sitios) s.pub = (ENSAIO ? resumo[s.id]?.cargaria : resumo[s.id]?.cargadas) || 0;
await avisa({ fase: 'textos', publicadas: cargadas - revision, revisao: revision, publicado_em: new Date().toISOString() });
if (REAL) await avisarEquipe(q, avisoResultado({ publicadas: cargadas - revision, revisao: revision, sitios: avance.sitios, erros: erros.length }));
// Canal de WhatsApp: cuando exista el enlace, avisa que hay un resumen listo para pegar (si no salió otro en las últimas 6 horas).
if (REAL && cargadas > revision && /WHATSAPP_CANAL:\s*'https/.test(await readFile(new URL('../src/assets/js/config.js', import.meta.url), 'utf8'))
  && !(await q(`select 1 from canal_posts where em > now() - interval '6 hours' limit 1`).catch(() => [1])).length) await avisarEquipe(q, { titulo: 'Resumo pronto para o canal', texto: 'Toque para copiar e colar no WhatsApp.', aba: 'canal', grupo: 'canal' });
if (!ENSAIO) await q(`update robo_execucoes set resumo = $2 where id = $1`, [exec, JSON.stringify(resumo)]);   // el panel ya puede decir cuántas entraron

// ---------------------------------------------------------------- resumen de cada vacancia
// Jornada según los datos del propio anuncio (si trae dos distintas, ninguna). Si no viene, la base la busca en el texto.
const jornadaDe = (v) => { const l = [...new Set([v ?? []].flat().map((x) => ({ FULL_TIME: 'completo', PART_TIME: 'medio', TEMPORARY: 'temporal' }[String(x).toUpperCase().trim().replace(/[\s-]/g, '_')])).filter(Boolean))]; return l.length === 1 ? l[0] : null; };
// Toma las publicadas que tienen solo el texto corto (las nuevas primero), lee el anuncio y pide el resumen. LinkedIn no se lee.
const FN = (await readFile(new URL('../src/assets/js/config.js', import.meta.url), 'utf8')).match(/SUPABASE_URL: '([^']+)'/)?.[1];
const muestras = [];
async function resumirAnuncios() {
  const lecciones = regra('licao').filter((r) => /^texto\b/i.test(r.padrao)).map((r) => { usa(r); return r.valor; });
  // El cupo gratis de Gemini se renueva a la medianoche de California.
  const hoy = (await q(`select count(*)::int n from jobs where ((ingest_meta->'texto'->>'em')::timestamptz at time zone 'America/Los_Angeles')::date = (now() at time zone 'America/Los_Angeles')::date`))[0].n;
  const limite = ENSAIO ? MAX_TEXTOS : Math.max(0, MAX_TEXTOS - hoy);
  const filas = await q(`select id, title, source_company, city, modality, source_name, source_url, coalesce(ingest_meta->>'titulo', title) titulo_bruto, coalesce((ingest_meta->'texto'->>'intentos')::int, 0) intentos from (
      select *, row_number() over (partition by source_name order by created_at desc) rn from jobs
      where status = 'published' and source = 'daily' and expires_at > now() and source_url is not null and source_url !~ 'linkedin\.com' and description ~ 'postulación están en el anuncio original'
        and coalesce(ingest_meta->'texto'->>'estado', '') not in ('sin_datos', 'otro_pais', 'alerta') and coalesce((ingest_meta->'texto'->>'intentos')::int, 0) < 3) j
    order by ${ENSAIO ? "title <> 'Operador de Robot', case when source_name = 'Busco Trabajo Paraguay' then rn / 8 else rn end, source_name" : `(source_name = 'Busco Trabajo Paraguay'), created_at desc`} limit $1`, [limite]);
  const DE_IMAGEN = new Map((await q(`select v->>'url' u, v->>'texto' t from empresas_sitios, jsonb_array_elements(case when jsonb_typeof(leidas) = 'array' then leidas else '[]' end) v where v ? 'texto'`).catch(() => [])).map((x) => [x.u, x.t]));
  let seguidos = 0, feitos = 0;
  for (const v of filas) {
    await avisa({ textos: { feitos: feitos++, total: filas.length } });
    let r, texto = '', hi = null, jornada = null;
    const t0 = Date.now();
    try {
      if (v.modality === 'remoto' && v.source_name === 'Busco Trabajo Paraguay') {   // Busco Trabajo muestra solo el comienzo; el aviso entero está en Himalayas
        hi = await baixar(urlHimalayas(v.titulo_bruto, v.source_company)).then((t) => deHimalayas(t, v.titulo_bruto, v.source_company)).catch((err) => { conta('textos', 'himalayas_sin_respuesta'); erros.push(`himalayas: ${err.message}`); return null; });
      }
      if (hi) { texto = hi.texto; jornada = jornadaDe(hi.jornada); }
      else if (DE_IMAGEN.has(v.source_url)) texto = DE_IMAGEN.get(v.source_url);
      else { const h = await baixar(v.source_url), jp = jobPosting(h); texto = textoAnuncio(h, jp); if (v.source_url.includes('#')) texto = recorte(texto, v.titulo_bruto); jornada = jornadaDe(jp?.employmentType); }
      if (hi?.fuera) r = { estado: 'otro_pais', motivo: 'Himalayas no acepta postulantes de Paraguay' };
      else if (texto.length < 80) r = { estado: 'sin_datos', motivo: 'página sin texto' };
      else {
        const [p] = await q(`insert into robo_textos (anuncio) values ($1) returning id`, [JSON.stringify({ titulo: v.title, empresa: v.source_company, ciudad: v.modality === 'remoto' ? '' : v.city, modalidad: v.modality, texto, lecciones })]);
        const resp = await fetch(`${FN}/functions/v1/texto-vaga`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pase: p.id }), signal: AbortSignal.timeout(140000) });
        r = await resp.json().catch(() => ({ estado: 'error', motivo: `HTTP ${resp.status}` }));
        if (r.estado === 'error') {   // la IA gratis se satura por ratos: espera, sigue con otra y vuelve a probar esta al final
          if (++seguidos >= 6) { erros.push(`resúmenes: la IA no responde (${r.motivo})`); break; }
          if (!v.repetida) { v.repetida = true; filas.push(v); }
          await sleep(60000 * Math.min(seguidos, 4));
        } else seguidos = 0;
      }
    } catch (err) { r = { estado: err.robots ? 'sin_datos' : 'sin_pagina', motivo: err.message }; }
    if (r.estado === 'listo' && (await q(`select cardinality(job_flag_words($1)) n`, [`${v.title} ${r.descripcion} ${r.requisitos || ''}`]))[0].n) Object.assign(r, { estado: 'alerta', motivo: 'palabras de riesgo en el texto' });   // palabras de riesgo: lo mira el equipo
    if (hi && r.estado === 'listo') { r.descripcion += ' Aviso publicado en Himalayas (himalayas.app).'; conta('textos', 'de_himalayas'); }
    conta('textos', r.estado);
    if (['otro_pais', 'alerta', 'reprobado', 'sin_pagina'].includes(r.estado)) pendentes.push({ tipo: 'texto', estado: r.estado, motivo: r.motivo || undefined, titulo: v.title, empresa: v.source_company, url: v.source_url });
    if (ENSAIO) muestras.push({ fuente: v.source_name, titulo: v.title, url: v.source_url, texto, ...r });
    else if (r.estado !== 'error') {
      const meta = JSON.stringify({ texto: { estado: r.estado, em: new Date().toISOString(), intentos: v.intentos + 1 } });
      if (r.estado === 'listo') await q(`update jobs set description = $2, requirements = coalesce($3, requirements), apply_url = coalesce($5, apply_url), jornada = coalesce($6, jornada), ingest_meta = coalesce(ingest_meta, '{}') || $4::jsonb where id = $1 and description ~ 'postulación están en el anuncio original'`, [v.id, r.descripcion, r.requisitos, meta, hi?.enlace || null, jornada]);
      else await q(`update jobs set ingest_meta = coalesce(ingest_meta, '{}') || $2::jsonb, jornada = coalesce($3, jornada) where id = $1`, [v.id, meta, jornada]);
    }
    await sleep(Math.max(0, PAUSA_IA_MS - (Date.now() - t0)));
  }
  await q(`delete from robo_textos where criado_em < now() - interval '1 hour'`);
}
try { await resumirAnuncios(); } catch (err) { erros.push(`resúmenes: ${err.message}`); }

if (usadas.size) await q(`update robo_regras set usos = usos + 1, ultimo_uso = now() where id = any($1)`, [[...usadas]]);
await avisa({ fase: SOLO_TEXTOS ? 'pronta' : 'revisando' });
await q(`update robo_execucoes set fim = now(), resumo = $2, pendentes = $3, erros = $4 where id = $1`, [exec, JSON.stringify(ENSAIO ? { ...resumo, muestras, sitios: sitiosVistos } : resumo), JSON.stringify(pendentes.slice(0, 200)), erros.slice(0, 100)]);
console.log(JSON.stringify({ modo: ENSAIO ? 'ensayo' : 'real', cargadas, cerradas: fechadas.length, a_revision: revision, lista_no_publicar: bloqueadas, reglas_usadas: usadas.size, pendientes: pendentes.length, profesor: ia.uso, por_fuente: resumo, errores: erros }, null, 2));
await db.end();
process.exit(erros.length && !cargadas && !ENSAIO ? 1 : 0);
