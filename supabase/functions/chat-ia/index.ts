// Chat con IA generativa de Se Busca PY (Supabase Edge Function, plan gratis).
// Secreto necesario: GROQ_API_KEY. Sin él, el chat sigue con las respuestas fijas.
import { limpar, responder, type Fonte } from './nucleo.ts';

const env = (k: string) => Deno.env.get(k) || '';
const URL_BD = env('SUPABASE_URL');
const CHAVE_BD = env('SUPABASE_SERVICE_ROLE_KEY');
const CHAVE_IA = env('GROQ_API_KEY');
const MODELOS = { redator: env('CHAT_IA_REDATOR') || 'openai/gpt-oss-120b', verificador: env('CHAT_IA_VERIFICADOR') || 'openai/gpt-oss-20b' };
const SITIO = 'https://sebuscapy.github.io';
const cors = { 'Access-Control-Allow-Origin': SITIO, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function rpc(nome: string, corpo: unknown) {
  const r = await fetch(`${URL_BD}/rest/v1/rpc/${nome}`, { method: 'POST', headers: { apikey: CHAVE_BD, Authorization: `Bearer ${CHAVE_BD}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`base: ${r.status}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function ia(modelo: 'redator' | 'verificador', sistema: string, usuario: string) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(12000),
    headers: { Authorization: `Bearer ${CHAVE_IA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODELOS[modelo], temperature: 0.2, max_completion_tokens: 900, reasoning_effort: 'low', response_format: { type: 'json_object' }, messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }] }),
  });
  if (!r.ok) throw new Error(`IA: ${r.status}`);
  return JSON.parse((await r.json()).choices[0].message.content);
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
