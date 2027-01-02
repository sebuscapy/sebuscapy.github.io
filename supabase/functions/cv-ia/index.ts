// La IA (plan gratis de Gemini) que enseña al buscador de «Armá tu currículum». Solo recibe vacancias públicas y nombres de oficios.
// Atiende únicamente a quien trae un pase de robo_textos: lo crea scripts/cv-aprender.mjs, sirve una vez y vence a los 10 minutos.
import { clasificar, leerVacancias } from './nucleo.ts';

const env = (k: string) => Deno.env.get(k) || '';
const MODELO = env('CHAT_IA_REDATOR') || 'gemini-3.5-flash-lite', RESERVA = env('CHAT_IA_RESERVA') || 'gemini-3.1-flash-lite';
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
async function ia(formato: object, sistema: string, usuario: string) {
  const pedir = (modelo: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: 'POST', signal: AbortSignal.timeout(60000), headers: { 'x-goog-api-key': env('GEMINI_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: [{ text: usuario }] }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: formato, maxOutputTokens: 8000, thinkingConfig: { thinkingLevel: 'low' } } }),
  });
  let r = await pedir(MODELO);
  if (r.status === 503 || r.status === 429) r = await pedir(RESERVA);
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`IA: ${r.status} ${String(b?.error?.message || '').slice(0, 150)}`);
  const c = b?.candidates?.[0];
  if (c?.finishReason !== 'STOP') throw new Error(`IA: ${c?.finishReason || 'sin respuesta'}`);
  return JSON.parse((c.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || '').join(''));
}
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'método' }, 405);
  try {
    const { pase } = await req.json();
    if (!/^[0-9a-f-]{36}$/.test(String(pase))) return json({ error: 'pase' }, 403);
    const chave = env('SUPABASE_SERVICE_ROLE_KEY');
    const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/robo_textos?id=eq.${pase}&criado_em=gt.${new Date(Date.now() - 6e5).toISOString()}`, { method: 'DELETE', headers: { apikey: chave, Authorization: `Bearer ${chave}`, Prefer: 'return=representation' } });
    if (!r.ok) throw new Error(`base: ${r.status}`);
    const p = (await r.json())[0]?.anuncio;
    if (!p) return json({ error: 'pase' }, 403);
    if (!env('GEMINI_API_KEY')) return json({ error: 'IA apagada' });
    if (p.tipo === 'cv-fichas') return json(await leerVacancias(p.vacancias, p.oficios, ia));
    if (p.tipo === 'cv-oficios') return json(await clasificar(p.frases, p.oficios, ia));
    return json({ error: 'tipo' }, 400);
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 200) : 'error';
    console.error('cv-ia', error);
    return json({ error });
  }
});
