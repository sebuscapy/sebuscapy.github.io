// Texto de post para o LinkedIn a partir de uma vaga publicada por uma empresa.
// Sem dependências do navegador: dá para testar com node.
import { salaryLabel } from './salary.js';
import { MODALITY } from './job-view.js';

const keep = (s) => s;
const hashtag = (s) => '#' + String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');

// Só vagas que a própria empresa publicou e que estão no ar. A busca diária resume anúncios de outros sites e fica de fora.
export function canPost(j) {
  return j.status === 'published' && (j.source ?? 'company') === 'company' && !!j.slug;
}

export function linkedinPost(j, siteUrl) {
  const base = siteUrl.replace(/\/$/, '');
  const link = `${base}/vacancia/${encodeURIComponent(j.slug)}/?utm_source=linkedin`;
  const empresa = j.confidential ? 'Empresa confidencial verificada' : (j.companies?.name || j.company_name || '');
  const salario = j.salary ? salaryLabel(j.salary, keep) : 'Salario a convenir';
  const modalidad = MODALITY[j.modality] ? `, ${MODALITY[j.modality].toLowerCase()}` : '';
  const tags = ['#Paraguay', '#Empleo', '#Vacancias', j.city ? hashtag(j.city) : ''].filter((t) => t.length > 1);
  // null = linha que não existe; '' = linha em branco
  return [
    `Vacancia en ${j.city}: ${j.title}`,
    '',
    empresa ? `Empresa: ${empresa}` : null,
    `Lugar: ${j.city}${modalidad}`,
    `Salario: ${salario}`,
    j.wants_portuguese ? 'Se valora hablar portugués.' : null,
    '',
    `Postulate gratis, directo a la empresa: ${link}`,
    '',
    `Más vacancias en ${base}/`,
    '',
    tags.join(' '),
  ].filter((l) => l !== null).join('\n');
}
