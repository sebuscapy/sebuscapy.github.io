// Textos de Instagram: el carrusel general y la vacancia suelta. Los enlaces del texto no se pueden tocar: se manda al enlace del perfil. Se prueba con node.
import { soloRemota, placeName } from './job-view.js';
import { datos, GRATIS } from './canal-post.js';
const limpo = (s) => String(s || '').replace(/[@#]/g, '').replace(/\s+/g, ' ').trim();   // sin menciones ni etiquetas ajenas
const ETIQUETAS = '#EmpleoParaguay #TrabajoEnParaguay #Vacancias #Paraguay #Empleo';
export function textoInstagram(vagas) {
  return ['Nuevas vacancias en Paraguay 🇵🇾', '',
    ...vagas.map((v, i) => `${i + 1}. ${limpo(v.title)}${v.confidential || !v.company_name ? '' : `, ${limpo(v.company_name)}`} (${soloRemota(v) ? 'remoto' : placeName(v.city)})`),
    '', '👉 Para postularte, entrá al enlace del perfil y buscá el cargo.', '📲 También estamos en WhatsApp y Telegram.', '', GRATIS, '', ETIQUETAS].join('\n').slice(0, 2200);
}
export const textoInstagramSuelta = (v) => [`💼 ${limpo(v.title)}`, '', ...datos(v).map(limpo), '', '👉 Para postularte, entrá al enlace del perfil y buscá el cargo.', '', GRATIS, '', ETIQUETAS].join('\n').slice(0, 2200);
