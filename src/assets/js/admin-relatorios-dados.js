// «Dados e limiares» dos relatórios: o histórico guardado, os limiares dos selos e os textos escritos pela equipe.
// Tudo fica na base. O repositório é público e só tem os modelos em branco (reports/).
import { adminMedidas, adminRelatorioTexto } from './api.js';
import { num, tabela, dataBR } from './admin-resultados.js';
import { $, $$, esc, toast } from './lib.js';
import { TEXTOS, conferir, emBranco, limiares, conferirLimiares } from '../../../reports/metrics/qualitativos.js';

const caixa = () => $('#est-dados'), corpo = () => $('#est-dados-corpo'), hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
const ROT = { valor: 'Valor', atencao: 'Atenção a partir de', acao: 'Ação imediata a partir de' };
let guardados = {}, textos = {}, mudou = () => {};
const erroMsg = (t) => `<div class="alert alert-err">${esc(t)}</div>`;

function desenha(d) {
  textos = d.textos || {}; guardados = textos.limiares?.dados || {};
  const l = limiares(guardados);
  corpo().innerHTML = `<h3>Histórico</h3><p class="muted nota">Uma foto por semana, na segunda-feira, e uma por mês, no dia 1. Ela guarda o que muda sem deixar rastro, como as vagas no ar.</p>
    ${tabela([['Período', (x) => `${dataBR(x.de)} a ${dataBR(x.ate)}`], ['Tipo', (x) => (x.tipo === 'mensal' ? 'Mês' : 'Semana')], ['Vagas no ar', (x) => num(x.vagas_no_ar), 1], ['Visitas', (x) => num(x.visitas), 1], ['Leituras', (x) => num(x.leituras), 1], ['Cliques', (x) => num(x.cliques), 1]], d.fotos, { limite: 12, vazio: 'Nenhuma foto ainda. A primeira é tirada na próxima segunda-feira.' })}
    <h3>Textos da equipe</h3><p class="muted nota">Baixe o arquivo, edite e envie de volta. Campo vazio aparece no relatório como não preenchido; nada é completado sozinho.</p>
    <div class="est-textos">${Object.entries(TEXTOS).map(([k, x]) => { const c = textos[k] ? conferir(k, textos[k].dados) : null; return `<div class="row" data-texto="${k}" style="gap:8px;margin:10px 0;justify-content:space-between"><span><strong>${esc(x.nome)}</strong><br><small class="muted">${x.rel} · ${c ? `${Math.round(c.preenchido * 100)}% preenchido · ${dataBR(textos[k].em)}` : 'em branco'}</small></span>
      <span class="row" style="gap:8px"><button type="button" class="btn btn-line btn-sm" data-baixar aria-label="Baixar: ${esc(x.nome)}">Baixar</button><label class="btn btn-line btn-sm" data-so="gestor">Enviar<input type="file" accept="application/json,.json" aria-label="Enviar: ${esc(x.nome)}" class="sr-only"></label></span></div>`; }).join('')}</div>
    <p class="est-erro" role="alert" data-erro="texto"></p>
    <form data-limiares novalidate><h3>Limiares</h3><p class="muted nota">Definem quando um número fica «Saudável», «Atenção» ou «Ação imediata». Os valores de partida são sugestões: ajuste à sua realidade.</p>
      ${Object.entries(l).map(([k, x]) => `<fieldset class="est-campo"><legend>${esc(x.rotulo)}${x.unidade ? ` <span class="muted">(${esc(x.unidade)})</span>` : ''}</legend><div class="grid-2">${['valor', 'atencao', 'acao'].filter((c) => c in x).map((c) => `<label class="f">${ROT[c]}<input class="input" type="number" step="any" required min="${x.min}" max="${x.max}" name="${k}.${c}" value="${x[c]}"></label>`).join('')}</div><p class="muted nota">${x.mudado ? 'Ajustado pela equipe.' : `Origem: ${esc(x.origem)}.`}</p></fieldset>`).join('')}
      <p class="est-erro" role="alert"></p><p class="row" style="gap:8px" data-so="gestor"><button class="btn btn-dark">Salvar limiares</button><button type="button" class="btn btn-line" data-partida>Voltar aos valores de partida</button></p></form>`;
}
async function abre() {
  corpo().innerHTML = '<p class="muted" role="status">Carregando…</p>';
  try { desenha(await adminMedidas(hoje(), hoje())); } catch (e) { console.error(e); corpo().innerHTML = erroMsg('Não foi possível carregar os dados. Recarregue a página.'); }
}
function baixa(k) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(textos[k]?.dados || emBranco(k), null, 2)], { type: 'application/json' })); a.download = `se-busca-py-${k}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function envia(k, arquivo) {
  const erro = $('[data-erro=texto]', corpo()); erro.textContent = '';
  let d; try { if (arquivo.size > 60000) throw 0; d = JSON.parse(await arquivo.text()); } catch { erro.textContent = 'O arquivo não é um JSON válido ou passa de 60 KB. Nada foi trocado.'; return; }
  const c = conferir(k, d); if (c.erros.length) { erro.textContent = `Nada foi trocado. ${c.erros.slice(0, 3).join('; ')}${c.erros.length > 3 ? ` e mais ${c.erros.length - 3}` : ''}.`; return; }
  try { await adminRelatorioTexto(k, d); mudou(); await abre(); toast('Texto guardado.'); } catch { erro.textContent = 'Não foi possível salvar. Tente de novo.'; }
}
export const fechaDados = () => { caixa().open = false; corpo().innerHTML = ''; };
export function iniciaDados(aoMudar) {
  mudou = aoMudar; const c = caixa();
  c.addEventListener('toggle', () => { if (c.open) abre(); });
  c.addEventListener('change', (e) => { const k = e.target.closest('[data-texto]')?.dataset.texto; if (k && e.target.files?.[0]) { envia(k, e.target.files[0]); e.target.value = ''; } });
  c.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('baixar' in b.dataset) baixa(b.closest('[data-texto]').dataset.texto);
    if ('partida' in b.dataset) { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toque de novo para confirmar'; return; } try { await adminRelatorioTexto('limiares', null); mudou(); await abre(); toast('Valores de partida de volta.'); } catch { toast('Não foi possível salvar.'); } }
  });
  c.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, novo = {}, erro = $('.est-erro', f);
    for (const i of $$('input[name]', f)) { const [k, campo] = i.name.split('.'); (novo[k] ||= {})[campo] = i.value === '' ? null : Number(i.value); }
    const l = conferirLimiares(novo); if (l.length) { erro.textContent = `${l[0]}.`; return; }
    try { await adminRelatorioTexto('limiares', novo); mudou(); await abre(); toast('Limiares guardados.'); } catch { erro.textContent = 'Não foi possível salvar. Tente de novo.'; }
  });
}
