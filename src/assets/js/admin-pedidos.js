// Aba «Pedidos ao robô»: escrever o pedido, ver os posts prontos, publicar, mudar ou cancelar, e acompanhar o que já saiu.
import { adminPedidos, adminPedidoCriar, adminPedidoAcao } from './api.js';
import { $, esc, toast } from './lib.js';

const REDE = { linkedin: 'LinkedIn', instagram: 'Instagram', historia: 'Story do Instagram', telegram: 'Telegram', whatsapp: 'WhatsApp' };
const ESTADO = { novo: 'Na fila', pensando: 'Preparando', nao_deu: 'Precisa de você', aguarda: 'Esperando o seu sim', aprovado: 'Publicando', pronto: 'Publicado', falhou: 'Falhou', cancelado: 'Cancelado' };
const COR = { nao_deu: 'tag-warn', aguarda: 'tag-orange', aprovado: 'tag-orange', pronto: 'tag-ok', falhou: 'tag-warn' };
const quando = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Asuncion', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d));
const hora = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Asuncion', timeStyle: 'short' }).format(new Date(d));
const limpo = (t) => { const d = new DOMParser().parseFromString(t.replace(/\n/g, '⏎'), 'text/html'); return d.body.textContent.replace(/⏎/g, '\n'); };   // o texto do Telegram vem com negrito e links
const hoje = (d) => new Date(d).toDateString() === new Date().toDateString();
let relogio = null, ultimo = '';

function situacao(i, p) {
  const nome = `${REDE[i.rede]}${['telegram', 'whatsapp'].includes(i.rede) ? ` (${i.destino})` : ''}`;
  const t = i.estado === 'pronto' ? `publicado às ${hora(i.feito_em)}` : i.estado === 'falhou' ? `falhou: ${esc(i.erro || 'erro')}` : i.estado === 'enviando' ? 'enviando agora'
    : i.em ? `sai ${hoje(i.em) ? 'às' : 'em'} ${hoje(i.em) ? hora(i.em) : quando(i.em)}` : i.minutos ? `${i.minutos} min depois do primeiro` : 'sai logo depois do seu sim';
  return `<li><strong>${nome}:</strong> <span${i.estado === 'falhou' ? ' style="color:#B42318"' : ''}>${p.estado === 'cancelado' ? 'cancelado' : t}</span></li>`;
}
function post(grupo, p) {
  const a = grupo.find((i) => i.rede === 'whatsapp') || grupo.find((i) => i.texto) || grupo[0], img = a.foto ? `data:image/jpeg;base64,${a.foto}` : /^https:\/\/sebuscapy\.github\.io\/|^http:\/\/(localhost|127)/.test(a.imagem || '') ? a.imagem : '';
  const tirar = ['aguarda', 'aprovado'].includes(p.estado) && grupo.some((i) => i.estado === 'espera');
  return `<div style="border-top:1px solid #EEF1F7;padding-top:12px;margin-top:12px;display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start">
    ${img ? `<img src="${esc(img)}" alt="Imagem do post" loading="lazy" style="width:170px;max-width:100%;border-radius:10px">` : ''}
    <div style="flex:1 1 260px;min-width:0"><strong>${esc(a.titulo)}</strong><ul style="margin:6px 0 0;padding-left:18px;font-size:14px;line-height:1.6">${grupo.map((i) => situacao(i, p)).join('')}</ul>
      ${a.texto ? `<details data-abre="${p.id}-${a.ordem}" style="margin-top:8px"><summary style="cursor:pointer;font-size:14px;font-weight:600">Ver o texto</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;margin-top:6px">${esc(a.rede === 'telegram' ? limpo(a.texto) : a.texto)}</p></details>` : ''}
      ${tirar ? `<button type="button" class="btn btn-line btn-sm" data-so="gestor" data-pedido="${p.id}" data-acao="tirar" data-ordem="${a.ordem}" style="margin-top:8px">Tirar este post</button>` : ''}</div></div>`;
}
function cartao(p) {
  const grupos = new Map(); for (const i of p.itens) grupos.set(i.ordem, [...(grupos.get(i.ordem) || []), i]);
  const falhou = p.itens.some((i) => i.estado === 'falhou') || p.estado === 'falhou', b = (acao, texto, cls = 'btn-line') => `<button type="button" class="btn ${cls} btn-sm" data-pedido="${p.id}" data-acao="${acao}">${texto}</button>`;
  const botoes = [p.estado === 'aguarda' && b('publicar', grupos.size === 1 ? 'Publicar' : `Publicar os ${grupos.size}`, 'btn-dark'), falhou && p.estado !== 'cancelado' && b('repetir', 'Tentar de novo', 'btn-dark'), ['novo', 'aguarda', 'nao_deu', 'aprovado'].includes(p.estado) && b('cancelar', p.estado === 'aprovado' ? 'Parar o que falta' : 'Cancelar')].filter(Boolean);
  return `<div class="card"><div class="row" style="justify-content:space-between;gap:8px"><span class="muted" style="font-size:13px">${quando(p.criado_em)}</span><span class="tag ${COR[p.estado] || ''}">${ESTADO[p.estado]}</span></div>
    <p style="margin-top:6px;white-space:pre-wrap;overflow-wrap:anywhere"><strong>${esc(p.texto)}</strong></p>
    ${p.resposta ? `<p style="margin-top:6px">${esc(p.resposta)}</p>` : ['novo', 'pensando'].includes(p.estado) ? '<p class="muted" style="margin-top:6px">O robô está preparando. Leva de 2 a 4 minutos e continua com a página fechada.</p>' : ''}
    ${[...grupos.values()].map((g) => post(g, p)).join('')}
    ${botoes.length ? `<div class="row" style="gap:8px;margin-top:14px" data-so="gestor">${botoes.join('')}</div>` : ''}
    ${['aguarda', 'nao_deu'].includes(p.estado) ? `<form data-ajuste="${p.id}" data-so="gestor" class="row" style="gap:8px;margin-top:12px;align-items:flex-end"><label style="flex:1 1 240px;font-size:14px">${p.estado === 'aguarda' ? 'Quer mudar algo?' : 'Complete o pedido'}<input class="input" name="texto" minlength="3" maxlength="500" required autocomplete="off" placeholder="${p.estado === 'aguarda' ? 'Ex.: deixe o texto mais curto' : 'Ex.: pode ser no Telegram'}"></label><button class="btn btn-line">Enviar</button></form>` : ''}</div>`;
}
export async function loadPedidos(forca = true) {
  clearTimeout(relogio);
  const alvo = $('#pedidos-lista'); let l;
  try { l = await adminPedidos(); } catch { if (!ultimo) alvo.innerHTML = '<div class="alert alert-err">Não foi possível carregar. Recarregue a página.</div>'; }
  if (l) {
    const html = l.length ? l.map(cartao).join('') : '<p class="muted">Nenhum pedido ainda.</p>';
    const escrevendo = !forca && [...alvo.querySelectorAll('[data-ajuste] input')].some((x) => x.value || x === document.activeElement);
    if (html !== ultimo && !escrevendo) {
      const abertos = new Set([...alvo.querySelectorAll('details[open]')].map((d) => d.dataset.abre));
      ultimo = html; alvo.innerHTML = html; alvo.querySelectorAll('details').forEach((d) => { d.open = abertos.has(d.dataset.abre); });
    }
  }
  clearTimeout(relogio);
  if (!$('[data-panel=pedidos]').hidden) relogio = setTimeout(() => { if (!$('[data-panel=pedidos]').hidden) loadPedidos(false); }, l?.some((p) => ['novo', 'pensando', 'aprovado'].includes(p.estado)) ? 8000 : 60000);
}
async function faz(botao, f, ok) {
  botao.disabled = true;
  try { await f(); toast(ok); await loadPedidos(); } catch (e) { toast(e.message || 'Não deu certo. Tente de novo.', 5000); } finally { botao.disabled = false; }
}
$('#f-pedido').addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target;
  faz(f.querySelector('.btn-dark'), async () => { await adminPedidoCriar(f.texto.value, f.mostrar.checked); f.texto.value = ''; }, 'Pedido enviado ao robô');
});
$('#f-pedido').addEventListener('click', (e) => { const b = e.target.closest('[data-exemplo]'); if (b) { const t = $('#f-pedido').texto; t.value = b.dataset.exemplo; t.focus(); } });
$('#pedidos-lista').addEventListener('click', (e) => {
  const b = e.target.closest('[data-acao]'); if (!b) return;
  faz(b, () => adminPedidoAcao(+b.dataset.pedido, b.dataset.acao, { ordem: b.dataset.ordem ? +b.dataset.ordem : null }), { publicar: 'O robô vai publicar', cancelar: 'Cancelado', tirar: 'Post retirado', repetir: 'O robô vai tentar de novo' }[b.dataset.acao]);
});
$('#pedidos-lista').addEventListener('submit', (e) => {
  const f = e.target.closest('[data-ajuste]'); if (!f) return; e.preventDefault();
  faz(f.querySelector('button'), () => adminPedidoAcao(+f.dataset.ajuste, 'ajustar', { texto: f.texto.value }), 'O robô vai refazer');
});
