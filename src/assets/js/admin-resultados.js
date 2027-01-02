// Início, resultados clicáveis e relatório do painel da equipe (em português).
import { adminRelatorio, adminRobo, siteCountries, adminPainel, adminMetaSalvar, adminBuscas, adminLinkedin, linkedinPosts, adminVagasLote } from './api.js';
import { vagasProntas, tituloPorSlug, loadVagas } from './admin-vagas.js';
import { mapHTML } from './stats.js';
import { $, $$, esc, toast } from './lib.js';

export const ORIGEM = { linkedin: 'LinkedIn', google: 'Google', whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', directo: 'Direto ou não identificado', otros: 'Outros sites' };
const MOTIVO = ['Pediram dinheiro, depósito ou curso pago', 'A empresa não existe ou não responde', 'Informação falsa ou enganosa', 'Requisitos discriminatórios', 'Outro motivo', 'A vaga já fechou', 'Dados errados (cidade, salário, contato)'];
const SITUACAO = { published: 'No ar', review: 'Em revisão', rejected: 'Recusada', removed: 'Retirada', expired: 'Vencida', closed: 'Encerrada' };
const CONTA = { pending: 'Aguardando', approved: 'Aprovada', rejected: 'Recusada', blocked: 'Bloqueada' };
export const COR = { cliques: '#C2410C', visitas: '#0C8599', leituras: '#0C8599', vagas: '#10204A', envios: '#C2410C' };
const PERIODOS = [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [0, 'Tudo']];

export const num = (v) => Number(v || 0).toLocaleString('pt-BR');
export const pct = (a, b) => (b ? `${(a / b * 100).toLocaleString('pt-BR', { maximumFractionDigits: a / b < 0.1 ? 1 : 0 })}%` : '–');
export const soma = (rows, k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
// A série vem como «2027-01-01»: sem passar por Date, para o dia não mudar com o fuso do aparelho.
const diaBR = (d) => d.slice(0, 10).split('-').slice(1).reverse().join('/');
// Só a data (AAAA-MM-DD) é meia-noite em Londres: no Paraguai viraria o dia anterior.
export const dataBR = (d) => new Date(/^\d{4}-\d\d-\d\d$/.test(d) ? `${d}T12:00:00` : d).toLocaleDateString('pt-BR');
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;

// ---------- dados (um pedido por período; «Atualizar» pede de novo) ----------
let dias = 30;
const cache = new Map();
function dados(d = dias, novo = false) {
  if (novo || !cache.has(d)) {
    const p = adminRelatorio(d);
    cache.set(d, p);
    p.catch(() => cache.delete(d));
  }
  return cache.get(d);
}

// ---------- peças ----------
function variacao(r, k) {
  if (!r.anterior) return '';
  const a = r.anterior[k], b = r.total[k];
  if (!a && !b) return 'igual ao período anterior';
  if (!a) return 'antes: 0';
  const v = Math.round((b - a) / a * 100);
  return v === 0 ? 'igual ao período anterior' : `${v > 0 ? '▲' : '▼'} ${num(Math.abs(v))}% · antes: ${num(a)}`;
}
export function barras(rows, { nome = 'nome', valor, cor, abre, rotulo = (x) => x, limite = 8 }) {
  const l = rows.filter((r) => Number(r[valor]) > 0);
  if (!l.length) return '<p class="muted">Ainda sem dados neste período.</p>';
  const max = Math.max(...l.map((r) => Number(r[valor])));
  return l.slice(0, limite).map((r) => {
    const dentro = `<span>${esc(rotulo(r[nome]))}</span><span class="track"><span class="fill" style="width:${Math.max(2, Math.round(r[valor] / max * 100))}%;background:${cor}"></span></span><b style="text-align:right">${num(r[valor])}</b>`;
    return abre ? `<button type="button" class="bar-row bar-btn" data-ver="${abre}" data-chave="${esc(r[nome])}">${dentro}</button>` : `<div class="bar-row">${dentro}</div>`;
  }).join('');
}
// Colunas por dia (ou por semana, quando o período é longo). Tocar numa coluna mostra o número.
function colunas(serie, k, cor, nome) {
  let pts = serie.map((d) => ({ t: diaBR(d.dia), n: Number(d[k]) }));
  if (pts.length > 45) {
    const s = [];
    for (let i = pts.length; i > 0; i -= 7) { const g = pts.slice(Math.max(0, i - 7), i); s.unshift({ t: g.length > 1 ? `${g[0].t} a ${g.at(-1).t}` : g[0].t, n: soma(g, 'n') }); }
    pts = s;
  }
  const max = Math.max(1, ...pts.map((p) => p.n));
  const L = 640, A = 170, base = 146, passo = L / pts.length, larg = Math.min(24, Math.max(2, passo - 2));
  const pico = pts.findIndex((p) => p.n === max);
  const marca = (i, ancora) => `<text x="${ancora === 'start' ? 0 : ancora === 'end' ? L : (i + .5) * passo}" y="${A - 6}" text-anchor="${ancora}">${esc(pts[i].t.split(' a ')[0])}</text>`;
  const col = pts.map((p, i) => {
    const h = p.n / max * 118, x = i * passo + (passo - larg) / 2, r = Math.min(4, larg / 2, h);
    const txt = `${p.t}: ${num(p.n)}`;
    return `<g data-n="${esc(txt)}"><rect x="${i * passo}" y="0" width="${passo}" height="${base}" fill="transparent"/>${p.n ? `<path d="M${x} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${larg - 2 * r}q${r} 0 ${r} ${r}v${h - r}z" fill="${cor}"/>` : ''}<title>${esc(txt)}</title></g>`;
  }).join('');
  const pico_x = Math.min(L - 14, Math.max(14, (pico + .5) * passo));
  return `<figure class="colunas"><figcaption>${esc(nome)} por ${serie.length > 45 ? 'semana' : 'dia'} <span class="muted colunas-leitura" aria-live="polite">Toque numa coluna para ver o número.</span></figcaption>
    <svg viewBox="0 0 ${L} ${A}" role="img" aria-label="${esc(`${nome}: ${num(soma(pts, 'n'))} no período, máximo de ${num(max)} em ${pts[Math.max(0, pico)].t}`)}"><line x1="0" x2="${L}" y1="${base}" y2="${base}" stroke="#D5DBEA"/>${col}${pico >= 0 && pts[pico].n ? `<text x="${pico_x}" y="${base - 124}" text-anchor="middle" class="pico">${num(max)}</text>` : ''}${marca(0, 'start')}${pts.length > 2 ? marca(pts.length - 1, 'end') : ''}</svg></figure>`;
}
document.addEventListener('pointerover', mostraColuna);
document.addEventListener('click', mostraColuna);
function mostraColuna(e) {
  const g = e.target.closest?.('.colunas g[data-n]');
  if (g) g.closest('.colunas').querySelector('.colunas-leitura').textContent = g.dataset.n;
}
export function tabela(cols, rows, { vazio = 'Nada neste período.', limite = 15 } = {}) {
  if (!rows.length) return `<p class="muted">${esc(vazio)}</p>`;
  const linha = (r) => `<tr>${cols.map(([, f, n]) => { const t = f(r); return `<td${n ? ' class="n"' : String(t).replace(/<[^>]*>/g, '').length > 50 ? ' class="larga"' : ''}>${t}</td>`; }).join('')}</tr>`;
  return `<div class="tabela"><table class="t"><thead><tr>${cols.map(([t, , n]) => `<th${n ? ' class="n"' : ''}>${esc(t)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, limite).map(linha).join('')}</tbody></table></div>${rows.length > limite ? `<p class="muted nota">Mostrando ${limite} de ${num(rows.length)}.</p>` : ''}`;
}
const vagaLink = (v) => (v.no_ar ? `<a href="../vacancia/${encodeURIComponent(v.slug)}/" target="_blank" rel="noopener">${esc(v.title)}</a>` : `${esc(v.title)} <span class="muted">(${esc((SITUACAO[v.status] === 'No ar' ? 'Vencida' : SITUACAO[v.status] || v.status).toLowerCase())})</span>`);
const COL_VAGA = [['Vaga', vagaLink], ['Cidade', (v) => esc(v.cidade)], ['Leituras', (v) => num(v.leituras), 1], ['Cliques', (v) => num(v.cliques), 1]];
const colGrupo = (t) => [[t, (r) => esc(r.nome)], ['No ar', (r) => num(r.no_ar), 1], ['Leituras', (r) => num(r.leituras), 1], ['Cliques', (r) => num(r.cliques), 1], ['De cada 100 leituras', (r) => taxa(r), 1]];
// Com poucas leituras a taxa engana: só aparece a partir de 10.
const taxa = (r) => (r.leituras >= 10 && r.cliques <= r.leituras ? num(Math.round(r.cliques / r.leituras * 100)) : '–');
const semClique = (r) => r.vagas.filter((v) => v.no_ar && v.leituras >= 3 && !v.cliques).sort((a, b) => b.leituras - a.leituras);
const nomeCV = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

// Frases prontas: só entram quando os números dão base para elas.
function destaques(r) {
  const t = r.total, out = [];
  if (r.anterior?.cliques >= 5) { const v = Math.round((t.cliques - r.anterior.cliques) / r.anterior.cliques * 100); if (Math.abs(v) >= 10) out.push(`Os cliques em “Postularme” ${v > 0 ? 'subiram' : 'caíram'} ${num(Math.abs(v))}% em relação ao período anterior (${num(r.anterior.cliques)} para ${num(t.cliques)}).`); }
  if (t.leituras >= 20) out.push(`De cada 100 leituras de vagas, ${num(Math.round(soma(r.vagas, 'cliques') / t.leituras * 100))} terminam em clique para se candidatar.`);
  const o = r.origens.find((x) => x.origem !== 'directo');
  if (o && t.visitas >= 20) out.push(`${ORIGEM[o.origem] || o.origem} é a origem identificada que mais traz gente: ${num(o.n)} visitas, ${pct(o.n, t.visitas)} do total.`);
  const g = r.origens.find((x) => x.origem === 'google')?.n || 0;
  if (t.visitas >= 50 && g / t.visitas < 0.05) out.push(`O Google ainda traz pouca gente: ${plural(g, 'visita', 'visitas')}.`);
  const falta = r.cidades.filter((c) => !['Remoto', 'Ciudad no informada'].includes(c.nome) && c.cliques >= 3 && c.no_ar < 5).sort((a, b) => b.cliques - a.cliques)[0];
  if (falta) out.push(`${falta.nome} tem procura e pouca oferta: ${num(falta.cliques)} cliques e ${plural(falta.no_ar, 'vaga no ar', 'vagas no ar')}. Vale buscar mais vagas lá.`);
  const f = r.fontes.filter((x) => x.leituras >= 20 && x.cliques <= x.leituras).sort((a, b) => b.cliques / b.leituras - a.cliques / a.leituras)[0];
  if (f?.cliques) out.push(`Fonte com melhor resposta: ${f.nome}, com ${taxa(f)} cliques a cada 100 leituras.`);
  const sc = semClique(r).length;
  if (sc) out.push(`${plural(sc, 'vaga no ar foi lida', 'vagas no ar foram lidas')} 3 vezes ou mais sem nenhum clique: confira o texto e o link.`);
  const lidas = r.vagas.filter((v) => v.no_ar && v.leituras).length;
  if (r.agora.no_ar >= 20 && lidas < r.agora.no_ar) out.push(`${num(r.agora.no_ar - lidas)} das ${num(r.agora.no_ar)} vagas no ar não tiveram nenhuma leitura no período.`);
  if (r.agora.vencem_3d) out.push(`${plural(r.agora.vencem_3d, 'vaga vence', 'vagas vencem')} nos próximos 3 dias.`);
  return out;
}
const listaDestaques = (r) => { const d = destaques(r); return d.length ? `<ul class="destaques">${d.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Ainda há poucos dados neste período para tirar conclusões.</p>'; };

// ---------- janela de detalhe ----------
const DETALHE = {
  visitas: (r) => ['Visitas', `Cada acesso vindo de fora do site. Uma visita que continua navegando conta uma vez só.`, `${colunas(r.serie, 'visitas', COR.visitas, 'Visitas')}
    <h3>De onde vieram</h3>${barras(r.origens, { nome: 'origem', valor: 'n', cor: COR.visitas, abre: 'origem', rotulo: (o) => ORIGEM[o] || o })}
    <h3>Por onde entraram</h3>${tabela(COL_PAG, paginas(r.paginas))}
    <h3>Em que horário (Paraguai)</h3>${barras(faixas(r.horas), { valor: 'n', cor: COR.visitas })}`],
  cliques: (r) => ['Cliques em “Postularme”', 'Quem tocou no botão para se candidatar. Não sabemos se o currículo foi enviado: isso acontece no site ou no e-mail da empresa.', `${colunas(r.serie, 'cliques', COR.cliques, 'Cliques')}
    ${funil(r)}
    <h3>Vagas mais procuradas</h3>${tabela(COL_VAGA, r.vagas.filter((v) => v.cliques), { limite: 10 })}
    <h3>Lidas e sem nenhum clique</h3><p class="muted nota">Vagas no ar com 3 leituras ou mais. Texto curto, cidade errada ou link quebrado costumam ser a causa.</p>${tabela(COL_VAGA, semClique(r), { limite: 10, vazio: 'Nenhuma: todas as vagas lidas receberam clique.' })}
    <h3>Por área</h3>${barras(r.areas, { valor: 'cliques', cor: COR.cliques, abre: 'area' })}
    ${r.curriculos.length ? `<h3>Página «Enviar currículo»</h3>${tabela([['Empresa', (x) => esc(nomeCV(x.empresa))], ['Cliques', (x) => num(x.n), 1]], r.curriculos, { limite: 10 })}` : ''}`],
  vagas: (r) => ['Vagas publicadas', `${plural(r.total.vagas, 'vaga entrou', 'vagas entraram')} no período. Agora há ${num(r.agora.no_ar)} no ar, e ${plural(r.agora.vencem_3d, 'vence', 'vencem')} nos próximos 3 dias.`, `${colunas(r.serie, 'vagas', COR.vagas, 'Vagas novas')}
    <h3>Por fonte</h3>${tabela(COL_FONTE, r.fontes, { limite: 30 })}
    <h3>No ar por cidade</h3>${barras([...r.cidades].sort((a, b) => b.no_ar - a.no_ar), { valor: 'no_ar', cor: COR.vagas, abre: 'cidade', limite: 12 })}
    <h3>No ar por área</h3>${barras([...r.areas].sort((a, b) => b.no_ar - a.no_ar), { valor: 'no_ar', cor: COR.vagas, abre: 'area', limite: 12 })}`],
  empresas: (r) => ['Empresas cadastradas', `${plural(r.total.empresas, 'cadastro novo', 'cadastros novos')} no período. A lista mostra todas.`, `${tabela([['Empresa', (e) => esc(e.nome)], ['Cidade', (e) => esc(e.cidade)], ['Conta', (e) => esc(CONTA[e.status] || e.status)], ['Desde', (e) => dataBR(e.quando)], ['Vagas', (e) => num(e.vagas), 1], ['No ar', (e) => num(e.no_ar), 1]], r.empresas, { limite: 60, vazio: 'Nenhuma empresa cadastrada ainda.' })}
    <p><button type="button" class="btn btn-line btn-sm" data-ir="aprov">Abrir Aprovações</button></p>`],
  envios: (r) => ['Compartilhamentos', 'Toques em “WhatsApp” e em “copiar link” na página da vaga. Quem copia o endereço direto do navegador não entra na conta.', tabela([['Vaga', vagaLink], ['Cidade', (v) => esc(v.cidade)], ['Vezes', (v) => num(v.envios), 1]], r.vagas.filter((v) => v.envios).sort((a, b) => b.envios - a.envios), { vazio: 'Nenhuma vaga foi compartilhada neste período.' })],
  denuncias: (r) => ['Denúncias e retiradas', `${plural(r.total.denuncias, 'denúncia', 'denúncias')} e ${plural(r.total.retiradas, 'vaga retirada', 'vagas retiradas')} no período.`, `<h3>Denúncias</h3>${tabela([['Vaga', (x) => esc(x.title || 'Vaga apagada')], ['Motivo', (x) => esc(MOTIVO[x.motivo] || 'Outro motivo')], ['Data', (x) => dataBR(x.quando)]], r.denuncias, { vazio: 'Nenhuma denúncia neste período.' })}
    <h3>Vagas retiradas</h3>${tabela([['Vaga', (x) => esc(x.title)], ['Fonte', (x) => esc(x.fonte)], ['Data', (x) => dataBR(x.quando)]], r.retiradas, { vazio: 'Nenhuma vaga retirada neste período.' })}
    <p class="row"><button type="button" class="btn btn-line btn-sm" data-ir="den">Abrir Denúncias</button><button type="button" class="btn btn-line btn-sm" data-ir="ret">Abrir Recusadas e retiradas</button></p>`],
  origem: (r, o) => [ORIGEM[o] || o, o === 'directo' ? 'Quem digitou o endereço, abriu dos favoritos ou veio de um aplicativo que não diz de onde vem.' : 'Visitas vindas desta origem.', `<div class="stats">${ficha('Visitas', r.origens.find((x) => x.origem === o)?.n)}${ficha('Do total', pct(r.origens.find((x) => x.origem === o)?.n || 0, r.total.visitas))}</div><h3>Por onde entraram</h3>${tabela(COL_PAG, paginas(r.paginas.filter((p) => p.origem === o)), { limite: 30 })}`],
  cidade: (r, n) => grupo(r, n, 'cidade', 'cidades'),
  area: (r, n) => grupo(r, n, 'area', 'areas'),
};
const COL_PAG = [['Página', (p) => esc(p.pagina)], ['Visitas', (p) => num(p.n), 1]];
const COL_FONTE = [['Fonte', (f) => esc(f.nome)], ['Novas', (f) => num(f.novas), 1], ['No ar', (f) => num(f.no_ar), 1], ['Leituras', (f) => num(f.leituras), 1], ['Cliques', (f) => num(f.cliques), 1], ['Retiradas', (f) => num(f.retiradas), 1]];
export const ficha = (l, v) => `<div class="stat"><span>${esc(l)}</span><b>${typeof v === 'string' ? esc(v) : num(v)}</b></div>`;
function grupo(r, n, campo, lista) {
  const g = r[lista].find((x) => x.nome === n) || { no_ar: 0, leituras: 0, cliques: 0 };
  const v = r.vagas.filter((x) => x[campo] === n);
  return [n, n === 'Remoto' ? 'Vagas remotas de outros sites.' : campo === 'area' ? 'Vagas desta área.' : 'Vagas desta cidade (as remotas de outros sites ficam em «Remoto»).', `<div class="stats">${ficha('No ar agora', g.no_ar)}${ficha('Leituras', g.leituras)}${ficha('Cliques', g.cliques)}${ficha('De cada 100 leituras', taxa(g))}</div><h3>Vagas com movimento</h3>${tabela(COL_VAGA, v, { limite: 30, vazio: 'Nenhuma vaga lida neste período.' })}`];
}
function paginas(ps) {
  const m = new Map();
  ps.forEach((p) => { const k = nomePagina(p.pagina); m.set(k, (m.get(k) || 0) + p.n); });
  return [...m].map(([pagina, n]) => ({ pagina, n })).sort((a, b) => b.n - a.n);
}
const PAG = { '/': 'Página inicial', '/index.html': 'Página inicial', '/vacancias.html': 'Lista de vagas', '/guia.html': 'Guia', '/empresas.html': 'Para empresas', '/empresa/registro.html': 'Cadastro de empresa', '/legal.html': 'Termos e privacidade', '/seguridad.html': 'Segurança', '/ciudades.html': 'Cidades', '/enviar-curriculum.html': 'Enviar currículo' };
export function nomePagina(p) {
  if (PAG[p]) return PAG[p];
  const v = p.match(/^\/vacancia\/([^/]+)/);
  return v ? `Vaga: ${v[1].replace(/-[0-9a-f]{6}$/, '').replace(/-/g, ' ')}` : p;
}
const faixas = (h) => [['Madrugada (0h a 5h)', 0, 5], ['Manhã (6h a 11h)', 6, 11], ['Tarde (12h a 17h)', 12, 17], ['Noite (18h a 23h)', 18, 23]].map(([nome, a, b]) => ({ nome, n: soma(h.filter((x) => x.hora >= a && x.hora <= b), 'n') }));
function funil(r) {
  const t = r.total, c = soma(r.vagas, 'cliques');
  return `<h3>Da visita ao clique</h3><div class="stats">${ficha('Visitas ao site', t.visitas)}${ficha('Leituras de vagas', t.leituras)}${ficha('Cliques em vagas', c)}${ficha('Leituras que viram clique', c <= t.leituras ? pct(c, t.leituras) : '–')}</div>`;
}

let pilha = [];
function janela() {
  let d = $('#d-detalhe');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'd-detalhe'; d.setAttribute('aria-labelledby', 'd-detalhe-t');
  document.body.appendChild(d);
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-fecha]')) d.close();
    else if (e.target.closest('[data-volta]')) { pilha.pop(); pinta(); }
  });
  d.addEventListener('close', () => { pilha = []; });
  return d;
}
async function pinta() {
  const d = janela();
  const [tipo, chave] = pilha.at(-1);
  const r = await dados();
  const [t, sub, corpo] = DETALHE[tipo](r, chave);
  d.innerHTML = `<div class="detalhe-topo"><h2 id="d-detalhe-t">${esc(t)}</h2><span class="row" style="gap:8px;flex-wrap:nowrap">${pilha.length > 1 ? '<button type="button" class="btn btn-line btn-sm" data-volta>Voltar</button>' : ''}<button type="button" class="btn btn-line btn-sm" data-fecha>Fechar</button></span></div>
    <p class="muted nota">${esc(periodo(r))}. ${esc(sub)}</p>${corpo}`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ver]');
  if (!b) return;
  pilha.push([b.dataset.ver, b.dataset.chave]);
  pinta().catch(() => { pilha = []; toast('Não foi possível abrir os detalhes.'); });
});
const periodo = (r) => `De ${dataBR(r.desde)} a ${dataBR(r.ate)}`;

// ---------- seletor de período (Resultados e Relatório usam o mesmo) ----------
function seletores() {
  $$('[data-periodos]').forEach((el) => {
    el.innerHTML = PERIODOS.map(([d, t]) => `<button type="button" data-dias="${d}" aria-pressed="${d === dias}">${t}</button>`).join('');
  });
}
let aoMudar = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-dias]');
  if (!b) return;
  dias = Number(b.dataset.dias);
  seletores();
  aoMudar?.();
});
const ERRO = '<div class="alert alert-err">Não foi possível carregar os números. Toque em outro período ou recarregue a página.</div>';
// Se a pessoa troca de período antes da resposta, só o último pedido pinta a tela.
let pedido = 0;
async function carrega(alvo, pintar, novo) {
  const meu = ++pedido;
  seletores();
  alvo.setAttribute('aria-busy', 'true');
  try { const r = await dados(dias, novo); if (meu === pedido) await pintar(r); }
  catch { if (meu === pedido) alvo.innerHTML = ERRO; }
  finally { alvo.removeAttribute('aria-busy'); }
}

// ---------- Resultados ----------
const CARTOES = (r) => [
  ['visitas', 'Visitas', r.total.visitas, 'acessos vindos de fora do site'],
  ['cliques', 'Cliques em “Postularme”', r.total.cliques, 'a métrica principal do teste'],
  ['vagas', 'Vagas publicadas', r.total.vagas, `${num(r.agora.no_ar)} no ar agora`],
  ['empresas', 'Empresas cadastradas', r.empresas.length, `${num(r.total.empresas)} no período`],
  ['envios', 'Compartilhamentos', r.total.envios, 'WhatsApp e link copiado'],
  ['denuncias', 'Denúncias', r.total.denuncias, `vagas retiradas ${num(r.total.retiradas)}`],
];
export function loadResultados(novo = false) {
  aoMudar = () => loadResultados();
  siteCountries().then(async (rows) => { $('#mapa').innerHTML = await mapHTML(rows, 'pt', { label: 'Visitas' }); }).catch(() => { $('#mapa').innerHTML = '<p class="muted">Não foi possível carregar o mapa.</p>'; });
  const d = dias;
  adminBuscas(d).then((b) => { if (d === dias) $('#buscas').innerHTML = blocoBuscas(b); }).catch(() => { $('#buscas').innerHTML = '<p class="muted">Não foi possível carregar as buscas.</p>'; });
  return carrega($('#kpis'), (r) => {
    const ini = r.primeira_visita && new Date(r.primeira_visita);
    $('#dia').textContent = `${ini ? `Dia ${Math.min(90, Math.floor((Date.now() - ini) / 86400000) + 1)} de 90.` : 'O teste começa com a primeira visita.'} Toque em qualquer número, cidade ou origem para ver os detalhes. Ninguém é identificado.`;
    $('#kpis').innerHTML = CARTOES(r).map(([k, l, v, n]) => `<button type="button" class="stat stat-btn" data-ver="${k}"><span>${esc(l)}</span><b>${num(v)}</b><small class="muted">${esc(n)}</small>${k !== 'empresas' && variacao(r, k) ? `<small class="muted">${esc(variacao(r, k))}</small>` : ''}<i>Ver detalhes ›</i></button>`).join('');
    $('#destaques').innerHTML = listaDestaques(r);
    $('#por-cidade').innerHTML = barras(r.cidades, { valor: 'cliques', cor: COR.cliques, abre: 'cidade' });
    $('#por-fonte').innerHTML = barras(r.origens, { nome: 'origem', valor: 'n', cor: COR.visitas, abre: 'origem', rotulo: (o) => ORIGEM[o] || o });
    const h = r.contratou;
    $('#contratou').innerHTML = [['Sim', h.si || 0, 'tag-ok'], ['Não', h.no || 0, ''], ['Não sei', h.aun || 0, 'tag-warn']].map(([l, v, c]) => `<span class="tag ${c}" style="padding:10px 16px;font-size:15px">${l}: <b>${v}</b></span>`).join('');
  }, novo);
}

// ---------- Relatório ----------
export function loadRelatorio(novo = false) {
  aoMudar = () => loadRelatorio();
  $$('[data-relatorio-acao]').forEach((b) => { b.disabled = true; });
  const d = dias;
  return carrega($('#relatorio'), async (r) => {
    const buscas = await adminBuscas(d).catch(() => null);
    if (d !== dias) return;
    const t = r.total, ant = r.anterior;
    const linha = (l, k) => ({ l, v: t[k], a: ant?.[k], x: variacao(r, k).split(' · ')[0] });
    const resumo = [linha('Visitas', 'visitas'), linha('Leituras de vagas', 'leituras'), linha('Cliques em “Postularme”', 'cliques'), linha('Compartilhamentos', 'envios'), linha('Vagas novas', 'vagas'), linha('Empresas novas', 'empresas'), linha('Denúncias', 'denuncias')];
    const bloco = (titulo, html) => `<section class="card"><h2>${esc(titulo)}</h2>${html}</section>`;
    $('#relatorio').innerHTML = `<header><h2 class="rel-titulo">Relatório do Se Busca PY</h2><p class="muted">${esc(periodo(r))} · ${num(r.agora.no_ar)} vagas no ar · ${plural(r.agora.boletim, 'inscrito', 'inscritos')} no boletim</p></header>
      ${bloco('O que chama a atenção', listaDestaques(r))}
      ${bloco('Resumo', tabela([['Número', (x) => esc(x.l)], ['No período', (x) => num(x.v), 1], ...(ant ? [['Antes', (x) => num(x.a), 1], ['Variação', (x) => esc(x.x.startsWith('antes') ? 'novo' : x.x.startsWith('igual') ? 'igual' : x.x), 1]] : [])], resumo) + (ant ? `<p class="muted nota">«Antes» são os ${r.dias} dias anteriores, até a mesma hora.</p>` : ''))}
      ${bloco('Visitas', colunas(r.serie, 'visitas', COR.visitas, 'Visitas') + tabela([['Origem', (o) => esc(ORIGEM[o.origem] || o.origem)], ['Visitas', (o) => num(o.n), 1], ['Do total', (o) => pct(o.n, t.visitas), 1]], r.origens))}
      ${bloco('Cliques para se candidatar', colunas(r.serie, 'cliques', COR.cliques, 'Cliques') + tabela(COL_VAGA, r.vagas.filter((v) => v.cliques), { limite: 10 }))}
      ${bloco('Cidades: procura e oferta', tabela(colGrupo('Cidade'), r.cidades))}
      ${bloco('Áreas: procura e oferta', tabela(colGrupo('Área'), r.areas))}
      ${bloco('Fontes das vagas', tabela(COL_FONTE, r.fontes, { limite: 30 }))}
      ${bloco('Lidas e sem nenhum clique', tabela(COL_VAGA, semClique(r), { limite: 10, vazio: 'Nenhuma vaga no ar nesta situação.' }))}
      ${buscas ? bloco('O que as pessoas buscam no site', blocoBuscas(buscas)) : ''}`;
    $$('[data-relatorio-acao]').forEach((b) => { b.disabled = false; });
  }, novo);
}
// Planilha: ponto e vírgula e BOM, para o Excel em português abrir as colunas e os acentos certos.
export const celula = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function planilha(r) {
  const l = [['Relatório do Se Busca PY', periodo(r)], [], ['Dia', 'Visitas', 'Leituras', 'Cliques', 'Vagas novas'], ...r.serie.map((d) => [d.dia, d.visitas, d.leituras, d.cliques, d.vagas]),
    [], ['Cidade', 'No ar', 'Leituras', 'Cliques'], ...r.cidades.map((c) => [c.nome, c.no_ar, c.leituras, c.cliques]),
    [], ['Área', 'No ar', 'Leituras', 'Cliques'], ...r.areas.map((c) => [c.nome, c.no_ar, c.leituras, c.cliques]),
    [], ['Fonte', 'Novas', 'No ar', 'Leituras', 'Cliques', 'Retiradas'], ...r.fontes.map((f) => [f.nome, f.novas, f.no_ar, f.leituras, f.cliques, f.retiradas]),
    [], ['Origem das visitas', 'Visitas'], ...r.origens.map((o) => [ORIGEM[o.origem] || o.origem, o.n]),
    [], ['Vaga', 'Cidade', 'Área', 'Fonte', 'Situação', 'Leituras', 'Cliques', 'Compartilhada'], ...r.vagas.map((v) => [v.title, v.cidade, v.area, v.fonte, v.no_ar ? 'No ar' : v.status === 'published' ? 'Vencida' : SITUACAO[v.status] || v.status, v.leituras, v.cliques, v.envios])];
  return '\ufeff' + l.map((x) => x.map(celula).join(';')).join('\r\n');
}
document.addEventListener('vagas-mudaram', () => cache.clear());
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-relatorio-acao]');
  if (!b) return;
  if (b.dataset.relatorioAcao === 'imprimir') { window.print(); return; }
  try {
    const r = await dados();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([planilha(r)], { type: 'text/csv;charset=utf-8' }));
    a.download = `relatorio-se-busca-py-${r.serie.at(-1).dia}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch { toast('Não foi possível gerar a planilha.'); }
});

// ---------- Início do painel ----------
const FILAS = [['aprov', 'b-aprov', 'Aprovações'], ['den', 'b-den', 'Denúncias'], ['rec', 'b-rec', 'Recursos'], ['pedret', 'b-pedret', 'Pedidos de retirada'], ['chat', 'b-chat', 'Chat e contatos']];
function filas() {
  const n = FILAS.map(([, id]) => Number($(`#${id}`).textContent) || 0);
  const total = n.reduce((a, b) => a + b, 0);
  $('#menu-n').textContent = total; $('#menu-n').hidden = !total;
  $('#inicio-filas-t').textContent = total ? `Esperando você: ${num(total)}` : 'Nada esperando você';
  $('#inicio-filas').innerHTML = FILAS.map(([t, , l], i) => `<button type="button" class="stat stat-btn${n[i] ? ' stat-alerta' : ''}" data-ir="${t}"><span>${esc(l)}</span><b>${num(n[i])}</b><i>Abrir ›</i></button>`).join('');
}
export function loadInicio() {
  filas();
  dados(7).then((r) => {
    const k = [['Visitas', 'visitas'], ['Cliques em “Postularme”', 'cliques'], ['Vagas novas', 'vagas']];
    $('#inicio-numeros').innerHTML = k.map(([l, c]) => `<button type="button" class="stat stat-btn" data-ir="res"><span>${esc(l)}</span><b>${num(r.total[c])}</b><small class="muted">${esc(variacao(r, c))}</small><i>Ver resultados ›</i></button>`).join('')
      + `<button type="button" class="stat stat-btn" data-ir="vag"><span>Vagas no ar</span><b>${num(r.agora.no_ar)}</b><small class="muted">${esc(plural(r.agora.vencem_3d, 'vence', 'vencem'))} em 3 dias</small><i>Ver vagas ›</i></button>`;
  }).catch(() => { $('#inicio-numeros').innerHTML = ERRO; });
  carregaPainel().catch(() => { $('#metas').innerHTML = '<p class="muted">Não foi possível carregar as metas.</p>'; });
  adminRobo().then((d) => {
    const u = d.execucoes[0];
    const erros = u?.erros?.length || 0;
    $('#inicio-robo').innerHTML = u ? `<strong>Robô de vagas:</strong> última corrida em ${esc(new Date(u.inicio).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}${erros ? `, com ${plural(erros, 'erro', 'erros')}` : ', sem erros'}. ${plural(d.cargadas_7d, 'vaga carregada', 'vagas carregadas')} em 7 dias.` : '<strong>Robô de vagas:</strong> nenhuma corrida registrada.';
  }).catch(() => { $('#inicio-robo').textContent = 'Não foi possível ler o estado do robô.'; });
}
export const METAS = [['cliques', 'Cliques por semana', 'nos últimos 7 dias'], ['visitas', 'Visitas por semana', 'nos últimos 7 dias'], ['empresas', 'Empresas aprovadas', 'no total'], ['boletim', 'Inscritos no boletim', 'no total']];
let painel = null;
async function carregaPainel() {
  painel = await adminPainel();
  $('#inicio-alertas').innerHTML = painel.alertas.map((a) => `<div class="alert alert-warn" style="margin-top:12px"><strong>Atenção:</strong> ${esc(a)}</div>`).join('');
  const l = METAS.filter(([k]) => painel.metas[k]);
  $('#metas').innerHTML = l.length ? l.map(([k, t, n]) => {
    const a = painel.atual[k], m = painel.metas[k], p = Math.min(100, Math.round(a / m * 100));
    return `<div class="meta"><span><strong>${esc(t)}</strong> <span class="muted">${esc(n)}</span></span><span><b>${num(a)}</b> de ${num(m)}</span><span class="track" role="progressbar" aria-label="${esc(t)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><span class="fill${p >= 100 ? ' feita' : ''}" style="width:${p}%"></span></span>${p >= 100 ? '<span class="tag tag-ok">✓ Meta alcançada</span>' : ''}</div>`;
  }).join('') : '<p class="muted">Nenhuma meta definida ainda.</p>';
  $('#metas-editar').hidden = false;
  return painel;
}
const editarMetas = (abre) => { $('#f-metas').hidden = !abre; $('#metas').hidden = abre; $('#metas-editar').hidden = abre; };
$('#metas-editar').addEventListener('click', () => { METAS.forEach(([k]) => { $('#f-metas').elements[k].value = painel.metas[k] || ''; }); editarMetas(true); });
$('#metas-cancelar').addEventListener('click', () => editarMetas(false));
$('#f-metas').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, b = f.querySelector('.btn-dark'); b.disabled = true;
  try {
    for (const [k] of METAS) { const v = Number(f.elements[k].value) || 0; if (v !== (painel.metas[k] || 0)) await adminMetaSalvar(k, v); }
    await carregaPainel(); editarMetas(false); toast('Metas salvas.');
  } catch { toast('Não foi possível salvar as metas.'); } finally { b.disabled = false; }
});

// ---------- o que as pessoas buscam ----------
const nomeBusca = (b) => [b.termo && `«${b.termo}»`, b.cidade && `em ${b.cidade}`].filter(Boolean).join(' ');
function blocoBuscas(b, limite = 10) {
  if (!b.total) return `<p class="muted">${b.desde ? 'Nenhuma busca neste período.' : 'A contagem começou agora: as buscas aparecem aqui conforme as pessoas usarem o site.'}</p>`;
  return `<p class="muted nota">${num(b.total)} ${b.total === 1 ? 'busca' : 'buscas'} no período, ${num(b.vazias)} sem nenhuma vaga.</p>
    <h3 class="sub">Buscaram e não encontraram</h3>${tabela([['Busca', (x) => esc(nomeBusca(x))], ['Vezes', (x) => num(x.n), 1]], b.sem_resultado, { limite, vazio: 'Todas as buscas encontraram alguma vaga.' })}
    <h3 class="sub">Mais buscadas</h3>${tabela([['Busca', (x) => esc(nomeBusca(x))], ['Vezes', (x) => num(x.n), 1], ['Sem vaga', (x) => num(x.vazias), 1]], b.mais, { limite })}`;
}

// ---------- links das vagas ----------
const MOTIVO_LINK = [[/^HTTP (\d+)/, (m) => (m[1] === '403' || m[1] === '429' ? `O site recusou a leitura (erro ${m[1]})` : `O site respondeu com erro ${m[1]}`)], [/otra p[aá]gina/, () => 'O link leva para outra página'], [/no respondi[oó]/, () => 'O site não respondeu'], [/ya no existe/, () => 'A página não existe mais'], [/lista general/, () => 'O link leva para a lista geral do site'], [/plazo/, () => 'O prazo do anúncio passou'], [/dice «(.+)»/, (m) => `O anúncio diz «${m[1]}»`]];
const motivoLink = (t) => { for (const [re, f] of MOTIVO_LINK) { const m = String(t || '').match(re); if (m) return f(m); } return t || 'Sem detalhe'; };
const abrirLink = (u, t) => (/^https?:\/\//i.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t));
export async function loadLinks() {
  const el = $('#links-resumo');
  try {
    const { links: k } = await adminPainel();
    const q = k.quebrados;
    el.innerHTML = `<div class="stats">${ficha('Para conferir', q.length)}${ficha('Abertos na última leitura', k.abertas)}${ficha('Fechados em 14 dias', k.fechadas.length)}${ficha('Ainda sem teste', k.nao_lidas)}</div>
      <p class="muted nota">${k.ultima ? `Última leitura: ${esc(new Date(`${k.ultima}Z`).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}.` : 'A primeira leitura ainda não aconteceu.'} «Ainda sem teste» inclui as vagas do LinkedIn e as que entraram nas últimas 20 horas.</p>
      <section class="card" style="margin-top:12px"><h2 style="font-size:18px;margin-bottom:8px">Para você conferir</h2>${q.length ? q.map((x) => `<div class="row link-linha" data-link="${x.id}"><span style="flex:1 1 240px"><strong>${esc(x.title)}</strong><br><span class="muted" style="font-size:13px">${esc(x.fonte || 'Empresa cadastrada')} · ${esc(motivoLink(x.motivo))}</span></span><span class="row" style="gap:8px">${/^https?:/i.test(x.url || '') ? `<a class="btn btn-line btn-sm" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Abrir o anúncio</a>` : ''}<button type="button" class="btn btn-danger btn-sm" data-link-retirar>Retirar vaga</button></span></div>`).join('') : '<p class="muted">Nenhum link com problema.</p>'}</section>
      <section class="card" style="margin-top:12px"><h2 style="font-size:18px;margin-bottom:8px">Saíram do ar sozinhas (14 dias)</h2>${tabela([['Vaga', (x) => abrirLink(x.url, x.title)], ['Motivo', (x) => esc(motivoLink(x.motivo))], ['Data', (x) => dataBR(x.quando)]], k.fechadas, { limite: 100, vazio: 'Nenhuma até agora.' })}</section>`;
  } catch { el.innerHTML = '<div class="alert alert-err">Não foi possível carregar os links.</div>'; }
}
$('#links-resumo').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-link-retirar]'); if (!b) return;
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toque de novo para retirar'; return; }
  b.disabled = true;
  try { await adminVagasLote([b.closest('[data-link]').dataset.link], 'retirar', 1); toast('Vaga retirada.'); loadVagas().catch(() => {}); await loadLinks(); }
  catch { b.disabled = false; toast('Não foi possível retirar.'); }
});

// ---------- posts do LinkedIn ----------
let ordemLi = 'visitas';
export async function loadLinkedin() {
  const el = $('#li-resumo');
  try {
    const [d, posts] = await Promise.all([adminLinkedin(), linkedinPosts(), vagasProntas().catch(() => {})]);
    const nome = (s) => d.vagas[s]?.titulo || tituloPorSlug(s) || s.replace(/-[0-9a-f]{6}$/, '').replace(/-/g, ' ');
    const lista = posts.map((p) => ({ ...p, visitas: p.slugs.reduce((n, s) => n + (d.vagas[s]?.visitas || 0), 0), cliques: p.slugs.reduce((n, s) => n + (d.vagas[s]?.cliques || 0), 0) }));
    const ligadas = soma(lista, 'visitas');
    // Hora do Paraguai, qualquer que seja o fuso do aparelho.
    const hora = (p) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Asuncion', hour: '2-digit', hourCycle: 'h23' }).format(new Date(p.em)));
    const turnos = [['Manhã (até 11h)', 0, 11], ['Começo da tarde (12h a 14h)', 12, 14], ['Fim da tarde (15h a 18h)', 15, 18], ['Noite (19h em diante)', 19, 23]].map(([n, a, b]) => { const g = lista.filter((p) => p.em && !p.resumo && hora(p) >= a && hora(p) <= b); return { nome: n, posts: g.length, media: g.length ? soma(g, 'visitas') / g.length : 0 }; });
    const ordenada = [...lista].sort((a, b) => (ordemLi === 'visitas' ? b.visitas - a.visitas || b.cliques - a.cliques : 0) || String(b.em || '').localeCompare(a.em || ''));
    const dec = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    el.innerHTML = `<div class="stats">${ficha('Posts feitos', lista.length)}${ficha('Visitas do LinkedIn', d.visitas)}${ficha('Ligadas a um post', ligadas)}${ficha('Visitas por post', lista.length ? dec(ligadas / lista.length) : '–')}</div>
      <section class="card" style="margin-top:16px"><h2 style="font-size:18px;margin-bottom:8px">Por horário do post</h2>${tabela([['Horário', (x) => esc(x.nome)], ['Posts', (x) => num(x.posts), 1], ['Visitas por post', (x) => (x.posts ? dec(x.media) : '–'), 1]], turnos)}<p class="muted nota">Só os posts de uma vaga. Com poucos posts por horário, a diferença pode ser acaso.</p></section>
      <section class="card" style="margin-top:16px"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2 style="font-size:18px">Cada post</h2><span class="seg" role="group" aria-label="Ordem">${[['visitas', 'Mais visitas'], ['data', 'Mais novos']].map(([k, t]) => `<button type="button" data-li-ordem="${k}" aria-pressed="${k === ordemLi}">${t}</button>`).join('')}</span></div>
      ${tabela([['Post', (p) => (p.slugs.length > 1 || p.resumo ? `<details><summary>Resumo com ${plural(p.slugs.length, 'vaga', 'vagas')}</summary>${p.slugs.map((s) => esc(nome(s))).join('<br>')}</details>` : esc(nome(p.slugs[0])))], ['Data', (p) => (p.em ? dataBR(p.em) : '–')], ['Visitas', (p) => num(p.visitas), 1], ['Cliques', (p) => num(p.cliques), 1]], ordenada, { limite: 200, vazio: 'Nenhum post registrado.' })}
      <p class="muted nota">Antes de 02/01/2027 a origem do clique não era anotada: nesses dias, a coluna Cliques conta todas as origens.</p></section>`;
  } catch { el.innerHTML = '<div class="alert alert-err">Não foi possível carregar os posts.</div>'; }
}
$('#li-resumo').addEventListener('click', (e) => { const b = e.target.closest('[data-li-ordem]'); if (b) { ordemLi = b.dataset.liOrdem; loadLinkedin(); } });

// Os contadores do menu chegam aos poucos: o início acompanha cada mudança.
const vigia = new MutationObserver(filas);
FILAS.forEach(([, id]) => vigia.observe($(`#${id}`), { childList: true, characterData: true, subtree: true }));
