// Dados de exemplo dos relatórios estratégicos (só no modo de demonstração).
import { DEMO_JOBS } from './demo-data.js';
const H = 86400000, ha = (n) => new Date(Date.now() - n * H).toISOString();
export function demoEstrategico(dias, casos, premissas) {
  const n = dias || 24, mes = ha(0).slice(0, 7);
  const vagas = DEMO_JOBS.map((j, i) => ({ slug: j.slug, t: j.title, area: j.area, cid: j.city, mod: j.modality, emp: i % 5 ? '[Empresa de ejemplo]' : null, conf: !(i % 5), fonte: 'Fuente de ejemplo', src: i ? 'daily' : 'company', st: i === 5 ? 'expired' : 'published', pub: ha(i % n), exp: ha(-9), no_ar: i !== 5, len: 150 + i * 40, req: false, link: i % 2 ? 'aberta' : undefined, pt: !(i % 4), junior: !(i % 3), expe: i % 3 === 1, comp: ['Vendas'], ben: i % 2 ? ['IPS'] : undefined, ...(i < 6 ? { cur: 'PYG', smin: 3000000 + i * 100000, smax: 3600000 } : {}), v: 12 - Math.min(12, i), eua: 1, c: i % 3, s: i === 1 ? 2 : 0, v48: 1, c48: 0 }));
  const s = (k) => vagas.reduce((a, v) => a + v[k], 0);
  return { dias: n, desde: ha(n - 1), ate: ha(0), primeira_visita: ha(23),
    total: { visitas: 120, visitas_eua: 30, leituras: s('v'), leituras_eua: s('eua'), cliques: s('c') + 1, cliques_vaga: s('c'), cliques_eua: 0, whatsapp: 1, copias: 1 }, vagas,
    vaga_pais: [{ slug: vagas[0].slug, pais: 'PY', v: 8, c: 1 }, { slug: vagas[0].slug, pais: 'BR', v: 4, c: 0 }], paises: [{ pais: 'PY', visitas: 80, leituras: 40, cliques: 9 }, { pais: 'BR', visitas: 40, leituras: 20, cliques: 3 }, { pais: 'US', visitas: 30, leituras: 9, cliques: 0 }],
    origens: [{ origem: 'linkedin', n: 70 }, { origem: 'directo', n: 48 }, { origem: 'google', n: 2 }], paginas: [{ pagina: '/', n: 80 }, { pagina: '/guia.html', n: 12 }], semana: [{ d: 1, n: 50 }, { d: 5, n: 70 }], horas: [{ h: 9, n: 50 }, { h: 21, n: 70 }],
    meses: [{ mes, visitas: 120, leituras: 60, cliques: 12, vagas: vagas.length, remotas: 3, hibridas: 1, empregadores: 4, empresas: 1 }], meses_area: [{ mes, area: 'Ventas', n: 5 }, { mes, area: 'Administración', n: 3 }], meses_cidade: [{ mes, cidade: 'Luque', n: 4 }],
    sempre: { vagas: 40, vencidas: 9, retiradas: 2, recusadas: 1, retidas_agora: 0, de_empresas: 1, vencidas_no_ar: 0 },
    moderacao: { motivos: [], denuncias: 1, denuncias_abertas: 1, retirada_pedidos: 0, bloqueios: 3, correcoes: 2, retidas_periodo: 2, sla_n: 1, sla_horas: 5.5 }, robo: { corridas: 4, com_erro: 1, filtro: { vieja: 6, cargadas: 12 } },
    contas: { total: 2, estados: { approved: 1, pending: 1 }, ruc: 1, email: 2, auto: 0, motivos: [] }, contratou: { si: 1 }, casos,
    textos: { premissas: premissas || { itens: [{ nome: 'Vaga em destaque', preco: 1000, conservador: 1, base: 2, otimista: 3 }, { nome: 'Patrocínio de guia', preco: null }], condicoes: ['Exemplo de condição.'] }, comparativo: { data: '01/01/2027', nos: { candidato: 'Sim', empresa: 'Grátis', idiomas: 'Espanhol e português', golpes: 'Sim' }, portais: [{ nome: 'Portal de ejemplo', url: 'https://ejemplo.com.py/', candidato: 'Não informa', empresa: 'Não informa', idiomas: 'Espanhol', golpes: 'Não informa', fontes: ['https://ejemplo.com.py/'] }] } },
    buscas: { desde: '2027-01-01', total: 4, vazias: 1, termos: [{ termo: 'vendedor', n: 3, vazias: 0 }, { termo: 'chofer', n: 1, vazias: 1 }], cidades: [] }, alertas: { boletim: 3, celular: 1, edicoes: 2, enviados: 4 }, metas: { cliques: 40, empresas: 15 }, semana7: { visitas: 50, cliques: 21 },
    banco: { bytes: 43000000, eventos: 400, eventos_30d: 400, posts_li: 70 }, medicoes: [], medicoes_hist: [], concorrentes: null, no_ar: [], agenda: [{ nome: 'newsletter', ok: 10, falhas: 0, ultima: ha(0) }] };
}
