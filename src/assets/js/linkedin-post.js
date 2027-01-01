// Texto de post para o LinkedIn a partir de uma vaga publicada por uma empresa.
// Sem dependências do navegador: dá para testar com node.
import { salaryLabel } from './salary.js';
import { MODALITY, SIN_CIUDAD, placeName, soloRemota, noSalary } from './job-view.js';

// Frase padrão do Se Busca PY: vai no final de todos os posts (a mesma do rodapé do site e do slogan no LinkedIn).
export const FRASE = 'Nunca pagues por conseguir un empleo. ¡Publicar es gratis para las empresas y postularte es gratis para vos!';

// Aviso de retiro (desde 30/12/2026): todo post en LinkedIn lo lleva.
export const RETIRO = '¿Esta vacancia es suya y prefiere que no la publiquemos? En la página de la vacancia toque «Solicitar el retiro» y la retiramos.';
export const RETIRO_VARIAS = '¿Alguna de estas vacancias es suya y prefiere que no la publiquemos? En la página de cada vacancia toque «Solicitar el retiro» y la retiramos.';

const keep = (s) => s;
const hashtag = (s) => '#' + String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');

// Vagas no ar: as que a empresa publicou e as da busca diária (resumo próprio + link da fonte na página da vaga).
// Da busca diária só entram as que têm empresa identificada.
export function canPost(j) {
  if (j.status !== 'published' || !j.slug) return false;
  const src = j.source ?? 'company';
  if (src === 'company') return true;
  return src === 'daily' && !!(j.source_company || j.company_name);
}

export function linkedinPost(j, siteUrl) {
  const base = siteUrl.replace(/\/$/, '');
  const link = `${base}/vacancia/${encodeURIComponent(j.slug)}/?utm_source=linkedin`;
  const empresa = j.confidential ? 'Empresa confidencial verificada' : (j.companies?.name || j.company_name || j.source_company || '');
  const salario = j.salary ? salaryLabel(j.salary, keep) : noSalary(j);
  const modalidad = MODALITY[j.modality] ? `, ${MODALITY[j.modality].toLowerCase()}` : '';
  const tags = ['#Paraguay', '#Empleo', '#Vacancias', soloRemota(j) ? '#TrabajoRemoto' : j.city && j.city !== SIN_CIUDAD ? hashtag(j.city) : ''].filter((t) => t.length > 1);
  // null = linha que não existe; '' = linha em branco
  return [
    soloRemota(j) ? `Vacancia remota: ${j.title}` : j.city === SIN_CIUDAD ? `Vacancia en Paraguay (ciudad a confirmar): ${j.title}` : `Vacancia en ${j.city}: ${j.title}`,
    '',
    empresa ? `Empresa: ${empresa}` : null,
    soloRemota(j) ? 'Lugar: remoto' : `Lugar: ${j.city === SIN_CIUDAD ? 'ciudad no informada en el anuncio' : placeName(j.city)}${modalidad}`,
    `Salario: ${salario.replace(/^Salario /, '')}`,
    j.wants_portuguese ? 'Se valora hablar portugués.' : null,
    '',
    j.source === 'daily' ? `Detalles y cómo postularte (gratis): ${link}` : `Postulate gratis, directo a la empresa: ${link}`,
    '',
    FRASE,
    `Más vacancias en ${base}/`,
    '',
    RETIRO,
    '',
    tags.join(' '),
  ].filter((l) => l !== null).join('\n');
}
