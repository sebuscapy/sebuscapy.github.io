// Texto del carrusel de Instagram. Los enlaces del texto no se pueden tocar: se manda al enlace del perfil. Se prueba con node.
import { soloRemota, placeName } from './job-view.js';
const limpo = (s) => String(s || '').replace(/[@#]/g, '').replace(/\s+/g, ' ').trim();   // sin menciones ni etiquetas ajenas
export function textoInstagram(vagas) {
  return ['Nuevas vacancias en Paraguay 🇵🇾', '',
    ...vagas.map((v, i) => `${i + 1}. ${limpo(v.title)}${v.confidential || !v.company_name ? '' : `, ${limpo(v.company_name)}`} (${soloRemota(v) ? 'remoto' : placeName(v.city)})`),
    '', '👉 Para postularte, entrá al enlace del perfil y buscá el cargo.', '📲 También estamos en WhatsApp y Telegram.', '', 'Postularte es gratis. Nunca pagues por conseguir un empleo.', '',
    '#EmpleoParaguay #TrabajoEnParaguay #Vacancias #Paraguay #Empleo'].join('\n').slice(0, 2200);
}
