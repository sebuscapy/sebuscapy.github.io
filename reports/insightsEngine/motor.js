// Motor: junta medidas, regras e lente e devolve o relatório em 6 blocos, já no idioma pedido. Nenhum número nasce aqui.
import { REGRAS } from './rules/index.js';
import { LENTES, TEMAS } from './lenses/index.js';
import { IND, medir, competencias } from '../metrics/indicadores.js';
import { medidasPortal, recortes, porVaga } from '../metrics/portal.js';
import { medidasTecnicas } from '../metrics/tecnica.js';
import { confiabilidade, AVISO, INTEGRACOES } from '../metrics/confiabilidade.js';
import { recorteBruto } from '../metrics/recorte.js';
import { limiares, selo } from '../metrics/qualitativos.js';
import { formato, DIAS } from '../templates/formato.js';

export const MAX = 3;
const NIVEL = { acao: 0, atencao: 1, info: 2 }, IMP = { alto: 0, medio: 1 }, ESF = { rapido: 0, estrutural: 1 };
const FONTE_ES = { 'eventos do site': 'eventos del sitio', vagas: 'vacancias', painel: 'panel', 'robô de vagas': 'robot de vacancias', 'medição com permissão': 'medición con permiso', 'buscas no site': 'búsquedas en el sitio', 'medição técnica diária': 'medición técnica diaria', 'textos da equipe': 'textos del equipo', 'verificação a cada 5 minutos': 'verificación cada 5 minutos', 'registros das automações': 'registros de las automatizaciones', 'partes medidas': 'partes medidas' };
const PEND = {
  integracao: ['Pendente de integração', 'Pendiente de integración'], sem_foto: ['Falta a foto deste período', 'Falta la foto de este período'], nao_iniciado: ['Falta medir: a contagem ainda não juntou dados', 'Falta medir: el conteo todavía no juntó datos'], sem_registros: ['Sem registros no período', 'Sin registros en el período'],
  nao_medido: ['Falta medir', 'Falta medir'], sem_texto: ['Falta o texto da equipe', 'Falta el texto del equipo'],
};
const INT_ES = { search_console: 'páginas indexadas y búsquedas en Google' };

// rel: id do catálogo e item; d, dAnt, d0: dados do relatório, do período anterior e sem filtro; bruto: admin_relatorio_medidas.
// traduz: { area(nome, idioma), comp(nome, idioma) }, porque os nomes das áreas têm dicionário próprio no site.
export function analisar({ id, rel, d, dAnt = null, d0 = d, bruto, idioma = 'pt', traduz = {} }) {
  const i = idioma === 'es' ? 1 : 0, F = formato(idioma), T = (x) => x[i], L = limiares(bruto.textos?.limiares?.dados || d.textos?.limiares);
  const area = (n) => traduz.area?.(n, idioma) ?? n, comp = (n) => traduz.comp?.(n, idioma) ?? n;
  const b = d.filtrado ? recorteBruto(bruto, d, dAnt) : bruto, tecnica = medidasTecnicas(bruto);
  const M = medir({ portal: medidasPortal(b), tecnica, d, dAnt: bruto.anterior.movimento ? dAnt : null, d0: d.filtrado ? d0 : null });
  const geral = d.filtrado ? medidasPortal(bruto) : null, metas = bruto.atual.situacao?.metas || d.metas || {};
  const limiar = (k) => L[IND[k]?.lim], seloDe = (k, v) => selo(L[k], v);
  const c = { M, L, F, d, bruto: b, limiar, seloDe, selo: (k) => (M[k]?.valor == null ? null : IND[k].meta ? null : seloDe(IND[k].lim, M[k].valor)), meta: (k) => Number(metas[IND[k]?.meta]) || null,
    areas: recortes(b, 'areas').map((x) => ({ ...x, nome: area(x.nome) })), cidades: recortes(b, 'cidades').filter((x) => !/^(Não informada|Remoto|Ciudad no informada)$/.test(x.nome)), vagas: porVaga(b), noAr: new Set(d.ar.map((v) => v.slug)), competencias: competencias(d), area, comp, dias: DIAS, nomeInd: (k) => T(IND[k].r) };

  // ---------- confiabilidade ----------
  const usadas = Object.fromEntries(rel.ind.map((k) => [k, M[k]]));
  const registros = d.filtrado ? d.vagas.length : ['tecnico_gestao'].includes(rel.lente) && !['45', '46', '47'].includes(String(id)) ? undefined : Math.max(0, ...rel.ind.map((k) => M[k].amostra || 0));
  const conf = confiabilidade({ medidas: usadas, bruto: b, limiares: L, registros: registros ?? L.amostra_min.valor, integracoes: rel.integracoes || [] });
  const prelim = conf.preliminar, nDias = conf.periodo.dias;

  // ---------- indicadores com contexto ----------
  const indicadores = rel.ind.map((k) => {
    const x = IND[k], m = M[k], base = { id: k, rotulo: T(x.r) + (m.det ? ` (${m.det.area ? area(m.det.area) : m.det.comp ? comp(m.det.comp) : m.det[idioma]})` : '') };
    if (m.valor == null) return { ...base, valor: null, texto: T(PEND[x.externo ? 'integracao' : m.pendencia] || PEND.sem_registros), contexto: x.externo ? T(['fica vazio até a conta ser ligada', 'queda vacío hasta conectar la cuenta']) : '', selo: null };
    const l = [], meta = c.meta(k), pc = meta ? m.valor / meta * 100 : null, s0 = meta ? seloDe('meta', pc) : c.selo(k), pouca = ['%', 'd1'].includes(m.unidade) && x.de !== 'tecnica' && m.amostra != null && m.amostra < L.amostra_min.valor, li = meta ? null : limiar(k);
    if (meta) l.push(T([`${F.p(pc)} da meta de ${F.n(meta)}`, `${F.p(pc)} de la meta de ${F.n(meta)}`]));
    if (m.variacao) l.push(`${F.variacao(m.variacao)} ${T(['sobre o período anterior', 'sobre el período anterior'])} (${F.v(m.unidade, m.anterior)})`);
    else if (m.anterior != null) l.push(T([`período anterior: ${F.v(m.unidade, m.anterior)}`, `período anterior: ${F.v(m.unidade, m.anterior)}`]));
    if (li && !li.atencao && li.sentido !== 'maior') l.push(T(['o esperado é zero', 'lo esperado es cero']));
    else if (li) l.push(li.sentido === 'maior' ? T([`referência: ${F.v(m.unidade, li.atencao)} ou mais`, `referencia: ${F.v(m.unidade, li.atencao)} o más`]) : T([`referência: até ${F.v(m.unidade, li.atencao)}`, `referencia: hasta ${F.v(m.unidade, li.atencao)}`]));
    const g = geral?.[k]?.valor != null && ['%', 'h'].includes(m.unidade) ? geral[k].valor : m.media ?? null; if (g != null) l.push(T([`média do portal: ${F.v(m.unidade, g)}`, `promedio del portal: ${F.v(m.unidade, g)}`]));
    if (x.partes && k === 'nota_geral') l.push(T([`média de ${F.n(m.amostra)} partes medidas`, `promedio de ${F.n(m.amostra)} partes medidas`]));
    else if (m.amostra != null && ['%', 'd1', 'nota'].includes(m.unidade) && !x.partes) l.push(pouca ? T([`só ${F.pl(m.amostra, 'registro', 'registros')}: não dá para concluir`, `solo ${F.pl(m.amostra, 'registro', 'registros')}: no alcanza para concluir`]) : `base: ${F.n(m.amostra)}`);
    if (x.gratis) l.push(T(['todos os serviços estão em plano grátis', 'todos los servicios están en plan gratuito']));
    if (x.simula) l.push(T(['simulação com as premissas informadas; receita real até hoje: zero', 'simulación con las premisas informadas; ingreso real hasta hoy: cero']));
    if (x.zero) l.push(T([`o esperado é zero`, `lo esperado es cero`]));
    if (x.zeroReal) l.push(T(['nenhum foi criado ainda', 'todavía no se creó ninguno']));
    if (k === 'celular' || k === 'boletim') { const v = (geral || M).visitas?.valor; if (v) l.push(T([`para ${F.n(v)} visitas no período`, `para ${F.n(v)} visitas en el período`])); }
    if (!l.length && ['n', 'ms'].includes(m.unidade) && x.agora) l.push(T(['situação de hoje', 'situación de hoy']));
    if (!l.length || (!m.variacao && !x.agora && m.anterior == null && IND[k].de !== 'tecnica' && !l.some((y) => /meta/.test(y)))) {
      if (m.unidade === 'n' && !x.agora && ['visitas', 'leituras', 'cliques', 'vagas', 'buscas'].includes(k) && m.valor) l.push(T([`${F.n(m.valor / nDias, 1)} por dia`, `${F.n(m.valor / nDias, 1)} por día`]));
      l.push(T(['sem período anterior para comparar', 'sin período anterior para comparar']));
    }
    return { ...base, valor: m.valor, texto: F.v(m.unidade, m.valor), contexto: l.join('; '), selo: pouca ? null : s0 === 'acao' && !meta && x.de !== 'tecnica' && !x.partes && prelim ? 'atencao' : s0 };
  });

  // ---------- sinais e dicas ----------
  const usaveis = REGRAS.filter((r) => r.temas.some((t) => rel.temas.includes(t)));
  const achados = [];
  for (const r of usaveis) {
    let p; try { p = r.f(c); } catch (e) { console.error('regra', r.id, e); continue; }
    if (!p || (!r.fato && (p.amostra ?? 0) < L.amostra_min.valor)) continue;   // amostra pequena não gera conclusão
    const nivel = p.nivel === 'acao' && !r.fato && conf.preliminar ? 'atencao' : p.nivel, ordem = Math.min(...r.temas.map((t) => rel.temas.indexOf(t)).filter((x) => x >= 0));
    const q = r.dica[rel.lente] || r.dica.portal, ev = r.ev[i](p, F);
    achados.push({ id: r.id, nivel, ordem, nome: !!p.nome && r.t[i](p, F).startsWith(String(p.nome)), titulo: r.t[i](p, F), evidencia: ev, amostra: p.amostra ?? null, dica: q ? { id: r.id, texto: q.t[i](p, F), quem: q.quem || 'portal', impacto: q.imp, esforco: q.esf, evidencia: ev } : null });
  }
  // O assunto principal do relatório vem na frente; metas gerais ocupam só um lugar quando o assunto é outro.
  const peso = (x) => NIVEL[x.nivel] - (x.ordem === 0 ? 1.5 : 0), demais = ['meta', 'tracao'].includes(rel.temas[0]) ? MAX : 1;
  achados.sort((a, z) => peso(a) - peso(z) || a.ordem - z.ordem || NIVEL[a.nivel] - NIVEL[z.nivel]);
  let metasVistas = 0; const mostra = achados.filter((x) => !x.id.startsWith('meta_') || ++metasVistas <= demais);
  const sinais = mostra.slice(0, MAX);
  const dicas = mostra.filter((x) => x.dica).slice(0, MAX).map((x) => x.dica).sort((a, z) => IMP[a.impacto] - IMP[z.impacto] || ESF[a.esforco] - ESF[z.esforco]);

  // ---------- veredito ----------
  // Um assunto secundário pede atenção, mas não faz o relatório inteiro virar «ação imediata».
  const pesa = (x) => (x.nivel === 'acao' && x.ordem > 0 ? 'atencao' : x.nivel);
  const medidos = indicadores.filter((x) => x.valor != null), todos = [...medidos.map((x) => x.selo).filter(Boolean), ...sinais.filter((x) => x.nivel !== 'info').map(pesa)];
  const marca = !medidos.length ? 'atencao' : todos.includes('acao') ? 'acao' : todos.includes('atencao') ? 'atencao' : 'saudavel';
  const fr = (x) => `${x.rotulo}: ${x.texto}${x.contexto ? ` (${x.contexto.split('; ')[0]})` : ''}`, faltam = indicadores.length - medidos.length;
  const frases = [medidos.length ? `${medidos.slice(0, 2).map(fr).join('. ')}.` : T(['Nenhum indicador deste relatório tem dados no período.', 'Ningún indicador de este informe tiene datos en el período.'])];
  frases.push(sinais.length ? `${{ acao: T(['Ação imediata', 'Acción inmediata']), atencao: T(['Ponto de atenção', 'Punto de atención']), info: T(['Destaque', 'Destaque']) }[sinais[0].nivel]}: ${sinais[0].nome ? sinais[0].titulo : minuscula(sinais[0].titulo)}.` : T([`Nenhuma das ${usaveis.length} regras verificadas passou do limiar.`, `Ninguna de las ${usaveis.length} reglas verificadas pasó el umbral.`]));
  if (conf.preliminar) frases.push(`${AVISO[idioma]}.`);
  const motivo = marca === 'saudavel' ? T(['Nenhum indicador nem sinal passou dos limiares.', 'Ningún indicador ni señal pasó los umbrales.']) : !medidos.length ? T(['Faltam dados para avaliar.', 'Faltan datos para evaluar.']) : motivoDo();
  function motivoDo() { const x = sinais.find((y) => pesa(y) === marca) || indicadores.find((y) => y.selo === marca) || indicadores.find((y) => y.selo && y.selo !== 'saudavel'); return x ? `${T(['Definido por', 'Definido por'])}: ${x.titulo || x.rotulo}.` : ''; }

  // ---------- leitura estratégica ----------
  const lente = LENTES[rel.lente], ct = geral ? { ...c, M: { ...M, visitas: geral.visitas } } : c, doPublico = lente.leitura(ct, F);
  const leitura = [T(TEMAS[rel.temas[0]]), ...(doPublico ? [T(doPublico)] : [])];

  // ---------- metodologia ----------
  const P = conf.periodo, met = [];
  met.push([T(['Período', 'Período']), `${F.data(P.de)} ${T(['a', 'al'])} ${F.data(P.ate)} (${F.pl(P.dias, 'dia', T(['dias', 'días']))})${P.em_curso ? T([', com o dia de hoje em curso', ', con el día de hoy en curso']) : ''}`]);
  met.push([T(['Comparação', 'Comparación']), bruto.anterior.movimento ? `${F.data(b.anterior.de)} ${T(['a', 'al'])} ${F.data(b.anterior.ate)}` : T(['sem período anterior completo', 'sin período anterior completo'])]);
  met.push([T(['Fontes', 'Fuentes']), F.lista(conf.fontes.map((x) => (i ? FONTE_ES[x] || x : x))) || T(['nenhuma com dados', 'ninguna con datos'])]);
  met.push([T(['Amostra', 'Muestra']), T([`${F.pl(Math.max(0, ...rel.ind.map((k) => M[k].amostra || 0)), 'registro', 'registros')} no maior indicador; ${F.pl(conf.historico, 'dia', 'dias')} de histórico`, `${F.pl(Math.max(0, ...rel.ind.map((k) => M[k].amostra || 0)), 'registro', 'registros')} en el indicador más grande; ${F.pl(conf.historico, 'día', 'días')} de historial`])]);
  met.push([T(['Cobertura', 'Cobertura']), T([`${medidos.length} de ${indicadores.length} indicadores com dados`, `${medidos.length} de ${indicadores.length} indicadores con datos`])]);
  met.push([T(['Regras verificadas', 'Reglas verificadas']), T([`${usaveis.length} regras deste assunto; ${achados.length} com evidência e ${Math.min(achados.length, MAX)} mostradas`, `${usaveis.length} reglas de este tema; ${achados.length} con evidencia y ${Math.min(achados.length, MAX)} mostradas`])]);
  const pend = [...new Set((rel.integracoes || []))].map((k) => `${INTEGRACOES[k].nome}: ${T(['Pendente de integração', 'Pendiente de integración'])} (${i ? INT_ES[k] : INTEGRACOES[k].motivo})`);
  for (const x of indicadores.filter((y) => y.valor == null && !IND[y.id].externo)) pend.push(`${x.rotulo}: ${x.texto[0].toLowerCase()}${x.texto.slice(1)}`);
  if (pend.length) met.push([T(['Pendências', 'Pendientes']), pend.join('; ')]);
  const obs = [];
  if (conf.preliminar) { const m = conf.motivos.map((x) => ({ amostra: T([`amostra de ${F.n(x.valor)}, abaixo de ${F.n(x.minimo)}`, `muestra de ${F.n(x.valor)}, por debajo de ${F.n(x.minimo)}`]), historico: T([`${F.n(x.valor)} dias de histórico, abaixo de ${F.n(x.minimo)}`, `${F.n(x.valor)} días de historial, por debajo de ${F.n(x.minimo)}`]), sem_anterior: T(['não há período anterior para comparar', 'no hay período anterior para comparar']) })[x.id]); obs.push(`${AVISO[idioma]}. ${T(['Motivo', 'Motivo'])}: ${m.join('; ')}.`); }
  if (rel.ind.some((k) => IND[k].cook)) obs.push(T(['* Só quem aceitou a medição no aviso de cookies: é parte do público, não o total.', '* Solo quienes aceptaron la medición en el aviso de cookies: es parte del público, no el total.']));
  if (rel.ind.some((k) => ['eventos do site'].includes(M[k].fonte))) obs.push(T(['Acessos com horário dos Estados Unidos ficam fora da conta, porque têm padrão de robôs.', 'Los accesos con horario de Estados Unidos quedan fuera de la cuenta, porque tienen patrón de robots.']));
  if (rel.texto) obs.push(T(['Parte do conteúdo foi escrita pela equipe em «Dados e limiares»; o sistema só confere o formato.', 'Parte del contenido fue escrita por el equipo; el sistema solo verifica el formato.']));
  obs.push(T(['Os limiares são definidos pela equipe no painel e podem mudar.', 'Los umbrales los define el equipo en el panel y pueden cambiar.']));
  return { id, idioma, classe: rel.classe, lente: rel.lente, publico: T(lente.nome), foco: T(lente.foco), selo: marca, motivo, veredito: frases, indicadores, leitura, sinais, dicas, metodologia: met, observacoes: obs, preliminar: conf.preliminar, conf, regras: usaveis.length };
}
// Primeira letra minúscula, menos em siglas e nomes próprios.
const minuscula = (t) => (/^(Gs|SEO|Google|[A-Z]{2})/.test(t) ? t : t[0].toLowerCase() + t.slice(1));
