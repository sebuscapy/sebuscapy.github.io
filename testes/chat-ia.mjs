// Reglas del chat con IA, con una IA de mentira (no gasta cupo ni toca la base real). Uso: node testes/chat-ia.mjs
import { lerGemini, regiaoSemPlanoGratis, limpar, escolher, conferir, responder } from '../supabase/functions/chat-ia/nucleo.ts';
let falhas = 0;
const ok = (nome, c) => { if (!c) falhas++; console.log(`  ${c ? 'OK   ' : 'FALHA'} ${nome}`); };
const fontes = [
  { chave: 'sitio:que-es', titulo: 'Qué es Se Busca PY', texto: 'Sitio gratuito de vacancias.', link: '/legal.html' },
  { chave: 'sitio:guia-derechos', titulo: 'Derechos: vacaciones y salario mínimo', texto: 'Salario mínimo Gs. 3.044.000. Vacaciones: 12 días hábiles. IPS 16,5 %.', link: '/guia.html' },
  { chave: 'faq:gratis', titulo: '¿Es gratis?', texto: 'Sí, es gratis.', palavras: ['costo', 'pagar'] },
];
const ia = (red, ver = { aprovada: true }) => async (m) => (m === 'redator' ? red : ver);
const R = (resposta, base = ['sitio:guia-derechos']) => ({ responde: true, resposta, base });
const P = '¿Cuántos días de vacaciones tengo?';
ok('Correo y teléfono se tapan', limpar('soy ana@x.com tel 0981 123 456') === 'soy [correo] tel [número]');
ok('Elige la fuente que corresponde', escolher(P, fontes)[0].chave === 'sitio:guia-derechos');
ok('En portugués también llega la fuente', escolher('quantos dias de férias?', fontes).some((f) => f.chave === 'sitio:guia-derechos'));
let r = await responder(P, 'es', fontes, ia(R('Tenés 12 días hábiles de vacaciones pagadas.')));
ok('Respuesta con base se muestra', r.estado === 'mostrada' && r.link === '/guia.html');
ok('Número inventado no pasa', (await responder(P, 'es', fontes, ia(R('Tenés 45 días de vacaciones pagadas.')))).estado === 'reprovada');
ok('Monto correcto pasa con otro formato', conferir('El salario mínimo es 3044000 guaraníes, IPS 16,5 %.', ['sitio:guia-derechos'], fontes) === null);
ok('Puede repetir un número de la pregunta', (await responder('¿Cuántas vacaciones tengo con 4 años?', 'es', fontes, ia(R('Con 4 años tenés 12 días hábiles.')))).estado === 'mostrada');
ok('Enlace o correo inventado no pasa', (await responder(P, 'es', fontes, ia(R('Escribí a ayuda@sebusca.com para saberlo.')))).estado === 'reprovada');
ok('Sin fuente válida no pasa', (await responder(P, 'es', fontes, ia(R('Tenés 12 días hábiles.', ['inventada'])))).estado === 'reprovada');
ok('El verificador puede frenar la respuesta', (await responder(P, 'es', fontes, ia(R('Tenés 12 días hábiles.'), { aprovada: false, motivo: 'x' }))).estado === 'reprovada');
ok('Si el verificador contesta raro, no se muestra', (await responder(P, 'es', fontes, ia(R('Tenés 12 días hábiles.'), {}))).estado === 'reprovada');
ok('Tema ajeno: no responde', (await responder('¿Quién ganó el partido?', 'es', fontes, ia({ responde: false }))).estado === 'sem_resposta');
ok('En portugués no queda «Equipo»', /Equipe Se Busca PY/.test((await responder(P, 'pt', fontes, ia(R('O site é mantido pelo Equipo Se Busca PY.')))).resposta));
const g = (parts, finishReason = 'STOP') => ({ candidates: [{ finishReason, content: { parts } }] });
ok('Lee la respuesta de Gemini sin el razonamiento', lerGemini(g([{ text: 'pienso', thought: true }, { text: '{"a":1}' }])).a === 1);
const falla = (x) => { try { lerGemini(x); return false; } catch { return true; } };
ok('Respuesta cortada, bloqueada o vacía es error', falla(g([{ text: '{"a":1}' }], 'MAX_TOKENS')) && falla({ promptFeedback: { blockReason: 'SAFETY' } }) && falla({}));
ok('Europa no usa el plan gratis; Paraguay y Brasil sí', regiaoSemPlanoGratis('ES', '') && regiaoSemPlanoGratis(null, 'Europe/London') && !regiaoSemPlanoGratis('PY', 'America/Asuncion') && !regiaoSemPlanoGratis(null, 'America/Sao_Paulo'));
console.log(falhas ? `${falhas} falhas` : 'Todo OK'); process.exit(falhas ? 1 : 0);
