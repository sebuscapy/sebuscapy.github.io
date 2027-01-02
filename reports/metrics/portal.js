// Indicadores do portal a partir de admin_relatorio_medidas: valor, período anterior, variação, amostra e fonte.
// Sem dado, o valor é null e «pendencia» diz por quê. Nenhum número é completado aqui.
export const num = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const parte = (a, b) => (num(a) == null || !num(b) ? null : num(a) / num(b) * 100);

// Motivos por que o robô não publicou uma vaga, entre os contadores de cada execução.
export const MOTIVOS_BLOQUEIO = ['empresa_ignorada', 'reprobado', 'vieja', 'otro_pais', 'fuera_de_paraguay', 'no_es_vacancia', 'ciudad_desconocida', 'ciudad_ignorada', 'sin_datos', 'alerta'];
const bloqueios = (m) => MOTIVOS_BLOQUEIO.reduce((s, k) => s + (num(m.robo_filtro?.[k]) || 0), 0);

// Só o filtro «alerta» olha sinais de golpe no texto; os outros motivos são de qualidade ou de regra.
const E = 'eventos do site', V = 'vagas', P = 'painel', R = 'robô de vagas', C = 'medição com permissão', B = 'buscas no site';
// de: 'm' = movimento do período (recalculável), 's' = situação (só agora ou numa foto). desde: campo com o início da medição.
const DEF = {
  visitas: { un: 'n', de: 'm', fonte: E, f: (m) => m.visitas }, leituras: { un: 'n', de: 'm', fonte: E, f: (m) => m.leituras },
  cliques: { un: 'n', de: 'm', fonte: E, f: (m) => m.cliques }, compartilhamentos: { un: 'n', de: 'm', fonte: E, f: (m) => m.compartilhamentos },
  conversao: { un: '%', de: 'm', fonte: E, f: (m) => parte(m.cliques_vaga, m.leituras), n: (m) => m.leituras },
  vagas: { un: 'n', de: 'm', fonte: V, f: (m) => m.vagas }, vagas_comparaveis: { un: 'n', de: 'm', fonte: V, f: (m) => m.vagas_comparaveis },
  sla_horas: { un: 'h', de: 'm', fonte: V, f: (m) => m.sla_horas, n: (m) => m.vagas_empresas },
  buscas: { un: 'n', de: 'm', fonte: B, f: (m) => m.buscas }, buscas_vazias: { un: '%', de: 'm', fonte: B, f: (m) => parte(m.buscas_vazias, m.buscas), n: (m) => m.buscas },
  buscas_pt: { un: '%', de: 'm', fonte: B, f: (m) => parte(m.buscas_pt, num(m.buscas_es) + num(m.buscas_pt)), n: (m) => num(m.buscas_es) + num(m.buscas_pt) },
  visitantes: { un: 'n', de: 'm', fonte: C, desde: 'visitantes_desde', f: (m) => m.visitantes }, visitantes_pt: { un: '%', de: 'm', fonte: C, desde: 'visitantes_desde', f: (m) => parte(m.visitantes_pt, m.visitantes), n: (m) => m.visitantes },
  denuncias: { un: 'n', de: 'm', fonte: P, f: (m) => m.denuncias }, empresas_novas: { un: 'n', de: 'm', fonte: P, f: (m) => m.empresas_novas },
  bloqueios: { un: 'n', de: 'm', fonte: R, desde: 'robo_desde', f: bloqueios, n: (m) => m.robo_execucoes },
  alertas_golpe: { un: 'n', de: 'm', fonte: R, desde: 'robo_desde', f: (m) => num(m.robo_filtro?.alerta) || 0, n: (m) => m.robo_execucoes },
  robo_sem_erro: { un: '%', de: 'm', fonte: R, desde: 'robo_desde', f: (m) => parte(m.robo_execucoes - m.robo_com_erro, m.robo_execucoes), n: (m) => m.robo_execucoes },
  vagas_no_ar: { un: 'n', de: 's', fonte: V, f: (s) => s.vagas_no_ar }, mais_7_dias: { un: '%', de: 's', fonte: V, f: (s) => parte(s.mais_7_dias, s.vagas_no_ar), n: (s) => s.vagas_no_ar },
  com_salario: { un: '%', de: 's', fonte: V, f: (s) => parte(s.com_salario, s.vagas_no_ar), n: (s) => s.vagas_no_ar }, citam_portugues: { un: '%', de: 's', fonte: V, f: (s) => parte(s.citam_portugues, s.vagas_no_ar), n: (s) => s.vagas_no_ar },
  links_abertos: { un: '%', de: 's', fonte: V, f: (s) => parte(s.links_abertos, s.links_conferidos), n: (s) => s.links_conferidos },
  empresas: { un: 'n', de: 's', fonte: P, f: (s) => s.empresas }, empresas_aprovadas: { un: '%', de: 's', fonte: P, f: (s) => parte(s.empresas_aprovadas, s.empresas), n: (s) => s.empresas },
  boletim: { un: 'n', de: 's', fonte: P, f: (s) => s.boletim }, celular: { un: 'n', de: 's', fonte: P, f: (s) => s.celular },
};
export const INDICADORES = Object.keys(DEF);

// Contagens variam em %; porcentagens, horas e notas variam pela diferença. Partir de zero não tem variação em %.
export function variacao(un, valor, anterior) {
  if (valor == null || anterior == null) return null;
  if (un === 'n') return anterior === 0 ? null : { tipo: '%', valor: (valor - anterior) / anterior * 100 };
  return { tipo: un === '%' ? 'pontos' : un, valor: valor - anterior };
}
export function medidasPortal(bruto) {
  const out = {}, { atual: a, anterior: b } = bruto;
  for (const [id, d] of Object.entries(DEF)) {
    const pega = (x) => (d.de === 'm' ? x.movimento : x.situacao), x = pega(a), y = pega(b), desde = d.desde && a.movimento?.[d.desde];
    const valor = x && (!d.desde || (desde && desde <= a.ate)) ? num(d.f(x)) : null;
    // Se a medição começou depois do início do período anterior, comparar enganaria.
    const anterior = y && (!d.desde || (desde && desde <= b.de)) ? num(d.f(y)) : null, am = (z) => num((d.n || d.f)(z));
    out[id] = { id, unidade: d.un, fonte: d.fonte, valor, anterior, variacao: variacao(d.un, valor, anterior), amostra: valor == null ? (x ? am(x) : null) : am(x), amostra_anterior: anterior == null ? null : am(y),
      pendencia: valor != null ? null : !x ? 'sem_foto' : d.desde && !desde ? 'nao_iniciado' : 'sem_registros' };
  }
  return out;
}
// Cada vaga com leituras ou cliques no período, com o período anterior ao lado.
export function porVaga(bruto) {
  const b = bruto.anterior.movimento && new Map(bruto.anterior.movimento.por_vaga.map((x) => [x.slug, x]));
  return (bruto.atual.movimento?.por_vaga || []).map((x) => ({ ...x, anterior: b ? b.get(x.slug) || { v: 0, c: 0 } : null }));
}
// Áreas ou cidades, com o período anterior ao lado. O crescimento usa só fontes que já publicavam antes.
export function recortes(bruto, qual) {
  const a = bruto.atual.movimento?.[qual] || [], b = bruto.anterior.movimento && new Map(bruto.anterior.movimento[qual].map((x) => [x.nome, x])), ar = bruto.atual.situacao?.[qual];
  return a.map((x) => { const y = b ? b.get(x.nome) || { vagas: 0, comparaveis: 0, leituras: 0, cliques: 0 } : null;
    return { ...x, no_ar: ar ? num(ar[x.nome]) || 0 : null, anterior: y, crescimento: y ? variacao('n', x.comparaveis, y.comparaveis)?.valor ?? null : null, conversao: parte(x.cliques, x.leituras) }; });
}
