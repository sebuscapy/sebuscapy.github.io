// Conferencia diaria: abre el anuncio original de cada vacancia reunida de otros sitios y vence las que ya se cerraron.
// Corre en GitHub Actions (gratis), sin depender de nadie. LinkedIn no se lee: sus términos no lo permiten.
// Solo vence con una señal clara: la página ya no existe (404/410), el sitio mandó a otra página, el plazo del aviso
// pasó o el propio aviso dice que se cerró. Ante una duda o un error del sitio, la vacancia queda como está.
//
// Uso: SUPABASE_DB_URL=... node scripts/conferir-anuncios.mjs     (CONFERIR_ENSAIO=true: no cambia nada)
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { permitido, UA } from './robots.mjs';

const PAUSA_MS = Number(process.env.CONFERIR_PAUSA_MS ?? 2500);   // entre pedidos al mismo sitio
const MINUTOS = Number(process.env.CONFERIR_MINUTOS ?? 40);       // lo que no entra hoy va primero mañana
const FRENO = 0.5;                                                // si más de la mitad de un sitio «se cerró», algo cambió en el sitio: no se toca
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plano = (h) => String(h ?? '').replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toLowerCase();

// Frases enteras que solo aparecen en un aviso cerrado (sin tildes, en minúsculas).
const CERRADA = /\b(?:est[ea] |la |el )?(?:oferta|vacante|vacancia|aviso|anuncio|empleo|puesto|convocatoria|busqueda)(?: de (?:trabajo|empleo))? (?:ya )?(?:(?:no esta|no se encuentra) (?:a la vista|disponible|activ[oa]|vigente|abiert[oa])|(?:esta|fue|ha sido|se encuentra) (?:cerrad[oa]|finalizad[oa]|vencid[oa]|expirad[oa]|cubiert[oa])|(?:expiro|vencio|finalizo|ha expirado|ha finalizado|ha vencido))\b/;

function plazo(h) {   // validThrough del JobPosting, si el aviso lo trae
  for (const m of h.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]);
      const jp = [j, ...(Array.isArray(j) ? j : []), ...(j['@graph'] || [])].find((x) => x && [x['@type']].flat().includes('JobPosting'));
      if (jp?.validThrough) return Date.parse(jp.validThrough);
    } catch { /* JSON roto */ }
  }
  return NaN;
}
// Dirección sin barra final ni parámetros: un cambio de http a https o de «www.» no es otra página.
const camino = (u) => { const x = new URL(u); try { return decodeURIComponent(x.pathname).replace(/\/+$/, '').toLowerCase(); } catch { return x.pathname; } };

// Decide con lo que respondió el sitio. Devuelve el motivo del cierre, null si sigue abierta o 'duda' si no se sabe.
export function veredicto({ pedida, status, final, html }, ahora = Date.now()) {
  if (status === 404 || status === 410) return 'la página ya no existe';
  if (status < 200 || status >= 300) return 'duda';
  const a = camino(pedida), b = camino(final || pedida);
  if (a !== b && a.startsWith(b + '/')) return 'el sitio manda a la lista general';   // /ofertas/x → /ofertas, /
  if (a !== b) return 'duda';
  const v = plazo(html || ''); if (v && v < ahora - 864e5) return 'pasó el plazo del aviso';
  const frase = plano(html).match(CERRADA); if (frase) return `el aviso dice «${frase[0].trim()}»`;
  return null;
}

// Lo que el panel muestra en «Links das vagas»: abierta, duda (con el motivo) o quebrado (parece cerrada, pero el freno o la segunda mirada no dejó vencerla).
export function nota(v, ver) {
  if (v === null) return { r: 'aberta' };
  if (v !== 'duda') return { r: 'quebrado', m: v };
  return { r: 'duvida', m: typeof ver === 'number' ? `HTTP ${ver}` : ver ? 'manda a otra página' : 'el sitio no respondió' };
}

async function abrir(url, ultimo) {
  if (!(await permitido(url))) return { robots: true };
  const host = new URL(url).host, espera = (ultimo.get(host) || 0) + PAUSA_MS - Date.now();
  if (espera > 0) await sleep(espera);
  ultimo.set(host, Date.now());
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-PY,es;q=0.9' }, signal: AbortSignal.timeout(30000) });
  return { pedida: url, status: r.status, final: r.url, html: r.ok ? await r.text() : '' };
}

// CONFERIR_MUESTRA=true: mira avisos que ya vencieron aquí, para aprender cómo muestra cada sitio un aviso cerrado. No cambia nada.
async function muestra(q) {
  const filas = await q(`select * from (select title, source_url url, expires_at, row_number() over (partition by split_part(source_url, '/', 3) order by expires_at) rn from jobs
    where status = 'expired' and source = 'daily' and source_url ~ '^https?://' and source_url !~* '(linkedin|jobs|buscojobs)\\.com' and admin_note is null) x where rn <= 25`);
  const ultimo = new Map(), hosts = new Map();
  for (const f of filas) { const h = new URL(f.url).host; hosts.set(h, [...(hosts.get(h) || []), f]); }
  await Promise.all([...hosts.values()].map(async (l) => { for (const f of l) {
    try {
      const r = await abrir(f.url, ultimo); if (r.robots) { console.log('robots', f.url); continue; }
      const t = plano(r.html), pistas = [...t.matchAll(/.{0,50}\b(?:no disponible|no esta|cerrad|finalizad|vencid|expirad|expiro|vencio|caduc|inactiv)\w*.{0,50}/g)].slice(0, 3).map((m) => m[0]);
      const k = t.indexOf('ya no esta a la vista'); if (k > 0) pistas.unshift(t.slice(k - 15, k + 330));
      console.log(JSON.stringify({ s: r.status, v: veredicto(r), u: f.url.slice(8, 110), final: r.final === f.url ? undefined : r.final, largo: t.length, plazo: plazo(r.html) ? new Date(plazo(r.html)).toISOString().slice(0, 10) : undefined, pistas }));
    } catch (e) { console.log('error', f.url, e.message); }
  } }));
}

// CONFERIR_CURRICULUM=true: abre los formularios de la página «Enviar currículum» y dice cuáles no responden. No cambia nada.
async function curriculum() {
  const lista = JSON.parse(await readFile(new URL('../data/empresas-curriculum.json', import.meta.url), 'utf8')), ultimo = new Map(), cuenta = {};
  await Promise.all(lista.filter((e) => e.formulario).map(async (e) => {
    let r; try { r = await abrir(e.formulario, ultimo); } catch (err) { r = { error: err.cause?.code || err.message }; }
    const s = r.robots ? 'robots' : r.error || r.status, otra = r.final && camino(r.final) !== camino(e.formulario) ? ` → ${r.final}` : '';
    cuenta[s] = (cuenta[s] || 0) + 1;
    if (s !== 200 || otra) console.log(`revisar: ${e.empresa} | ${s} | ${e.formulario}${otra}`);
  }));
  console.log(JSON.stringify(cuenta));
}

async function correr() {
  if (process.env.CONFERIR_CURRICULUM === 'true') { await curriculum(); return; }
  const ENSAIO = process.env.CONFERIR_ENSAIO === 'true';
  const { default: pg } = await import('pg');
  const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: process.env.SUPABASE_DB_URL?.includes('localhost') ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = (sql, p = []) => db.query(sql, p).then((r) => r.rows);
  if (process.env.CONFERIR_MUESTRA === 'true') { await muestra(q); await db.end(); return; }
  const fin = Date.now() + MINUTOS * 60000, ultimo = new Map(), sitios = new Map(), errores = [];
  const filas = await q(`select id, title, source_url url from jobs
    where status = 'published' and source = 'daily' and expires_at > now() and source_url ~ '^https?://' and source_url !~* '(^|[/.])(linkedin\\.com|lnkd\\.in)(/|$)'
      and ($1 or published_at < now() - interval '20 hours')
    order by ingest_meta->>'conferida' nulls first, published_at`, [process.env.CONFERIR_TODAS === 'true']);
  for (const f of filas) { const h = new URL(f.url).host; if (!sitios.has(h)) sitios.set(h, []); sitios.get(h).push(f); }

  // Un sitio a la vez por hilo: los pedidos a sitios distintos no se esperan entre sí.
  const resumen = {};
  await Promise.all([...sitios].map(async ([host, lista]) => {
    const s = resumen[host] = { vacancias: lista.length, leidas: 0, abiertas: 0, dudas: 0, cerradas: 0 };
    const mirar = async (f) => { try { const r = await abrir(f.url, ultimo); f.ver = r.status === 200 ? r.final : r.status; return r.robots ? 'robots' : veredicto(r); } catch (e) { f.ver = null; errores.push(`${host}: ${e.message}`); return 'duda'; } };
    const cerradas = [], vistas = [];
    let seguidas = 0;
    for (const f of lista) {
      if (Date.now() > fin || seguidas >= 8) break;   // el sitio no responde o no quiere: se deja para otro día
      const v = await mirar(f);
      if (v === 'robots') { s.no_permite_leer = (s.no_permite_leer || 0) + 1; continue; }
      s.leidas++; vistas.push({ id: f.id, c: { ...nota(v, f.ver), url: f.url } });
      if (v === 'duda') { s.dudas++; console.log(`duda: ${f.title} | ${f.ver} | ${f.url}`); seguidas++; continue; }
      seguidas = 0;
      if (v) cerradas.push({ ...f, motivo: v }); else s.abiertas++;
    }
    if (cerradas.length > 3 && cerradas.length > s.leidas * FRENO) { s.freno = cerradas.length; errores.push(`${host}: ${cerradas.length} de ${s.leidas} parecen cerradas; no se toca ninguna`); }
    else for (const c of cerradas) {   // segunda mirada antes de vencerla
      if (await mirar(c) !== c.motivo) { s.dudas++; continue; }
      s.cerradas++;
      console.log(`${ENSAIO ? '[ensayo] ' : ''}cerrada: ${c.title} | ${c.motivo} | ${c.url}`);
      if (!ENSAIO) await q(`update jobs set status = 'expired', admin_note = $2 where id = $1 and status = 'published'`, [c.id, `conferencia: ${c.motivo}`]);
    }
    if (!ENSAIO && vistas.length) await q(`update jobs j set ingest_meta = coalesce(j.ingest_meta, '{}') || jsonb_build_object('conferida', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI'), 'conferencia', x.c)
      from jsonb_to_recordset($1::jsonb) x(id uuid, c jsonb) where j.id = x.id`, [JSON.stringify(vistas)]);
  }));
  console.log(JSON.stringify({ modo: ENSAIO ? 'ensayo' : 'real', vacancias: filas.length, sitios: resumen, errores: errores.slice(0, 40) }, null, 2));
  await db.end();
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await correr();
