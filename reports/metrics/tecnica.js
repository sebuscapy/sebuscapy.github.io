// Indicadores técnicos da medição diária (tabela medicoes). Cada medição antiga fica guardada, então comparar não depende de foto.
import { num, variacao } from './portal.js';
const media = (l) => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : null), F = 'medição técnica diária';
const pior = (d, k) => { const l = (d.lighthouse || []).filter((x) => x.disp === 'celular' && num(x[k]) != null).sort((a, b) => b[k] - a[k]); return l[0] ? { valor: num(l[0][k]), onde: [l[0].pag] } : null; };
const DEF = {
  performance: { un: 'pontos', f: (d) => d.resumo?.perf }, acessibilidade: { un: 'pontos', f: (d) => d.resumo?.a11y }, seo: { un: 'pontos', f: (d) => d.resumo?.seo },
  lcp: { un: 'ms', f: (d) => pior(d, 'lcp') }, cls: { un: '', f: (d) => pior(d, 'cls') },
  links_quebrados: { un: 'links', f: (d) => (d.rastreio ? { valor: num(d.rastreio.erros_n), onde: (d.rastreio.erros || []).map((x) => x.url) } : null), n: (d) => d.rastreio?.links },
  jobposting: { un: '%', f: (d) => (d.jobposting?.com ? d.jobposting.validas / d.jobposting.com * 100 : null), n: (d) => d.jobposting?.com },
  erros_w3c: { un: 'erros', f: (d) => (d.w3c ? { valor: d.w3c.reduce((s, x) => s + (num(x.erros) || 0), 0), onde: d.w3c.filter((x) => x.erros).map((x) => x.pag) } : null), n: (d) => d.w3c?.length },
  seguranca: { un: '%', f: (d) => { const l = Object.entries(d.seguranca?.itens || {}); return l.length ? { valor: media(l.map(([, x]) => (x ? 100 : 0))), onde: l.filter(([, x]) => !x).map(([k]) => k) } : null; }, n: (d) => Object.keys(d.seguranca?.itens || {}).length },
};
const le = (d, x) => { const r = x ? d.f(x) : null; return r && typeof r === 'object' ? r : { valor: num(r), onde: [] }; };
export function medidasTecnicas(bruto) {
  const a = bruto.atual.tecnica, b = bruto.anterior.tecnica, out = {};
  for (const [id, d] of Object.entries(DEF)) {
    const x = le(d, a?.dados), y = le(d, b?.dados);
    // amostra: itens conferidos naquele dia (links, páginas…). Nas notas é a quantidade de testes do Lighthouse.
    out[id] = { id, unidade: d.un, fonte: F, dia: a?.dia || null, dia_anterior: b?.dia || null, valor: x.valor, anterior: y.valor, variacao: variacao(d.un, x.valor, y.valor), onde: x.onde,
      amostra: a ? num(d.n ? d.n(a.dados) : a.dados.lighthouse?.length) : null, amostra_anterior: b ? num(d.n ? d.n(b.dados) : b.dados.lighthouse?.length) : null, pendencia: x.valor != null ? null : a ? 'nao_medido' : 'nao_iniciado' };
  }
  return out;
}
