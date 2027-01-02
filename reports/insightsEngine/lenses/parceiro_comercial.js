// Lente do parceiro: perfil da audiência, concentração por setor e lugar, horário e conteúdo editorial.
export default {
  nome: ['Anunciantes e parceiros', 'Anunciantes y aliados'], foco: ['perfil da audiência, concentração e horário', 'perfil de la audiencia, concentración y horario'],
  leitura: (c, F) => { const v = c.M.visitas?.valor, a = c.M.area_top, b = c.M.brasil?.valor; if (!v || !a?.valor) return null; const n = c.area(a.det.area);
    return [`Para o parceiro: ${F.n(v)} visitas de quem procura trabalho agora. ${n} é a área mais lida, com ${F.p(a.valor)} das leituras${b ? `, e ${F.p(b)} das visitas vêm do Brasil` : ''}. O formato que combina com esse público é conteúdo útil nos guias, e não banner.`, `Para el aliado: ${F.n(v)} visitas de gente que busca trabajo ahora. ${n} es el área más leída, con el ${F.p(a.valor)} de las lecturas${b ? `, y el ${F.p(b)} de las visitas llega de Brasil` : ''}. El formato que va con este público es contenido útil en las guías, no un banner.`]; },
};
