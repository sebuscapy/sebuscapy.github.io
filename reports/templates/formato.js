// Números, datas e listas em português do Brasil ou espanhol do Paraguai.
const LOC = { pt: 'pt-BR', es: 'es-PY' };
export const IDIOMAS = { pt: 'Português (PT-BR)', es: 'Espanhol (ES-PY)' };
const MES = { pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'], es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'] };
export const DIAS = { pt: ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'], es: ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] };
export function formato(lang) {
  const n = (x, c = 0) => Number(x).toLocaleString(LOC[lang], { maximumFractionDigits: c, useGrouping: 'always' });
  const F = {
    lang, n, p: (x) => `${n(x, Math.abs(x) < 10 || x > 99 ? 1 : 0)}%`, gs: (x) => `Gs. ${n(x)}`, data: (d) => d.split('-').reverse().join('/'), mes: (m) => { const [a, b] = m.split('-'); return `${MES[lang][b - 1]}/${a}`; },
    lista: (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${lang === 'es' ? (/^h?i(?!e)/i.test(l.at(-1)) ? 'e' : 'y') : 'e'} ${l.at(-1)}`),
    pl: (q, um, mais) => `${n(q)} ${q === 1 ? um : mais}`,
    v: (un, x) => (un === '%' ? F.p(x) : un === 'h' ? `${n(x, 1)} h` : un === 'ms' ? (x >= 1000 ? `${n(x / 1000, 1)} s` : `${n(x)} ms`) : un === 's' ? `${n(x)} s` : un === 'Gs' ? F.gs(x) : un === 'pontos' || un === 'nota' ? n(x) : un === '' ? n(x, 3) : un === 'd1' ? n(x, 1) : n(x)),
    variacao: (x) => `${x.valor > 0 ? '+' : x.valor < 0 ? '−' : ''}${x.tipo === '%' ? F.p(Math.abs(x.valor)) : x.tipo === 'pontos' || x.tipo === 'nota' ? `${n(Math.abs(x.valor), 1)} ${Math.abs(x.valor) === 1 ? (lang === 'es' ? 'punto' : 'ponto') : lang === 'es' ? 'puntos' : 'pontos'}` : F.v(x.tipo, Math.abs(x.valor))}`,
  };
  return F;
}
