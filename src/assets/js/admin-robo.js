// Busca de vagas ao vivo no painel: o botão, os avisos de cada passo e o informe de erros (tela Início e aba «Robô de vagas»).
import { adminRoboBuscar, adminRoboEstado } from './api.js';
import { $, $$, esc, toast } from './lib.js';

const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const hora = (x) => new Date(x).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const quando = (x) => (new Date(x).toDateString() === new Date().toDateString() ? `hoje às ${hora(x)}` : `${new Date(x).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora(x)}`);
const soma = (r, k) => Object.values(r || {}).reduce((s, v) => s + (Number(v?.[k]) || 0), 0);
const frases = (l) => l.filter(([n]) => n).map((x) => pl(...x)).join(', ');
export const doProfessor = (p) => p && (frases([[p.vagas_revisadas, 'vaga revisada', 'vagas revisadas'], [p.corrigidas, 'correção', 'correções'], [p.retidas, 'retida para você ver', 'retidas para você ver'], [p.textos_lidos, 'texto lido', 'textos lidos'], [p.textos_corrigidos, 'texto corrigido', 'textos corrigidos'], [p.chat_revisado, 'resposta do chat revisada', 'respostas do chat revisadas'], [p.respostas_novas, 'resposta nova', 'respostas novas'], [p.perguntas_para_equipe, 'pergunta para você', 'perguntas para você']]) || 'nada novo para revisar');

// ---------- nomes e erros em português claro ----------
const NOMES = { buscotrabajo: 'Busco Trabajo Paraguay', emple: 'emple.app', toptrabajos: 'TopTrabajos', mipleo: 'Mipleo', mercadolaboral: 'MercadoLaboral' };
export const nomeFonte = (id) => NOMES[id] || (/^emp-/.test(id) ? id.slice(4).replace(/(^|-)(\w)/g, (_, a, l) => `${a ? ' ' : ''}${l.toUpperCase()}`) : /^sitio-/.test(id) ? 'Site de empresa' : id);
const TIPOS = [
  [/HTTP (401|403)|no es un robot|robots\.txt|proh[ií]be/i, 'o site não deixa robôs lerem.', 'Não precisa fazer nada: o robô respeita o bloqueio.'],
  [/HTTP 429|limit[oó] la lectura/i, 'o site pediu para ir mais devagar.', 'O robô continua na próxima busca.'],
  [/HTTP 40[04]|HTTP 410/i, 'a página de vagas mudou de endereço ou saiu do ar.', 'Se repetir por vários dias, é preciso achar o endereço novo.'],
  [/HTTP 5\d\d/i, 'o site estava com defeito na hora.', 'O robô tenta de novo na próxima busca.'],
  [/la IA no responde|IA parou|^IA|sin cupo|quota/i, 'o Gemini não respondeu ou acabou o uso grátis do dia.', 'O que faltou fica para a próxima busca.'],
  [/fetch failed|timed? ?out|abort|ENOTFOUND|ECONN|certificat|net::/i, 'o site não abriu.', 'O robô tenta de novo na próxima busca.'],
  [/se cort[oó] antes/i, 'a busca foi interrompida antes do fim.', 'Comece de novo pelo botão; se repetir, peça ajuda no chat do projeto.'],
  [/JSON inv[aá]lido|configuraci[oó]n incompleta|expresi[oó]n inv[aá]lida/i, 'uma regra do robô está mal escrita.', 'Veja a regra em «Memória», nesta página.'],
];
export function erroClaro(texto) {
  const m = String(texto).match(/^(?:fuente )?([\w-]+?)(?: «([^»]*)»)?: (.*)$/s), id = m?.[1], resto = m?.[3] ?? String(texto);
  const onde = /^res[uú]menes/.test(texto) ? 'Descrições' : id === 'professor' ? 'Revisão do Gemini' : id === 'himalayas' ? 'Himalayas' : id && (NOMES[id] || /^(emp|sitio)-/.test(id)) ? nomeFonte(id) : 'Robô';
  const t = TIPOS.find(([re]) => re.test(resto) || re.test(texto));
  return { onde, oque: m?.[2] ? `a vaga «${m[2]}» não pôde ser publicada.` : t ? t[1] : 'erro que o painel não reconhece.', fazer: t?.[2] || (m?.[2] ? 'O robô tenta de novo na próxima busca.' : 'Se repetir, peça ajuda no chat do projeto.'), tecnico: resto, chave: `${id || ''}|${t ? t[1] : resto}` };
}
// Informe: os erros da última busca, dizendo quais se repetem nas anteriores.
let corridas = [];
export function informeErros(execucoes) {
  if (execucoes) corridas = execucoes.filter((e) => e.modo === 'real');
  const alvo = $('#robo-erros'); if (!alvo) return;
  const u = estado?.ultima, erros = (u ? u.erros : corridas[0]?.erros) || [], parou = estado?.estado === 'parou' || u?.andamento?.fase === 'parou';
  const antes = corridas.filter((e) => e.id !== u?.id).map((e) => new Set((e.erros || []).map((x) => erroClaro(x).chave)));
  const linhas = erros.map(erroClaro), de = u?.inicio || corridas[0]?.inicio;
  const html = !de ? '' : `<div class="card" id="informe-erros" style="margin-top:12px;border-left:5px solid ${linhas.length || parou ? '#F76707' : '#2F9E44'}"><h2 style="font-size:18px">Informe de erros</h2>
    <p class="muted" style="margin-top:4px">Busca de ${esc(quando(de))}</p>
    ${parou ? '<p style="margin-top:8px"><strong>A busca parou no meio.</strong> Toque em «Buscar vagas agora» para começar de novo.</p>' : ''}
    ${linhas.length ? `<ul style="margin:10px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px;font-size:14px">${linhas.map((l) => { const n = antes.filter((s) => s.has(l.chave)).length; return `<li><strong>${esc(l.onde)}:</strong> ${esc(l.oque)} ${esc(l.fazer)}${n ? ` <span class="muted">Também aconteceu em ${n} das ${antes.length} buscas anteriores.</span>` : ''}<details><summary class="muted" style="cursor:pointer">Detalhe técnico</summary><code style="overflow-wrap:anywhere">${esc(l.tecnico)}</code></details></li>`; }).join('')}</ul>` : parou ? '' : '<p style="margin-top:8px">Nenhum erro.</p>'}</div>`;
  if (alvo.dataset.html !== html) { alvo.dataset.html = html; alvo.innerHTML = html; }   // não fecha o detalhe que a pessoa abriu
}

// ---------- acompanhamento ----------
let estado = null, relogio = null, avisado = null, falha = '';
const aoFim = [];
export const aoTerminarBusca = (f) => aoFim.push(f);
const ocupado = (s) => ['na_fila', 'buscando'].includes(s?.estado);
const revisando = (s) => s?.ultima?.fim && s.ultima.andamento?.fase === 'revisando' && Date.now() - Date.parse(s.ultima.fim) < 20 * 6e4;

function frase(s) {
  const u = s.ultima, a = u?.andamento, pub = a?.publicadas ?? soma(u?.resumo, 'cargadas'), rev = a?.revisao || 0;
  const entrou = `${pub ? pl(pub, 'vaga publicada', 'vagas publicadas') : 'nenhuma vaga nova'}${rev ? ` e ${pl(rev, 'à espera da sua revisão', 'à espera da sua revisão')}` : ''}`;
  if (s.estado === 'na_fila') return 'Pedido enviado. A busca começa em um ou dois minutos.';
  if (s.estado === 'nao_comecou') return 'A busca pedida não começou. Tente de novo.';
  if (s.estado === 'parou' || u?.andamento?.fase === 'parou') return 'A última busca parou no meio. Tente de novo.';
  if (s.estado === 'buscando') return { lendo: `Lendo ${a?.agora || 'os sites'} (${Math.min((a?.feitos || 0) + 1, a?.total || 1)} de ${a?.total || '…'})`, conferindo: 'Conferindo as cidades das vagas achadas', procurando: `Vendo se ${a?.agora || 'outras empresas'} abriu vagas`, publicando: 'Publicando as vagas achadas', textos: `${entrou[0].toUpperCase()}${entrou.slice(1)}. Escrevendo as descrições${a?.textos?.total ? ` (${a.textos.feitos} de ${a.textos.total})` : ''}`, revisando: 'Terminando' }[a?.fase] || `Buscando desde as ${hora(u.inicio)}`;
  if (!u) return 'O robô ainda não fez nenhuma busca.';
  return `Última busca ${quando(u.inicio)}: ${entrou}.${revisando(s) ? ' O Gemini está revisando.' : ''}`;
}
// Os avisos, do mais novo ao mais antigo.
function avisos(s) {
  const u = s.ultima, a = u?.andamento; if (!a || s.estado === 'na_fila') return [];
  const l = [[u.inicio, '<strong>Busca iniciada</strong>']];
  for (const x of a.sitios || []) l.push([x.h, `<strong>${esc(x.n)}:</strong> ${x.erro && !x.novas ? '<span style="color:#B42318">não deu para ler</span>' : x.novas ? `${pl(x.novas, 'vaga nova encontrada', 'vagas novas encontradas')}` : x.lista === 0 ? 'sem vagas abertas' : 'nada novo'}${x.lista && !x.erro ? ` <span class="muted">(${pl(x.lista, 'aberta', 'abertas')} no site)</span>` : ''}`]);
  if (a.publicado_em) l.push([a.publicado_em, `<strong>${pl(a.publicadas, 'vaga publicada', 'vagas publicadas')}</strong>${a.revisao ? `, ${pl(a.revisao, 'retida para você revisar', 'retidas para você revisar')}` : ''}`]);
  if (u.fim) l.push([u.fim, `<strong>Busca terminada</strong>${u.erros?.length ? `, com ${pl(u.erros.length, 'erro', 'erros')}` : ', sem erros'}`]);
  if (u.fim && u.resumo?.professor) l.push([a.em, `<strong>Gemini:</strong> ${esc(doProfessor(u.resumo.professor))}`]);
  return l.reverse();
}
function pinta() {
  const s = estado; if (!s) return;
  const a = s.ultima?.andamento, busy = ocupado(s), erros = s.estado === 'na_fila' ? 0 : s.ultima?.erros?.length || 0;
  const passos = s.estado === 'buscando' && a?.total ? (a.fase === 'lendo' ? a.feitos / a.total * 80 : a.textos?.total ? 85 + a.textos.feitos / a.textos.total * 15 : 85) : 0;
  $$('[data-busca]').forEach((c) => {
    const curto = c.dataset.busca === 'curto';
    if (!c.querySelector('[data-b-estado]')) c.innerHTML = `<div class="row" style="gap:12px;align-items:center"><span style="flex:1 1 260px"><strong style="font-size:18px">Novas vagas</strong><br><span data-b-estado role="status" aria-live="polite" style="font-size:14px"></span></span><button type="button" class="btn btn-dark" data-buscar data-so="gestor">Buscar vagas agora</button></div>
      <div data-b-barra hidden style="margin-top:12px;height:10px;border-radius:6px;background:#EEF1F7;overflow:hidden"><span style="display:block;height:100%;background:#C2410C;transition:width .6s"></span></div>
      ${curto ? '<p class="row" style="gap:6px 16px;margin-top:10px;font-size:14px"><span data-b-erros></span><button type="button" class="link" data-ir="robo" style="background:none;border:0;padding:0;font:inherit;font-weight:600;color:#C2410C;text-decoration:underline;cursor:pointer">Acompanhar os detalhes ›</button></p>' : '<p class="muted" style="margin-top:10px;font-size:14px">Leva de 10 a 40 minutos e continua mesmo com esta página fechada. O LinkedIn fica de fora: para ele, peça NOVAS VAGAS ao Claude.</p><div data-b-avisos style="margin-top:12px"></div>'}`;
    const t = falha || frase(s), e = c.querySelector('[data-b-estado]'), b = c.querySelector('[data-buscar]'), barra = c.querySelector('[data-b-barra]');
    if (e.textContent !== t) e.textContent = t;
    b.disabled = busy; b.textContent = busy ? 'Buscando…' : 'Buscar vagas agora';
    barra.hidden = s.estado !== 'buscando' || !a; barra.firstElementChild.style.width = `${passos}%`;
    if (curto) c.querySelector('[data-b-erros]').innerHTML = erros ? `<span style="color:#B42318;font-weight:600">${pl(erros, 'erro', 'erros')} na busca</span>` : '';
    else {
      const l = avisos(s), x = c.querySelector('[data-b-avisos]');
      const html = l.length ? `<h3 style="font-size:16px">Avisos da busca</h3><ol id="avisos-busca" tabindex="0" aria-label="Avisos da busca" style="list-style:none;margin:8px 0 0;padding:0;max-height:340px;overflow:auto;font-size:14px">${l.map(([h, txt]) => `<li style="display:flex;gap:12px;padding:7px 0;border-top:1px solid #EEF1F7"><span class="muted" style="flex:0 0 42px">${hora(h)}</span><span>${txt}</span></li>`).join('')}</ol>` : '';
      if (x.dataset.html !== html) { const topo = x.querySelector('ol')?.scrollTop || 0; x.dataset.html = html; x.innerHTML = html; const ol = x.querySelector('ol'); if (ol) ol.scrollTop = topo; }
    }
  });
  informeErros();
}
// Aviso curto na tela, em qualquer aba do painel, quando a busca muda de etapa.
function avisaNaTela(s) {
  const u = s.ultima, etapa = s.estado === 'na_fila' ? 'pedida' : s.estado === 'parou' ? 'parou' : u?.fim ? 'fim' : u?.andamento?.publicado_em ? 'publicadas' : u ? 'iniciada' : '', agora = `${u?.id}|${etapa}`;
  if (avisado && avisado !== agora) {
    const a = u?.andamento, n = a?.publicadas ?? soma(u?.resumo, 'cargadas'), e = u?.erros?.length || 0;
    const t = { iniciada: 'Busca de vagas iniciada', publicadas: n ? pl(n, 'vaga publicada', 'vagas publicadas') : 'Nenhuma vaga nova desta vez', fim: `Busca terminada${e ? `, com ${pl(e, 'erro', 'erros')}` : ''}`, parou: 'A busca de vagas parou no meio' }[etapa];
    if (t) toast(t);
    if (etapa === 'fim' || etapa === 'parou') aoFim.forEach((f) => f());
  }
  avisado = agora;
}
export async function acompanhaBusca() {
  clearTimeout(relogio);
  try { estado = await adminRoboEstado(); falha = ''; avisaNaTela(estado); pinta(); }
  catch { if (!estado) $$('[data-busca]').forEach((c) => { c.innerHTML = '<p class="muted">Não foi possível ler a situação da busca.</p>'; }); }
  clearTimeout(relogio);
  relogio = setTimeout(acompanhaBusca, document.hidden ? 12e4 : ocupado(estado) || revisando(estado) ? 8e3 : 6e4);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && estado) acompanhaBusca(); });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-buscar]'); if (!b) return;
  $$('[data-buscar]').forEach((x) => { x.disabled = true; });
  try { await adminRoboBuscar(); toast('Busca pedida'); await acompanhaBusca(); }
  catch (err) { await acompanhaBusca(); falha = err.message || 'Não foi possível pedir a busca. Tente de novo.'; pinta(); }
});
