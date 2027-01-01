// Escribe el resumen de una vacancia para el robô (Supabase Edge Function, plan gratis de Gemini).
// Solo atiende a quien trae un pase de robo_textos: lo crea el robô en la base, sirve una sola vez y vence a los 10 minutos.
import { lerGemini, resumir, type Anuncio } from './nucleo.ts';

const env = (k: string) => Deno.env.get(k) || '';
const MODELO = env('CHAT_IA_REDATOR') || 'gemini-3.5-flash-lite', RESERVA = env('CHAT_IA_RESERVA') || 'gemini-3.1-flash-lite';
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
const FORMATO = {
  redator: { type: 'object', properties: { alcanza: { type: 'boolean' }, otro_pais: { type: 'boolean' }, riesgo: { type: 'boolean' }, descripcion: { type: 'string' }, requisitos: { type: 'array', items: { type: 'string' } } }, required: ['alcanza', 'otro_pais', 'riesgo', 'descripcion', 'requisitos'] },
  verificador: { type: 'object', properties: { aprobado: { type: 'boolean' }, motivo: { type: 'string' } }, required: ['aprobado', 'motivo'] },
};
async function ia(papel: 'redator' | 'verificador', sistema: string, usuario: string) {
  const pedir = (modelo: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { 'x-goog-api-key': env('GEMINI_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: [{ text: usuario }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: FORMATO[papel], maxOutputTokens: 4000, thinkingConfig: { thinkingLevel: papel === 'verificador' ? 'medium' : 'low' } },
    }),
  });
  let r = await pedir(MODELO);
  if (r.status === 503 || r.status === 429) r = await pedir(RESERVA);
  if (!r.ok) throw new Error(`IA: ${r.status} ${String((await r.json().catch(() => null))?.error?.message || '').slice(0, 150)}`);
  return lerGemini(await r.json());
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ estado: 'error' }, 405);
  try {
    const { pase } = await req.json();
    if (!/^[0-9a-f-]{36}$/.test(String(pase))) return json({ estado: 'error' }, 403);
    const chave = env('SUPABASE_SERVICE_ROLE_KEY');
    const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/robo_textos?id=eq.${pase}&criado_em=gt.${new Date(Date.now() - 6e5).toISOString()}`, { method: 'DELETE', headers: { apikey: chave, Authorization: `Bearer ${chave}`, Prefer: 'return=representation' } });
    if (!r.ok) throw new Error(`base: ${r.status}`);
    const [fila] = await r.json();
    if (!fila) return json({ estado: 'error' }, 403);
    if (!env('GEMINI_API_KEY')) return json({ estado: 'error', motivo: 'IA apagada' });
    return json(await resumir(fila.anuncio as Anuncio, ia));
  } catch (e) {
    const motivo = e instanceof Error ? e.message.slice(0, 200) : 'error';
    console.error('texto-vaga', motivo);
    return json({ estado: 'error', motivo });
  }
});
