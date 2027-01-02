// Lente da empresa: conversão, marca empregadora, salário em guaranis e melhoria do anúncio.
export default {
  nome: ['Empresas e RH', 'Empresas y RR. HH.'], foco: ['conversão das vagas, marca empregadora e salário em guaranis', 'conversión de las vacancias, marca empleadora y salario en guaraníes'],
  leitura: (c, F) => { const l = c.M.leituras?.valor, m = c.M.conversao, s = c.M.com_salario; if (!l) return null;
    return [`Para a empresa: ${F.pl(l, 'leitura', 'leituras')} no período${m?.valor != null && m.amostra >= c.L.amostra_min.valor ? `, com ${F.n(m.valor)} cliques a cada 100` : ''}.${s?.valor != null ? ` ${s.valor ? `Só ${F.p(s.valor)} das vagas no ar dizem` : 'Nenhuma vaga no ar diz'} o salário, então informar a faixa em guaranis destaca o anúncio sem custo.` : ''}`, `Para la empresa: ${F.pl(l, 'lectura', 'lecturas')} en el período${m?.valor != null && m.amostra >= c.L.amostra_min.valor ? `, con ${F.n(m.valor)} clics cada 100` : ''}.${s?.valor != null ? ` ${s.valor ? `Solo el ${F.p(s.valor)} de las vacancias activas dice` : 'Ninguna vacancia activa dice'} el salario, así que informar el rango en guaraníes destaca el anuncio sin costo.` : ''}`]; },
};
