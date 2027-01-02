// Relatórios estratégicos do painel: 5 frentes e 50 relatórios. Regra única: só número medido.
// O que ainda não existe aparece como «falta medir», com o que é preciso para medir; premissas aparecem como premissas.
import { adminEstrategico, adminMedidas, adminPremissas, adminCaso, adminCasoApagar } from './api.js';
import { loadCities } from './cities.js';
import { num, pct, soma, barras, tabela as tabelaBase, ficha, celula, dataBR, ORIGEM, COR, METAS, nomePagina } from './admin-resultados.js';
import { $, $$, esc, toast } from './lib.js';
import PT from './pt.js';
import { iniciaDados, fechaDados } from './admin-relatorios-dados.js';
import { CATALOGO } from '../../../reports/catalogo.js';
import { analisar } from '../../../reports/insightsEngine/motor.js';
import { paraHTML } from '../../../reports/templates/html.js';
import { paraMarkdown } from '../../../reports/templates/markdown.js';
import { ROTULOS } from '../../../reports/templates/textos.js';
import { IDIOMAS, formato } from '../../../reports/templates/formato.js';
import { ES, traduzAnexo, capaES, areaDe, compDe } from './admin-relatorios-es.js';

// As listas longas seguem a condição «Linhas por tabela».
let LINHAS = null;
const tabela = (c, r, o = {}) => tabelaBase(c, r, LINHAS && o.limite >= 40 ? { ...o, limite: LINHAS } : o);

const SIN_CIUDAD = 'Ciudad no informada';
const MOD = { presencial: 'Presencial', hibrido: 'Híbrido', remoto: 'Remoto' };
const PAIS = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
const nomePais = (p) => { try { return p ? PAIS.of(p) : 'Não identificado'; } catch { return p; } };
const DIA = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const dec = (x, c = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: c });
const gs = (x) => `Gs. ${Math.round(x).toLocaleString('pt-BR')}`;
const mesBR = (m) => { const [a, b] = m.split('-'); return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][b - 1]}/${a}`; };
const mediana = (l) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const conta = (l, f) => { const m = new Map(); for (const x of l) for (const k of [].concat(f(x) ?? [])) m.set(k, (m.get(k) || 0) + 1); return [...m].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n || String(a.nome).localeCompare(b.nome)); };
const junta = (l, f) => { const m = new Map(); for (const v of l) { const k = f(v); if (k == null) continue; const g = m.get(k) || { nome: k, vagas: 0, no_ar: 0, v: 0, c: 0, s: 0 }; g.vagas++; g.no_ar += +v.no_ar; g.v += v.v; g.c += v.c; g.s += v.s; m.set(k, g); } return [...m.values()]; };
const p = (t) => `<p>${t}</p>`;
const nota = (t) => `<p class="muted nota">${t}</p>`;
const h = (t) => `<h3>${esc(t)}</h3>`;
const fichas = (l) => `<div class="stats">${l.map(([a, b]) => ficha(a, b)).join('')}</div>`;
const lista = (l) => `<ul class="destaques">${l.map((x) => `<li>${x}</li>`).join('')}</ul>`;
const fonte = (f) => (/^https:\/\//.test(f || '') ? `<a href="${esc(f)}" target="_blank" rel="noopener noreferrer">${esc(new URL(f).hostname.replace(/^www\./, ''))}</a>` : esc(f || ''));
const COL = (t) => [[t, (r) => esc(r.nome)], ['Vagas', (r) => num(r.vagas), 1], ['Leituras', (r) => num(r.v), 1], ['Cliques', (r) => num(r.c), 1], ['Cliques por 100 leituras', (r) => taxa(r.c, r.v), 1]];
// Com menos de 10 leituras a taxa engana.
const taxa = (c, v) => (v >= 10 ? num(Math.round(c / v * 100)) : '–');
const linkVaga = (v) => (v.no_ar ? `<a href="../vacancia/${encodeURIComponent(v.slug)}/" target="_blank" rel="noopener">${esc(v.t)}</a>` : esc(v.t));
const porN = (k) => (a, b) => b[k] - a[k];
// Um resultado de relatório: situação, número da lista, corpo e o que falta.
const ok = (k, html, falta) => ({ s: 'ok', k, html, falta });
const parcial = (k, html, falta) => ({ s: 'parcial', k, html, falta });
const falta = (k, f, html = '') => ({ s: 'falta', k, html, falta: f });

// ---------- preparo dos dados ----------
let cidades = null;
async function prepara(d) {
  const py = await loadCities();
  cidades ||= new Map(py.ALL.map((c) => [c.name, c.dept === py.CAPITAL ? 'Asunción (capital)' : c.dept]));
  const ini = new Date(d.desde), fim = new Date(d.ate);
  d.vagas.forEach((v) => {
    v.remota = v.src !== 'company' && v.mod === 'remoto';
    v.cidade = v.remota ? 'Remoto' : v.cid === SIN_CIUDAD ? 'Não informada' : v.cid;
    v.depto = v.remota ? null : cidades.get(v.cid) || null;
    v.area = PT[v.area] || v.area;
    v.nova = !!v.pub && new Date(v.pub) >= ini && new Date(v.pub) <= fim;
  });
  d.meses_area.forEach((x) => { x.area = PT[x.area] || x.area; });
  d.ar = d.vagas.filter((v) => v.no_ar); d.novas = d.vagas.filter((v) => v.nova); d.lidas = d.vagas.filter((v) => v.v || v.c);
  d.med = d.medicoes[0]?.dados || null; d.medDia = d.medicoes[0]?.dia;
  d.aud = d.audiencia?.desde ? d.audiencia : null;
  d.temAud = !!d.audiencia;
  return d;
}
const semEUA = (d) => (d.filtrado ? (soma(d.vagas, 'eua') ? nota(`Fora da conta: ${num(soma(d.vagas, 'eua'))} leituras destas vagas com horário dos Estados Unidos, que têm o padrão de programas que abrem links.`) : '') : d.total.visitas_eua || d.total.leituras_eua ? nota(`Fora da conta: ${num(d.total.visitas_eua)} visitas e ${num(d.total.leituras_eua)} leituras com horário dos Estados Unidos, que fizeram ${num(d.total.cliques_eua)} cliques em vagas. Esse padrão é de programas que abrem links, não de candidatos. Por isso estes números são menores que os da aba «Relatório».`) : '');
const VISITA = 'Uma visita é um acesso vindo de fora do site. A mesma pessoa em dois dias conta duas vezes.';
const faltaCookies = (d, o) => (d.temAud ? `${o}: a medição de quem aceita o aviso de cookies já está ligada, mas ainda não juntou dados.` : `${o}: depende do aviso de cookies, que está sendo instalado no site. Os números aparecem aqui sozinhos depois disso.`);
const ENTRE = nota('Entre quem aceitou a medição no aviso de cookies: é uma parte do público, não o total.');
// Cidade aproximada das visitas (admin_ciudades): só de quem aceitou a medição. A licença da DB-IP pede o link onde a lista é usada.
const cid = (d) => (d.ciudades?.total ? d.ciudades : null);
const faltaCidade = () => 'De que cidade vêm os acessos: o registro já existe, mas ainda não há visitas de quem aceitou o aviso de cookies com a cidade.';
const NOTA_CIDADE = (c) => nota(`Cidade aproximada, estimada pela conexão de ${num(c.total)} ${c.total === 1 ? 'visita' : 'visitas'} de quem aceitou a medição, desde ${dataBR(c.desde)}. No celular com dados móveis, a operadora pode aparecer em Assunção ou Fernando de la Mora mesmo quando a pessoa está em outra cidade. Por isso vale como tendência. O endereço de internet não é guardado. Localização por <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">DB-IP</a>.`);
function tabCidades(c, limite = 20) {
  const l = c.ciudades.filter((x) => x.pais === 'PY').map((x) => ({ nome: x.ciudad, depto: x.depto, n: x.n })), pouco = c.pocas + c.sin_ciudad;
  return `${tabela([['Cidade', (x) => esc(x.nome)], ['Departamento', (x) => esc(x.depto)], ['Visitas', (x) => num(x.n), 1], ['Do total', (x) => pct(x.n, c.total), 1]], l, { limite, vazio: 'Nenhuma cidade do Paraguai com 3 visitas ou mais ainda.' })}${pouco ? p(`Mais ${num(pouco)} ${pouco === 1 ? 'visita' : 'visitas'} de cidades com menos de 3 visitas ou sem a cidade exata.`) : ''}`;
}
const visDepto = (c, nome) => c.deptos.find((x) => x.depto === nome)?.n || 0;
const faltaMed = ['A medição técnica diária ainda não rodou. Ela roda sozinha todo dia de madrugada.'];
const quando = (d) => nota(`Medido em ${d.medDia.split('-').reverse().join('/')}, de forma automática.`);

// Nota do anúncio (relatório 20): regras fixas, somam 100.
const REGRAS = [['Título entre 10 e 70 letras, sem tudo em maiúsculas', 20, (v) => v.t.length >= 10 && v.t.length <= 70 && v.t !== v.t.toUpperCase()], ['Texto com 300 letras ou mais (metade dos pontos a partir de 150)', 25, (v) => (v.len >= 300 ? 1 : v.len >= 150 ? 0.5 : 0)], ['Cidade informada, ou vaga remota', 15, (v) => v.cidade !== 'Não informada'], ['Área definida (não «Outros»)', 10, (v) => v.area !== PT.Otros], ['Empresa com nome', 10, (v) => !v.conf], ['Salário informado', 10, (v) => !!v.cur], ['Jornada informada', 10, (v) => !!v.jor]];
const notaVaga = (v) => Math.round(REGRAS.reduce((s, [, peso, f]) => s + peso * Number(f(v)), 0));
const GUIAS = { '/guia.html': 'Guia para trabalhar no Paraguai', '/seguridad.html': 'Como evitar golpes', '/calculadora.html': 'Calculadora de salário', '/ciudades.html': 'Cidades', '/mercado/': 'Mercado de trabalho', '/enviar-curriculum.html': 'Empresas que recebem currículo', '/crear-curriculum.html': 'Criar currículo' };
const FRONTEIRA = ['Ciudad del Este', 'Hernandarias', 'Presidente Franco', 'Encarnación', 'Pedro Juan Caballero', 'Salto del Guairá', 'Nanawa', 'José Falcón', 'Capitán Bado', 'Bella Vista Norte', 'Ypejhú', 'Alberdi'];
const POLOS = { 'Asunción e Central': (v) => ['Asunción (capital)', 'Central'].includes(v.depto), 'Ciudad del Este e Alto Paraná': (v) => v.depto === 'Alto Paraná', 'Encarnación e Itapúa': (v) => v.depto === 'Itapúa', 'Demais departamentos': (v) => v.depto && !['Asunción (capital)', 'Central', 'Alto Paraná', 'Itapúa'].includes(v.depto) };
const FILTRO = { empresa_ignorada: 'Empresa fora das regras ou na lista «não publicar»', reprobado: 'Resumo reprovado no controle de texto', vieja: 'Anúncio antigo', otro_pais: 'Vaga de outro país', fuera_de_paraguay: 'Fora do Paraguai', no_es_vacancia: 'Não era uma vaga', ciudad_desconocida: 'Cidade não reconhecida', ciudad_ignorada: 'Cidade fora das regras', sin_datos: 'Sem dados suficientes', alerta: 'Alerta no texto' };

// ---------- pontuação (relatório 50) ----------
function pontos(d) {
  const m = d.med, out = [];
  const seg = m?.seguranca && Object.values(m.seguranca.itens);
  out.push(['Segurança', seg ? Math.round(seg.filter(Boolean).length / seg.length * 100) : null, 'itens de segurança aprovados, de 0 a 100 (relatório 38)']);
  const at = m?.actions?.reduce((s, a) => [s[0] + a.ok, s[1] + a.ok + a.falhas], [0, 0]);
  const ar = d.no_ar.reduce((s, x) => [s[0] + Number(x.no_ar), s[1] + Number(x.checagens)], [0, 0]);
  const est = [ar[1] >= 12 ? ar[0] / ar[1] : null, at?.[1] ? at[0] / at[1] : null].filter((x) => x != null);
  out.push(['Estabilidade', est.length ? Math.round(soma(est.map((x) => ({ x })), 'x') / est.length * 100) : null, 'média entre tempo no ar e automações sem falha (37 e 49)']);
  out.push(['Performance', m?.resumo?.perf ?? null, 'nota do Lighthouse no celular (39)']);
  out.push(['Uso e acessibilidade', m?.resumo?.a11y ?? null, 'nota de acessibilidade do Lighthouse (41)']);
  out.push(['SEO', m?.resumo?.seo ?? null, 'nota de SEO do Lighthouse (42). Mede a parte técnica, não a posição no Google']);
  const lk = d.ar.filter((v) => v.link), ab = lk.filter((v) => v.link === 'aberta').length;
  out.push(['Moderação', lk.length ? Math.round(ab / lk.length * 100) : null, 'vagas com o anúncio original confirmado aberto, entre as que dá para conferir (29)']);
  const mt = METAS.map(([k]) => [k, d.metas[k]]).filter(([, v]) => v), at2 = { visitas: d.semana7.visitas, cliques: d.semana7.cliques, empresas: d.contas.estados.approved || 0, boletim: d.alertas.boletim };
  out.push(['Tração', mt.length ? Math.round(soma(mt.map(([k, v]) => ({ x: Math.min(1, at2[k] / v) })), 'x') / mt.length * 100) : null, 'quanto das metas do painel já foi alcançado, na média']);
  return out.map(([nome, n, como]) => ({ nome, n, como }));
}
const totalPontos = (l) => { const c = l.filter((x) => x.n != null); return c.length ? Math.round(soma(c, 'n') / c.length) : null; };

// ---------- os 55 relatórios ----------
const GRUPOS = [['frentes', 'Frentes estratégicas'], ['investidores', 'Investidores e instituições'], ['empresas', 'Empresas e RH'], ['parceiros', 'Anunciantes e parceiros'], ['candidatos', 'Candidatos e comunidade'], ['tecnica', 'Auditoria técnica'], ['gestao', 'Gestão interna']];
const R = [];
const rep = (id, g, titulo, sobre, f, interno = false) => R.push({ id, g, titulo, sobre, f, interno });

rep('E1', 'frentes', 'Comparativo com outros portais', 'O Se Busca PY ao lado de outros portais de emprego do Paraguai. Cada informação de terceiros tem a fonte e a data da consulta.', (d) => {
  const t = d.textos.comparativo; if (!t) return falta('Falta a pesquisa', ['Carregar a pesquisa dos portais.']);
  const vel = new Map((d.concorrentes?.dados || []).map((x) => [x.nome, x])), lh = d.med?.lighthouse?.find((x) => x.pag === '/' && x.disp === 'celular');
  const cel = (x) => (x?.perf != null ? `${x.perf} (${dec(x.lcp / 1000)} s)` : `<span class="muted">${esc(x?.motivo || 'não medido')}</span>`);
  const front = d.ar.filter((v) => ['Alto Paraná', 'Itapúa'].includes(v.depto));
  const nos = { nome: 'Se Busca PY', ...t.nos };
  return parcial(`${t.portais.length} portais comparados`, `${tabela([['Portal', (x) => `<strong>${esc(x.nome)}</strong>`], ['Velocidade no celular', (x) => (x === nos ? cel(lh) : cel(vel.get(x.nome)))], ['Grátis para candidatos', (x) => esc(x.candidato)], ['Preço para empresas', (x) => esc(x.empresa)], ['Idiomas', (x) => esc(x.idiomas)], ['Proteção contra golpes', (x) => esc(x.golpes)], ['Fonte', (x) => (x.fontes || []).map(fonte).join('<br>')]], [nos, ...t.portais])}
    ${nota(`Pesquisa de ${esc(t.data)}. Velocidade: nota do Lighthouse de 0 a 100 e tempo até o conteúdo principal, página inicial, mesmo teste para todos. «Não informa» quer dizer que a página consultada não diz, e não que o portal não tenha.`)}
    ${h('Vagas na fronteira')}${fichas([['No ar em Alto Paraná e Itapúa', front.length], ['Publicadas direto por empresas', front.filter((v) => v.src === 'company').length]])}${p('Hoje não há exclusividade a mostrar: as vagas da fronteira que não vieram direto de empresas também estão no site de origem. Exclusividade só existe com empresas publicando aqui.')}`,
  ['Quantas vagas de fronteira os outros portais têm: não há dado público comparável.', ...(d.concorrentes ? [] : ['A velocidade dos outros portais é medida uma vez por semana e ainda não rodou.'])]);
});

rep('E2', 'frentes', 'Prova social e contratações reais', 'Contratações confirmadas, entrevistas e satisfação de quem usa o site.', (d) => {
  const c = d.contratou, n = soma(Object.values(c).map((x) => ({ x })), 'x'), casos = d.casos, de = (t) => casos.filter((x) => x.tipo === t);
  const nps = (t) => { const l = de(t); return l.length ? Math.round((l.filter((x) => x.nota >= 9).length - l.filter((x) => x.nota <= 6).length) / l.length * 100) : null; };
  const pub = casos.filter((x) => x.publicar && x.relato);
  const html = `${fichas([['Empresas que disseram «contratei»', c.si || 0], ['Contratações anotadas', de('contratacao').length], ['Entrevistas anotadas', de('entrevista').length], ['NPS de candidatos', nps('nps_candidato') == null ? '–' : `${nps('nps_candidato')} (${de('nps_candidato').length} respostas)`], ['NPS de empresas', nps('nps_empresa') == null ? '–' : `${nps('nps_empresa')} (${de('nps_empresa').length} respostas)`]])}
    ${n ? nota(`${num(n)} empresas responderam à pergunta «Contratou alguém?».`) : ''}${pub.length ? h('Relatos autorizados') + lista(pub.map((x) => `«${esc(x.relato)}» <span class="muted">(${esc(CASO[x.tipo])}, ${dataBR(`${x.quando}T12:00`)})</span>`)) : ''}
    ${formCasos(d)}`;
  const f = ['Respostas de empresas: a pergunta aparece quando a vaga de uma empresa cadastrada vence. Falta ter empresas publicando.', 'Notas de candidatos: falta uma pergunta no site (de 0 a 10, quanto você recomendaria?).', 'Taxa de contratação: só dá para calcular com respostas de empresas ou candidatos. Clique para se candidatar não é contratação.'];
  return n || casos.length ? parcial(`${num((c.si || 0) + de('contratacao').length)} contratações confirmadas`, html, f) : falta('Nenhum caso confirmado ainda', f, html);
});

rep('E3', 'frentes', 'Cenários de receita', 'Simulação com as premissas informadas nas condições. Não é previsão nem dado medido.', (d) => {
  const t = d.textos.premissas; if (!t?.itens) return falta('Faltam as premissas', ['Definir preço e quantidade de cada produto.']);
  const C = [['conservador', 'Conservador'], ['base', 'Intermediário'], ['otimista', 'Otimista']], tot = (k) => t.itens.reduce((s, x) => s + (x.preco || 0) * (x[k] || 0), 0);
  const sem = t.itens.filter((x) => !x.preco || !C.some(([k]) => x[k]));
  return parcial('Simulação com premissas', `<div class="alert alert-warn"><strong>Isto é uma simulação.</strong> Receita medida até hoje: zero. O site não vende nada. Candidato nunca paga, em nenhum cenário.</div>
    ${tabela([['Produto', (x) => `<strong>${esc(x.nome)}</strong><br><span class="muted">${esc(x.base_preco || '')}</span>`], ['Preço por mês', (x) => (x.preco ? gs(x.preco) : 'a definir'), 1], ...C.map(([k, n]) => [`${n} (vendas)`, (x) => (x[k] ? num(x[k]) : '–'), 1])], t.itens)}
    ${fichas(C.map(([k, n]) => [`${n}, por mês`, gs(tot(k))]))}${nota('Antes de impostos, comissões e custos.')}
    ${h('Custos e condições')}${lista((t.condicoes || []).map(esc))}`, [...(sem.length ? [`Sem preço ou quantidade: ${sem.map((x) => x.nome).join(', ')}. Preencha nas condições para entrarem na conta.`] : []), 'Validar os preços com empresas de verdade. Nenhuma foi consultada ainda.']);
});

rep('E4', 'frentes', 'Conformidade editorial e trabalhista', 'O que a moderação filtra e como o site se alinha às regras do Paraguai e do Brasil.', (d) => {
  const t = d.textos.conformidade, m = d.moderacao, f = Object.entries(FILTRO).map(([k, nome]) => ({ nome, n: Number(d.robo.filtro[k] || 0) })).sort(porN('n'));
  return parcial(`${num(soma(f, 'n'))} leituras barradas (com repetição)`, `${h('Medido no período')}${fichas([['Leituras barradas pelo robô (com repetição)', soma(f, 'n')], ['Retidas para revisão', m.retidas_periodo], ['Denúncias recebidas', m.denuncias], ['Na lista «não publicar»', m.bloqueios]])}
    ${tabela([['Motivo para não publicar', (x) => esc(x.nome)], ['Leituras', (x) => num(x.n), 1]], f.filter((x) => x.n))}${nota('O mesmo anúncio pode ser lido e barrado em mais de uma passada do robô.')}
    ${t ? `${h('Regras e como o site atende')}${tabela([['Regra', (x) => esc(x.regra)], ['O que o site faz', (x) => esc(x.site)], ['Situação', (x) => esc(x.situacao)], ['Fonte', (x) => (x.fontes || []).map(fonte).join('<br>')]], t.itens, { limite: 30 })}` : ''}`,
  ['Este resumo não é parecer jurídico. Antes de mostrar a uma instituição, peça a leitura de um advogado paraguaio.', 'O filtro de anúncio discriminatório (idade, sexo, nacionalidade) depende de revisão e denúncia: não há contagem automática.']);
});

const RISCO = { alta: 3, media: 2, baixa: 1 }, NIVEL = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const MB = (b) => `${dec(b / 1048576)} MB`;
function consumo(d) {
  const lh = d.med?.lighthouse?.find((x) => x.pag === '/vacancias.html' && x.disp === 'celular'), ev = d.banco.eventos_30d, vis = ev && d.total.visitas + d.total.visitas_eua ? Math.round((d.total.visitas + d.total.visitas_eua) / d.dias * 30) : 0;
  const l = [{ nome: 'Banco de dados (Supabase grátis)', uso: d.banco.bytes / 1048576, limite: 500, un: 'MB', dez: null }];
  if (lh) { const g = vis * lh.peso / 1048576; l.push({ nome: 'Tráfego do site (GitHub Pages)', uso: g, limite: 100, un: 'GB por mês', dez: g * 10 }); }
  return l;
}
rep('E5', 'frentes', 'Riscos e continuidade tecnológica', 'Limites de hoje e o que fazer se o tráfego crescer 10 vezes.', (d) => {
  const t = d.textos.riscos, l = consumo(d);
  return ok('Limites e plano de migração', `${h('Uso medido e limites dos planos grátis')}${tabela([['Recurso', (x) => esc(x.nome)], ['Uso hoje', (x) => `${dec(x.uso, 2)} ${x.un}`, 1], ['Limite', (x) => `${num(x.limite)} ${x.un}`, 1], ['Do limite', (x) => pct(x.uso, x.limite), 1], ['Com 10 vezes mais visitas', (x) => (x.dez == null ? 'cresce com as vagas, não com as visitas' : `${dec(x.dez, 1)} ${x.un} (${pct(x.dez, x.limite)})`)]], l)}
    ${nota('Tráfego estimado: visitas do período, levadas a 30 dias, vezes o peso medido da página de vagas. Quem navega por mais páginas gasta mais.')}
    ${t ? `${h('Matriz de riscos')}${tabela([['Risco', (x) => esc(x.risco)], ['Chance', (x) => NIVEL[x.chance]], ['Impacto', (x) => NIVEL[x.impacto]], ['O que fazer', (x) => esc(x.plano)], ['Fonte', (x) => (x.fontes || []).map(fonte).join('<br>')]], [...t.itens].sort((a, b) => RISCO[b.chance] * RISCO[b.impacto] - RISCO[a.chance] * RISCO[a.impacto]), { limite: 30 })}${nota('Chance e impacto são avaliação nossa, não medição.')}${h('Plano para 10 vezes mais tráfego')}${lista(t.plano10.map(esc))}` : ''}`);
}, true);

rep(1, 'investidores', 'Resumo executivo mensal', 'A evolução mês a mês numa página só.', (d) => {
  const m = [...d.meses].reverse(), u = d.aud?.meses, at = m[0];
  return (d.aud ? ok : parcial)(`${num(at.visitas)} visitas em ${mesBR(at.mes)}`, `${tabela([['Mês', (x) => mesBR(x.mes)], ['Visitas', (x) => num(x.visitas), 1], ...(u ? [['Visitantes únicos*', (x) => (u[x.mes] ? num(u[x.mes]) : '–'), 1]] : []), ['Leituras de vagas', (x) => num(x.leituras), 1], ['Cliques para se candidatar', (x) => num(x.cliques), 1], ['Vagas publicadas', (x) => num(x.vagas), 1], ['Empregadores com vaga', (x) => num(x.empregadores), 1], ['Empresas cadastradas', (x) => num(x.empresas), 1]], m, { limite: 24 })}
    ${nota(`${VISITA} O mês atual ainda não terminou. «Empregadores com vaga» são as empresas citadas nos anúncios, inclusive os trazidos de outros sites. «Empresas cadastradas» são as que abriram conta aqui.${u ? ' * Só quem aceitou a medição.' : ''}`)}${semEUA(d)}`, d.aud ? null : [faltaCookies(d, 'Visitantes únicos')]);
});
rep(2, 'investidores', 'Crescimento de audiência (DAU, WAU e MAU)', 'Usuários ativos por dia, semana e mês, novos e recorrentes.', (d) => (d.aud ? ok(`${num(d.aud.mau)} ativos no mês`, `${fichas([['Véspera do fim (DAU)', d.aud.dau], ['7 dias (WAU)', d.aud.wau], ['30 dias (MAU)', d.aud.mau], ['Novos no período', d.aud.novos], ['Recorrentes no período', d.aud.recorrentes]])}${ENTRE}${nota(`Medindo desde ${d.aud.desde.split('-').reverse().join('/')}. Semana e mês só ficam completos depois de 7 e 30 dias.`)}`) : falta('Falta medir', [faltaCookies(d, 'Usuários ativos')], `${p(`O que existe hoje são visitas: ${num(d.total.visitas)} no período, ${dec(d.total.visitas / d.dias)} por dia. Visita não é pessoa.`)}${semEUA(d)}`)));
rep(3, 'investidores', 'Retenção por coorte', 'Quantos voltam depois de 7, 30 e 90 dias.', (d) => {
  const l = (d.aud?.retorno || []).filter((x) => x.base);
  return l.length ? parcial(`${pct(l[0].voltaram, l[0].base)} voltam após ${l[0].dias} dias`, `${tabela([['Quem', (x) => (x.perfil === 'persona' ? 'Candidatos' : 'Empresas')], ['Depois de', (x) => `${x.dias} dias`], ['Novos que já completaram o prazo', (x) => num(x.base), 1], ['Voltaram', (x) => num(x.voltaram), 1], ['Retenção', (x) => pct(x.voltaram, x.base), 1]], l)}${ENTRE}`, ['As linhas que faltam aparecem quando os primeiros visitantes completarem 30 e 90 dias.'])
    : falta('Falta tempo de medição', [d.aud ? 'Os primeiros visitantes ainda não completaram 7 dias desde a primeira visita.' : faltaCookies(d, 'Retorno de visitantes'), 'O resultado de 90 dias só existe 90 dias depois do início da medição.']);
});
rep(4, 'investidores', 'Cobertura geográfica nacional', 'Vagas pelos 17 departamentos, a capital e as 263 cidades.', (d) => {
  const l = junta(d.novas.concat(d.ar.filter((v) => !v.nova)), (v) => v.depto).sort(porN('vagas')), cs = new Set(d.vagas.filter((v) => v.depto).map((v) => v.cid)), todos = [...new Set(cidades.values())], sem = todos.filter((x) => !l.some((y) => y.nome === x)), rem = d.ar.filter((v) => v.remota).length, c = cid(d);
  return (c ? ok : parcial)(`${l.length} de ${todos.length} regiões com vagas`, `${fichas([['Regiões com vagas', `${l.length} de ${todos.length}`], ['Cidades com vagas', `${cs.size} de ${cidades.size}`], ['Vagas remotas no ar', rem], ['Sem cidade informada, no ar', d.ar.filter((v) => v.cidade === 'Não informada').length]])}
    ${tabela([['Departamento', (x) => esc(x.nome)], ['Vagas no período', (x) => num(x.vagas), 1], ['No ar', (x) => num(x.no_ar), 1], ['Leituras', (x) => num(x.v), 1], ['Cliques', (x) => num(x.c), 1], ...(c ? [['Visitas feitas de lá*', (x) => num(visDepto(c, x.nome)), 1]] : [])], l, { limite: 20 })}${c ? nota('* Cidade aproximada, só de quem aceitou a medição. Departamentos com menos de 3 visitas aparecem com zero.') : ''}${sem.length ? p(`<strong>Sem nenhuma vaga:</strong> ${sem.map(esc).join(', ')}.`) : ''}${semEUA(d)}${c ? `${h('De que cidade vêm os acessos')}${tabCidades(c)}${NOTA_CIDADE(c)}` : ''}`, c ? null : [faltaCidade()]);
});
rep(5, 'investidores', 'Alcance na fronteira e idiomas', 'De que países vêm os acessos e em que idioma.', (d) => {
  const t = d.total.visitas, l = d.paises.filter((x) => x.pais !== 'US'), i = d.aud?.idioma, n = i && (i.es || 0) + (i.pt || 0), c = cid(d), viz = c ? c.ciudades.filter((x) => x.pais !== 'PY') : [];
  return (n ? ok : parcial)(`${pct(l.find((x) => x.pais === 'BR')?.visitas || 0, t)} do Brasil`, `${tabela([['País', (x) => esc(nomePais(x.pais))], ['Visitas', (x) => num(x.visitas), 1], ['Do total', (x) => pct(x.visitas, t), 1], ['Leituras de vagas', (x) => num(x.leituras), 1], ['Cliques', (x) => num(x.cliques), 1]], l, { limite: 20 })}${nota('O país vem do fuso horário do aparelho. As visitas podem incluir testes da própria equipe feitos sem entrar no painel.')}${semEUA(d)}${n ? `${h('Idioma usado')}${fichas([['Espanhol', pct(i.es || 0, n)], ['Português', pct(i.pt || 0, n)]])}${ENTRE}` : ''}${c ? `${h('Cidades de fronteira')}${tabela([['Cidade', (x) => esc(x.ciudad)], ['País', (x) => esc(nomePais(x.pais))], ['Visitas', (x) => num(x.n), 1]], [...viz, ...c.ciudades.filter((x) => FRONTEIRA.includes(x.ciudad))].sort(porN('n')), { limite: 20, vazio: 'Nenhuma cidade de fronteira com 3 visitas ou mais ainda.' })}${NOTA_CIDADE(c)}` : ''}`, n && c ? null : [...(n ? [] : [faltaCookies(d, 'Espanhol ou português')]), ...(c ? [] : [faltaCidade()])]);
});
rep(6, 'investidores', 'Eficiência operacional', 'Quanto custa manter o site para o volume que ele entrega.', (d) => ok('Custo de infraestrutura: zero', `${fichas([['Custo mensal de infraestrutura', 'Gs. 0'], ['Visitas no período', d.total.visitas], ['Vagas publicadas', d.novas.length], ['Cliques gerados', d.total.cliques]])}
  ${tabela([['Serviço', (x) => esc(x[0])], ['Para quê', (x) => esc(x[1])], ['Plano', (x) => x[2]]], [['GitHub Pages e Actions', 'site, robô de vagas e cópias de segurança', 'grátis'], ['Supabase', 'banco de dados e contas', 'grátis'], ['Cloudflare Turnstile', 'proteção contra robôs', 'grátis'], ['Make', 'posts no LinkedIn', 'grátis'], ['Gemini', 'assistente e textos das vagas', 'grátis']])}${p(`Uso do banco: ${MB(d.banco.bytes)} de 500 MB (${pct(d.banco.bytes, 524288000)}).`)}${nota('Não inclui o tempo de quem cuida do site nem ferramentas pagas usadas fora dele.')}${semEUA(d)}`));
rep(7, 'investidores', 'Funil do portal', 'Da vaga publicada ao clique para se candidatar.', (d) => {
  const t = d.total, lid = d.vagas.filter((v) => v.v).length, com = d.vagas.filter((v) => v.c).length;
  return parcial(`${taxa(t.cliques_vaga, t.leituras)} cliques a cada 100 leituras`, `${barras([{ nome: 'Visitas ao site', n: t.visitas }, { nome: 'Leituras de vagas', n: t.leituras }, { nome: 'Cliques em vagas', n: t.cliques_vaga }], { valor: 'n', cor: COR.visitas })}
    ${fichas([['Vagas no ar agora', d.ar.length], ['Vagas lidas no período', lid], ['Vagas com clique', com], ['Cliques por 100 leituras', taxa(t.cliques_vaga, t.leituras)]])}${nota('Parte dos cliques sai direto da lista de vagas, sem abrir a leitura. Por isso a taxa indica tendência, e não uma conversão exata.')}${semEUA(d)}`, ['Taxa de preenchimento: depende de a empresa confirmar a contratação. O portal não vê o que acontece depois do clique.']);
});
rep(8, 'investidores', 'Impacto social e empregabilidade', 'Vagas gratuitas, oportunidades fora da capital e para bilíngues.', (d) => {
  const loc = d.novas.filter((v) => v.depto), fora = loc.filter((v) => v.depto !== 'Asunción (capital)'), pt = d.novas.filter((v) => v.pt);
  return parcial(`${num(d.sempre.vagas)} vagas gratuitas publicadas`, `${fichas([['Vagas desde o início', d.sempre.vagas], ['No período', d.novas.length], ['Fora de Assunção', `${num(fora.length)} (${pct(fora.length, loc.length)})`], ['Fora de Assunção e Central', num(fora.filter((v) => v.depto !== 'Central').length)], ['Citam português', pt.length], ['Aceitam início de carreira', d.novas.filter((v) => v.junior).length]])}${nota('A porcentagem considera só vagas com cidade informada, sem as remotas. Português e início de carreira são reconhecidos pelas palavras do anúncio. A maior parte das vagas vem de fontes públicas, com link para o anúncio original.')}`, ['Pessoas contratadas: veja o relatório E2.']);
});
rep(9, 'investidores', 'Tráfego orgânico', 'De onde vêm as visitas, todas sem mídia paga.', (d) => {
  const t = d.total.visitas, g = d.origens.find((x) => x.origem === 'google')?.n || 0;
  return parcial(`Google: ${pct(g, t)} das visitas`, `${barras(d.origens, { nome: 'origem', valor: 'n', cor: COR.visitas, rotulo: (o) => ORIGEM[o] || o })}${fichas([['Google', pct(g, t)], ['Direto ou não identificado', pct(d.origens.find((x) => x.origem === 'directo')?.n || 0, t)], ['LinkedIn', pct(d.origens.find((x) => x.origem === 'linkedin')?.n || 0, t)], ['Gasto com anúncios', 'Gs. 0']])}${semEUA(d)}`, ['Separar Google Busca de Google Empregos: o navegador informa só «google». O detalhe existe no Search Console, que ainda não está ligado a este painel.']);
});
rep(10, 'investidores', 'Roteiro e maturidade do produto', 'O que já foi entregue, as metas e os próximos passos.', (d) => {
  const t = d.textos.roteiro, at = { visitas: d.semana7.visitas, cliques: d.semana7.cliques, empresas: d.contas.estados.approved || 0, boletim: d.alertas.boletim };
  return (t ? ok : falta)('Entregas e metas', ...(t ? [`${h('Entregue')}${tabela([['Quando', (x) => esc(x.quando)], ['Entrega', (x) => esc(x.o_que)]], t.entregue, { limite: 40 })}${h('Metas em andamento')}${tabela([['Meta', (x) => esc(x[1])], ['Hoje', (x) => num(at[x[0]]), 1], ['Meta', (x) => num(d.metas[x[0]]), 1], ['Alcançado', (x) => pct(Math.min(at[x[0]], d.metas[x[0]]), d.metas[x[0]]), 1]], METAS.filter(([k]) => d.metas[k]))}${h('Próximos passos')}${lista(t.proximos.map(esc))}${nota('Metas: as definidas no Início do painel. Os próximos passos são propostas, sem data prometida.')}`] : [['Carregar a lista de entregas.']]));
});

rep(11, 'empresas', 'Desempenho por vaga', 'Leituras, cliques e conversão de cada anúncio.', (d) => parcial(`${num(d.lidas.length)} vagas com movimento`, `${tabela([['Vaga', linkVaga], ['Empresa', (v) => esc(v.conf ? 'Confidencial' : v.emp)], ['Cidade', (v) => esc(v.cidade)], ['Leituras', (v) => num(v.v), 1], ['Cliques', (v) => num(v.c), 1], ['Cliques por 100 leituras', (v) => taxa(v.c, v.v), 1]], [...d.lidas].sort((a, b) => b.c - a.c || b.v - a.v), { limite: 100 })}${nota('A conversão só aparece com 10 leituras ou mais. Há cliques sem leitura porque dá para se candidatar direto pela lista.')}${semEUA(d)}`, ['Impressões: quantas vezes a vaga apareceu na lista sem ser aberta não é contado. Contar cada exibição multiplicaria os registros no banco grátis.', 'Pessoas diferentes por vaga: a leitura conta cada abertura, não cada pessoa.']));
rep(12, 'empresas', 'Velocidade de tração (48 horas)', 'O interesse nas primeiras 48 horas de cada anúncio.', (d) => {
  const l = d.novas.filter((v) => Date.now() - new Date(v.pub) >= 48 * 3600000), c = l.filter((v) => v.v48), q = soma(l, 'v'), a = soma(l, 'v48');
  return l.length ? ok(`${pct(a, q)} das leituras nas primeiras 48 h`, `${fichas([['Vagas com 48 h completas', l.length], ['Lidas nas primeiras 48 h', `${num(c.length)} (${pct(c.length, l.length)})`], ['Leituras em 48 h', a], ['Cliques em 48 h', soma(l, 'c48')], ['Parte das leituras em 48 h', pct(a, q)]])}${h('Mais rápidas')}${tabela([['Vaga', linkVaga], ['Leituras em 48 h', (v) => num(v.v48), 1], ['Cliques em 48 h', (v) => num(v.c48), 1], ['Leituras até agora', (v) => num(v.v), 1]], [...c].sort(porN('v48')), { limite: 20 })}${semEUA(d)}`) : falta('Sem vagas com 48 h', ['Escolha um período maior.']);
});
rep(13, 'empresas', 'De onde vêm os interessados', 'País e idioma de quem lê cada vaga.', (d) => {
  const nomes = new Map(d.vagas.map((v) => [v.slug, v])), l = d.vaga_pais.filter((x) => nomes.has(x.slug)), g = junta(l.map((x) => ({ k: nomePais(x.pais), v: x.v, c: x.c, s: 0 })), (x) => x.k).sort(porN('v'));
  return parcial(`${num(g.length)} ${g.length === 1 ? 'país' : 'países'}`, `${tabela([['País', (x) => esc(x.nome)], ['Leituras', (x) => num(x.v), 1], ['Cliques', (x) => num(x.c), 1]], g)}${h('Por vaga')}${tabela([['Vaga', (x) => linkVaga(nomes.get(x.slug))], ['País', (x) => esc(nomePais(x.pais))], ['Leituras', (x) => num(x.v), 1], ['Cliques', (x) => num(x.c), 1]], l, { limite: 40 })}${semEUA(d)}`, ['Cidade de quem lê cada vaga: a cidade é estimada só no site todo (relatório 4), sem ligar a pessoa à vaga que ela leu.', 'Idioma por vaga: o aviso de cookies mede o idioma no site todo (relatório 5), não por anúncio.']);
});
rep(14, 'empresas', 'Vaga confidencial ou com marca', 'Se mostrar o nome da empresa muda o interesse.', (d) => {
  const l = junta(d.vagas, (v) => (v.conf ? 'Confidencial' : 'Com o nome da empresa')), c = l.find((x) => x.nome === 'Confidencial'), pouca = !c || c.v < 30 || l.some((x) => x.v < 30);
  return (pouca ? parcial : ok)(pouca ? 'Amostra pequena' : 'Comparação disponível', `${tabela([...COL('Tipo'), ['Leituras por vaga', (r) => dec(r.v / r.vagas), 1]], l)}${semEUA(d)}`, pouca ? [`Para orientar o RH são precisas pelo menos 30 leituras de cada tipo. Hoje: ${l.map((x) => `${x.nome.toLowerCase()}, ${x.v}`).join('; ')}.`] : null);
});
rep(15, 'empresas', 'Salários e benefícios', 'Remuneração em guaranis e benefícios citados nos anúncios.', (d) => {
  const s = d.vagas.filter((v) => v.cur === 'PYG' && (v.smin || v.smax)).map((v) => ({ ...v, val: ((Number(v.smin) || Number(v.smax)) + (Number(v.smax) || Number(v.smin))) / 2 })), b = conta(d.vagas, (v) => v.ben);
  const gr = (f) => junta(s, f).map((g) => { const x = s.filter((v) => f(v) === g.nome).map((v) => v.val); return { ...g, med: mediana(x) }; }).filter((g) => g.vagas >= 5);
  const T = (n) => [[n, (x) => esc(x.nome)], ['Vagas com salário', (x) => num(x.vagas), 1], ['Salário do meio', (x) => gs(x.med), 1]];
  const html = `${fichas([['Vagas com salário em Gs.', `${num(s.length)} de ${num(d.vagas.length)}`], ['Vagas que citam benefício', d.vagas.filter((v) => v.ben).length]])}${s.length >= 5 ? h('Por área') + tabela(T('Área'), gr((v) => v.area), { vazio: 'Nenhuma área tem 5 vagas com salário.' }) + h('Por cidade') + tabela(T('Cidade'), gr((v) => v.cidade), { vazio: 'Nenhuma cidade tem 5 vagas com salário.' }) : ''}${h('Benefícios citados')}${barras(b, { valor: 'n', cor: COR.vagas })}${nota('Benefícios reconhecidos pelas palavras do anúncio ou do resumo.')}`;
  return s.length >= 5 ? parcial(`${num(s.length)} vagas com salário`, html, ['A média por área e cidade só aparece com 5 vagas ou mais.']) : falta(`Só ${num(s.length)} vagas com salário`, ['Salário informado em pelo menos 5 vagas por área. Os anúncios do Paraguai quase nunca informam. Empresas cadastradas poderiam ser incentivadas a preencher.'], html);
});
const BUSCA = { 'Português': /portugu/i, 'Inglês': /ingl[eé]s/i, 'Guarani': /guaran[ií]/i, 'Excel e planilhas': /excel|planilha/i, 'ERP e SAP': /\b(erp|sap)\b/i, 'Vendas': /vent|vend/i, 'Logística e estoque': /log[ií]st|dep[oó]sito|estoque/i, 'Atendimento ao cliente': /atenci|atend|cajer|caixa/i, 'Carteira de motorista': /chofer|motorist|conductor/i, 'Programação': /program|developer|desarroll|dev\b/i, 'Contabilidade': /contab|contador/i, 'Liderança': /gerent|supervis|jef[ea]|l[ií]der/i };
rep(16, 'empresas', 'Competências e idiomas mais pedidos', 'O que as empresas pedem e o que os candidatos procuram.', (d) => {
  const c = conta(d.vagas, (v) => v.comp), b = new Map(Object.entries(BUSCA).map(([k, re]) => [k, soma(d.buscas.termos.filter((t) => re.test(t.termo)), 'n')]));
  return parcial(c[0] ? `Mais pedida: ${c[0].nome}` : 'Sem dados', `${tabela([['Competência', (x) => esc(x.nome)], ['Vagas que pedem', (x) => num(x.n), 1], ['Das vagas', (x) => pct(x.n, d.vagas.length), 1], ['Buscas no site', (x) => num(b.get(x.nome) || 0), 1]], c)}${nota(`Reconhecidas pelas palavras do anúncio. Muitas vagas de outros sites têm só um resumo, então o pedido real é maior. Buscas contadas desde ${d.buscas.desde ? d.buscas.desde.split('-').reverse().join('/') : 'agora'}: ${num(d.buscas.total)} no período.`)}`, d.buscas.total < 50 ? ['Mais buscas: com menos de 50 no período, comparar procura e oferta ainda engana.'] : null);
});
rep(17, 'empresas', 'Presencial, híbrido e remoto', 'O interesse em cada modalidade.', (d) => ok(`${pct(d.ar.filter((v) => v.mod === 'remoto').length, d.ar.length)} das vagas no ar são remotas`, `${tabela([...COL('Modalidade'), ['Leituras por vaga', (r) => dec(r.v / r.vagas, 2), 1]], junta(d.vagas, (v) => MOD[v.mod]).sort(porN('vagas')))}${semEUA(d)}`));
rep(18, 'empresas', 'Visibilidade da marca empregadora', 'O alcance somado de todas as vagas de cada empresa.', (d) => {
  const l = junta(d.vagas.filter((v) => !v.conf), (v) => v.emp).filter((x) => x.v >= (d.cond.min || 0)).sort((a, b) => b.v - a.v || b.vagas - a.vagas);
  return ok(`${num(l.length)} marcas`, `${tabela([['Empresa', (x) => esc(x.nome)], ['Vagas', (x) => num(x.vagas), 1], ['No ar', (x) => num(x.no_ar), 1], ['Leituras', (x) => num(x.v), 1], ['Cliques', (x) => num(x.c), 1], ['Compartilhamentos', (x) => num(x.s), 1]], l, { limite: 60 })}${nota('Para o trimestre, informe as datas dos três meses. A maioria das vagas foi trazida de fontes públicas: a empresa aparece aqui sem ter conta no site.')}${semEUA(d)}`);
});
rep(19, 'empresas', 'Histórico de recrutamento da empresa', 'Vagas, datas e vencimento de uma empresa, para prestação de contas do RH.', (d) => {
  if (!d.vagas.length) return falta('Sem vagas', ['Nenhuma vaga desta empresa com estas condições. Escolha um período maior.']);
  const ST = (v) => (v.no_ar ? 'No ar' : { expired: 'Vencida', removed: 'Retirada', rejected: 'Recusada', review: 'Em revisão', closed: 'Encerrada' }[v.st] || 'Vencida');
  const data = (x) => (x ? dataBR(x) : '–');
  return ok(`${num(d.vagas.length)} vagas`, `${fichas([['Vagas', d.vagas.length], ['No ar', d.ar.length], ['Leituras', soma(d.vagas, 'v')], ['Cliques', soma(d.vagas, 'c')]])}${tabela([['Vaga', linkVaga], ['Cidade', (v) => esc(v.cidade)], ['Publicada', (v) => data(v.pub)], ['Vence', (v) => data(v.exp)], ['Situação', ST], ['Leituras', (v) => num(v.v), 1], ['Cliques', (v) => num(v.c), 1], ['Origem', (v) => esc(v.src === 'company' ? 'Publicada pela empresa' : v.fonte)]], d.vagas, { limite: 200 })}${nota('O vencimento é automático: de hora em hora o banco tira do ar as vagas com prazo passado.')}`);
});
rep(20, 'empresas', 'Qualidade dos anúncios', 'Nota automática de 0 a 100 para cada vaga no ar.', (d) => {
  const l = d.ar.map((v) => ({ ...v, nt: notaVaga(v) })), m = l.length ? Math.round(soma(l, 'nt') / l.length) : 0;
  return ok(`Média ${m} de 100`, `${fichas([['Nota média', m], ['80 ou mais', l.filter((v) => v.nt >= 80).length], ['De 50 a 79', l.filter((v) => v.nt >= 50 && v.nt < 80).length], ['Abaixo de 50', l.filter((v) => v.nt < 50).length]])}${h('O que vale ponto')}${tabela([['Regra', (x) => esc(x[0])], ['Pontos', (x) => num(x[1]), 1], ['Vagas que cumprem', (x) => pct(l.filter((v) => Number(x[2](v)) === 1).length, l.length), 1]], REGRAS)}${h('Notas mais baixas')}${tabela([['Vaga', linkVaga], ['Nota', (v) => num(v.nt), 1], ['O que falta', (v) => esc(REGRAS.filter(([, , f]) => Number(f(v)) < 1).map(([t]) => t.split(/[,(]/)[0].trim()).join('; '))]], l.filter((v) => v.nt <= d.cond.notamax).sort((a, b) => a.nt - b.nt), { limite: 40 })}${nota('Os pontos são um critério do site, não uma previsão de cliques.')}`);
});

rep(21, 'parceiros', 'Media kit de audiência', 'O resumo da audiência para anunciantes.', (d) => {
  const a = d.aud, pv = a && a.paginas_vistas, c = cid(d), onde = c ? `${h('De que cidade')}${tabCidades(c, 10)}${NOTA_CIDADE(c)}` : '';
  return (pv ? parcial : falta)(pv ? `${num(pv)} páginas vistas` : 'Falta medir pessoas e tempo', pv ? `${fichas([['Visitantes únicos*', a.unicos], ['Páginas vistas*', pv], ['Tempo médio por página*', `${num(Math.round(a.segundos / pv))} s`], ['Visitas ao site', d.total.visitas], ['Vagas no ar', d.ar.length]])}${ENTRE.replace('Entre', '* Entre')}${onde}${h('De onde vêm')}${barras(d.origens, { nome: 'origem', valor: 'n', cor: COR.visitas, rotulo: (o) => ORIGEM[o] || o })}${semEUA(d)}` : [faltaCookies(d, 'Visitantes únicos, páginas vistas e tempo de permanência')], pv ? null : `${fichas([['Visitas no período', d.total.visitas], ['Leituras de vagas', d.total.leituras], ['Cliques em vagas', d.total.cliques_vaga], ['Vagas no ar', d.ar.length]])}${onde}${h('De onde vêm')}${barras(d.origens, { nome: 'origem', valor: 'n', cor: COR.visitas, rotulo: (o) => ORIGEM[o] || o })}${semEUA(d)}`);
});
rep(22, 'parceiros', 'Audiência por setor', 'As áreas profissionais mais procuradas.', (d) => { const l = junta(d.vagas, (v) => v.area).sort(porN('v')); return ok(l[0]?.v ? `Mais lida: ${l[0].nome}` : 'Sem leituras', `${barras(l, { valor: 'v', cor: COR.leituras, limite: 12 })}${tabela(COL('Área'), l)}${nota('Conta as leituras das vagas de cada área.')}${semEUA(d)}`); });
rep(23, 'parceiros', 'O que as pessoas buscam', 'Palavras, cargos e cidades digitados na busca do site.', (d) => {
  const b = d.buscas, T = (n, k) => [[n, (x) => esc(x[k])], ['Vezes', (x) => num(x.n), 1], ['Sem resultado', (x) => num(x.vazias), 1]];
  return (b.total >= 50 ? ok : parcial)(`${num(b.total)} buscas`, `${fichas([['Buscas no período', b.total], ['Sem nenhuma vaga', `${num(b.vazias)} (${pct(b.vazias, b.total)})`]])}${h('Palavras e cargos')}${tabela(T('Busca', 'termo'), b.termos, { limite: 40, vazio: 'Nenhuma busca com texto ainda.' })}${h('Cidades')}${tabela(T('Cidade', 'cidade'), b.cidades, { limite: 30, vazio: 'Nenhuma busca por cidade ainda.' })}${nota(`Contadas desde ${b.desde ? b.desde.split('-').reverse().join('/') : 'agora'}, sem nenhum dado de quem buscou.`)}`, b.total >= 50 ? null : ['Mais tempo: a contagem começou em 01/01/2027.']);
});
rep(24, 'parceiros', 'Aparelhos e horários de pico', 'Celular ou computador, dias e horas de maior movimento.', (d) => {
  const a = d.aud?.aparelho, n = a && (a.celular || 0) + (a.computadora || 0), hs = Array.from({ length: 24 }, (_, i) => ({ nome: `${i}h`, n: d.horas.find((x) => x.h === i)?.n || 0 })), pico = [...hs].sort(porN('n'))[0], dia = [...d.semana].sort(porN('n'))[0];
  return (n ? ok : parcial)(dia ? `Pico: ${DIA[dia.d].toLowerCase()}, ${pico.nome}` : 'Sem visitas', `${n ? `${fichas([['Celular', pct(a.celular || 0, n)], ['Computador', pct(a.computadora || 0, n)]])}${ENTRE}` : ''}${h('Dia da semana')}${barras(d.semana.map((x) => ({ nome: DIA[x.d], n: x.n })), { valor: 'n', cor: COR.visitas })}${h('Hora do Paraguai')}${barras(hs, { valor: 'n', cor: COR.visitas, limite: 24 })}${d.dias < 56 ? nota('Com menos de 8 semanas, um dia forte pode ser só efeito de um post.') : ''}${semEUA(d)}`, n ? null : [faltaCookies(d, 'Celular ou computador')]);
});
rep(25, 'parceiros', 'Audiência dos guias', 'O interesse nas páginas de conteúdo e ferramentas.', (d) => {
  const l = Object.entries(GUIAS).map(([k, nome]) => ({ nome, n: d.paginas.find((x) => x.pagina === k)?.n || 0, pv: d.aud?.paginas?.find((x) => x.pagina === k)?.n || 0 })).sort(porN('n')), t = soma(l, 'n');
  return (d.aud ? ok : parcial)(`${num(t)} visitas de entrada`, `${tabela([['Página', (x) => esc(x.nome)], ['Visitas que entraram por ela', (x) => num(x.n), 1], ...(d.aud ? [['Páginas vistas*', (x) => num(x.pv), 1]] : [])], l)}${nota(`Conta quem chegou ao site por essa página.${d.aud ? ' * Entre quem aceitou a medição, inclui quem navegou até ela.' : ''}`)}${semEUA(d)}`, d.aud ? null : [faltaCookies(d, 'Quem chega ao guia navegando por dentro do site')]);
});
rep(26, 'parceiros', 'Espaços de destaque e patrocínio', 'Impressões e cliques em banners e parcerias.', () => falta('Não existe espaço de patrocínio', ['Criar o primeiro espaço: uma faixa marcada como «Patrocinado» num guia, com contagem de exibições e cliques.', 'Fechar o primeiro parceiro, mesmo sem cobrar, para ter um caso real.', 'Antes de vender: mudar a hospedagem. O GitHub Pages não permite usar o serviço grátis para negócio on-line (relatório E5).'], p('O site não tem banner, selo pago nem patrocínio. Por isso não há taxa de cliques a mostrar.'))); 
rep(27, 'parceiros', 'Alcance social e compartilhamento', 'O que vem das redes e o que as pessoas compartilham.', (d) => {
  const so = d.origens.filter((x) => ['linkedin', 'whatsapp', 'facebook', 'instagram'].includes(x.origem)), t = d.total, sv = d.vagas.filter((v) => v.s).sort(porN('s'));
  return ok(`${pct(soma(so, 'n'), t.visitas)} das visitas vêm de redes`, `${barras(so, { nome: 'origem', valor: 'n', cor: COR.visitas, rotulo: (o) => ORIGEM[o] || o })}${fichas([['Visitas de redes', soma(so, 'n')], ['Toques em «WhatsApp»', t.whatsapp], ['Links copiados', t.copias]])}${h('Vagas mais compartilhadas')}${tabela([['Vaga', linkVaga], ['Vezes', (v) => num(v.s), 1]], sv, { vazio: 'Nenhuma no período.' })}${nota('Links abertos dentro do WhatsApp muitas vezes chegam sem origem e entram em «Direto». Grupos de emprego não dá para separar.')}${semEUA(d)}`);
});
rep(28, 'parceiros', 'Polos econômicos', 'Oferta e interesse em Assunção, Ciudad del Este, Encarnación e na indústria.', (d) => {
  const l = Object.entries(POLOS).map(([nome, f]) => { const v = d.vagas.filter(f); return { nome, vagas: v.length, no_ar: v.filter((x) => x.no_ar).length, v: soma(v, 'v'), c: soma(v, 'c') }; }), mq = d.vagas.filter((v) => v.area === PT['Producción y maquila']);
  const c = cid(d), DEP = ['Asunción (capital)', 'Central', 'Alto Paraná', 'Itapúa'];
  if (c) l.forEach((x, i) => { x.vis = i === 0 ? visDepto(c, DEP[0]) + visDepto(c, DEP[1]) : i < 3 ? visDepto(c, DEP[i + 1]) : soma(c.deptos.filter((y) => !DEP.includes(y.depto)), 'n'); });
  l.push({ nome: 'Indústria e maquila (todo o país)', vagas: mq.length, no_ar: mq.filter((x) => x.no_ar).length, v: soma(mq, 'v'), c: soma(mq, 'c') });
  return (c ? ok : parcial)(`${num(l[1].no_ar)} vagas no ar em Alto Paraná`, `${tabela([['Polo', (x) => esc(x.nome)], ['Vagas no período', (x) => num(x.vagas), 1], ['No ar', (x) => num(x.no_ar), 1], ['Leituras', (x) => num(x.v), 1], ['Cliques', (x) => num(x.c), 1], ...(c ? [['Visitas feitas de lá', (x) => (x.vis == null ? '–' : num(x.vis)), 1]] : [])], l)}${nota('Leituras e cliques seguem o lugar da vaga. Indústria e maquila repete vagas dos outros polos.')}${c ? NOTA_CIDADE(c) : ''}${semEUA(d)}`, c ? null : [faltaCidade()]);
});

rep(29, 'candidatos', 'Transparência e combate a golpes', 'O que foi barrado, conferido e denunciado.', (d) => {
  const m = d.moderacao, lk = d.ar.filter((v) => v.link), barr = Object.keys(FILTRO).reduce((s, k) => s + Number(d.robo.filtro[k] || 0), 0);
  return ok(`${num(lk.length)} anúncios conferidos`, `${fichas([['Anúncios originais conferidos, no ar', `${num(lk.length)} de ${num(d.ar.length)}`], ['Confirmados abertos', lk.filter((v) => v.link === 'aberta').length], ['Leituras barradas antes de publicar (com repetição)', barr], ['Retirados do ar desde o início', d.sempre.retiradas], ['Denúncias no período', m.denuncias], ['Pedidos de retirada', m.retirada_pedidos], ['Empresas verificadas', d.contas.estados.approved || 0], ['Correções feitas à mão', m.correcoes]])}${nota('As vagas trazidas de outros sites não são revisadas uma a uma por uma pessoa: o robô filtra, e todo dia o anúncio original é aberto para ver se ainda vale. Anúncios do LinkedIn não permitem essa conferência. Empresas que publicam direto são verificadas antes.')}`);
});
rep(30, 'candidatos', 'Termômetro do mercado', 'Setores e cidades que mais abriram vagas, por mês.', (d) => {
  const ms = [...new Set(d.meses_area.map((x) => x.mes))].sort().reverse().slice(0, 24), b = (l, k, m) => l.filter((x) => x.mes === m).map((x) => ({ nome: x[k] === SIN_CIUDAD ? 'Não informada' : x[k], n: x.n }));
  const t = b(d.meses_area, 'area', ms[0])[0];
  return ok(t ? `${mesBR(ms[0])}: ${t.nome}` : 'Sem vagas', `${ms.map((m) => `${h(mesBR(m))}<div class="grid-2"><div>${barras(b(d.meses_area, 'area', m), { valor: 'n', cor: COR.vagas, limite: 6 })}</div><div>${barras(b(d.meses_cidade, 'cidade', m), { valor: 'n', cor: COR.cliques, limite: 6 })}</div></div>`).join('')}${nota('Vagas publicadas neste site, não em todo o país. Cidades sem contar as remotas. O site começou em dezembro de 2026, por isso ainda não dá para falar em tendência.')}`);
});
rep(31, 'candidatos', 'Vagas para bilíngues', 'Quem procura português e espanhol.', (d) => {
  const l = d.vagas.filter((v) => v.pt), a = l.filter((v) => v.no_ar);
  return (l.length >= 20 ? ok : parcial)(`${num(a.length)} no ar`, `${fichas([['No ar agora', a.length], ['No período', l.length], ['De todas as vagas', pct(l.length, d.vagas.length)]])}${h('Por área')}${barras(conta(l, (v) => v.area), { valor: 'n', cor: COR.vagas })}${h('Por cidade')}${barras(conta(l, (v) => v.cidade), { valor: 'n', cor: COR.cliques })}${h('Vagas')}${tabela([['Vaga', linkVaga], ['Empresa', (v) => esc(v.conf ? 'Confidencial' : v.emp)], ['Cidade', (v) => esc(v.cidade)], ['Situação', (v) => (v.no_ar ? 'No ar' : 'Encerrada')]], [...l].sort((x, y) => y.no_ar - x.no_ar), { limite: 40 })}${nota('Vagas marcadas como «pede português» ou cujo texto cita português. «Bilíngue» sozinho não conta, porque quase sempre é com inglês.')}`, l.length >= 20 ? null : ['Mais vagas que peçam português. É um alvo para a busca diária e para empresas da fronteira.']);
});
rep(32, 'candidatos', 'Trabalho remoto e híbrido', 'A evolução da oferta remota, mês a mês.', (d) => {
  const r = d.vagas.filter((v) => v.mod === 'remoto');
  return ok(`${num(r.filter((v) => v.no_ar).length)} remotas no ar`, `${tabela([['Mês', (x) => mesBR(x.mes)], ['Remotas', (x) => num(x.remotas), 1], ['Híbridas', (x) => num(x.hibridas), 1], ['Todas', (x) => num(x.vagas), 1], ['Parte remota', (x) => pct(x.remotas, x.vagas), 1]], [...d.meses].reverse(), { limite: 24 })}${h('Remotas por área')}${barras(conta(r, (v) => v.area), { valor: 'n', cor: COR.vagas, limite: 11 })}${nota('Boa parte das remotas é de empresas de fora que aceitam candidatos do Paraguai.')}`);
});
rep(33, 'candidatos', 'Primeiro emprego e início de carreira', 'Vagas que aceitam quem tem pouca experiência.', (d) => {
  const j = d.ar.filter((v) => v.junior), e = d.ar.filter((v) => v.expe && !v.junior);
  return parcial(`${num(j.length)} no ar (${pct(j.length, d.ar.length)})`, `${fichas([['Citam início de carreira', `${num(j.length)} (${pct(j.length, d.ar.length)})`], ['Pedem experiência no texto', `${num(e.length)} (${pct(e.length, d.ar.length)})`], ['Não dizem', d.ar.length - j.length - e.length]])}${barras(conta(j, (v) => v.area), { valor: 'n', cor: COR.vagas })}${h('Vagas')}${tabela([['Vaga', linkVaga], ['Cidade', (v) => esc(v.cidade)], ['Área', (v) => esc(v.area)]], j, { limite: 40, vazio: 'Nenhuma no ar agora.' })}${nota('Palavras procuradas: sem experiência, primeiro emprego, estágio, trainee, júnior, aprendiz.')}`, ['Um campo «experiência pedida» na vaga daria o número exato. Hoje ele sai das palavras do texto.']);
});
rep(34, 'candidatos', 'Frescor do catálogo', 'Quão novas são as vagas no ar e quantas vencidas saíram.', (d) => {
  const id = (n) => d.ar.filter((v) => Date.now() - new Date(v.pub) <= n * 86400000).length, t = d.ar.length, lk = d.ar.filter((v) => v.link === 'aberta').length;
  return ok(`${pct(id(7), t)} com até 7 dias`, `${fichas([['Até 7 dias', `${num(id(7))} (${pct(id(7), t)})`], ['Até 15 dias', `${num(id(15))} (${pct(id(15), t)})`], ['Vencidas ainda no ar', d.sempre.vencidas_no_ar], ['Saíram do ar por vencimento', d.sempre.vencidas], ['Anúncio original confirmado aberto', `${num(lk)} (${pct(lk, t)})`]])}${nota('A data é a da publicação aqui, que pode ser posterior à do anúncio original. De hora em hora as vencidas saem do ar. Não prometemos «zero vaga fantasma»: anúncios do LinkedIn não podem ser conferidos de forma automática.')}`);
});
rep(35, 'candidatos', 'Sazonalidade das contratações', 'Meses de pico por setor.', (d) => {
  const ms = d.meses.length, as = conta(d.meses_area, (x) => x.area).map((x) => x.nome), M = d.meses.map((x) => x.mes), v = (a, m) => d.meses_area.find((x) => x.area === a && x.mes === m)?.n || 0;
  const html = tabela([['Área', (a) => esc(a)], ...M.slice(-12).map((m) => [mesBR(m), (a) => num(v(a, m)), 1])], as);
  return ms >= 13 ? ok(`${ms} meses de dados`, html) : falta(`${ms} de 12 meses`, [`Pelo menos 12 meses completos de vagas. A contagem começou em ${mesBR(M[0])}. Antes disso, um mês alto pode ser só o site crescendo.`], h('O que há até agora') + html);
});
rep(36, 'candidatos', 'Acessibilidade e gratuidade', 'O compromisso público com quem procura trabalho.', (d) => {
  const a = d.med?.resumo?.a11y;
  return (a == null ? parcial : ok)('Candidato nunca paga', `${p('<strong>Nunca cobramos de candidatos.</strong> Procurar, ler, se candidatar, criar currículo e receber avisos é grátis e não pede cadastro. O currículo vai direto para a empresa: o site não o recebe nem guarda.')}${a == null ? '' : fichas([['Nota de acessibilidade', `${a} de 100`]])}${h('O que já existe')}${lista(['Site inteiro em espanhol e português.', 'Atalho para pular ao conteúdo.', 'Textos alternativos nas imagens e nomes nos botões para leitores de tela.', 'Funciona em celular simples: a página de vagas é leve.'])}${a == null ? '' : quando(d)}`, a == null ? faltaMed : null);
});

const SIM = (x) => (x ? '<span class="tag tag-ok">✓ Sim</span>' : '<span class="tag tag-warn">Não</span>');
const med = (k, f) => (d) => (d.med?.[k] ? f(d, d.med[k]) : falta('Falta medir', faltaMed));
rep(37, 'tecnica', 'Disponibilidade', 'Tempo no ar por mês e tempo de resposta.', (d) => {
  const l = d.no_ar, c = soma(l, 'checagens'), ms = d.med?.rastreio?.ms, ini = l.length ? l.map((x) => x.desde).sort()[0] : null;
  return c ? (l.length > 1 ? ok : parcial)(`${dec(soma(l, 'no_ar') / c * 100, 2)}% no ar`, `${tabela([['Mês', (x) => mesBR(x.mes)], ['Verificações', (x) => num(x.checagens), 1], ['Sem resposta', (x) => num(x.checagens - x.no_ar), 1], ['No ar', (x) => `${dec(x.no_ar / x.checagens * 100, 2)}%`, 1]], l)}${ms ? p(`Tempo de resposta: ${num(ms)} ms por página, no meio de todas as páginas do site.`) : ''}${nota(`Uma verificação a cada 5 minutos, desde ${ini.split('-').reverse().join('/')}. Meta: acima de 99,9%.`)}`, l.length > 1 ? null : ['Um mês completo de verificações.']) : falta('Começa após a publicação', ['A verificação a cada 5 minutos começa quando esta tela entrar no ar. Não há histórico anterior.'], ms ? p(`Tempo de resposta: ${num(ms)} ms por página.`) : '');
});
rep(38, 'tecnica', 'Segurança e cabeçalhos', 'Proteções ativas no site e no painel.', med('seguranca', (d, s) => {
  const i = Object.entries(s.itens), dp = d.med.dependencias;
  return parcial(`${i.filter(([, v]) => v).length} de ${i.length} itens`, `${tabela([['Item', (x) => esc(x[0])], ['Ativo', (x) => SIM(x[1])]], i, { limite: 20 })}${s.observatory ? fichas([['Mozilla Observatory', `${s.observatory.nota} (${s.observatory.pontos})`]]) : ''}${dp ? p(`Falhas conhecidas nas bibliotecas: ${num(dp.criticas)} críticas, ${num(dp.altas)} altas, ${num(dp.moderadas)} moderadas.`) : ''}${p('O painel exige senha e código do celular, e cada pedido ao banco confere a permissão de novo.')}${nota('Os cabeçalhos que faltam não podem ser ligados no GitHub Pages. Uma hospedagem como o Cloudflare Pages permite.')}${quando(d)}`, ['Nota do SSL Labs: o teste é manual, em <a href="https://www.ssllabs.com/ssltest/analyze.html?d=sebuscapy.github.io" target="_blank" rel="noopener noreferrer">ssllabs.com</a>. O certificado é do GitHub.', ...(s.observatory ? [] : ['Mozilla Observatory: o serviço não respondeu na última medição.'])]);
}), true);
const seg = (ms) => `${dec(ms / 1000, 1)} s`;
rep(39, 'tecnica', 'Performance e Core Web Vitals', 'Velocidade de carregamento em celular e computador.', med('lighthouse', (d, l) => {
  const v = d.aud?.vitais, F = [['lcp', 'Carregamento (LCP)'], ['inp', 'Resposta ao toque (INP)'], ['cls', 'Estabilidade (CLS)']].map(([k, nome]) => { const [b, m, r] = (v?.[k] || []).map(Number); return { nome, b, m, r, t: b + m + r }; }).filter((x) => x.t);
  return (F.length ? ok : parcial)(`Celular: ${d.med.resumo.perf} de 100`, `${tabela([['Página', (x) => esc(x.pag === '/' ? 'Página inicial' : nomePagina(x.pag))], ['Aparelho', (x) => x.disp], ['Nota', (x) => num(x.perf), 1], ['LCP', (x) => seg(x.lcp), 1], ['CLS', (x) => dec(x.cls, 3), 1], ['Bloqueio (TBT)', (x) => `${num(x.tbt)} ms`, 1], ['Peso', (x) => `${num(x.peso)} KB`, 1]], l)}${nota('Teste de laboratório com o Lighthouse, a mesma ferramenta do PageSpeed Insights. Bom: LCP até 2,5 s e CLS até 0,1. O INP só existe com pessoas reais; no laboratório o TBT faz esse papel.')}${F.length ? `${h('Com visitantes reais')}${tabela([['Medida', (x) => x.nome], ['Boa', (x) => pct(x.b, x.t), 1], ['A melhorar', (x) => pct(x.m, x.t), 1], ['Ruim', (x) => pct(x.r, x.t), 1], ['Medições', (x) => num(x.t), 1]], F)}${ENTRE}` : ''}${quando(d)}`, F.length ? null : [faltaCookies(d, 'LCP, INP e CLS de visitantes reais')]);
}));
rep(40, 'tecnica', 'Qualidade do código e links', 'Links quebrados, erros de página e padrão W3C.', med('rastreio', (d, r) => {
  const w = d.med.w3c, n = d.med.navegadores, f = [];
  if (!w) f.push('Validação W3C: o serviço não respondeu na última medição.'); if (!n) f.push('Teste nos navegadores: não rodou na última medição.');
  const NV = { chromium: 'Chrome e Edge', firefox: 'Firefox', webkit: 'Safari' };
  return (f.length ? parcial : ok)(`${num(r.erros_n)} links quebrados`, `${fichas([['Páginas abertas', r.visitadas], ['Links internos conferidos', r.links], ['Links quebrados', r.erros_n]])}${r.erros.length ? tabela([['Endereço', (x) => esc(x.url)], ['Erro', (x) => (x.codigo ? num(x.codigo) : 'sem resposta')], ['Achado em', (x) => esc(x.de)]], r.erros, { limite: 30 }) : ''}
    ${n ? `${h('Navegadores')}${tabela([['Navegador', (x) => esc(NV[x.nome] || x.nome)], ['Páginas', (x) => num(x.paginas), 1], ['Erros no console', (x) => num(x.erros_n), 1]], n)}${n.some((x) => x.erros.length) ? lista(n.flatMap((x) => x.erros.slice(0, 5).map((e) => esc(`${NV[x.nome]}, ${e.pag}: ${e.msg}`)))) : ''}` : ''}
    ${w ? `${h('Validação W3C')}${tabela([['Página', (x) => esc(nomePagina(x.pag))], ['Erros', (x) => num(x.erros), 1], ['Avisos', (x) => num(x.avisos), 1], ['Exemplos', (x) => esc(x.exemplos.slice(0, 2).join(' · ')) || '–']], w)}` : ''}${quando(d)}`, f);
}));
rep(41, 'tecnica', 'Acessibilidade técnica', 'Testes automáticos das regras WCAG 2.2 AA.', med('lighthouse', (d) => {
  const a = d.med.axe, viol = (a || []).flatMap((x) => x.violacoes.map((v) => ({ ...v, pag: x.pag })));
  return parcial(a ? `${num(viol.length)} problemas encontrados` : `Nota ${d.med.resumo.a11y} de 100`, `${fichas([['Nota do Lighthouse', `${d.med.resumo.a11y} de 100`], ...(a ? [['Páginas testadas com axe', a.length], ['Regras não cumpridas', viol.length], ['Itens para olhar à mão', soma(a, 'rever')]] : [])])}${a ? tabela([['Página', (x) => esc(nomePagina(x.pag))], ['Regra', (x) => esc(x.ajuda)], ['Gravidade', (x) => esc({ critical: 'crítica', serious: 'séria', moderate: 'moderada', minor: 'leve' }[x.impacto] || x.impacto)], ['Lugares', (x) => num(x.n), 1]], viol, { limite: 40, vazio: 'Nenhuma regra automática foi descumprida.' }) : ''}${quando(d)}`, ['Teste com pessoas: a parte automática não prova conformidade total com a WCAG. Falta uma revisão com leitor de tela e só teclado.', ...(a ? [] : ['Teste com axe: não rodou na última medição.'])]);
}));
rep(42, 'tecnica', 'SEO técnico e indexação', 'O que o Google precisa para ler o site.', med('rastreio', (d, r) => parcial(`${num(r.sitemap)} páginas no mapa do site`, `${tabela([['Item', (x) => esc(x[0])], ['Resultado', (x) => x[1]]], [['Páginas no sitemap.xml', num(r.sitemap)], ['Abrem sem erro', `${num(r.visitadas)} de ${num(r.sitemap)}`], ['robots.txt com o mapa do site', SIM(r.robots)], ['Endereço oficial (canonical) correto', `${num(r.canonical_ok)} de ${num(r.visitadas)}`], ['Sem título', num(r.sem_titulo)], ['Sem descrição', num(r.sem_descricao)], ['Bloqueadas ao Google por engano', num(r.noindex)], ['Par espanhol e português (hreflang)', r.hreflang ? num(r.hreflang) : 'não há']], { limite: 20 })}${quando(d)}`, ['Quantas páginas o Google indexou: só o Google Search Console mostra. Falta ligar essa conta ao painel.', ...(r.hreflang ? [] : ['hreflang: o português troca o texto na mesma página, sem endereço próprio. As páginas /pt/ estão planejadas e adiadas.'])])));
rep(43, 'tecnica', 'Validação para o Google Empregos', 'Dados estruturados JobPosting de cada vaga.', med('jobposting', (d, j) => parcial(`${num(j.validas)} de ${num(j.com)} completas`, `${fichas([['Páginas de vaga', j.paginas], ['Com dados para o Google', `${num(j.com)} (${pct(j.com, j.paginas)})`], ['Com todos os campos obrigatórios', `${num(j.validas)} (${pct(j.validas, j.com)})`], ['Vencidas ainda marcadas', j.vencidas]])}${tabela([['Aviso', (x) => esc(x[0])], ['Páginas', (x) => num(x[1]), 1]], Object.entries(j.problemas).sort((a, b) => b[1] - a[1]), { vazio: 'Nenhum aviso.' })}${nota('Só entram vagas com descrição completa, como o Google pede. Resumos curtos de outros sites ficam de fora de propósito. Os campos recomendados não reprovam a vaga.')}${quando(d)}`, ['Resultado oficial do Rich Results Test: o Google não oferece essa checagem em massa. Aqui são conferidos os mesmos campos obrigatórios. Dá para testar uma vaga em <a href="https://search.google.com/test/rich-results" target="_blank" rel="noopener noreferrer">search.google.com</a>.'])));
rep(44, 'tecnica', 'Privacidade, dados e cópias', 'Que dados o site guarda e como protege.', (d) => {
  const a = d.med?.actions?.find((x) => /^Copia/.test(x.nome));
  return (a ? ok : parcial)(a ? `${num(a.ok)} cópias boas em 30 dias` : 'Inventário de dados', `${tabela([['O que é guardado', (x) => esc(x[0])], ['De quem', (x) => esc(x[1])], ['Quantidade', (x) => (typeof x[2] === 'number' ? num(x[2]) : esc(x[2])), 1], ['Identifica a pessoa?', (x) => esc(x[3])]], [['Conta: e-mail, RUC e contato', 'Empresas cadastradas', d.contas.total, 'Sim'], ['E-mail e filtros do boletim', 'Inscritos', d.alertas.boletim, 'Sim, com confirmação'], ['Endereço técnico do aparelho', 'Avisos no celular', d.alertas.celular, 'Só o aparelho'], ['Visitas, leituras e cliques', 'Visitantes', d.banco.eventos, 'Não'], ['Cidade aproximada, somada por dia', 'Visitantes que aceitaram', d.ciudades?.total || 0, 'Não'], ['Palavras buscadas', 'Visitantes', d.buscas.total, 'Não'], ['Currículos', 'Candidatos', 'nenhum', 'O site não recebe']])}${h('Cópias de segurança')}${lista(['Uma cópia por dia, criptografada, guardada por 30 dias.', 'Cada cópia é restaurada num banco descartável na mesma hora, para provar que abre.', ...(a ? [`Últimos 30 dias: ${num(a.ok)} boas e ${num(a.falhas)} com falha. Última em ${dataBR(a.ultima)}.`] : [])])}${h('Direitos das pessoas')}${lista(['A empresa baixa os próprios dados e apaga a conta sozinha.', 'O inscrito no boletim cancela com um toque.', 'Quem publicou a vaga original pede a retirada sem login.'])}`, a ? null : ['O histórico das cópias chega com a medição técnica diária.']);
}, true);

rep(45, 'gestao', 'Tempo de moderação', 'Do envio da vaga pela empresa até a publicação.', (d) => { const m = d.moderacao; return m.sla_n ? ok(`${dec(m.sla_horas)} h no meio`, `${fichas([['Vagas de empresas publicadas', m.sla_n], ['Tempo do meio', `${dec(m.sla_horas)} h`]])}${nota('Metade das vagas saiu mais rápido que isso e metade demorou mais.')}`) : falta('Nenhuma vaga de empresa no período', ['Vagas enviadas por empresas cadastradas. As vagas trazidas pelo robô não passam por espera.']); }, true);
rep(46, 'gestao', 'Cadastro e verificação de empresas', 'Quantas empresas concluem a verificação e por que são recusadas.', (d) => {
  const c = d.contas, e = c.estados; if (!c.total) return falta('Nenhuma empresa cadastrada', ['Empresas cadastradas. A meta do teste é 15.']);
  return ok(`${num(e.approved || 0)} de ${num(c.total)} aprovadas`, `${fichas([['Cadastradas', c.total], ['E-mail confirmado', `${num(c.email)} (${pct(c.email, c.total)})`], ['RUC conferido', c.ruc], ['Aprovadas', e.approved || 0], ['Aprovadas sozinhas', c.auto], ['Esperando', e.pending || 0], ['Recusadas ou bloqueadas', (e.rejected || 0) + (e.blocked || 0)]])}${c.motivos.length ? h('Motivos de recusa') + lista(c.motivos.map(esc)) : ''}`);
}, true);
rep(47, 'gestao', 'Vagas com pouco movimento', 'Vagas que estão no ar há alguns dias e têm pouco interesse.', (d) => {
  const l = d.ar.filter((v) => Date.now() - new Date(v.pub) >= d.cond.parado * 86400000), z = l.filter((v) => !v.v && !v.c), sc = l.filter((v) => v.v >= 3 && !v.c), T = [['Vaga', linkVaga], ['Cidade', (v) => esc(v.cidade)], ['Área', (v) => esc(v.area)], ['Leituras', (v) => num(v.v), 1], ['Nota do anúncio', (v) => num(notaVaga(v)), 1], ['Vence', (v) => dataBR(v.exp)]];
  return ok(`${num(z.length)} sem nenhuma leitura`, `${fichas([[`No ar há ${d.cond.parado} dias ou mais`, l.length], ['Sem nenhuma leitura', `${num(z.length)} (${pct(z.length, l.length)})`], ['Lidas 3 vezes ou mais e sem clique', sc.length]])}${h('Lidas e sem clique: confira texto e link')}${tabela(T, [...sc].sort(porN('v')), { limite: 30, vazio: 'Nenhuma.' })}${h('Sem nenhuma leitura: as que têm a nota mais baixa')}${tabela(T, [...z].sort((a, b) => notaVaga(a) - notaVaga(b)), { limite: 40, vazio: 'Nenhuma.' })}${semEUA(d)}`);
}, true);
rep(48, 'gestao', 'Tradução espanhol e português', 'Textos do site sem tradução.', med('i18n', (d, i) => (i.faltam_n ? parcial : ok)(i.faltam_n ? `${num(i.faltam_n)} sem tradução` : 'Tudo traduzido', `${fichas([['Textos conferidos', i.chaves], ['Sem tradução', i.faltam_n], ['Páginas com endereço próprio em português', i.pt_proprias]])}${i.faltam.length ? tabela([['Texto em espanhol', (x) => esc(x.texto)], ['Arquivo', (x) => esc(x.onde)]], i.faltam, { limite: 30 }) : ''}${nota('Confere os textos marcados para tradução nas páginas e nos programas do site. O texto das vagas fica em espanhol, como no anúncio. A página de termos é só em espanhol, com aviso.')}${quando(d)}`, ['Termos misturados entre os idiomas: precisa de leitura humana ou de IA.'])), true);
const NOME_JOB = { 'expire-jobs-hourly': 'Tirar vagas vencidas do ar', 'github-publicar': 'Atualizar o site e o sitemap', 'github-copia': 'Cópia de segurança', 'github-robo': 'Robô de vagas', 'github-conferir': 'Conferir anúncios originais', newsletter: 'Boletim por e-mail', 'avisos-email': 'Avisos para a equipe', 'avisos-push': 'Avisos no celular', 'correos-empresas': 'E-mails para empresas', 'resumo-semana': 'Resumo da semana', 'site-no-ar': 'Verificar se o site está no ar', 'github-linkedin': 'Posts do LinkedIn', 'github-linkedin-media-hora': 'Posts do LinkedIn (meia hora)', 'github-linkedin-resumo-noite': 'LinkedIn: resumo da noite', 'github-linkedin-resumo-manha': 'LinkedIn: resumo da manhã' };
rep(49, 'gestao', 'Saúde das automações', 'Tudo que roda sozinho e se rodou bem.', (d) => {
  const a = d.med?.actions, g = d.agenda || [], f = soma(g, 'falhas') + (a ? soma(a, 'falhas') : 0);
  return (a ? ok : parcial)(`${num(f)} ${f === 1 ? 'falha' : 'falhas'} em até 30 dias`, `${a ? `${h('Programas no GitHub (30 dias)')}${tabela([['Programa', (x) => esc(x.nome)], ['Deram certo', (x) => num(x.ok), 1], ['Falharam', (x) => num(x.falhas), 1], ['Última vez', (x) => dataBR(x.ultima)], ['Último resultado', (x) => (x.conclusao === 'success' ? '<span class="tag tag-ok">✓ Certo</span>' : `<span class="tag tag-warn">${x.conclusao === 'failure' ? 'Falhou' : 'Interrompido'}</span>`)]], [...a].sort(porN('falhas')), { limite: 30 })}${quando(d)}` : ''}${h('Agenda do banco (no período, até 30 dias)')}${tabela([['Tarefa', (x) => esc(NOME_JOB[x.nome] || x.nome)], ['Rodou', (x) => num(x.ok), 1], ['Falhou', (x) => num(x.falhas), 1], ['Última vez', (x) => (x.ultima ? dataBR(x.ultima) : 'ainda não')]], g, { limite: 40 })}${h('Robô de vagas')}${fichas([['Passadas', d.robo.corridas], ['Com algum erro de leitura', d.robo.com_erro], ['Vagas carregadas', Number(d.robo.filtro.cargadas || 0)]])}${nota('Erro de leitura quer dizer que um dos sites não respondeu. Os outros seguem normalmente.')}`, a ? null : ['O resultado de cada programa no GitHub chega com a medição técnica diária.']);
}, true);
rep(50, 'gestao', 'Nota geral do Se Busca PY', 'Uma nota de 0 a 100 que resume os outros relatórios.', (d) => {
  const l = pontos(d), t = totalPontos(l), sem = l.filter((x) => x.n == null);
  return (sem.length ? parcial : ok)(t == null ? 'Sem nota' : `${t} de 100`, `<div class="est-nota"><b>${t ?? '–'}</b><span>de 100</span></div>${l.map((x) => `<div class="meta"><span><strong>${esc(x.nome)}</strong> <span class="muted">${esc(x.como)}</span></span><b>${x.n ?? 'falta medir'}</b>${x.n == null ? '' : `<span class="track"><span class="fill${x.n >= 90 ? ' feita' : ''}" style="width:${x.n}%"></span></span>`}</div>`).join('')}${nota('A nota geral é a média simples das partes medidas. Notas técnicas altas não significam muito público: para isso, olhe a linha Tração.')}`, sem.length ? [`Ainda sem medição: ${sem.map((x) => x.nome).join(', ')}.`] : null);
});

// ---------- anotação de casos (só gestor) ----------
const CASO = { contratacao: 'Contratação confirmada', entrevista: 'Entrevista', nps_candidato: 'Nota de candidato', nps_empresa: 'Nota de empresa' };
function formCasos(d) {
  return `<div class="nao-imprime" data-so="gestor">${h('Anotar um caso real')}<form class="form" data-caso><div class="grid-2"><label class="f">O que aconteceu<select class="input" name="tipo">${Object.entries(CASO).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label class="f">Nota de 0 a 10 (só para notas)<input class="input" name="nota" type="number" min="0" max="10" inputmode="numeric"></label></div>
    <label class="f">Relato, sem nome nem contato da pessoa<textarea class="input" name="relato" rows="3" maxlength="600"></textarea></label><label class="check"><input type="checkbox" name="publicar"> A pessoa autorizou mostrar o relato</label><button class="btn btn-dark btn-sm" style="align-self:flex-start">Anotar</button></form>
    ${d.casos.length ? tabela([['Caso', (x) => esc(CASO[x.tipo]) + (x.nota == null ? '' : `: ${x.nota}`)], ['Relato', (x) => esc(x.relato || '–')], ['Data', (x) => dataBR(`${x.quando}T12:00`)], ['', (x) => `<button type="button" class="btn btn-line btn-sm" data-caso-apagar="${x.id}">Apagar</button>`]], d.casos, { limite: 100 }) : ''}</div>`;
}

// ---------- condições de cada relatório ----------
// Só entram condições que mudam mesmo o resultado. Lista vazia: o relatório mostra a situação de agora.
const COND = {
  E1: ['portal'], E2: ['periodo', 'caso'], E3: ['premissas'], E4: ['periodo'], E5: [],
  1: ['meses'], 2: ['periodo'], 3: ['perfil'], 4: ['periodo', 'area', 'mod'], 5: ['periodo'], 6: ['periodo'], 7: ['periodo'], 8: ['periodo'], 9: ['periodo'], 10: [],
  11: ['periodo', 'empresa', 'cidade', 'area', 'mod', 'sit', 'min', 'linhas'], 12: ['periodo', 'empresa', 'cidade', 'area'], 13: ['periodo', 'empresa', 'area', 'pais', 'linhas'], 14: ['periodo', 'cidade', 'area', 'mod'], 15: ['periodo', 'depto', 'area', 'mod'], 16: ['periodo', 'cidade', 'area'], 17: ['periodo', 'depto', 'area'], 18: ['periodo', 'empresa', 'cidade', 'area', 'min', 'linhas'], 19: ['empresa*', 'periodo', 'sit', 'linhas'], 20: ['empresa', 'cidade', 'area', 'notamax', 'linhas'],
  21: ['periodo'], 22: ['periodo', 'depto', 'mod'], 23: ['periodo', 'vazias', 'linhas'], 24: ['periodo'], 25: ['periodo'], 26: [], 27: ['periodo'], 28: ['periodo', 'area', 'mod'],
  29: ['periodo'], 30: ['meses'], 31: ['periodo', 'cidade', 'area', 'sit', 'linhas'], 32: ['meses'], 33: ['cidade', 'area', 'mod', 'linhas'], 34: [], 35: ['area'], 36: ['posicao'],
  37: ['meses'], 38: ['posicao'], 39: ['posicao'], 40: ['posicao'], 41: ['posicao'], 42: ['posicao'], 43: ['posicao'], 44: [], 45: ['periodo'], 46: [], 47: ['parado', 'cidade', 'area', 'linhas'], 48: ['posicao'], 49: ['periodo'], 50: [],
};
const PREFIXO = { frentes: 'FRE', investidores: 'INV', empresas: 'EMP', parceiros: 'ANU', candidatos: 'CAN', tecnica: 'TEC', gestao: 'GES' };
const cod = (r) => `${PREFIXO[r.g]}-${String(r.id).padStart(2, '0')}`;
const hojePY = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
const soma1 = (dia, n) => { const x = new Date(`${dia}T12:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const fimMes = (m) => { const [a, b] = m.split('-').map(Number), x = new Date(Date.UTC(a, b, 0)).toISOString().slice(0, 10), y = hojePY(); return x > y ? y : x; };
const br = (dia) => dia.split('-').reverse().join('/');
const unicos = (l) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const SIT = { ar: 'Só as que estão no ar', fora: 'Só as que saíram do ar' };
const PRESET = { 7: ['7 dias', (h1) => [soma1(h1, -6), h1]], 30: ['30 dias', (h1) => [soma1(h1, -29), h1]], mes: ['Este mês', (h1) => [`${h1.slice(0, 7)}-01`, h1]], ant: ['Mês passado', (h1) => { const f = soma1(`${h1.slice(0, 7)}-01`, -1); return [`${f.slice(0, 7)}-01`, f]; }], tudo: ['Desde o início', (h1, ini) => [ini, h1]] };

const op = (v, t, sel) => `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(t)}</option>`;
const sel = (nome, rot, todos, itens, v) => `<label class="f">${rot}<select class="input" name="${nome}">${op('', todos, v)}${itens.map((x) => (Array.isArray(x) ? op(x[0], x[1], v) : op(x, x, v))).join('')}</select></label>`;
const CAMPOS = {
  periodo: (b, c) => `<fieldset class="est-campo"><legend>Período <span class="est-obr">obrigatório</span></legend><div class="seg" role="group" aria-label="Períodos prontos">${Object.entries(PRESET).map(([k, [t]]) => `<button type="button" data-preset="${k}" aria-pressed="false">${t}</button>`).join('')}</div>
    <div class="grid-2"><label class="f">De<input class="input" type="date" name="de" required min="${b.ini}" max="${hojePY()}" value="${c.de}"></label><label class="f">Até<input class="input" type="date" name="ate" required min="${b.ini}" max="${hojePY()}" value="${c.ate}"></label></div><p class="muted nota">Há dados desde ${br(b.ini)}.</p></fieldset>`,
  meses: (b, c) => `<fieldset class="est-campo"><legend>Meses <span class="est-obr">obrigatório</span></legend><div class="grid-2">${[['mes1', 'Do mês'], ['mes2', 'Até o mês']].map(([k, t]) => `<label class="f">${t}<select class="input" name="${k}">${b.meses.map((m) => op(m, mesBR(m), c[k])).join('')}</select></label>`).join('')}</div></fieldset>`,
  posicao: (b, c) => `<label class="f">Posição em<input class="input" type="date" name="pos" required max="${hojePY()}" value="${c.pos}"><small>Usa a última medição feita até este dia.</small></label>`,
  depto: (b, c) => sel('depto', 'Departamento', 'Todos', b.deptos, c.depto), cidade: (b, c) => sel('cidade', 'Cidade', 'Todas', b.cidades, c.cidade), area: (b, c) => sel('area', 'Área', 'Todas', b.areas, c.area),
  mod: (b, c) => sel('mod', 'Modalidade', 'Todas', Object.entries(MOD), c.mod), sit: (b, c) => sel('sit', 'Situação da vaga', 'Todas', Object.entries(SIT), c.sit),
  empresa: (b, c, obr) => `<label class="f"><span>Empresa${obr ? ' <span class="est-obr">obrigatório</span>' : ''}</span><input class="input" name="empresa" list="est-empresas" autocomplete="off"${obr ? ' required' : ''} placeholder="${obr ? 'Escreva e escolha na lista' : 'Todas'}" value="${esc(c.empresa || '')}"></label><datalist id="est-empresas">${b.empresas.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`,
  pais: (b, c) => sel('pais', 'País de quem lê', 'Todos', b.paises.map((x) => [x, nomePais(x)]), c.pais),
  perfil: (b, c) => sel('perfil', 'Público', 'Candidatos e empresas', [['persona', 'Candidatos'], ['empresa', 'Empresas']], c.perfil),
  caso: (b, c) => sel('caso', 'Tipo de caso', 'Todos', Object.entries(CASO), c.caso), portal: (b, c) => sel('portal', 'Comparar com', 'Todos os portais', b.portais, c.portal),
  vazias: (b, c) => `<label class="check est-check"><input type="checkbox" name="vazias"${c.vazias ? ' checked' : ''}> Mostrar só as buscas que não acharam nenhuma vaga</label>`,
  min: (b, c) => `<label class="f">Mínimo de leituras<input class="input" type="number" name="min" min="0" max="100000" inputmode="numeric" placeholder="Sem mínimo" value="${c.min ?? ''}"></label>`,
  notamax: (b, c) => `<label class="f">Listar anúncios com nota até<input class="input" type="number" name="notamax" min="0" max="100" inputmode="numeric" required value="${c.notamax ?? 100}"></label>`,
  parado: (b, c) => `<label class="f"><span>No ar há pelo menos (dias) <span class="est-obr">obrigatório</span></span><input class="input" type="number" name="parado" min="0" max="60" inputmode="numeric" required value="${c.parado ?? 3}"></label>`,
  linhas: (b, c) => `<label class="f">Linhas por tabela<select class="input" name="linhas">${[['50', 'Até 50'], ['200', 'Até 200'], ['5000', 'Todas']].map(([v, t]) => op(v, t, c.linhas || '50')).join('')}</select></label>`,
  premissas: (b, c) => (b.premissas ? `<fieldset class="est-campo"><legend>Premissas da simulação</legend><p class="muted nota">Preço por mês e quantidade de vendas em cada cenário. Campo vazio fica fora da conta.</p>${c.itens.map((x, i) => `<fieldset class="salario"><legend>${esc(x.nome)}</legend><div class="grid-2">${[['preco', 'Preço por mês (Gs.)'], ['conservador', 'Vendas: conservador'], ['base', 'Vendas: intermediário'], ['otimista', 'Vendas: otimista']].map(([k, n]) => `<label class="f">${n}<input class="input" type="number" min="0" max="1000000000" inputmode="numeric" name="${i}-${k}" value="${x[k] ?? ''}"></label>`).join('')}</div></fieldset>`).join('')}<label class="check est-check" data-so="gestor"><input type="checkbox" name="guardar"> Guardar estas premissas para a próxima vez</label></fieldset>` : '<p class="muted">As premissas ainda não foram carregadas.</p>'),
};
const campos = (r) => COND[r.id].map((x) => [x.replace('*', ''), x.endsWith('*')]);
const tem = (r, k) => campos(r).some(([x]) => x === k);

function padrao(r, b) {
  const y = hojePY(), c = {};
  if (tem(r, 'periodo')) [c.de, c.ate] = [soma1(y, -29) < b.ini ? b.ini : soma1(y, -29), y];
  if (tem(r, 'meses')) [c.mes1, c.mes2] = [b.meses.at(r.id === 30 ? -3 : -12) || b.meses[0], b.meses.at(-1)];
  if (tem(r, 'posicao')) c.pos = y;
  if (tem(r, 'premissas')) c.itens = structuredClone(b.premissas?.itens || []);
  return c;
}
// Lê e confere o formulário. Devolve as condições ou avisa o que falta.
function le(r, f, b) {
  const c = {}, v = (k) => f.elements[k]?.value.trim() || '', erro = (k, t) => { const e = f.elements[k]; $('.est-erro', f).textContent = t; e.setAttribute('aria-invalid', 'true'); e.focus(); return null; };
  $$('[aria-invalid]', f).forEach((e) => e.removeAttribute('aria-invalid')); $('.est-erro', f).textContent = '';
  for (const [k, obr] of campos(r)) {
    if (k === 'periodo') {
      c.de = v('de'); c.ate = v('ate');
      if (!c.de) return erro('de', 'Informe a data inicial.'); if (!c.ate) return erro('ate', 'Informe a data final.');
      if (c.de > c.ate) return erro('de', 'A data inicial é depois da final.'); if (c.ate > hojePY()) return erro('ate', 'A data final não pode passar de hoje.');
      if (c.ate < b.ini) return erro('ate', `Não há dados antes de ${br(b.ini)}.`); if (c.de < b.ini) c.de = b.ini;
      if (c.de < soma1(c.ate, -1099)) return erro('de', 'Escolha no máximo 3 anos.');
    } else if (k === 'meses') { c.mes1 = v('mes1'); c.mes2 = v('mes2'); if (c.mes1 > c.mes2) return erro('mes1', 'O mês inicial é depois do final.'); }
    else if (k === 'posicao') { c.pos = v('pos'); if (!c.pos || c.pos > hojePY()) return erro('pos', 'Informe um dia até hoje.'); }
    else if (k === 'empresa') {
      const t = v('empresa'), a = t && b.empresas.find((x) => norm(x) === norm(t)); if (!t && obr) return erro('empresa', 'Escolha a empresa.');
      if (t && !a) return erro('empresa', 'Essa empresa não está na lista. Escreva parte do nome e escolha uma opção.'); if (a) c.empresa = a;
    } else if (k === 'vazias') c.vazias = f.elements.vazias.checked;
    else if (k === 'premissas') c.itens = (b.premissas?.itens || []).map((x, i) => ({ ...x, ...Object.fromEntries(['preco', 'conservador', 'base', 'otimista'].map((n) => [n, v(`${i}-${n}`) === '' ? null : Number(v(`${i}-${n}`))])) }));
    else if (['min', 'notamax', 'parado'].includes(k)) { const e = f.elements[k]; if (!e.checkValidity()) return erro(k, k === 'notamax' ? 'Informe uma nota de 0 a 100.' : k === 'parado' ? 'Informe de 0 a 60 dias.' : 'Informe um número a partir de 0.'); if (e.value !== '') c[k] = Number(e.value); }
    else if (v(k)) c[k] = v(k);
  }
  return c;
}
// Condições em palavras, para a capa do relatório.
function emPalavras(r, c) {
  const l = [];
  if (c.de) l.push(['Período', `${br(c.de)} a ${br(c.ate)}`]); if (c.mes1) l.push(['Meses', c.mes1 === c.mes2 ? mesBR(c.mes1) : `${mesBR(c.mes1)} a ${mesBR(c.mes2)}`]); if (c.pos) l.push(['Posição em', br(c.pos)]);
  const T = { empresa: ['Empresa'], depto: ['Departamento'], cidade: ['Cidade'], area: ['Área'], mod: ['Modalidade', MOD], sit: ['Situação', SIT], pais: ['País', { get: nomePais }], perfil: ['Público', { persona: 'Candidatos', empresa: 'Empresas' }], caso: ['Tipo de caso', CASO], portal: ['Portal'], min: ['Mínimo de leituras'], notamax: ['Nota até'], parado: ['No ar há pelo menos', { get: (x) => `${x} ${x === 1 ? 'dia' : 'dias'}` }] };
  for (const [k, [t, m]] of Object.entries(T)) if (c[k] != null && c[k] !== '') l.push([t, m?.get ? m.get(c[k]) : m ? m[c[k]] : c[k]]);
  if (c.vazias) l.push(['Buscas', 'só sem resultado']); if (tem(r, 'premissas')) l.push(['Premissas', 'as informadas na tela']);
  return l.length ? l : [['Posição', 'situação de agora']];
}
// Recorta os dados pelas condições. Os totais do site não mudam com filtros de vaga: por isso cada relatório só oferece filtros que valem para ele inteiro.
function recorta(d0, r, c) {
  const d = { ...d0, cond: c }, F = [['depto', 'depto'], ['cidade', 'cidade'], ['area', 'area'], ['mod', 'mod']].filter(([k]) => c[k]);
  d.filtrado = F.length > 0 || !!c.empresa || !!c.sit;
  if (d.filtrado) d.vagas = d.vagas.filter((v) => F.every(([k, p2]) => v[p2] === c[k]) && (!c.empresa || (!v.conf && v.emp === c.empresa)) && (!c.sit || v.no_ar === (c.sit === 'ar')));
  d.ar = d.vagas.filter((v) => v.no_ar); d.novas = d.vagas.filter((v) => v.nova); d.lidas = d.vagas.filter((v) => (v.v || v.c) && v.v >= (c.min || 0));
  if (c.mes1) { const m = (x) => x.mes >= c.mes1 && x.mes <= c.mes2; for (const k of ['meses', 'meses_area', 'meses_cidade', 'no_ar']) d[k] = d[k].filter(m); }
  if (r.id === 35 && c.area) d.meses_area = d.meses_area.filter((x) => x.area === c.area);
  if (c.pais) d.vaga_pais = d.vaga_pais.filter((x) => x.pais === c.pais);
  if (c.perfil && d.aud) d.aud = { ...d.aud, retorno: (d.aud.retorno || []).filter((x) => x.perfil === c.perfil) };
  if (r.id === 'E2') d.casos = d.casos.filter((x) => x.quando >= c.de && x.quando <= c.ate && (!c.caso || x.tipo === c.caso));
  if (c.portal && d.textos.comparativo) d.textos = { ...d.textos, comparativo: { ...d.textos.comparativo, portais: d.textos.comparativo.portais.filter((x) => x.nome === c.portal) } };
  if (c.itens && d.textos.premissas) d.textos = { ...d.textos, premissas: { ...d.textos.premissas, itens: c.itens } };
  if (c.vazias) d.buscas = { ...d.buscas, termos: d.buscas.termos.filter((x) => Number(x.vazias)), cidades: d.buscas.cidades.filter((x) => Number(x.vazias)) };
  return d;
}

// ---------- telas: catálogo → condições → relatório ----------
const norm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const alvo = () => $('#est-corpo');
const cache = new Map(); let atual = null, usadas = new Map(), pedido = 0;
const busca = (de, ate) => { const k = `${de || ''}|${ate || ''}`; if (!cache.has(k)) cache.set(k, adminEstrategico(de, ate).then(prepara).catch((e) => { cache.delete(k); throw e; })); return cache.get(k); };
let opcoes = null;
// Listas para as condições: saem dos próprios dados, desde o início.
async function base() {
  const d = await busca();
  return opcoes = { d, ini: new Date(d.primeira_visita || d.desde).toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' }), meses: d.meses.map((x) => x.mes), deptos: unicos(d.vagas.map((v) => v.depto)), cidades: unicos(d.vagas.map((v) => v.cidade)), areas: unicos(d.vagas.map((v) => v.area)), empresas: unicos(d.vagas.filter((v) => !v.conf).map((v) => v.emp)), paises: unicos(d.vaga_pais.map((x) => x.pais)), portais: d.textos.comparativo?.portais.map((x) => x.nome) || [], premissas: d.textos.premissas };
}
const roda = (r, d) => { try { return r.f(d); } catch (e) { console.error(r.id, e); return falta('Não foi possível montar', ['Este relatório deu erro. Avise a equipe técnica.']); } };
const topo = (r, passo) => `<p class="muted nota">Se Busca PY · ${esc(GRUPOS.find(([k]) => k === r.g)[1])} · ${cod(r)}${r.interno ? ' · uso interno' : ''}</p><h2 tabindex="-1">${esc(r.titulo)}</h2><p>${esc(r.sobre)}</p>${passo}`;
const foca = () => { window.scrollTo(0, 0); $('h2', alvo())?.focus({ preventScroll: true }); };

function catalogo(q = '') {
  atual = null; const n = norm(q.trim());
  const linha = (r) => `<button type="button" class="est-linha" data-est="${r.id}"><span class="est-n">${cod(r)}</span><strong class="est-t">${esc(r.titulo)}</strong><span aria-hidden="true">›</span></button>`;
  if (n) { const l = R.filter((r) => norm(`${cod(r)} ${r.id} ${r.titulo} ${r.sobre}`).includes(n)); return l.length ? `<div class="card est-grupo">${l.map(linha).join('')}</div>` : '<p class="muted">Nenhum relatório com esse código ou nome.</p>'; }
  return `<div class="card est-grupo">${GRUPOS.map(([k, nome]) => { const l = R.filter((r) => r.g === k); return `<details data-grupo="${k}"><summary><strong>${esc(nome)}</strong><span class="muted">${l.length} relatórios</span></summary>${l.map(linha).join('')}</details>`; }).join('')}</div>`;
}
function mostraCatalogo(foco) {
  ++pedido; $('#est-lista').hidden = false; $('#est-dados').hidden = false; $('#est-acoes').hidden = true; alvo().innerHTML = catalogo($('#est-busca').value);
  if (foco) { const b = $(`[data-est="${foco}"]`, alvo()); if (b) { b.closest('details')?.setAttribute('open', ''); b.focus(); } }
}
async function mostraCondicoes(r) {
  const meu = ++pedido; atual = { r }; $('#est-busca').value = ''; $('#est-lista').hidden = true; $('#est-dados').hidden = true; fechaDados(); $('#est-acoes').hidden = true;
  alvo().innerHTML = '<p class="muted" role="status">Abrindo as condições…</p>';
  try {
    const b = await base(); if (meu !== pedido) return;
    const c = usadas.get(r.id) || padrao(r, b), l = campos(r), larg = ['periodo', 'meses', 'premissas', 'vazias'];
    alvo().innerHTML = `<form class="card form est-cond" data-cond novalidate><header>${topo(r, '')}</header><h3>Condições</h3>
      ${l.length ? l.filter(([k]) => larg.includes(k)).map(([k]) => CAMPOS[k](b, c)).join('') : p('Este relatório não pede condições: ele mostra a situação de agora.')}
      ${l.some(([k]) => !larg.includes(k)) ? `<div class="grid-2">${l.filter(([k]) => !larg.includes(k)).map(([k, obr]) => `<div>${CAMPOS[k](b, c, obr)}</div>`).join('')}</div>` : ''}
      <fieldset class="est-campo"><legend>Idioma do relatório</legend><div class="est-saida">${Object.entries(IDIOMAS).map(([k, t]) => `<label class="check"><input type="radio" name="idioma" value="${k}"${k === (c.idioma || 'pt') ? ' checked' : ''}> ${t}</label>`).join('')}</div></fieldset>
      <fieldset class="est-campo"><legend>Entregar como</legend><div class="est-saida">${[['tela', 'Na tela'], ['pdf', 'PDF ou impressão'], ['csv', 'Planilha'], ['md', 'Markdown (texto)']].map(([k, t], i) => `<label class="check"><input type="radio" name="saida" value="${k}"${i ? '' : ' checked'}> ${t}</label>`).join('')}</div></fieldset>
      <p class="est-erro" role="alert"></p><p class="row" style="gap:8px"><button class="btn btn-dark" data-gerar>Gerar relatório</button><button type="button" class="btn btn-line" data-est-acao="limpar">Limpar condições</button><button type="button" class="btn btn-line" data-est-acao="voltar">‹ Lista de relatórios</button></p></form>`;
    marcaPreset(); foca();
  } catch (e) { console.error(e); if (meu === pedido) alvo().innerHTML = '<div class="alert alert-err">Não foi possível carregar os dados. Recarregue a página.</div>'; }
}
function marcaPreset() { const f = $('[data-cond]', alvo()); if (!f?.elements.de || !opcoes) return; let achou = false; $$('[data-preset]', f).forEach((b) => { const [a, z] = PRESET[b.dataset.preset][1](hojePY(), opcoes.ini); const x = !achou && (a < opcoes.ini ? opcoes.ini : a) === f.elements.de.value && z === f.elements.ate.value; achou ||= x; b.setAttribute('aria-pressed', String(x)); }); }
// Sem período nas condições: os últimos 30 dias. Estes dois precisam de tudo desde o início.
const DESDE_INICIO = [35, 44];
function intervalos(r, c) {
  const y = hojePY(), ini = opcoes.ini, desde = (x) => (x < ini ? ini : x);
  if (c.de) return [[c.de, c.ate], [c.de, c.ate]];
  if (c.mes1) { const p2 = [`${c.mes1}-01`, fimMes(c.mes2)]; return [p2, [desde(p2[0]), p2[1]]]; }
  if (c.pos) return [[c.pos, c.pos], [desde(soma1(c.pos, -6)), c.pos]];   // a parte técnica compara com uma semana antes
  if (DESDE_INICIO.includes(r.id)) return [[], [ini, y]];
  return [[desde(soma1(y, -29)), y], [desde(soma1(y, -29)), y]];
}
const enriquece = (d) => { d.qualidade = d.ar.length ? Math.round(d.ar.reduce((s, v) => s + notaVaga(v), 0) / d.ar.length) : null; d.pontos = pontos(d); d.uso = consumo(d); return d; };
const traduz = { area: areaDe, comp: compDe };
async function gera(r, c) {
  const meu = ++pedido, [i1, i2] = intervalos(r, c), lang = c.idioma || 'pt', es = lang === 'es', rel = CATALOGO[r.id];
  const [dados, bruto] = await Promise.all([busca(...i1), adminMedidas(...i2)]); if (meu !== pedido) return false;
  const antes = bruto.anterior.movimento ? await busca(bruto.anterior.de, bruto.anterior.ate) : null; if (meu !== pedido) return false;
  const d = enriquece(recorta(dados, r, c)), doc = analisar({ id: r.id, rel, d, dAnt: antes && enriquece(recorta(antes, r, c)), d0: enriquece(recorta(dados, r, {})), bruto, idioma: lang, traduz });
  LINHAS = Number(c.linhas) || (tem(r, 'linhas') ? 50 : null);
  const x = roda(r, d); LINHAS = null;
  const R1 = ROTULOS[lang], agora = new Date().toLocaleString(es ? 'es-PY' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Asuncion' }), cond = es ? capaES(emPalavras(r, c)) : emPalavras(r, c);
  const titulo = es ? rel.es : r.titulo, sobre = es ? rel.sobreEs : r.sobre, grupo = es ? ES.grupos[r.g] : GRUPOS.find(([k]) => k === r.g)[1];
  atual = { r, c, doc, md: () => paraMarkdown(doc, { titulo, sobre, codigo: cod(r), condicoes: [...cond, [R1.gerado, agora]] }) };
  $('#est-lista').hidden = true; $('#est-acoes').hidden = false;
  const capa = [...cond, [R1.publico, doc.publico], [R1.gerado, agora]].map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('');
  const anexo = `${x.html || ''}${x.falta?.length ? `<section class="est-falta"><h3>O que falta medir</h3>${lista(x.falta)}</section>` : ''}`;
  alvo().innerHTML = `<article class="card est-folha" data-folha="${r.id}"${es ? ' lang="es"' : ''}><header><p class="muted nota">Se Busca PY · ${esc(grupo)} · ${cod(r)}${r.interno ? ` · uso interno` : ''}</p><h2 tabindex="-1">${esc(titulo)}</h2><p>${esc(sobre)}</p><dl class="est-capa">${capa}<div><dt>${es ? 'Datos' : 'Dados'}</dt><dd>${es ? selo(x.s).replace(S[x.s][0], ES.situacao[x.s]) : selo(x.s)}</dd></div></dl></header>
    ${paraHTML(doc)}<section class="est-anexo"><h3>${esc(R1.anexo)}</h3><div data-anexo>${anexo}</div></section></article>`;
  if (es) traduzAnexo($('[data-anexo]', alvo()), r.id);
  foca(); return true;
}
const S = { ok: ['Medido', 'tag-ok'], parcial: ['Em parte', 'tag-warn'], falta: ['Falta medir', ''] };
const selo = (s) => `<span class="tag ${S[s][1]}">${S[s][0]}</span>`;
iniciaDados(() => cache.clear());
export function loadEstrategicos() { cache.clear(); fechaDados(); $('#est-busca').value = ''; mostraCatalogo(); }

// Planilha com os números e tabelas do relatório gerado.
function planilha() {
  const l = [], f = $('.est-folha', alvo());
  l.push(['Código', cod(atual.r)], [atual.c.idioma === 'es' ? 'Informe' : 'Relatório', $('h2', f).textContent]); $$('.est-capa > div', f).forEach((x) => l.push([$('dt', x).textContent, $('dd', x).textContent])); l.push([]);
  $$('.stats,.tabela,.bar-row,.meta,h3,.rel-veredito,.rel-sinal,.rel-dica,.rel-met > div', f).forEach((x) => {
    if (x.closest('form,.nao-imprime,.est-falta')) return;
    if (x.matches('h3')) l.push([], [x.textContent]);
    else if (x.matches('.stats')) $$('.stat', x).forEach((s) => l.push([$('span', s).textContent, $('b', s).textContent]));
    else if (x.matches('.rel-veredito,.rel-sinal,.rel-dica')) l.push($$('p,.rel-selo', x).filter((y) => !y.closest('p') || y.matches('p')).map((y) => y.textContent.trim()));
    else if (x.matches('.rel-met > div')) l.push([$('dt', x).textContent, $('dd', x).textContent]);
    else if (x.matches('.bar-row')) l.push([x.firstElementChild.textContent, x.lastElementChild.textContent]);
    else if (x.matches('.meta')) l.push([$('strong', x).textContent, $(':scope > b', x).textContent]);
    else $$('tr', x).forEach((t) => l.push([...t.children].map((c) => c.textContent.trim())));
  });
  $$('.est-falta li', f).forEach((x, i) => l.push(...(i ? [] : [[]]), ['Falta medir', x.textContent]));
  return '\ufeff' + l.map((x) => x.map(celula).join(';')).join('\r\n');
}
function salva(texto, tipo, ext) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: `${tipo};charset=utf-8` })); a.download = `se-busca-py-${cod(atual.r).toLowerCase()}-${hojePY()}.${ext}`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const baixa = () => salva(planilha(), 'text/csv', 'csv'), baixaMD = () => salva(atual.md(), 'text/markdown', 'md');
const painel = $('[data-panel=est]'), achaR = (id) => R.find((r) => String(r.id) === id);
painel.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const acao = b.dataset.estAcao;
  if (b.dataset.est) mostraCondicoes(achaR(b.dataset.est));
  else if (b.dataset.preset) { const f = b.form, [a, z] = PRESET[b.dataset.preset][1](hojePY(), opcoes.ini); f.elements.de.value = a < opcoes.ini ? opcoes.ini : a; f.elements.ate.value = z < opcoes.ini ? opcoes.ini : z; marcaPreset(); }
  else if (acao === 'voltar') mostraCatalogo(String(atual.r.id));
  else if (acao === 'condicoes') mostraCondicoes(atual.r);
  else if (acao === 'limpar') { usadas.delete(atual.r.id); mostraCondicoes(atual.r); }
  else if (acao === 'imprimir') window.print();
  else if (acao === 'planilha') baixa();
  else if (acao === 'markdown') baixaMD();
  else if (b.dataset.casoApagar) {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toque de novo para apagar'; return; }
    b.disabled = true;
    try { await adminCasoApagar(Number(b.dataset.casoApagar)); cache.clear(); await gera(atual.r, atual.c); toast('Caso apagado.'); } catch { b.disabled = false; toast('Não foi possível apagar.'); }
  }
});
painel.addEventListener('input', (e) => { if (e.target.id === 'est-busca') alvo().innerHTML = catalogo(e.target.value); else if (['de', 'ate'].includes(e.target.name)) marcaPreset(); });
// Enter na busca abre o relatório do código digitado, ou o único achado.
painel.addEventListener('keydown', (e) => { if (e.target.id !== 'est-busca' || e.key !== 'Enter') return; const n = norm(e.target.value.trim()), r = R.find((x) => norm(cod(x)) === n || String(x.id).toLowerCase() === n), l = $$('.est-linha', alvo()); if (n && (r || l.length === 1)) mostraCondicoes(r || achaR(l[0].dataset.est)); });
painel.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  if (f.matches('[data-cond]')) {
    const r = atual.r, c = le(r, f, opcoes); if (!c) return; c.idioma = f.elements.idioma.value;
    const b = $('[data-gerar]', f), saida = f.elements.saida.value, guardar = f.elements.guardar?.checked; usadas.set(r.id, c); b.disabled = true; b.textContent = 'Gerando…';
    try {
      if (guardar) { await adminPremissas({ ...opcoes.premissas, itens: c.itens }); cache.clear(); }
      if (await gera(r, c)) { if (guardar) toast('Premissas guardadas.'); if (saida === 'pdf') window.print(); if (saida === 'csv') baixa(); if (saida === 'md') baixaMD(); }
    } catch (err) { console.error(err); b.disabled = false; b.textContent = 'Gerar relatório'; $('.est-erro', f).textContent = 'Não foi possível gerar o relatório. Tente de novo.'; }
    return;
  }
  if (!f.matches('[data-caso]')) return;
  const b = $('button', f), tipo = f.tipo.value, nps = tipo.startsWith('nps');
  if (nps && f.nota.value === '') { toast('Escreva a nota de 0 a 10.'); f.nota.focus(); return; }
  if (!nps && !f.relato.value.trim()) { toast('Conte em poucas palavras o que aconteceu.'); f.relato.focus(); return; }
  b.disabled = true;
  try { await adminCaso(tipo, nps ? Number(f.nota.value) : null, f.relato.value.trim(), f.publicar.checked); cache.clear(); await gera(atual.r, atual.c); toast('Caso anotado.'); } catch { toast('Não foi possível salvar.'); } finally { b.disabled = false; }
});
