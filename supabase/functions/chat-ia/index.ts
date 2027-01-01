// Chat con IA generativa de Se Busca PY (Supabase Edge Function, plan gratis).
// Secreto necesario: GEMINI_API_KEY (Google AI Studio, sin facturación). Sin él, el chat sigue con las respuestas fijas.
import { lerGemini, limpar, regiaoSemPlanoGratis, responder, type Fonte } from './nucleo.ts';

const env = (k: string) => Deno.env.get(k) || '';
const URL_BD = env('SUPABASE_URL');
const CHAVE_BD = env('SUPABASE_SERVICE_ROLE_KEY');
const CHAVE_IA = env('GEMINI_API_KEY');
const MODELOS = { redator: env('CHAT_IA_REDATOR') || 'gemini-3.5-flash-lite', verificador: env('CHAT_IA_VERIFICADOR') || 'gemini-3.5-flash-lite' };
const SITIO = 'https://sebuscapy.github.io';
const cors = { 'Access-Control-Allow-Origin': SITIO, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function rpc(nome: string, corpo: unknown) {
  const r = await fetch(`${URL_BD}/rest/v1/rpc/${nome}`, { method: 'POST', headers: { apikey: CHAVE_BD, Authorization: `Bearer ${CHAVE_BD}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`base: ${r.status}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

const FORMATO = {
  redator: { type: 'object', properties: { responde: { type: 'boolean' }, resposta: { type: 'string' }, base: { type: 'array', items: { type: 'string' } } }, required: ['responde', 'resposta', 'base'] },
  verificador: { type: 'object', properties: { aprovada: { type: 'boolean' }, motivo: { type: 'string' } }, required: ['aprovada', 'motivo'] },
};
// Si el modelo está saturado o sin cupo, se prueba una vez con el de reserva.
const RESERVA = env('CHAT_IA_RESERVA') || 'gemini-3.1-flash-lite';
async function ia(papel: 'redator' | 'verificador', sistema: string, usuario: string) {
  let r = await pedir(MODELOS[papel], papel, sistema, usuario);
  if (r.status === 503 || r.status === 429) r = await pedir(RESERVA, papel, sistema, usuario);
  if (!r.ok) throw new Error(`IA: ${r.status} ${String((await r.json().catch(() => null))?.error?.message || '').slice(0, 150)}`);
  return lerGemini(await r.json());
}
function pedir(modelo: string, papel: 'redator' | 'verificador', sistema: string, usuario: string) {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: 'POST', signal: AbortSignal.timeout(12000),
    headers: { 'x-goog-api-key': CHAVE_IA, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{ role: 'user', parts: [{ text: usuario }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: FORMATO[papel], maxOutputTokens: 3000, thinkingConfig: { thinkingLevel: papel === 'verificador' ? 'medium' : 'minimal' } },
    }),
  });
}

// Huella del visitante para el límite diario: cambia cada día y no permite volver a la dirección IP.
async function huella(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  if (!ip) return null;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|${new Date().toISOString().slice(0, 10)}|${CHAVE_BD}`));
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ estado: 'erro' }, 405);
  if (req.headers.get('origin') !== SITIO) return json({ estado: 'erro' }, 403);
  if (!CHAVE_IA) return json({ estado: 'desligada' });
  let id: string | null = null;
  try {
    const corpo = await req.json();
    const pergunta = limpar(corpo?.pergunta), lang = corpo?.lang === 'pt' ? 'pt' : 'es';
    if (pergunta.length < 4) return json({ estado: 'sem_resposta' });
    // Condiciones del plan gratis de Gemini: mayores de 18 y fuera de Europa. Hasta que la persona acepte, no sale nada hacia la IA.
    const pais = req.headers.get('cf-ipcountry');
    console.log('chat-ia país', pais ? 'informado' : 'sin dato');
    if (regiaoSemPlanoGratis(pais, corpo?.fuso)) return json({ estado: 'sem_resposta' });
    if (corpo?.aceite !== true) return json({ estado: 'aceite' });
    const ini = await rpc('chat_ia_iniciar', { p_pergunta: pergunta, p_lang: lang, p_pagina: String(corpo?.pagina || '').slice(0, 200), p_origem: await huella(req) });
    if (ini.estado !== 'ok') return json({ estado: ini.estado });
    id = ini.id;
    const r = await responder(pergunta, lang, [...ini.revisadas, ...ini.faq, ...ini.fontes] as Fonte[], ia);
    await rpc('chat_ia_concluir', { p_id: id, p_estado: r.estado, p_resposta: r.resposta, p_base: r.base, p_motivo: r.motivo });
    return r.estado === 'mostrada' ? json({ estado: 'ok', id, resposta: r.resposta, link: r.link }) : json({ estado: 'sem_resposta' });
  } catch (e) {
    const motivo = e instanceof Error ? e.message.slice(0, 200) : 'error';
    console.error('chat-ia', motivo);
    if (id) await rpc('chat_ia_concluir', { p_id: id, p_estado: 'erro', p_resposta: null, p_base: [], p_motivo: motivo }).catch(() => {});
    return json({ estado: 'erro' });
  }
});
