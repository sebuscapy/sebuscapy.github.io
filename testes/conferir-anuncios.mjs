// Regras da conferência dos anúncios originais. Uso: node testes/conferir-anuncios.mjs
import { veredicto, nota } from '../scripts/conferir-anuncios.mjs';
const u = 'https://x.py/ofertas/vendedor-1', dia = 864e5, ld = (d) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', validThrough: new Date(Date.now() + d * dia).toISOString() })}</script>`;
const casos = [
  ['404 fecha', { status: 404 }, true], ['410 fecha', { status: 410 }, true],
  ['403 é dúvida', { status: 403 }, 'duda'], ['500 é dúvida', { status: 500 }, 'duda'],
  ['Página normal segue aberta', { status: 200, html: '<h1>Vendedor</h1> Postulate. La empresa cerró un gran año.' }, null],
  ['Foi para a lista geral', { status: 200, final: 'https://x.py/ofertas' }, true], ['Foi para a página inicial', { status: 200, final: 'https://x.py/' }, true],
  ['Foi para outro endereço: dúvida', { status: 200, final: 'https://x.py/login' }, 'duda'],
  ['Barra final e www não contam', { status: 200, final: 'https://www.x.py/ofertas/vendedor-1/' }, null],
  ['Prazo passado', { status: 200, html: ld(-3) }, true], ['Prazo futuro', { status: 200, html: ld(3) }, null],
  ['Aviso diz que fechou', { status: 200, html: '<p>Esta oferta ya no está disponible</p>' }, true],
  ['Aviso diz que a vaga foi encerrada', { status: 200, html: '<b>La vacante ha sido cerrada</b>' }, true],
  ['Busco Trabajo: «ya no está a la vista»', { status: 200, html: '<p>Esta oferta ya no está a la vista: la última vez que la vimos en el sitio fue ayer</p>' }, true],
  ['Texto em script não conta', { status: 200, html: '<script>var m="Esta oferta ya no está disponible"</script>' }, null],
  ['«puesto disponible» não fecha', { status: 200, html: 'El puesto está disponible. Oferta abierta.' }, null],
];
let mal = 0;
for (const [nome, r, esperado] of casos) { const v = veredicto({ pedida: u, final: u, ...r }); const ok = esperado === true ? !!v && v !== 'duda' : v === esperado; if (!ok) mal++; console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}${ok ? '' : ` → ${v}`}`); }
const notas = [[null, 'https://x.py', 'aberta', undefined], ['duda', 403, 'duvida', 'HTTP 403'], ['duda', 'https://x.py/login', 'duvida', 'manda a otra página'], ['duda', null, 'duvida', 'el sitio no respondió'], ['pasó el plazo del aviso', 'https://x.py', 'quebrado', 'pasó el plazo del aviso']];
for (const [v, ver, r, m] of notas) { const n = nota(v, ver), ok = n.r === r && n.m === m; if (!ok) mal++; console.log(`${ok ? 'ok  ' : 'FALHA'} Nota para o painel: ${m || r}`); }
process.exit(mal ? 1 : 0);
