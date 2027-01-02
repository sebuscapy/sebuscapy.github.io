// Camada de dados dos relatórios (reports/metrics). Uso: node testes/relatorios.mjs. Os números são inventados para o teste.
import { medidasPortal, recortes, porVaga, variacao } from '../reports/metrics/portal.js';
import { medidasTecnicas } from '../reports/metrics/tecnica.js';
import { confiabilidade } from '../reports/metrics/confiabilidade.js';
import { TEXTOS, conferir, emBranco, limiares, conferirLimiares, selo } from '../reports/metrics/qualitativos.js';
let falhas = 0, total = 0;
const ok = (nome, c, det = '') => { total++; if (!c) falhas++; console.log(`  ${c ? 'OK   ' : 'FALHA'} ${nome}${c ? '' : ` ${JSON.stringify(det)}`}`); };
const mov = (x = {}) => ({ visitas: 100, leituras: 50, cliques: 21, cliques_vaga: 20, compartilhamentos: 0, vagas: 30, vagas_comparaveis: 12, vagas_empresas: 0, sla_horas: null, buscas: 0, buscas_vazias: 0, buscas_es: 0, buscas_pt: 0, visitantes: 9, visitantes_pt: 3, visitantes_desde: '2027-01-05', denuncias: 0, empresas_novas: 0, robo_execucoes: 2, robo_com_erro: 1, robo_desde: '2026-12-30', robo_filtro: { vieja: 5, cargadas: 90, alerta: 1 }, areas: [{ nome: 'Ventas', vagas: 20, comparaveis: 8, leituras: 40, cliques: 4 }], cidades: [], por_vaga: [{ slug: 'a', v: 4, c: 1 }], ...x });
const sit = { vagas_no_ar: 40, com_salario: 2, citam_portugues: 1, mais_7_dias: 10, links_conferidos: 0, links_abertos: 0, empresas: 1, empresas_aprovadas: 1, boletim: 0, celular: 0, areas: { Ventas: 15 }, cidades: {} };
const bruto = (x = {}) => ({ hoje: '2027-01-14', historico_desde: '2026-12-10', atual: { de: '2027-01-08', ate: '2027-01-14', movimento: mov(), situacao: sit, tecnica: null }, anterior: { de: '2027-01-01', ate: '2027-01-07', movimento: mov({ visitas: 80, leituras: 0, cliques_vaga: 0, areas: [{ nome: 'Ventas', vagas: 5, comparaveis: 4, leituras: 0, cliques: 0 }], por_vaga: [] }), situacao: null, foto: null, tecnica: null }, ...x });

const m = medidasPortal(bruto());
ok('Variação de contagem em %', m.visitas.variacao.valor === 25 && m.visitas.variacao.tipo === '%');
ok('Porcentagem varia em pontos', variacao('%', 40, 25).valor === 15 && variacao('%', 40, 25).tipo === 'pontos');
ok('Partir de zero não inventa crescimento', variacao('n', 5, 0) === null);
ok('Divisão por zero não vira número', m.conversao.valor === 40 && m.conversao.anterior === null && m.buscas_vazias.valor === null && m.buscas_vazias.pendencia === 'sem_registros', m.conversao);
ok('Medição que começou no meio do período anterior não é comparada', m.visitantes.valor === 9 && m.visitantes.anterior === null);
ok('Bloqueios somam só motivos de não publicar', m.bloqueios.valor === 6 && m.alertas_golpe.valor === 1);
ok('Situação sem foto anterior não tem comparação', m.vagas_no_ar.valor === 40 && m.vagas_no_ar.anterior === null);
ok('Zero conferidos não vira 0%', m.links_abertos.valor === null);
const semSit = medidasPortal(bruto({ atual: { ...bruto().atual, situacao: null } })); ok('Passado sem foto fica pendente', semSit.vagas_no_ar.valor === null && semSit.vagas_no_ar.pendencia === 'sem_foto');
const r = recortes(bruto(), 'areas')[0]; ok('Crescimento por área usa fontes comparáveis', r.crescimento === 100 && r.no_ar === 15 && r.conversao === 10, r);
ok('Vaga sem movimento anterior compara com zero', porVaga(bruto())[0].anterior.v === 0);

const med = (x) => ({ resumo: { perf: 98, a11y: 100, seo: 92 }, lighthouse: [{ pag: '/', disp: 'celular', lcp: 1400, cls: 0.15 }, { pag: '/b', disp: 'celular', lcp: 1900, cls: 0.02 }], rastreio: { links: 500, erros_n: 1, erros: [{ url: '/x/' }] }, jobposting: { com: 100, validas: 99 }, w3c: [{ pag: '/', erros: 0 }], seguranca: { itens: { a: true, b: false } }, ...x });
const t = medidasTecnicas(bruto({ atual: { ...bruto().atual, tecnica: { dia: '2027-01-14', dados: med() } }, anterior: { ...bruto().anterior, tecnica: { dia: '2027-01-07', dados: med({ resumo: { perf: 99 } }) } } }));
ok('Técnica: pior página do celular, com o endereço', t.cls.valor === 0.15 && t.cls.onde[0] === '/' && t.lcp.valor === 1900 && t.links_quebrados.onde[0] === '/x/');
ok('Técnica: compara com a medição anterior', t.performance.variacao.valor === -1 && t.seguranca.valor === 50 && t.seo.anterior === null);
ok('Técnica sem medição fica pendente', medidasTecnicas(bruto()).performance.pendencia === 'nao_iniciado');

const L = limiares();
const conf = (b, x = {}) => confiabilidade({ medidas: { visitas: medidasPortal(b).visitas }, bruto: b, limiares: L, ...x });
ok('35 dias, amostra boa e período anterior: sem aviso', !conf(bruto()).preliminar, conf(bruto()));
ok('Menos de 30 dias liga o aviso', conf(bruto({ historico_desde: '2026-12-20' })).motivos[0].id === 'historico');
ok('Menos de 10 registros liga o aviso', conf(bruto(), { registros: 9 }).motivos[0].id === 'amostra');
ok('Sem período anterior liga o aviso', conf(bruto({ anterior: { de: 'x', ate: 'y', movimento: null, situacao: null } })).motivos[0].id === 'sem_anterior');
const p = confiabilidade({ medidas: m, bruto: bruto(), limiares: L, integracoes: ['search_console', 'ga4'] });
ok('Cobertura e pendências aparecem; GA4 não é pendência', p.cobertura < 1 && p.pendentes.some((x) => x.id === 'search_console') && !p.pendentes.some((x) => x.id === 'ga4'));

for (const k of Object.keys(TEXTOS)) { const c = conferir(k, emBranco(k)); ok(`Modelo ${k} em branco é aceito e conta 0%`, !c.erros.length && c.preenchido === 0, c); }
ok('Campo estranho e tipo errado são recusados', conferir('premissas', { itens: [{ nome: 1, x: 2 }], condicoes: 'a' }).erros.length === 3, conferir('premissas', { itens: [{ nome: 1, x: 2 }], condicoes: 'a' }));
ok('Endereço inseguro é recusado', conferir('comparativo', { portais: [{ url: 'javascript:alert(1)' }] }).erros.length === 1);
ok('Limiar fora da faixa ou invertido é recusado', conferirLimiares({ conversao: { atencao: 10, acao: 50 } }).length === 1 && conferirLimiares({ conversao: { atencao: 900, acao: 1 } }).length === 1 && conferirLimiares({ x: {} }).length === 1);
ok('Valor guardado vale; invertido volta ao de partida', limiares({ conversao: { acao: 12 } }).conversao.acao === 12 && limiares({ conversao: { acao: 90 } }).conversao.acao === 10);
ok('Selos', selo(L.conversao, 30) === 'saudavel' && selo(L.conversao, 20) === 'atencao' && selo(L.conversao, 5) === 'acao' && selo(L.cls, 0.15) === 'atencao' && selo(L.conversao, null) === null && selo(L.crescimento, 5) === null);
console.log(`\nTotal: ${total} testes, ${total - falhas} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
