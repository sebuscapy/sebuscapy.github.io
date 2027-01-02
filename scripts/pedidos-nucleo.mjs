// Reglas de los pedidos del panel, sin base ni red: qué vacancias elegir, los textos por red y los límites. Se prueban en testes/pedidos.mjs.
import { soloRemota, placeName, titleWithPlace } from '../src/assets/js/job-view.js';
import { linkedinPost, canPost, FRASE, RETIRO_VARIAS } from '../src/assets/js/linkedin-post.js';
import { elegir, sortear, textoWhatsapp, textoTelegram, avulsaWhatsapp, avulsaTelegram } from '../src/assets/js/canal-post.js';
import { textoInstagram, textoInstagramSuelta } from '../src/assets/js/instagram-post.js';
import { palabras } from '../src/assets/js/busca.js';

export const INTERVALO = 10;                                  // minutos entre una publicación y otra
export const MAX = { linkedin: 3, whatsapp: 6, telegram: 10, instagram: 5, historia: 5 };   // publicaciones por pedido
export const LINKEDIN_MES = 20;                               // extras en 30 días: lo que deja el plan gratis de Make después de los 10 diarios
export const NOMBRE = { linkedin: 'LinkedIn', instagram: 'Instagram', historia: 'story do Instagram', telegram: 'Telegram', whatsapp: 'WhatsApp' };
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Lo que se puede divulgar. Solo datos ciertos: el robô no escribe nada que no esté acá o en el pedido.
export const hechos = (c) => {
  const s = c.SITE_URL.replace(/\/$/, ''), h = (clave, titulo, texto, url) => ({ clave, titulo, texto, url });
  return [
    h('sitio', 'El sitio Se Busca PY', 'Sitio gratuito con vacancias de todo el Paraguay, presenciales y remotas, en español y portugués. Postularse es gratis y publicar es gratis para las empresas.', `${s}/`),
    h('vacancias', 'Lista de vacancias', 'Todas las vacancias abiertas, con búsqueda por cargo, ciudad y área. Entran vacancias nuevas todos los días.', `${s}/vacancias.html`),
    h('instagram', 'Instagram oficial @sebuscapy', 'Publica vacancias de todo el Paraguay todos los días, en el perfil y en las historias: cargo, empresa, ciudad y el salario cuando la empresa lo informa. Para postularse se entra al enlace del perfil.', c.INSTAGRAM),
    h('linkedin', 'Página de LinkedIn', 'Publica vacancias nuevas de Paraguay todos los días.', 'https://www.linkedin.com/company/sebuscapy/'),
    h('whatsapp_canal', 'Canal de WhatsApp', 'Vacancias nuevas todos los días, gratis. Los demás seguidores no ven tu número.', c.WHATSAPP_CANAL),
    h('whatsapp_grupo', 'Grupo de WhatsApp', 'Vacancias nuevas todos los días, gratis. Solo publica Se Busca PY.', c.WHATSAPP_GRUPO),
    h('telegram_canal', 'Canal de Telegram', 'Vacancias nuevas todos los días, gratis.', c.TELEGRAM_CANAL),
    h('telegram_grupo', 'Grupo de Telegram', 'Vacancias nuevas todos los días, gratis. Solo publica Se Busca PY.', c.TELEGRAM_GRUPO),
    h('canales', 'Todos los canales y grupos', 'En la página de inicio están los botones de los canales y grupos de WhatsApp y Telegram y el Instagram. Son gratis.', `${s}/`),
    h('curriculum', 'Creador de currículum', 'Se arma el currículum gratis o se sube el que ya se tiene: completa los campos y muestra las vacancias que van con la persona. El currículum no sale del navegador.', `${s}/crear-curriculum.html`),
    h('enviar', 'Empresas que reciben currículums', 'Lista de empresas de Paraguay que reciben currículums todo el año, con el formulario o correo oficial de cada una. Gratis.', `${s}/enviar-curriculum.html`),
    h('boletin', 'Avisos de vacancias', 'Se reciben gratis las vacancias nuevas por correo o con un aviso en el celular. Se eligen ciudades y áreas, y se sale con un clic.', `${s}/boletin.html`),
    h('calculadora', 'Calculadora de sueldo', 'Calcula gratis lo que queda después del IPS, el valor por día y por hora, el aguinaldo y las vacaciones.', `${s}/calculadora.html`),
    h('entrevista', 'Carta y entrevista', 'Modelos de carta de presentación para copiar, consejos para el currículum y preguntas de entrevista por área. Gratis.', `${s}/postularse.html`),
    h('guia', 'Guía para trabajar en Paraguay', 'Guía gratuita del sitio, también en portugués para brasileños.', `${s}/guia.html`),
    h('seguridad', 'Cómo evitar estafas', 'Página con consejos para reconocer ofertas de trabajo falsas. Nunca hay que pagar por conseguir un empleo.', `${s}/seguridad.html`),
    h('empresas', 'Para empresas', 'Las empresas publican sus vacancias gratis y reciben las postulaciones directo.', `${s}/empresas.html`),
  ].filter((x) => x.url);
};

export function filtrar(vagas, f = {}) {
  const ps = palabras(f.cargo).map(norm).filter((p) => p.length > 1), slug = (f.enlace || '').match(/\/vacancia\/([^/?#]+)/)?.[1], ciudad = norm(f.ciudad), empresa = norm(f.empresa);
  if (slug) return vagas.filter((v) => v.slug === decodeURIComponent(slug));
  return vagas.filter((v) => (!ps.length || ps.every((p) => norm(v.title).includes(p))) && (!ciudad || (!soloRemota(v) && norm(v.city) === ciudad)) && (!f.area || v.area === f.area)
    && (!empresa || (!v.confidential && norm(v.company_name).includes(empresa))) && (!f.remoto || soloRemota(v) === (f.remoto === 'si')) && (!f.portugues || v.wants_portuguese));
}

// Elige las vacancias de cada publicación: que no hayan salido en ninguna de las redes pedidas, variando empresa y ciudad.
// usadas: { red: Set(ids) }. sirve(v): confirma que la página y la imagen ya están en el sitio.
export async function elegirVagas(vagas, accion, usadas, sirve, azar = Math.random) {
  const puntual = !!accion.filtros?.enlace;   // pidieron esa vacancia: vale aunque ya haya salido
  let lista = filtrar(vagas, accion.filtros).filter((v) => (puntual || !accion.redes.some((r) => usadas[r]?.has(v.id))) && (!accion.redes.includes('linkedin') || canPost({ ...v, status: 'published' })));
  const grupos = [], salidas = [], cantidad = puntual ? 1 : accion.cantidad;
  while (grupos.length < cantidad && lista.length) {
    const g = [];
    if (accion.por_post > 1) { for (const v of elegir(lista, 60)) { if (g.length >= accion.por_post) break; if (await sirve(v)) g.push(v); } if (!g.length) break; }
    else while (!g.length && lista.length) { const v = sortear(lista, salidas.slice(-4), azar); if (await sirve(v)) g.push(v); else lista = lista.filter((x) => x !== v); }
    if (!g.length) break;
    grupos.push(g); salidas.push(...g); lista = lista.filter((v) => !g.includes(v));
  }
  return grupos;
}

const html = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const conOrigen = (url, red, sitio) => (url.startsWith(sitio) ? `${url}?utm_source=${red}` : url);
const ETIQUETAS = '#Paraguay #Empleo #Vacancias #TrabajoEnParaguay';
export function textoAviso(a, hecho, red, sitio) {
  const url = conOrigen(hecho.url, red, sitio), llamado = a.llamado || 'Entrá acá';
  if (red === 'historia') return '';
  if (red === 'telegram') return [html(a.texto), '', `👉 <a href="${html(url)}">${html(llamado)}</a>`, '', html(FRASE)].join('\n');
  if (red === 'whatsapp') return [a.texto.replace(/[*_~`]/g, ''), '', `👉 ${llamado}: ${url}`, '', FRASE].join('\n');
  if (red === 'instagram') return [a.texto.replace(/#/g, ''), '', hecho.clave === 'instagram' ? '👉 Seguinos en @sebuscapy' : `👉 ${llamado}: entrá al enlace del perfil`, '', FRASE, '', ETIQUETAS].join('\n');
  return [a.texto, '', `👉 ${llamado}:`, url, '', FRASE, '', ETIQUETAS].join('\n');
}
// Texto y vacancias de una publicación con una o varias vacancias.
export function textoVagas(vagas, red, c) {
  const sitio = c.SITE_URL.replace(/\/$/, ''), una = vagas.length === 1, v = vagas[0];
  if (red === 'historia') return { texto: '', vagas: [v] };
  if (red === 'telegram') return una ? { texto: avulsaTelegram(v, sitio), vagas } : textoTelegram(vagas, sitio);
  if (red === 'whatsapp') return { texto: una ? avulsaWhatsapp(v, sitio, c.TELEGRAM_CANAL) : textoWhatsapp(vagas, sitio), vagas };
  if (red === 'instagram') { const l = vagas.slice(0, 5); return { texto: una ? textoInstagramSuelta(v) : textoInstagram(l), vagas: l }; }
  if (una) return { texto: linkedinPost(v, sitio), vagas };
  return { texto: ['Vacancias en Paraguay 👇', '', ...vagas.map((x) => `• ${soloRemota(x) ? titleWithPlace(x) : `${x.title} – ${placeName(x.city)}`}: ${sitio}/vacancia/${encodeURIComponent(x.slug)}/?utm_source=linkedin`), '', FRASE, `Más vacancias en todo el Paraguay: ${sitio}/`, '', RETIRO_VARIAS, '', ETIQUETAS].join('\n'), vagas };
}
export const destinos = (red, onde) => (['telegram', 'whatsapp'].includes(red) ? (onde === 'todo' ? ['canal', 'grupo'] : [onde]) : ['canal']);
// Hora de Paraguay (UTC-3, sin cambio de horario) escrita por el equipo. Pasada o a más de 14 días, no vale.
export function horaPedida(t, ahora = Date.now()) { if (!t) return null; const d = Date.parse(`${t}:00-03:00`); return d > ahora - 5 * 60e3 && d < ahora + 14 * 86400e3 ? new Date(d) : undefined; }
