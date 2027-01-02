// Lente técnica e de gestão: estabilidade, causa raiz, dívida técnica, SEO, acessibilidade e moderação.
export default {
  nome: ['Gestão e equipe técnica', 'Gestión y equipo técnico'], foco: ['estabilidade, causa dos problemas, SEO, acessibilidade e moderação', 'estabilidad, causa de los problemas, SEO, accesibilidad y moderación'],
  leitura: (c, F) => { const p = c.M.performance?.valor, a = c.M.acessibilidade?.valor, s = c.M.seo?.valor, x = c.M.automacoes; if (p == null && x?.valor == null) return null;
    return [`Para a equipe: ${p == null ? '' : `na última medição, velocidade ${F.n(p)}, acessibilidade ${F.n(a)} e SEO ${F.n(s)}, de 100. `}${x?.valor == null ? '' : `As automações terminaram sem falha em ${F.p(x.valor)} de ${F.n(x.amostra)} execuções.`}`, `Para el equipo: ${p == null ? '' : `en la última medición, velocidad ${F.n(p)}, accesibilidad ${F.n(a)} y SEO ${F.n(s)}, de 100. `}${x?.valor == null ? '' : `Las automatizaciones terminaron sin falla en el ${F.p(x.valor)} de ${F.n(x.amostra)} ejecuciones.`}`]; },
};
