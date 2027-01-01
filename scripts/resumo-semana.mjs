// Resumo da semana para a equipe, com o que a base devolveu (agendador.resumo_semana).
// Uso: node scripts/resumo-semana.mjs conteudo.json saida/
// O registro do GitHub é público: aqui não se escreve nenhum e-mail.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { armarEml, esc, validos } from './eml.mjs';

const [arquivo, pasta] = process.argv.slice(2);
const REMETENTE = process.env.REMETENTE, PAINEL = 'https://sebuscapy.github.io/admin/';
const saida = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
const c = JSON.parse(readFileSync(arquivo, 'utf8').trim() || '{}');
const destinatarios = validos(c.destinatarios);
if (!c.numeros || !destinatarios.length || !REMETENTE) { console.log('Ninguém da equipe para receber.'); saida('enviar', '0'); process.exit(0); }

const ORIGEM = { linkedin: 'LinkedIn', google: 'Google', whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', directo: 'Direto ou não identificado', otros: 'Outros sites' };
const num = (v) => Number(v || 0).toLocaleString('pt-BR');
const dia = (d) => d.split('-').reverse().slice(0, 2).join('/');
const muda = (a, b) => { if (!Number(b)) return Number(a) ? 'antes: 0' : 'igual'; const p = Math.round((a - b) / b * 100); return p === 0 ? 'igual' : `${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%, antes: ${num(b)}`; };
const cliques = c.numeros.find(([n]) => n.startsWith('Cliques'))?.[1] || 0;
const periodo = `${dia(c.de)} a ${dia(c.ate)}`;

const blocos = [
  ['A semana em números', c.numeros.map(([n, a, b]) => [n, `${num(a)} (${muda(a, b)})`])],
  ...(c.meta_cliques ? [['Meta', [['Cliques por semana', `${num(cliques)} de ${num(c.meta_cliques)} (${Math.round(cliques / c.meta_cliques * 100)}%)`]]]] : []),
  ['Vagas mais procuradas', c.vagas.map(([t, n]) => [t, `${num(n)} ${n === 1 ? 'clique' : 'cliques'}`])],
  ['De onde vieram as visitas', c.origens.map(([o, n]) => [ORIGEM[o] || o, num(n)])],
  ['Buscaram e não encontraram', c.buscas.map(([t, l, n]) => [[t && `«${t}»`, l && `em ${l}`].filter(Boolean).join(' '), `${num(n)}×`])],
  ['Agora', [['Vagas no ar', num(c.no_ar)], ['Vencem nesta semana', num(c.vencem)]]],
].filter(([, l]) => l.length);
const alertas = c.alertas || [];
const rodape = 'Você recebe este e-mail por fazer parte da equipe do Se Busca PY. Para parar de receber: painel > Sistema > Avisos por e-mail.';

const texto = [`Se Busca PY: semana de ${periodo}`, '', ...alertas.map((a) => `ATENÇÃO: ${a}`), ...(alertas.length ? [''] : []),
  ...blocos.flatMap(([t, l]) => [t.toUpperCase(), ...l.map(([a, b]) => `• ${a}: ${b}`), '']), `Abrir o relatório: ${PAINEL}#rel`, '', rodape, ''].join('\r\n');
const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#10204A;font-size:16px;line-height:1.5;max-width:600px">
<p style="font-size:20px;font-weight:bold;margin:0">Se Busca PY</p><p style="margin:0 0 16px;color:#555">Semana de ${esc(periodo)}</p>
${alertas.map((a) => `<p style="background:#FEF3C7;color:#92400E;padding:10px 14px;border-radius:8px"><b>Atenção:</b> ${esc(a)}</p>`).join('')}
${blocos.map(([t, l]) => `<p style="font-weight:bold;margin:18px 0 4px">${esc(t)}</p><table role="presentation" style="width:100%;border-collapse:collapse;font-size:15px">${l.map(([a, b]) => `<tr><td style="padding:6px 8px 6px 0;border-bottom:1px solid #E4E8F1">${esc(a)}</td><td style="padding:6px 0;border-bottom:1px solid #E4E8F1;text-align:right">${esc(b)}</td></tr>`).join('')}</table>`).join('\n')}
<p style="margin-top:22px"><a href="${PAINEL}#rel" style="display:inline-block;background:#F76707;color:#10204A;font-weight:bold;padding:12px 20px;border-radius:8px;text-decoration:none">Abrir o relatório</a></p>
<p style="color:#777;font-size:13px">${esc(rodape)}</p></body></html>`;

mkdirSync(pasta, { recursive: true });
writeFileSync(`${pasta}/mensagem.eml`, armarEml({ remetente: REMETENTE, assunto: `Se Busca PY: resumo da semana (${periodo})`, texto, html }));
writeFileSync(`${pasta}/destinatarios.txt`, destinatarios.join('\n') + '\n');
if (process.env.RESUMO_HTML) writeFileSync(`${pasta}/mensagem.html`, html);
console.log(`Resumo de ${periodo}: ${destinatarios.length} pessoa(s) da equipe.`);
saida('enviar', '1');
