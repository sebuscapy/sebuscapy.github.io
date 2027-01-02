// Motor, lentes e modelos dos 55 relatórios. Uso: node testes/motor-relatorios.mjs. Os números são inventados para o teste.
import { demoEstrategico, demoMedidas } from '../src/assets/js/demo-estrategico.js';
import { CATALOGO, PILOTO } from '../reports/catalogo.js';
import { analisar } from '../reports/insightsEngine/motor.js';
import { REGRAS } from '../reports/insightsEngine/rules/index.js';
import { LENTES, TEMAS } from '../reports/insightsEngine/lenses/index.js';
import { IND } from '../reports/metrics/indicadores.js';
import { AVISO } from '../reports/metrics/confiabilidade.js';
import { paraHTML } from '../reports/templates/html.js';
import { paraMarkdown } from '../reports/templates/markdown.js';
import { ROTULOS } from '../reports/templates/textos.js';
let falhas = 0, total = 0;
const ok = (nome, c, det = '') => { total++; if (!c) falhas++; console.log(`  ${c ? 'OK   ' : 'FALHA'} ${nome}${c ? '' : ` ${JSON.stringify(det).slice(0, 900)}`}`); };
const DIA = 864e5, hoje = new Date().toISOString().slice(0, 10), ha = (n) => new Date(Date.now() - n * DIA).toISOString(), dia = (n) => ha(n).slice(0, 10);

const tec = (x = {}) => ({ resumo: { perf: 98, a11y: 100, seo: 100 }, lighthouse: [{ pag: '/', disp: 'celular', lcp: 1400, cls: 0.01, peso: 400000 }, { pag: '/vacancias.html', disp: 'celular', lcp: 1900, cls: 0.02, peso: 300000 }], rastreio: { links: 500, erros_n: 0, erros: [], sitemap: 90 }, jobposting: { paginas: 100, com: 90, validas: 90, problemas: {} }, w3c: [{ pag: '/', erros: 0 }], seguranca: { itens: { a: true, b: true } }, actions: [{ nome: 'Publicar', ok: 50, falhas: 0 }], axe: [{ pag: '/', violacoes: [] }], ...x });
// Um portal inventado, grande o bastante para as regras poderem concluir. «m» muda os dados do relatório e «b» as medidas.
function cena({ m = () => {}, b = () => {}, velho = true, tecnica = tec(), tecnicaAntes = tec() } = {}) {
  const d = demoEstrategico(30, [], null);
  d.vagas = Array.from({ length: 60 }, (_, i) => ({ ...d.vagas[i % d.vagas.length], slug: `v${i}`, t: `Vaga de teste ${i}`, no_ar: i < 50, st: i < 50 ? 'published' : 'expired', pub: ha(i % 28 + 0.1), cid: ['Luque', 'Ciudad del Este', 'Encarnación'][i % 3], depto: ['Central', 'Alto Paraná', 'Itapúa'][i % 3], area: ['Vendas', 'Administração'][i % 2], v: i % 5, c: i % 5 > 2 ? 1 : 0, link: 'aberta' }));
  d.total = { ...d.total, visitas: 400, leituras: 120, cliques: 60, cliques_vaga: 58 };
  d.medicoes = tecnica ? [{ dia: hoje, dados: tecnica }] : [];
  const preparar = (x) => { x.vagas.forEach((v) => { v.remota = v.mod === 'remoto'; v.cidade = v.remota ? 'Remoto' : v.cid; v.nova = true; }); x.ar = x.vagas.filter((v) => v.no_ar); x.novas = x.vagas; x.lidas = x.vagas.filter((v) => v.v || v.c); x.med = x.medicoes[0]?.dados || null; x.aud = null; x.qualidade = x.nota ?? 85; x.pontos = x.notas || ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => [n, 95, '']); x.uso = x.uso || [{ uso: 40, limite: 500 }, { uso: 1, limite: 100 }]; return x; };
  m(d); preparar(d);
  const B = demoMedidas(dia(29), hoje), mov = (k) => ({ ...B.atual.movimento, visitas: 400 * k, leituras: 120 * k, cliques: 60 * k, cliques_vaga: 58 * k, vagas: 60, visitantes: null, visitantes_pt: null, sla_horas: 3, robo_filtro: { vieja: 20 }, areas: ['Ventas', 'Administración'].map((nome) => ({ nome, vagas: 30, comparaveis: 20, leituras: 60 * k, cliques: 20 * k })), cidades: ['Luque', 'Ciudad del Este'].map((nome) => ({ nome, vagas: 20, comparaveis: 20, leituras: 40 * k, cliques: 10 * k })), por_vaga: [] });
  const bruto = { ...B, historico_desde: dia(velho ? 90 : 20), atual: { ...B.atual, movimento: mov(1), situacao: { ...B.atual.situacao, vagas_no_ar: 50, com_salario: 25, citam_portugues: 10, mais_7_dias: 10, links_conferidos: 50, links_abertos: 50, metas: {} }, tecnica: tecnica && { dia: hoje, dados: tecnica } }, anterior: { de: dia(59), ate: dia(30), movimento: velho ? mov(1) : null, situacao: null, foto: null, tecnica: velho && tecnicaAntes ? { dia: dia(30), dados: tecnicaAntes } : null }, textos: {} };
  d.metas = {}; b(bruto, d);
  const dAnt = velho ? preparar({ ...structuredClone(d), desde: ha(59), ate: ha(30) }) : null;
  return { d, dAnt, bruto };
}
const roda = (id, c, idioma = 'pt') => analisar({ id, rel: CATALOGO[id], ...structuredClone(c), idioma });
const sinal = (id, regra, c) => roda(id, cena(c)).sinais.find((x) => x.id === regra);

// ---------- catálogo ----------
const ids = Object.keys(CATALOGO);
ok('O catálogo cobre os 55 relatórios e o piloto', ids.length === 55 && PILOTO.every((x) => CATALOGO[x]), ids.length);
ok('Todo relatório tem lente, indicadores, leitura e regras que existem', !ids.filter((k) => { const r = CATALOGO[k]; return !LENTES[r.lente] || !TEMAS[r.temas[0]] || r.ind.some((i) => !IND[i]) || !REGRAS.some((x) => x.temas.includes(r.temas[0])) || !r.es || !r.sobreEs; }).length);
ok('As 5 lentes são usadas', new Set(ids.map((k) => CATALOGO[k].lente)).size === 5 && Object.keys(LENTES).length === 5);
ok('Regras sem nome repetido e sempre com evidência e dica nos dois idiomas', new Set(REGRAS.map((r) => r.id)).size === REGRAS.length && REGRAS.every((r) => r.t.length === 2 && r.ev.length === 2 && Object.values(r.dica).every((x) => x.t.length === 2 && ['alto', 'medio'].includes(x.imp) && ['rapido', 'estrutural'].includes(x.esf))), REGRAS.filter((r) => r.t.length !== 2 || r.ev.length !== 2).map((r) => r.id));

// ---------- os 8 gatilhos do pedido ----------
const g1 = sinal('7', 'conversao_baixa', { b: (b) => { b.atual.movimento.cliques_vaga = 6; } });
ok('1. Muita leitura e pouco clique vira alerta com os números', g1?.nivel === 'acao' && /\b5\b.*120/.test(g1.evidencia), g1);
const g2 = sinal('16', 'procura_portugues', { b: (b) => Object.assign(b.atual.movimento, { buscas: 50, buscas_es: 30, buscas_pt: 20 }) });
ok('2. Busca em português acima da oferta', /40%/.test(g2?.evidencia), g2);
const fad = (b, d) => { const pub = d.vagas[3].pub = ha(65); b.atual.movimento.por_vaga = [{ slug: 'v3', t: 'Vaga cansada', pub, v: 9, c: 2 }]; b.anterior.movimento.por_vaga = [{ slug: 'v3', t: 'Vaga cansada', pub, v: 40, c: 10 }]; };
const g3 = sinal('11', 'fadiga', { b: fad });
ok('3. Anúncio perdendo força, com o título e a queda', /Vaga cansada.*10 para 2/.test(g3?.evidencia), g3);
const g4 = sinal('30', 'setor_em_alta', { b: (b) => { b.atual.movimento.areas[0].comparaveis = 40; } }), g4b = sinal('28', 'cidade_em_alta', { b: (b) => { b.atual.movimento.cidades[0].comparaveis = 40; } });
ok('4. Setor e cidade em alta, só com fontes dos dois períodos', /\+100%/.test(g4?.evidencia) && /\+100%/.test(g4b?.evidencia), [g4, g4b]);
const ruim = tec({ resumo: { perf: 70, a11y: 100, seo: 100 }, rastreio: { links: 500, erros_n: 2, erros: [{ url: '/quebrada/' }, { url: '/outra/' }], sitemap: 90 } });
const g5 = sinal('39', 'tec_regressao', { tecnica: ruim }), g5b = sinal('40', 'tec_links_quebrados', { tecnica: ruim });
ok('5. Piora técnica, com os endereços afetados', g5?.nivel === 'acao' && /70/.test(g5.evidencia) && /98/.test(g5.evidencia) && /\/quebrada\//.test(g5b?.evidencia), [g5, g5b]);
const g6 = sinal('29', 'bloqueios_sobem', { b: (b) => { b.atual.movimento.robo_desde = b.anterior.movimento.robo_desde = dia(80); b.atual.movimento.robo_filtro = { alerta: 30 }; b.anterior.movimento.robo_filtro = { alerta: 10 }; } });
ok('6. Bloqueios contra golpe subindo', /30/.test(g6?.evidencia) && /10/.test(g6.evidencia), g6);
const g7 = sinal('45', 'sla_moderacao', { b: (b) => { b.atual.movimento.sla_horas = 60; } });
ok('7. Moderação fora do prazo', g7?.nivel === 'acao' && /60/.test(g7.evidencia), g7);
const pouco = cena({ velho: false }), g8 = roda('7', pouco);
ok('8. Pouco histórico avisa que é sinal preliminar', g8.preliminar && g8.veredito.includes(`${AVISO.pt}.`) && g8.observacoes.some((x) => x.startsWith(AVISO.pt)) && roda('7', pouco, 'es').veredito.includes(`${AVISO.es}.`) && !roda('7', cena()).preliminar, g8.veredito);

// ---------- rigor ----------
ok('Sinal preliminar não vira «ação imediata»', !['acao'].includes(roda('7', cena({ velho: false, b: (b) => { b.atual.movimento.cliques_vaga = 6; } })).selo));
ok('Amostra abaixo do mínimo não gera conclusão', !roda('7', cena({ b: (b) => Object.assign(b.atual.movimento, { visitas: 9, leituras: 8, cliques: 0, cliques_vaga: 0 }) })).sinais.some((x) => x.id === 'conversao_baixa'));
const pend = roda('42', cena({ tecnica: null })); ok('Sem medição técnica aparece «falta medir», nunca um número', pend.indicadores.every((x) => x.valor != null || /Falta|Pendente/.test(x.texto)) && pend.indicadores.some((x) => /Pendente de integração/.test(x.texto)), pend.indicadores);
ok('Limiar trocado pela equipe muda o resultado', !sinal('7', 'conversao_baixa', {}) && !!sinal('7', 'conversao_baixa', { b: (b) => { b.textos = { limiares: { dados: { conversao: { atencao: 80, acao: 60 } } } }; } }));

// ---------- os 55, nos dois idiomas, em 4 situações ----------
const cenas = { normal: cena(), novo: pouco, vazio: cena({ velho: false, tecnica: null, m: (d) => { d.vagas = []; d.total = { visitas: 0, visitas_eua: 0, leituras: 0, leituras_eua: 0, cliques: 0, cliques_vaga: 0, cliques_eua: 0, whatsapp: 0, copias: 0 }; for (const k of ['vaga_pais', 'paises', 'origens', 'paginas', 'semana', 'horas', 'agenda']) d[k] = []; d.buscas = { ...d.buscas, total: 0, vazias: 0, termos: [] }; }, b: (b) => { for (const k of ['visitas', 'leituras', 'cliques', 'cliques_vaga', 'vagas', 'compartilhamentos', 'buscas', 'buscas_vazias', 'buscas_es', 'buscas_pt', 'vagas_empresas']) b.atual.movimento[k] = 0; b.atual.movimento.areas = []; b.atual.movimento.cidades = []; } }),
  ruim: cena({ tecnica: tec({ ...ruim, lighthouse: [{ pag: '/', disp: 'celular', lcp: 5000, cls: 0.4, peso: 400000 }], w3c: [{ pag: '/', erros: 3 }], jobposting: { paginas: 100, com: 50, validas: 40, problemas: { title: 10 } }, seguranca: { itens: { a: true, b: false } }, actions: [{ nome: 'Publicar', ok: 50, falhas: 9 }], axe: [{ pag: '/', violacoes: [{ id: 'x' }] }] }), m: (d) => { d.nota = 40; d.notas = [['Segurança', 20, ''], ...Array(6).fill(['x', 60, ''])]; d.vagas.forEach((v) => { v.v = 0; v.c = 0; }); d.uso = [{ uso: 480, limite: 500 }, { uso: 1, limite: 100 }]; }, b: (b, d) => { Object.assign(b.atual.movimento, { visitas: 100, leituras: 40, cliques: 2, cliques_vaga: 2, sla_horas: 60, buscas: 100, buscas_vazias: 50, buscas_es: 50, buscas_pt: 50, robo_filtro: { alerta: 30 } }); b.anterior.movimento.robo_filtro = { alerta: 10 }; Object.assign(b.atual.situacao, { com_salario: 0, citam_portugues: 0, mais_7_dias: 45, links_abertos: 30, metas: { visitas: 1000, cliques: 1000, empresas: 90, boletim: 90 } }); fad(b, d); } }) };
const prob = [], disparou = new Set(), PT = /(?<![\p{L}])(não|vagas?|você|também|então|são|uma|um|das|pelo|pela|com|leituras?|cliques|anúncios?|até|mais|muito|seu|sua)(?![\p{L}])|ção|ções|ã|õ|ç/iu, ES = /(?<![\p{L}])(el|los|las|del|vacancias?|lecturas?|clics|anuncios?|hasta|también|búsquedas?|y|una|con|más)(?![\p{L}])|ñ|ción/iu;
const limpa = (t) => t.replace(/Vaga cansada|Publicar|Segurança|Vaga de teste \d+/g, '').replace(/Administração|Vendas/g, '').replace(/«[^»]*»/g, '');   // nomes próprios do teste, sem dicionário aqui
for (const [nome, c] of Object.entries(cenas)) for (const id of ids) for (const lang of ['pt', 'es']) {
  const onde = `${nome}/${id}/${lang}`; let doc; try { doc = roda(id, c, lang); } catch (e) { prob.push(`${onde}: ${e.message}`); continue; }
  const html = paraHTML(doc), md = paraMarkdown(doc, { titulo: 'T', codigo: 'X-1', sobre: 'S' }), textos = [...doc.veredito, doc.motivo, ...doc.leitura, ...doc.indicadores.flatMap((x) => [x.rotulo, x.texto, x.contexto]), ...doc.sinais.flatMap((x) => [x.titulo, x.evidencia]), ...doc.dicas.map((x) => x.texto), ...doc.metodologia.flat(), ...doc.observacoes];
  doc.sinais.forEach((x) => disparou.add(x.id));
  if (doc.sinais.length > 3 || doc.dicas.length > 3) prob.push(`${onde}: passou de 3`);
  if ([...doc.sinais, ...doc.dicas].some((x) => !/\d/.test(x.evidencia))) prob.push(`${onde}: sem número na evidência`);
  const ordem = doc.dicas.map((x) => (x.impacto === 'alto' ? 0 : 2) + (x.esforco === 'rapido' ? 0 : 1)); if (ordem.some((x, i) => i && x < ordem[i - 1])) prob.push(`${onde}: dicas fora de ordem`);
  const blocos = [...html.matchAll(/data-bloco="(\d)"><h3>\d\. ([^<]+)/g)]; if (blocos.map((x) => x[1]).join('') !== '123456' || blocos.some((x, i) => x[2] !== ROTULOS[lang].blocos[i])) prob.push(`${onde}: blocos`);
  if (ROTULOS[lang].blocos.some((t, i) => !md.includes(`## ${i + 1}. ${t}`))) prob.push(`${onde}: markdown`);
  const sujo = textos.find((t) => /undefined|NaN|null|\[object|Infinity/.test(t) || t.trim() === '.'); if (sujo != null) prob.push(`${onde}: ${sujo}`);
  const mix = textos.find((t) => (lang === 'es' ? PT : ES).test(limpa(t))); if (mix) prob.push(`${onde}: idioma misturado: ${mix}`);
  if (nome === 'novo' && !doc.preliminar) prob.push(`${onde}: sem aviso`);
}
ok(`Os 55 relatórios em 2 idiomas e ${Object.keys(cenas).length} situações: 6 blocos, até 3 + 3, evidência com número, sem mistura de idioma`, !prob.length, [prob.length, ...prob.slice(0, 12)]);
ok('O teste exercita a maior parte das regras', disparou.size >= REGRAS.length * 0.7, [disparou.size, REGRAS.length, REGRAS.filter((r) => !disparou.has(r.id)).map((r) => r.id)]);
const mal = roda('7', cenas.normal); mal.veredito = ['<img src=x onerror=alert(1)>']; ok('Texto de fora não vira código na página', !paraHTML(mal).includes('<img'));
console.log(`\nTotal: ${total} testes, ${total - falhas} OK, ${falhas} falhas (${disparou.size} de ${REGRAS.length} regras dispararam)`); process.exit(falhas ? 1 : 0);
