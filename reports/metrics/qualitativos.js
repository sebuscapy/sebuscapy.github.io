// Textos e premissas escritos pela equipe (tabela relatorio_textos) e limiares. O código só confere o formato: nunca completa o conteúdo.
import comparativo from '../modelos/comparativo.json' with { type: 'json' };
import premissas from '../modelos/premissas.json' with { type: 'json' };
import conformidade from '../modelos/conformidade.json' with { type: 'json' };
import riscos from '../modelos/riscos.json' with { type: 'json' };
import roteiro from '../modelos/roteiro.json' with { type: 'json' };
import padrao from '../insightsEngine/thresholds.json' with { type: 'json' };

// Os casos de contratação (FRE-E2) têm formulário próprio no relatório.
export const TEXTOS = {
  comparativo: { nome: 'Comparativo com outros portais', rel: 'FRE-E1', modelo: comparativo }, premissas: { nome: 'Cenários de receita', rel: 'FRE-E3', modelo: premissas },
  conformidade: { nome: 'Conformidade editorial e trabalhista', rel: 'FRE-E4', modelo: conformidade }, riscos: { nome: 'Riscos e continuidade', rel: 'FRE-E5', modelo: riscos },
  roteiro: { nome: 'Roteiro do produto', rel: 'INV-10', modelo: roteiro },
};
const nomeTipo = (x) => (Array.isArray(x) ? 'lista' : x === null || typeof x === 'number' ? 'número' : typeof x === 'object' ? 'grupo' : typeof x === 'string' ? 'texto' : typeof x);
// O modelo em branco é a regra: "" pede texto, null pede número (ou vazio), [x] pede uma lista de x. Campo ausente conta como não preenchido.
export function conferir(chave, dados) {
  const erros = [], falta = []; let total = 0;
  const olha = (m, x, onde) => {
    if (typeof m === 'boolean') { if (x !== undefined && typeof x !== 'boolean') erros.push(`${onde}: use true ou false`); return; }   // opção, não conta como campo a preencher
    if (x === undefined) { total++; falta.push(onde); return; }
    if (nomeTipo(m) !== nomeTipo(x)) { if (x === null && nomeTipo(m) === 'texto') { total++; falta.push(onde); return; } erros.push(`${onde || 'arquivo'}: esperava ${nomeTipo(m)}, veio ${nomeTipo(x)}`); return; }
    if (Array.isArray(m)) { if (!x.length) { total++; falta.push(onde); } x.forEach((y, i) => olha(m[0], y, `${onde}[${i + 1}]`)); return; }
    if (m && typeof m === 'object') {
      for (const k of Object.keys(x)) if (!(k in m)) erros.push(`${onde ? `${onde}.` : ''}${k}: campo que não existe no modelo`);
      for (const k of Object.keys(m)) olha(m[k], x[k], onde ? `${onde}.${k}` : k); return;
    }
    total++; if (x === null || x === '') falta.push(onde);
    else if (/(^|\.)url$/.test(onde) && !/^https:\/\/[^\s"'<>]+$/.test(x)) erros.push(`${onde}: precisa começar com https://`);
    else if (typeof x === 'number' && !(x >= 0 && x <= 1e12)) erros.push(`${onde}: número fora do limite`);
  };
  if (!TEXTOS[chave]) return { erros: ['Texto desconhecido'], falta, preenchido: 0 };
  olha(TEXTOS[chave].modelo, dados, '');
  return { erros, falta, preenchido: total ? (total - falta.length) / total : 0 };
}
export const emBranco = (chave) => structuredClone(TEXTOS[chave].modelo);

// ---------- limiares ----------
const CAMPOS = ['valor', 'atencao', 'acao'];
// guardados: só os números mudados, { conversao: { atencao: 30 } }. Devolve todos, prontos para o motor.
export function limiares(guardados) {
  const out = structuredClone(padrao.limiares);
  for (const [k, x] of Object.entries(guardados || {})) if (out[k]) for (const c of CAMPOS) if (c in out[k] && typeof x?.[c] === 'number' && x[c] >= out[k].min && x[c] <= out[k].max) { out[k].mudado ||= out[k][c] !== x[c]; out[k][c] = x[c]; }
  // Um par trocado inverteria os selos: volta ao de partida.
  for (const [k, x] of Object.entries(out)) if (ordemErrada(x)) Object.assign(x, { atencao: padrao.limiares[k].atencao, acao: padrao.limiares[k].acao, mudado: false });
  return out;
}
export const ordemErrada = (x) => x.sentido === 'maior' ? x.acao > x.atencao : x.sentido === 'menor' ? x.acao < x.atencao : false;
export function conferirLimiares(novos) {
  const erros = [];
  for (const [k, x] of Object.entries(novos)) {
    const p = padrao.limiares[k]; if (!p) { erros.push(`${k}: limiar desconhecido`); continue; }
    for (const c of CAMPOS) if (c in x && !(typeof x[c] === 'number' && x[c] >= p.min && x[c] <= p.max)) erros.push(`${p.rotulo}: use um número de ${p.min} a ${p.max}`);
    if (ordemErrada({ ...p, ...x })) erros.push(`${p.rotulo}: «Ação imediata» tem de ser ${p.sentido === 'maior' ? 'menor' : 'maior'} que «Atenção»`);
  }
  return erros;
}
// Selo de um valor: saudavel, atencao, acao; null se não há valor ou limite.
export function selo(l, valor) {
  if (valor == null || !l?.sentido) return null;
  const pior = (lim) => (l.sentido === 'maior' ? valor < lim : valor > lim);
  return pior(l.acao) ? 'acao' : pior(l.atencao) ? 'atencao' : 'saudavel';
}
