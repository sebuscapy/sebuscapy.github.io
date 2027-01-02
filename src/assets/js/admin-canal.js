// Aba «Canais»: situação do Telegram e do WhatsApp, últimos posts e a conexão do WhatsApp (uma vez só).
import { adminCanais, adminCanalConectar } from './api.js';
import { CONFIG } from './config.js';
import { $, esc, toast } from './lib.js';

const quando = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Asuncion', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d));
const hora = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Asuncion', timeStyle: 'short' }).format(new Date(d));
const NOME = { telegram: 'Telegram', whatsapp: 'WhatsApp' };
let timer = null;
const abrir = (u) => (u ? ` <a href="${esc(u)}" target="_blank" rel="noopener">Abrir o canal</a>` : '');

function pinta(d) {
  const w = d.whatsapp, ult = (c) => d.posts.find((p) => p.canal === c && p.destino !== 'grupo');
  const linha = (c) => { const p = ult(c); return p ? (p.erro ? `<span class="tag" style="background:#FDE2E2;color:#9B1C1C">Falhou</span> ${quando(p.em)}: ${esc(p.erro)}` : `Último post: ${quando(p.em)}${p.n ? `, com ${p.n} ${p.n === 1 ? 'vaga' : 'vagas'}` : ''}.`) : 'Nenhum post ainda.'; };
  const formulario = `<form data-canal-form class="row" style="gap:8px;margin-top:10px;align-items:flex-end" data-so="gestor"><label style="flex:1 1 200px">Número com código do país<input class="input" name="telefone" inputmode="tel" autocomplete="off" placeholder="595 9xx xxx xxx" required></label><button class="btn btn-dark">${w.estado === 'caiu' ? 'Conectar de novo' : 'Conectar'}</button></form><p class="muted" style="margin-top:6px">O número serve só para gerar o código e é apagado logo depois.</p>`;
  const estadoWa = w.codigo ? `<p style="margin-top:8px">No WhatsApp desse número, abra <strong>Configurações &gt; Dispositivos conectados &gt; Conectar dispositivo &gt; Conectar com número de telefone</strong> e digite:</p><p id="canal-codigo" style="font-size:32px;font-weight:800;letter-spacing:.12em;margin-top:8px">${esc(w.codigo.slice(0, 4))}-${esc(w.codigo.slice(4))}</p>`
    : ['pedido', 'codigo'].includes(w.estado) ? '<p style="margin-top:8px">Gerando o código. Leva cerca de 1 minuto: deixe esta tela aberta.</p>'
      : w.estado === 'ligado' ? '<p style="margin-top:8px"><strong>Conectado.</strong> O robô publica sozinho.</p>'
        : `<p style="margin-top:8px">${w.estado === 'caiu' ? '<strong>O WhatsApp desconectou o número.</strong> Se ele ainda funciona no celular, conecte de novo.' : 'Ainda não conectado.'}</p>${formulario}`;
  $('#canal-corpo').innerHTML = `
    <section class="card"><h2 style="font-size:18px">Telegram</h2><p style="margin-top:8px">${CONFIG.TELEGRAM_CANAL ? linha('telegram') : 'Falta criar o canal.'}${abrir(CONFIG.TELEGRAM_CANAL)}</p></section>
    <section class="card" style="margin-top:16px"><h2 style="font-size:18px">WhatsApp</h2>${estadoWa}<p style="margin-top:8px">${linha('whatsapp')}${abrir(CONFIG.WHATSAPP_CANAL)}</p></section>
    <section class="card" style="margin-top:16px"><h2 style="font-size:18px">Instagram</h2><p style="margin-top:8px">${!d.instagram?.ligado ? 'Falta autorizar o robô.' : !d.instagram.post ? 'Ligado. Nenhum post ainda.' : d.instagram.post.erro ? `Falhou em ${quando(d.instagram.post.em)}: ${esc(d.instagram.post.erro)}` : `Último post: ${quando(d.instagram.post.em)}, com ${d.instagram.post.n} ${d.instagram.post.n === 1 ? 'vaga' : 'vagas'}.`} <a href="https://www.instagram.com/sebuscapy/" target="_blank" rel="noopener">Abrir o perfil</a></p></section>
    <section class="card" style="margin-top:16px"><h2 style="font-size:18px">Próximos posts de hoje</h2><p style="margin-top:8px">${d.agenda?.length ? d.agenda.map((a) => `${hora(a.em)} (${a.tipo === 'frase' ? 'mensagem do dia' : a.tipo === 'avulsa' ? a.whatsapp === false ? '1 vaga, só Telegram' : '1 vaga' : 'várias vagas'})`).join(', ') : 'Nenhum até o fim do dia.'}</p><p class="muted" style="margin-top:6px">O robô publica 1 vez por hora, das 6h às 22h: 3 resumos, a mensagem positiva do dia às 7h e, nas outras horas, 1 vaga só, em um minuto sorteado. O WhatsApp recebe os 3 resumos, a mensagem do dia e 6 dessas vagas.</p></section>
    <section class="card" style="margin-top:16px"><h2 style="font-size:18px">Últimos posts</h2>${d.posts.length ? `<ul style="margin:8px 0 0;padding-left:20px;line-height:1.7">${d.posts.map((p) => `<li>${quando(p.em)}, ${NOME[p.canal]}${p.destino === 'grupo' ? ' (grupo)' : ''}: ${p.erro ? 'falhou' : p.n ? `${p.n} ${p.n === 1 ? 'vaga' : 'vagas'}` : 'divulgação'}</li>`).join('')}</ul>` : '<p class="muted" style="margin-top:8px">Nenhum ainda.</p>'}</section>`;
  clearTimeout(timer);
  if (['pedido', 'codigo'].includes(w.estado)) timer = setTimeout(() => { if (!$('[data-panel=canal]').hidden) loadCanal(); }, 5000);
}
export async function loadCanal() {
  try { pinta(await adminCanais()); } catch { $('#canal-corpo').innerHTML = '<div class="alert alert-err">Não foi possível carregar. Recarregue a página.</div>'; }
}
$('#canal-corpo').addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = e.target.querySelector('button'); b.disabled = true;
  try { await adminCanalConectar(e.target.telefone.value); await loadCanal(); }
  catch (err) { b.disabled = false; toast(err.message || 'Não foi possível conectar. Tente de novo.'); }
});
