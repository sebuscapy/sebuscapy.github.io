// Os 6 blocos em HTML, prontos para a tela e para imprimir ou salvar em PDF. Recebe o resultado do motor.
import { ROTULOS, quem } from './textos.js';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICONE = { saudavel: '✓', atencao: '!', acao: '!!', info: 'i' };
export const seloHTML = (R, s) => `<span class="rel-selo rel-${s}"><span aria-hidden="true">${ICONE[s]}</span> ${esc(R.selo[s])}</span>`;
export function paraHTML(doc) {
  const R = ROTULOS[doc.idioma], bloco = (i, html) => `<section class="rel-bloco" data-bloco="${i + 1}"><h3>${i + 1}. ${esc(R.blocos[i])}</h3>${html}</section>`, p = (t) => `<p>${esc(t)}</p>`;
  return [
    bloco(0, `<div class="rel-veredito rel-borda-${doc.selo}">${seloHTML(R, doc.selo)}${doc.veredito.map(p).join('')}<p class="muted nota">${esc(doc.motivo)}</p></div>`),
    bloco(1, `<div class="tabela"><table class="rel-ind"><thead><tr>${R.col.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${doc.indicadores.map((x) => `<tr><td data-c="${esc(R.col[0])}">${esc(x.rotulo)}</td><td data-c="${esc(R.col[1])}"><strong>${esc(x.texto)}</strong></td><td data-c="${esc(R.col[2])}">${esc(x.contexto || '–')}</td><td data-c="${esc(R.col[3])}">${x.selo ? seloHTML(R, x.selo) : '–'}</td></tr>`).join('')}</tbody></table></div>`),
    bloco(2, doc.leitura.map(p).join('')),
    bloco(3, doc.sinais.length ? `<ul class="rel-lista">${doc.sinais.map((x) => `<li class="rel-sinal rel-borda-${x.nivel}"><p><span class="rel-selo rel-${x.nivel}"><span aria-hidden="true">${ICONE[x.nivel]}</span> ${esc(R.nivel[x.nivel])}</span> <strong>${esc(x.titulo)}</strong></p><p class="rel-ev"><b>${esc(R.evidencia)}:</b> ${esc(x.evidencia)}</p></li>`).join('')}</ul>` : p(R.semSinal(doc.regras))),
    bloco(4, doc.dicas.length ? `<ol class="rel-lista">${doc.dicas.map((x) => `<li class="rel-dica"><p><strong>${esc(x.texto)}</strong></p><p class="rel-tags"><span class="tag">${esc(R.impacto)}: ${esc(R.imp[x.impacto])}</span> <span class="tag">${esc(R.esforco)}: ${esc(R.esf[x.esforco])}</span> <span class="tag">${esc(R.quem)}: ${esc(quem(R, doc, x))}</span></p><p class="rel-ev"><b>${esc(R.evidencia)}:</b> ${esc(x.evidencia)}</p></li>`).join('')}</ol>` : p(R.semDica)),
    bloco(5, `<dl class="rel-met">${doc.metodologia.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl><ul class="rel-obs">${doc.observacoes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`),
  ].join('');
}
