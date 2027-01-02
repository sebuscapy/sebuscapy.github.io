// Lente do candidato: onde há vaga, o que pedem, quão novas são e como evitar golpes.
export default {
  nome: ['Candidatos e comunidade', 'Candidatos y comunidad'], foco: ['áreas com vaga, competências, vagas novas e proteção contra golpes', 'áreas con vacantes, habilidades, vacancias nuevas y protección contra estafas'],
  leitura: (c, F) => { const v = c.M.vagas_no_ar?.valor, n = c.M.mais_7_dias?.valor, l = [...c.areas].filter((x) => x.no_ar && !/^(Outros|Otros)$/.test(x.nome)).sort((a, b) => b.no_ar - a.no_ar)[0]; if (!v) return null;
    return [`Para quem procura: há ${F.pl(v, 'vaga aberta', 'vagas abertas')}${l ? `, e ${l.nome} é a área com mais opções (${F.n(l.no_ar)})` : ''}.${n != null ? ` ${F.p(100 - n)} foram publicadas aqui nos últimos 7 dias.` : ''} Procurar, ler e se candidatar é sempre grátis.`, `Para quien busca: hay ${F.pl(v, 'vacancia abierta', 'vacancias abiertas')}${l ? `, y ${l.nome} es el área con más opciones (${F.n(l.no_ar)})` : ''}.${n != null ? ` El ${F.p(100 - n)} se publicó acá en los últimos 7 días.` : ''} Buscar, leer y postularte es siempre gratis.`]; },
};
