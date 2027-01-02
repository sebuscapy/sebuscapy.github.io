// Lente do investidor: tração, retenção, eficiência de escala e diferencial, sem cobrar do candidato.
export default {
  nome: ['Investidores e instituições', 'Inversores e instituciones'], foco: ['tração, retenção, eficiência e diferencial', 'tracción, retención, eficiencia y diferencial'],
  leitura: (c, F) => { const v = c.M.visitas?.valor, q = c.M.cliques?.valor; if (!v) return null; const t = c.M.cliques_7d?.valor, m = c.meta('cliques_7d');
    return [`Para quem investe: ${F.n(v)} visitas e ${F.n(q)} cliques no período, com custo de infraestrutura zero.${m ? ` Nos últimos 7 dias foram ${F.n(t)} cliques, ou ${F.p(t / m * 100)} da meta semanal.` : ''} O modelo não cobra do candidato, e a receita possível está em empresas e parceiros.`, `Para quien invierte: ${F.n(v)} visitas y ${F.n(q)} clics en el período, con costo de infraestructura cero.${m ? ` En los últimos 7 días hubo ${F.n(t)} clics, el ${F.p(t / m * 100)} de la meta semanal.` : ''} El modelo no le cobra al candidato, y el ingreso posible está en empresas y aliados.`]; },
};
