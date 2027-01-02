// Pide algo al profesor (función professor-ia, Gemini gratis) con un pase de un solo uso. Respeta el ritmo del cupo gratis
// y, si la IA se satura varias veces seguidas, deja de insistir hasta la próxima corrida.
import { readFile } from 'node:fs/promises';
const FN = (await readFile(new URL('../src/assets/js/config.js', import.meta.url), 'utf8')).match(/SUPABASE_URL: '([^']+)'/)?.[1];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function profesor(q, { max = 60, pausa = 9000, pedir = fetch } = {}) {
  const uso = { pedidos: 0, fallas: 0, seguidas: 0, modelos: {}, ultima: '' }, seguidas = {};   // por tarea: las que usan otro modelo tienen otro cupo
  const parada = (tarea) => uso.pedidos >= max || (seguidas[tarea] || 0) >= 3;
  async function preguntar(tarea, datos) {
    if (parada(tarea)) return null;
    for (let intento = 0; intento < 2; intento++) {
      const t0 = Date.now(); uso.pedidos++;
      let r;
      try {
        const [p] = await q(`insert into robo_textos (anuncio) values ($1) returning id`, [JSON.stringify({ tarea, datos })]);
        const resp = await pedir(`${FN}/functions/v1/professor-ia`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pase: p.id }), signal: AbortSignal.timeout(145000) });
        r = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
      } catch (e) { r = { error: e.message }; }
      for (const m of r.modelos || []) uso.modelos[m] = (uso.modelos[m] || 0) + 1;
      await sleep(Math.max(0, pausa - (Date.now() - t0)));
      if (!r.error) { uso.seguidas = 0; seguidas[tarea] = 0; return r; }
      uso.fallas++; uso.ultima = r.error;
      if (!intento && uso.pedidos < max) await sleep(pausa * 4);
    }
    uso.seguidas++; seguidas[tarea] = (seguidas[tarea] || 0) + 1;
    return null;
  }
  return { preguntar, uso, parada };
}
