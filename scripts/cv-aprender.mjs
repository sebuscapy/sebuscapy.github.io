// Después de cada búsqueda, la IA gratuita estudia para «Armá tu currículum»: lee las vacancias nuevas o cambiadas (qué oficio es, qué
// estudios y años pide, con qué otros nombres se conoce) y clasifica los nombres de oficios que el sitio no conocía.
// No hay currículums acá: el sitio no los recibe.
import pg from 'pg';
const MAX_PEDIDOS = Number(process.env.CV_IA_MAX || 40), LOTE = 8, PAUSA = 9000;
const FN = process.env.SUPABASE_URL || 'https://zjmtwfiubzjkhaowovwp.supabase.co';
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: process.env.SUPABASE_DB_URL?.includes('localhost') ? false : { rejectUnauthorized: false } });
await db.connect();
const q = async (s, a) => (await db.query(s, a)).rows, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pedidos = 0, fallas = 0;
async function pedir(datos, cuesta) {
  const t0 = Date.now(); pedidos += cuesta;
  const [p] = await q('insert into robo_textos (anuncio) values ($1) returning id', [JSON.stringify(datos)]);
  let r; try { r = await (await fetch(`${FN}/functions/v1/cv-ia`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pase: p.id }), signal: AbortSignal.timeout(140000) })).json(); } catch (e) { r = { error: e.message }; }
  await sleep(Math.max(0, PAUSA * cuesta - (Date.now() - t0)));
  if (!r || r.error) { fallas += 1; console.log(`La IA no respondió: ${r?.error || 'vacío'}`); return null; }
  return r;
}
const oficios = (await q('select id, nombre from cv_oficios order by id')).map((o) => [o.id, o.nombre]);

const frases = (await q("select frase from cv_palabras where estado = 'nueva' order by n desc, em limit 60")).map((x) => x.frase);
let aprendidas = 0;
for (let i = 0; i < frases.length && fallas < 3; i += 20) {
  const r = await pedir({ tipo: 'cv-oficios', frases: frases.slice(i, i + 20), oficios }, 2);
  for (const w of r?.palabras || []) {
    if (w.estado === 'borrar') await q("delete from cv_palabras where frase = $1 and estado = 'nueva'", [w.frase]);
    else { await q("update cv_palabras set estado = $2, oficio = $3, em = now() where frase = $1 and estado = 'nueva'", [w.frase, w.estado, w.oficio]); aprendidas += w.estado === 'aprendida'; }
  }
}
const HUELLA = "md5(concat_ws('|', j.title, j.description, j.requirements))";
const falta = await q(`select j.id, j.title titulo, left(concat_ws(E'\\n', j.description, j.requirements), 2500) texto, ${HUELLA} huella from public_jobs j left join cv_fichas f on f.job_id = j.id where f.job_id is null or f.huella <> ${HUELLA} order by j.published_at desc`);
let leidas = 0;
for (let i = 0; i < falta.length && pedidos < MAX_PEDIDOS && fallas < 3; i += LOTE) {
  const lote = falta.slice(i, i + LOTE), r = await pedir({ tipo: 'cv-fichas', vacancias: lote.map(({ id, titulo, texto }) => ({ id, titulo, texto })), oficios }, 1);
  for (const v of lote) if (r?.fichas?.[v.id]) { await q('insert into cv_fichas (job_id, ficha, huella) values ($1, $2, $3) on conflict (job_id) do update set ficha = excluded.ficha, huella = excluded.huella, em = now()', [v.id, JSON.stringify(r.fichas[v.id]), v.huella]); leidas += 1; }
}
await q("delete from robo_textos where criado_em < now() - interval '1 hour'");
console.log(`Vacancias estudiadas: ${leidas} de ${falta.length}. Oficios nuevos: ${aprendidas} de ${frases.length}. Pedidos a la IA: ${pedidos}.`);
await db.end();
if (fallas >= 3 && !leidas && !aprendidas) process.exit(1);
