// Quando o relatório tem filtro (empresa, cidade, área…), os totais do site não valem: as medidas saem só das vagas filtradas.
// d é o resultado de admin_estrategico já preparado pela tela; a saída tem o mesmo formato de admin_relatorio_medidas.
import { num } from './portal.js';
const soma = (l, k) => l.reduce((s, x) => s + (num(x[k]) || 0), 0);
function junta(d, k) {
  const m = new Map(), g = (n) => m.get(n) || m.set(n, { nome: n, vagas: 0, comparaveis: null, leituras: 0, cliques: 0 }).get(n);
  for (const v of d.vagas) { const x = g(v[k]); x.vagas += +v.nova; x.leituras += v.v; x.cliques += v.c; }
  return [...m.values()].filter((x) => x.vagas || x.leituras || x.cliques).sort((a, b) => b.vagas - a.vagas);
}
export const movimentoDe = (d) => ({
  leituras: soma(d.vagas, 'v'), cliques: soma(d.vagas, 'c'), cliques_vaga: soma(d.vagas, 'c'), compartilhamentos: soma(d.vagas, 's'), vagas: d.novas.length, vagas_empresas: d.novas.filter((v) => v.src === 'company').length,
  areas: junta(d, 'area'), cidades: junta(d, 'cidade'), por_vaga: d.vagas.filter((v) => v.v || v.c).map((v) => ({ slug: v.slug, t: v.t, area: v.area, cidade: v.cidade, pub: v.pub, v: v.v, c: v.c })).sort((a, b) => b.v - a.v || b.c - a.c),
});
const conta = (l, k) => l.reduce((m, v) => ({ ...m, [v[k]]: (m[v[k]] || 0) + 1 }), {});
export const situacaoDe = (d) => ({
  vagas_no_ar: d.ar.length, com_salario: d.ar.filter((v) => v.cur).length, citam_portugues: d.ar.filter((v) => v.pt).length, mais_7_dias: d.ar.filter((v) => Date.now() - new Date(v.pub) > 7 * 86400000).length,
  links_conferidos: d.ar.filter((v) => v.link).length, links_abertos: d.ar.filter((v) => v.link === 'aberta').length, areas: conta(d.ar, 'area'), cidades: conta(d.ar, 'cidade'),
});
export const recorteBruto = (bruto, d, dAnt) => ({ ...bruto,
  atual: { ...bruto.atual, movimento: movimentoDe(d), situacao: bruto.atual.situacao ? situacaoDe(d) : null },
  anterior: { ...bruto.anterior, movimento: bruto.anterior.movimento && dAnt ? movimentoDe(dAnt) : null, situacao: null } });
