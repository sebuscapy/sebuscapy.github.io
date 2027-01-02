// El profesor del robô (Supabase Edge Function, plan gratis de Gemini). Solo atiende a quien trae un pase de robo_textos:
// lo crean scripts/robo-vagas.mjs y scripts/professor.mjs en la base, sirve una sola vez y vence a los 10 minutos.
// Para revisar usa primero los modelos Flash, que tienen un cupo diario aparte; cuando se termina, sigue con Flash-Lite.
import { lerGemini } from '../chat-ia/nucleo.ts';
import { TAREAS } from './nucleo.ts';

const env = (k: string) => Deno.env.get(k) || '';
const LITE = [env('CHAT_IA_REDATOR') || 'gemini-3.5-flash-lite', env('CHAT_IA_RESERVA') || 'gemini-3.1-flash-lite'];
const MODELOS = { liviano: [...LITE, 'gemini-3.6-flash'], otro: [LITE[1], LITE[0], 'gemini-3.6-flash'],   // «otro»: segunda lectura rápida con un modelo distinto
   fuerte: [...(env('PROFESSOR_IA_MODELOS') || 'gemini-3.8-flash,gemini-3.6-flash').split(','), ...LITE] };
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'método' }, 405);
  const limite = Date.now() + 130000, usados: string[] = [];
  const ia = async (nivel: 'fuerte' | 'liviano' | 'otro', formato: object, sistema: string, usuario: string | object[]) => {
    const fallas: string[] = [];
    for (const modelo of MODELOS[nivel]) {
      const resta = limite - Date.now(); if (resta < 5000) break;
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
          method: 'POST', signal: AbortSignal.timeout(Math.min(resta, nivel === 'fuerte' ? 70000 : 50000)), headers: { 'x-goog-api-key': env('GEMINI_API_KEY'), 'Content-Type': 'application/json' },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: typeof usuario === 'string' ? [{ text: usuario }] : usuario }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: formato, maxOutputTokens: 12000, thinkingConfig: { thinkingLevel: 'low' } } }),
        });
        const b = await r.json().catch(() => null);
        if (!r.ok) { fallas.push(`${modelo.replace('gemini-', '')} ${r.status} ${r.status === 429 ? (/PerDay/.test(JSON.stringify(b)) ? 'sin cupo hasta mañana' : 'demasiado seguido') : String(b?.error?.message || '').slice(0, 60)}`); if ([404, 429, 500, 503].includes(r.status)) continue; break; }
        const x = lerGemini(b); usados.push(modelo); return x;
      } catch (e) { fallas.push(`${modelo.replace('gemini-', '')} ${e instanceof Error ? e.message.slice(0, 60) : 'error'}`); }
    }
    throw new Error(`IA: ${fallas.join('; ') || 'sin tiempo'}`);
  };
  try {
    const { pase } = await req.json();
    if (!/^[0-9a-f-]{36}$/.test(String(pase))) return json({ error: 'pase' }, 403);
    const chave = env('SUPABASE_SERVICE_ROLE_KEY');
    const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/robo_textos?id=eq.${pase}&criado_em=gt.${new Date(Date.now() - 6e5).toISOString()}`, { method: 'DELETE', headers: { apikey: chave, Authorization: `Bearer ${chave}`, Prefer: 'return=representation' } });
    if (!r.ok) throw new Error(`base: ${r.status}`);
    const p = (await r.json())[0]?.anuncio;
    if (!p) return json({ error: 'pase' }, 403);
    if (!env('GEMINI_API_KEY')) return json({ error: 'IA apagada' });
    if (!Object.hasOwn(TAREAS, String(p.tarea))) return json({ error: 'tarea' }, 400);
    return json({ ...(await TAREAS[p.tarea](p.datos, ia)), modelos: usados });
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 200) : 'error';
    console.error('professor-ia', error);
    return json({ error, modelos: usados });
  }
});
