// Os mesmos 6 blocos em Markdown, para colar em e-mail, proposta ou documento. O anexo de tabelas não entra.
import { ROTULOS, quem } from './textos.js';
const e = (t) => String(t ?? '').replace(/\s+/g, ' ').replace(/([\\`*_<>[\]|#])/g, '\\$1').trim();
export function paraMarkdown(doc, { titulo, codigo, sobre, condicoes = [] }) {
  const R = ROTULOS[doc.idioma], l = [`# ${e(titulo)}`, '', `Se Busca PY · ${codigo} · ${e(doc.publico)}`, '', e(sobre), ''], h = (i) => l.push(`## ${i + 1}. ${R.blocos[i]}`, '');
  if (condicoes.length) l.push(...condicoes.map(([a, b]) => `- **${e(a)}:** ${e(b)}`), '');
  h(0); l.push(`**${R.selo[doc.selo]}**`, '', doc.veredito.map(e).join(' '), '', `_${e(doc.motivo)}_`, '');
  h(1); l.push(`| ${R.col.join(' | ')} |`, '|---|---|---|---|', ...doc.indicadores.map((x) => `| ${e(x.rotulo)} | ${e(x.texto)} | ${e(x.contexto || '–')} | ${x.selo ? R.selo[x.selo] : '–'} |`), '');
  h(2); l.push(...doc.leitura.flatMap((x) => [e(x), '']));
  h(3); l.push(...(doc.sinais.length ? doc.sinais.map((x) => `- **${R.nivel[x.nivel]}: ${e(x.titulo)}.** ${R.evidencia}: ${e(x.evidencia)}`) : [R.semSinal(doc.regras)]), '');
  h(4); l.push(...(doc.dicas.length ? doc.dicas.map((x, i) => `${i + 1}. **${e(x.texto)}** ${R.impacto}: ${R.imp[x.impacto]}. ${R.esforco}: ${R.esf[x.esforco]}. ${R.quem}: ${quem(R, doc, x)}. ${R.evidencia}: ${e(x.evidencia)}`) : [R.semDica]), '');
  h(5); l.push(...doc.metodologia.map(([a, b]) => `- **${e(a)}:** ${e(b)}`), ...doc.observacoes.map((x) => `- ${e(x)}`), '');
  return l.join('\n');
}
