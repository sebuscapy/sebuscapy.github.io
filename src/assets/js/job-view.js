// Presentación de una vacancia. Sin dependencias del navegador: también la usa scripts/build.mjs.
import { salaryLabel } from './salary.js';
import { canalesVacancia } from './canales.js';
// Solo enlaces web o de correo: cualquier otro esquema (javascript:, data:…) se anula.
export const safeHref = (u) => (/^(https?:\/\/|mailto:)/i.test(String(u ?? '').trim()) ? String(u).trim() : '#');
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = (s) => s;

export const MODALITY = { presencial: 'Presencial', hibrido: 'Híbrido', remoto: 'Remoto' };
export const JORNADA = { completo: 'Tiempo completo', medio: 'Medio tiempo', temporal: 'Temporal o por temporada', pasantia: 'Pasantía' };
export const DOCS = {
  acepta_extranjeros: { label: 'Acepta extranjeros', long: 'Acepta extranjeros con radicación en trámite', cls: 'tag-teal' },
  ayuda_tramites: { label: 'Ayuda con trámites', long: 'La empresa ayuda con los trámites de residencia', cls: 'tag-violet' },
  cedula_py: { label: 'Pide cédula paraguaya', long: 'Pide cédula de identidad paraguaya', cls: '' },
  no_especifica: null,
};
export const AREAS = ['Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila', 'Salud', 'Educación', 'Construcción', 'Gastronomía y turismo', 'Otros'];
const LOCK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

// Vacancias cuyo anuncio original no dice la ciudad: se guardan con este valor y se pueden filtrar aparte.
export const SIN_CIUDAD = 'Ciudad no informada';
export const cityLabel = (city, t = id) => (city === SIN_CIUDAD ? t(SIN_CIUDAD) : city);
// Lugar para frases como «Vendedor en …» (títulos, LinkedIn): nunca «en Ciudad no informada».
export const placeName = (city) => (city === SIN_CIUDAD ? 'Paraguay' : city);

// Vacancias remotas reunidas de otros sitios: la fuente les pone una ciudad cualquiera (casi siempre Asunción), así que
// se muestran como «Remoto». Las que publica una empresa conservan la ciudad que eligió.
export const esPublica = (j) => (j.source ? j.source === 'daily' : !j.verified);
export const soloRemota = (j) => j.modality === 'remoto' && esPublica(j);
export const jobPlace = (j, t = id) => (soloRemota(j) ? t('Remoto') : cityLabel(j.city, t));
export const jobText = (j) => (soloRemota(j) ? j.description.replace(` en ${j.city}, con trabajo remoto`, ', con trabajo remoto') : j.description);
// «Vendedor en Luque», «Diseñador (remoto)»
export const titleWithPlace = (j) => (soloRemota(j) ? (/remot[oea]/i.test(j.title) ? j.title : `${j.title} (remoto)`) : `${j.title} en ${placeName(j.city)}`);
// Si el aviso original no dice el salario no se puede afirmar que sea «a convenir».
export const noSalary = (j) => (esPublica(j) ? 'Salario no informado' : 'Salario a convenir');
// Google pide la descripción completa del puesto en JobPosting: los resúmenes cortos con enlace a otro sitio no llevan datos estructurados.
export function hasFullDescription(j) {
  if (/^https:\/\/himalayas\.app\//.test(j.apply_url || '')) return false;   // Himalayas no permite llevar sus avisos a Google Empleos
  const largo = `${j.description || ''} ${j.requirements || ''}`.trim().length;
  return esPublica(j) ? largo >= 300 && !/(publicada en LinkedIn\. Los detalles completos|las funciones, los requisitos y la postulación están en el anuncio original)/.test(j.description || '') : largo >= 100;
}

export function companyLabel(j, t = id) {
  if (j.confidential) return t('Empresa confidencial verificada');
  return j.company_name || t('Empresa');
}
// Ícono de cada área: [fondo, color, dibujo]. La tarjeta de cada vacancia muestra el ícono de su área.
export const AREA_ICONS = {
  'Compras y logística': ['#FFE8D6', '#C2410C', 'M3 4h2l2.4 11h10.2L20 7H6.2 M7.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M15.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0'],
  'Ventas': ['#FBE4EC', '#A61E4D', 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z M7.5 7.5h.01'],
  'Administración': ['#ECE6FB', '#5F3DC4', 'M7 4h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M9 9h6 M9 13h6 M9 17h4'],
  'Atención al cliente': ['#E3F4F6', '#0C6B7A', 'M4 15v-3a8 8 0 0 1 16 0v3 M4 15h3v5H5a1 1 0 0 1-1-1z M20 15h-3v5h2a1 1 0 0 0 1-1z'],
  'Tecnología': ['#E5EBFA', '#1E3A8A', 'M8 8l-4 4 4 4 M16 8l4 4-4 4 M13.5 5l-3 14'],
  'Producción y maquila': ['#FFF1CC', '#8F5A00', 'M3 21V10l6 4v-4l6 4V5h6v16z M7 17h2 M12 17h2 M17 17h2'],
  'Salud': ['#FDE8E8', '#C81E1E', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'],
  'Educación': ['#E6F4EA', '#2B7A3D', 'M22 10L12 5 2 10l10 5 10-5z M6 12v5c3 2 9 2 12 0v-5'],
  'Construcción': ['#FFEFD9', '#B45309', 'M2 18h20 M4 18v-2a8 8 0 0 1 16 0v2 M10 9V5h4v4'],
  'Gastronomía y turismo': ['#FDECE6', '#B5381A', 'M6 3v7a2 2 0 0 0 4 0V3 M8 10v11 M17 21V3c-2.2 0-3.5 3-3.5 7.5H17'],
  'Otros': ['#EEF1F7', '#3D4760', 'M4 8h16v11H4z M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2 M4 13h16'],
};
export function areaIcon(area, size = '46%') {
  const [bg, fg, d] = AREA_ICONS[area] || AREA_ICONS.Otros;
  return { bg, svg: `<svg style="width:${size};height:${size}" viewBox="0 0 24 24" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` };
}
export function avatar(j) {
  if (j.confidential) return `<span class="avatar" style="background:#10204A">${LOCK}</span>`;
  const { bg, svg } = areaIcon(j.area);
  return `<span class="avatar" style="background:${bg}" aria-hidden="true">${svg}</span>`;
}
// Fecha de publicación en el sitio, en hora de Paraguay: DD/MM/AAAA (ej. 11/12/2026).
const PY_DATE = (() => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }); } catch { return null; } })();
export function whenLabel(iso) {
  if (!iso) return '';
  const pub = new Date(iso);
  if (isNaN(pub)) return '';
  const ymd = PY_DATE ? PY_DATE.format(pub) : new Date(pub - 3 * 3600000).toISOString().slice(0, 10);
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}
export function expiresLabel(iso, t = id) {
  const d = Math.ceil((new Date(iso) - Date.now()) / 86400000);
  if (d <= 0) return t('Vence hoy');
  if (d === 1) return t('Vence mañana');
  return `${t('Vence en')} ${d} ${t('días')}`;
}
export function jobUrl(j, root = '') { return `${root}vacancia/${encodeURIComponent(j.slug)}/`; }
// Página pública de cada empresa verificada (empresas/<nombre>/), con todas sus vacancias abiertas.
// La misma función arma la dirección en el sitio generado, en la vacancia y en el panel de la empresa.
export function companySlug(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'empresa';
}
export const hasCompanyPage = (j) => !!(j.verified && !j.confidential && j.company_name);
// Empresas de otras fuentes con tres vacancias o más: también tienen página, con el aviso de que no es la oficial.
export const tienePagina = (j) => hasCompanyPage(j) || !!j.pagina_empresa;
export function companyUrl(name, root = '') { return `${root}empresas/${companySlug(name)}/`; }

// Las tarjetas que arma scripts/build.mjs salen en español: estas marcas dejan que applyI18n() las pase al portugués.
// Las que arma el navegador ya llegan traducidas por t() y no las necesitan.
const marca = (t) => (t === id ? ' data-i18n' : '');
const frase = (t, texto) => (t === id ? ` data-i18n-frase="${esc(texto)}"` : '');
const lugarSuelto = (j) => (soloRemota(j) ? '{Remoto}' : j.city === SIN_CIUDAD ? `{${SIN_CIUDAD}}` : j.city);

export function jobRow(j, root = '', t = id) {
  const doc = DOCS[j.documents], m = marca(t);
  return `<a class="job-row" href="${jobUrl(j, root)}">${avatar(j)}
    <span class="job-main"><strong>${esc(j.title)}</strong><span${frase(t, `${companyLabel(j)}, ${lugarSuelto(j)}`)}>${esc(companyLabel(j, t))}, ${esc(jobPlace(j, t))}</span></span>
    <span class="tags">${j.wants_portuguese ? `<span class="tag tag-teal"${m}>${esc(t('Pide portugués'))}</span>` : ''}${doc ? `<span class="tag ${doc.cls}"${m}>${esc(t(doc.label))}</span>` : ''}<span class="tag"${m}>${esc(t(MODALITY[j.modality]))}</span></span>
    <span class="when">${esc(whenLabel(j.published_at, t))}</span></a>`;
}

export function jobCard(j, root = '', t = id) {
  const doc = DOCS[j.documents], m = marca(t), dias = Math.ceil((new Date(j.expires_at) - Date.now()) / 86400000);
  return `<a class="job-card" href="${jobUrl(j, root)}">${avatar(j)}
    <span class="job-main"><strong style="font-size:19px">${esc(j.title)}</strong><span>${esc(companyLabel(j, t))}</span>
      <span class="meta"><span${frase(t, lugarSuelto(j))}>${esc(jobPlace(j, t))}</span>${soloRemota(j) ? '' : `<span${m}>${esc(t(MODALITY[j.modality]))}</span>`}${JORNADA[j.jornada] ? `<span${m}>${esc(t(JORNADA[j.jornada]))}</span>` : ''}<span${j.salary ? (m && ` data-salary="${esc(j.salary)}"`) : m}>${esc(j.salary ? salaryLabel(j.salary, t) : t(noSalary(j)))}</span><span${dias > 1 ? frase(t, `{Vence en} ${dias} {días}`) : m}>${esc(expiresLabel(j.expires_at, t))}</span></span>
      <span class="tags"><span class="tag"${m}>${esc(t(j.area))}</span>${j.wants_portuguese ? `<span class="tag tag-teal"${m}>${esc(t('Pide portugués'))}</span>` : ''}${doc ? `<span class="tag ${doc.cls}"${m}>${esc(t(doc.label))}</span>` : ''}${j.verified ? `<span class="tag tag-ok"${m}>${esc(t('Publicada por la empresa'))}</span>` : `<span class="tag tag-orange"${frase(t, `{Fuente}: ${j.source_name || ''}`)}>${esc(t('Fuente'))}: ${esc(j.source_name || '')}</span>`}</span>
    </span><span class="when">${esc(whenLabel(j.published_at, t))}</span></a>`;
}

// Vacancias parecidas: misma área, misma ciudad (o las dos remotas) y palabras del cargo en común. Como mucho dos por empresa.
const VACIAS = new Set(['para', 'con', 'del', 'las', 'los', 'una', 'and', 'the', 'remoto', 'remota', 'senior', 'junior', 'paraguay', 'turno', 'zona']);
const palabras = (s) => new Set(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !VACIAS.has(w)).map((w) => w.slice(0, 7)));
export function parecidas(j, jobs, max = 4) {
  const mias = palabras(j.title), remota = soloRemota(j), porEmpresa = {};
  return jobs.filter((x) => x.slug !== j.slug).map((x) => {
    const comunes = [...palabras(x.title)].filter((w) => mias.has(w)).length;
    const lugar = remota || soloRemota(x) ? (remota && soloRemota(x) ? 2 : 0) : x.city === j.city && j.city !== SIN_CIUDAD ? 3 : 0;
    const tema = (x.area === j.area && j.area !== 'Otros' ? 3 : 0) + Math.min(comunes, 2) * 2;
    return { x, p: tema || lugar === 3 ? tema + lugar : 0 };
  }).filter((r) => r.p >= 3).sort((a, b) => b.p - a.p || String(b.x.published_at).localeCompare(String(a.x.published_at)))
    .filter(({ x }) => { const e = x.confidential ? x.slug : companyLabel(x); porEmpresa[e] = (porEmpresa[e] || 0) + 1; return porEmpresa[e] <= 2; })
    .slice(0, max).map((r) => r.x);
}
export function parecidasBody(lista, root = '', titulo = 'Vacancias parecidas') {
  return lista.length ? `<section class="wrap" id="parecidas" style="padding-top:0;padding-bottom:64px"><h2 class="sec-title" style="margin-bottom:16px">${I(titulo)}</h2><div class="panel job-rows">${lista.map((x) => jobRow(x, root)).join('')}</div></section>` : '';
}
// Páginas por ciudad y por área (trabajo/<ciudad>/ y trabajo/area/<área>/): existen con tres vacancias o más.
export const MIN_PAGINA = 3;
export const ciudadUrl = (city, root = '') => `${root}trabajo/${companySlug(city)}/`;
export const areaUrl = (area, root = '') => `${root}trabajo/area/${companySlug(area)}/`;

const subjectOf = (j) => `Postulación: ${j.title} (vía Se Busca PY)`;
// Si la empresa dejó preguntas, el mensaje sale armado con ellas para que la persona solo complete las respuestas.
const preguntas = (j) => (Array.isArray(j.preguntas) ? j.preguntas.filter(Boolean).slice(0, 3) : []);
export const mensajePostulacion = (j) => (preguntas(j).length ? `Hola, me postulo al puesto de «${j.title}», que vi en Se Busca PY.\n\n${preguntas(j).map((p, i) => `${i + 1}. ${p}\nR: `).join('\n\n')}\n\nMi nombre: ` : '');
const mailHref = (j) => `mailto:${encodeURIComponent(j.apply_email).replace(/%40/g, '@')}?subject=${encodeURIComponent(subjectOf(j))}${preguntas(j).length ? `&body=${encodeURIComponent(mensajePostulacion(j).replace(/\n/g, '\r\n'))}` : ''}`;
export function isLinkedIn(url) {
  try { return /(^|\.)linkedin\.com$/i.test(new URL(url).hostname); } catch { return false; }
}
// Vacancias que solo dan un número: el botón abre una conversación de WhatsApp (sin mensaje armado).
export function isWhatsApp(url) {
  try { return /(^|\.)(wa\.me|whatsapp\.com)$/i.test(new URL(url).hostname); } catch { return false; }
}
// Número paraguayo en cualquier formato («0982 173 213», «+595 982...», «982173213») → «595982173213».
export function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '595' + d.slice(1);
  else if (d.length === 9 && d.startsWith('9')) d = '595' + d;
  return /^[1-9]\d{10,14}$/.test(d) ? d : null;
}
export const waLink = (phone) => { const n = waNumber(phone); return n ? `https://wa.me/${n}` : null; };
const waHref = (j) => (j.apply_whatsapp ? `https://wa.me/${j.apply_whatsapp}${preguntas(j).length ? `?text=${encodeURIComponent(mensajePostulacion(j))}` : ''}` : null);
// Solo WhatsApp (o un enlace wa.me): la página explica cómo escribir.
const soloWhatsApp = (j) => !j.apply_email && (!j.apply_url ? !!j.apply_whatsapp : isWhatsApp(j.apply_url));
const applyLabel = (j) => (isWhatsApp(j.apply_url) ? 'Postularme por WhatsApp' : isLinkedIn(j.apply_url) ? 'Postularme en LinkedIn' : esPublica(j) ? 'Ver el anuncio y postularme' : 'Postularme en el sitio de la empresa');
// Sin JavaScript el botón sigue funcionando: abre el correo o, si no hay, el enlace.
export function applyHref(j) { return j.apply_email ? mailHref(j) : j.apply_url || waHref(j); }

// Ventana «Postularme»: muestra el correo de la empresa y, si lo hay, el enlace de LinkedIn o de su sitio.
function applyDialog(j, company) {
  if (!j.apply_email) return '';
  const to = encodeURIComponent(j.apply_email), su = encodeURIComponent(subjectOf(j)), cu = preguntas(j).length ? `&body=${encodeURIComponent(mensajePostulacion(j))}` : '';
  const webmail = [
    ['mail-gmail', 'Abrir en Gmail', `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}${cu}`],
    ['', 'Abrir en Outlook.com', `https://outlook.live.com/mail/0/deeplink/compose?to=${to}&subject=${su}${cu}`],
    ['', 'Abrir en Yahoo Mail', `https://compose.mail.yahoo.com/?to=${to}&subject=${su}${cu}`],
  ];
  return `<dialog id="d-postular" aria-labelledby="t-postular" style="width:min(520px,92vw);border:0;border-radius:18px;padding:24px;color:#10204A">
  <div style="display:flex;flex-direction:column;gap:14px">
    <div><h2 id="t-postular" style="margin:0;font-size:22px;font-weight:800">${esc(j.title)}</h2><p class="muted" style="margin:4px 0 0">${esc(company)}, ${esc(soloRemota(j) ? 'Remoto' : placeName(j.city))}</p></div>
    <div style="background:#FFF1E6;border:1px solid #FDBA74;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:8px">
      <span style="font-size:14px;font-weight:600">${I('Enviá tu currículum a este correo')}</span>
      <strong id="correo" style="font-size:18px;overflow-wrap:anywhere;user-select:all">${esc(j.apply_email)}</strong>
      <button class="btn btn-dark btn-sm" type="button" id="copiar-correo" style="align-self:flex-start">${I('Copiar correo')}</button>
      <span style="font-size:13px;color:#7C2D12">${I('Asunto sugerido')}: ${esc(subjectOf(j))}</span>
    </div>
    <div class="mail-options">${webmail.map(([cls, label, href]) => `<a class="btn btn-line ${cls}" href="${esc(safeHref(href))}" target="_blank" rel="noopener nofollow">${I(label)}</a>`).join('')}<a class="btn btn-line mail-app" href="${esc(safeHref(mailHref(j)))}">${I('Abrir mi app de correo')}</a></div>
    <p class="muted solo-pc" style="margin:0;font-size:13px">${I('«Mi app de correo» abre el programa de correo de tu computadora, como Outlook.')}</p>
    <p class="muted solo-cel" style="margin:0;font-size:13px">${I('En el celular conviene usar tu app de correo: las otras opciones pueden abrir solo la bandeja de entrada.')}</p>
    ${j.apply_url ? `<div style="border-top:1px solid #EEF1F7;padding-top:14px;display:flex;flex-direction:column;gap:8px"><span style="font-size:14px;font-weight:600">${I('También podés postularte por acá')}</span><a class="btn btn-line" style="align-self:flex-start" href="${esc(safeHref(j.apply_url))}" target="_blank" rel="noopener nofollow">${I(isWhatsApp(j.apply_url) ? 'Escribir por WhatsApp' : isLinkedIn(j.apply_url) ? 'Ver la vacancia en LinkedIn' : applyLabel(j))}</a></div>` : ''}
    ${j.apply_whatsapp ? `<div style="border-top:1px solid #EEF1F7;padding-top:14px;display:flex;flex-direction:column;gap:8px"><span style="font-size:14px;font-weight:600">${I('También podés escribir por WhatsApp')}</span><a class="btn btn-wa" style="align-self:flex-start" href="${esc(safeHref(waHref(j)))}" target="_blank" rel="noopener nofollow" data-apply-extra>${I('Escribir por WhatsApp')}</a></div>` : ''}
    <p style="margin:0;font-size:13px;font-weight:600;color:#9A3412">${I('Nunca pagues para postularte.')}</p>
    <form method="dialog"><button class="btn btn-line btn-sm">${I('Volver a la vacancia')}</button></form>
  </div>
</dialog>`;
}

// Datos estructurados para Google (JobPosting)
export function jobJsonLd(j, siteUrl) {
  const data = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: j.title,
    description: `<p>${esc(j.description).replace(/\n/g, '<br>')}</p>${j.requirements ? `<p>${esc(j.requirements).replace(/\n/g, '<br>')}</p>` : ''}`,
    datePosted: (j.published_at || new Date().toISOString()).slice(0, 10),
    validThrough: j.expires_at,
    hiringOrganization: j.confidential || !j.company_name ? { '@type': 'Organization', name: 'confidential' } : { '@type': 'Organization', name: j.company_name, ...(j.company_website ? { sameAs: j.company_website } : {}) },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', ...(j.city !== SIN_CIUDAD ? { addressLocality: j.city } : {}), ...(j.department ? { addressRegion: j.department } : {}), addressCountry: 'PY' } },
    directApply: false,
    url: `${siteUrl}/vacancia/${j.slug}/`,
  };
  if (JORNADA[j.jornada]) data.employmentType = { completo: 'FULL_TIME', medio: 'PART_TIME', temporal: 'TEMPORARY', pasantia: 'INTERN' }[j.jornada];
  if (soloRemota(j)) delete data.jobLocation; // remota sin ciudad real: alcanza con el país de quien se postula
  if (j.modality === 'remoto') { data.jobLocationType = 'TELECOMMUTE'; data.applicantLocationRequirements = { '@type': 'Country', name: 'Paraguay' }; }
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

const I = (txt) => `<span data-i18n>${esc(txt)}</span>`;
const ICO = (d, c = '#C5CDE2') => `<svg style="flex:0 0 auto" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const P_PIN = 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z M12 7.5a2.5 2.5 0 1 0 0.01 0';
const P_BAG = 'M4 8h16v12H4z M9 8V5h6v3';
const P_MONEY = 'M12 3v18 M16 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7';
const P_DOC = 'M4 5h16v14H4z M8 10h4 M8 14h8 M15 9.5a1.5 1.5 0 1 0 0.01 0';
const P_CLOCK = 'M12 3a9 9 0 1 0 0.01 0 M12 7v5l3 2';
const P_CHECK = 'M5 12l4 4 10-10';

// Cuerpo completo de la página de una vacancia (lo usan la compilación y el navegador)
export function jobPageBody(j, root, rosette = '') {
  const doc = DOCS[j.documents];
  const reqs = (j.requirements || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const company = j.confidential ? 'Empresa confidencial' : (j.company_name || 'Empresa');
  const pubDate = j.published_at ? new Date(j.published_at).toLocaleDateString('es-PY', { day: 'numeric', month: 'long' }) : '';
  const expDate = new Date(j.expires_at).toLocaleDateString('es-PY', { day: 'numeric', month: 'long' });
  return `
<section class="job-hero grain web-dark">
  <div class="glow" aria-hidden="true" style="width:520px;height:520px;right:-80px;top:-200px;background:radial-gradient(circle,rgba(247,103,7,.22),transparent 70%)"></div>
  ${rosette ? `<svg viewBox="0 0 600 600" width="460" aria-hidden="true" style="position:absolute;right:-140px;top:-120px;opacity:.16">${rosette}</svg>` : ''}
  <div style="max-width:1200px;margin:0 auto;position:relative">
    <nav class="crumbs" aria-label="Ruta" data-i18n-aria><a href="${root}">${I('Inicio')}</a> / <a href="${root}vacancias.html?area=${encodeURIComponent(j.area)}">${I(j.area)}</a> / <span>${esc(j.title)}</span></nav>
    <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
      ${avatar(j).replace('class="avatar"', 'class="avatar" style="flex-basis:64px;height:64px;font-size:28px;border-radius:18px"').replace(/style="([^"]*)" style="/, 'style="$1;')}
      <div style="flex:1;min-width:240px"><h1>${esc(j.title)}</h1>
        <p style="margin:8px 0 0;font-size:16px;color:#D6DEEE">${esc(company)}${pubDate ? `, <span data-i18n>publicada el</span> <span data-date="${esc(j.published_at)}">${esc(pubDate)}</span>` : ''}, <span data-i18n>vence el</span> <span data-date="${esc(j.expires_at)}">${esc(expDate)}</span></p></div>
    </div>
    <div class="facts-row">
      ${soloRemota(j) ? '' : `<span class="fact">${ICO(P_PIN)}${j.city === SIN_CIUDAD ? `${I(SIN_CIUDAD)}: ${I('consultá la ubicación en el anuncio original')}` : `${esc(j.city)}${j.department ? `, ${esc(j.department)}` : ''}`}</span>`}
      <span class="fact">${ICO(P_BAG)}${I(MODALITY[j.modality])}</span>
      ${JORNADA[j.jornada] ? `<span class="fact">${ICO(P_CLOCK)}${I(JORNADA[j.jornada])}</span>` : ''}
      <span class="fact">${ICO(P_MONEY)}${j.salary ? `<span data-salary="${esc(j.salary)}">${esc(j.salary)}</span>` : I(noSalary(j))}</span>
      ${doc ? `<span class="fact">${ICO(P_DOC)}${I(doc.label)}</span>` : ''}
      <span class="fact" data-expires="${esc(j.expires_at)}">${ICO(P_CLOCK)}<span class="exp-label">${esc(expiresLabel(j.expires_at))}</span></span>
    </div>
  </div>
</section>
<div class="job-body">
  <article class="panel">
    <div class="tags"><span class="tag">${I(j.area)}</span>${j.wants_portuguese ? `<span class="tag tag-teal">${I('Pide portugués')}</span>` : ''}${j.verified ? `<span class="tag tag-ok">✓ ${I('Publicada por la empresa')}</span>` : `<span class="tag tag-orange">${I('Vacancia pública reunida por Se Busca PY')}</span>`}</div>
    <h2>${I('Sobre el puesto')}</h2>
    <div class="prose">${esc(jobText(j))}</div>
    ${reqs.length ? `<h2>${I('Requisitos')}</h2><ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px;font-size:16px">${reqs.map((r) => `<li style="display:flex;gap:10px">${ICO(P_CHECK, '#16A34A')}<span>${esc(r)}</span></li>`).join('')}</ul>` : ''}
    ${doc ? `<h2>${I('Documentos')}</h2><div class="docs-box">${ICO(P_DOC, '#0C6B7A')}<span style="display:flex;flex-direction:column;gap:4px;font-size:15px;line-height:1.55"><strong>${I(doc.long)}</strong><a href="${root}guia.html?situacion=ext" style="font-weight:600">${I('Qué documentos necesitás')}</a></span></div>` : ''}
    ${preguntas(j).length ? `<h2>${I('La empresa pregunta')}</h2><ol class="preguntas">${preguntas(j).map((p) => `<li>${esc(p)}</li>`).join('')}</ol><p class="muted" style="margin:8px 0 0;font-size:14px">${I(j.apply_email || j.apply_whatsapp ? 'Al postularte, el mensaje ya sale con estas preguntas para que las respondas.' : 'Respondé estas preguntas al postularte.')}</p>` : ''}
    <h2>${I('Cómo postularse')}</h2>
    <p style="margin:0 0 16px;font-size:15px;color:#3D4760">${soloWhatsApp(j) ? `${I('Se abre una conversación de WhatsApp con el número del anuncio. Presentate, contá para qué puesto escribís y preguntá cómo enviar tu currículum.')} <strong style="color:#9A3412">${I('Nunca pagues nada para postularte.')}</strong>` : j.verified ? I('Enviás tu currículum directo a la empresa. Se Busca PY no recibe ni guarda currículums.') : I('Esta vacancia fue publicada en otro sitio. Te postulás en la fuente original.')}</p>
    <div class="apply-bar">
      <a class="btn btn-orange" id="postular" style="flex:1 1 240px;min-height:52px" href="${esc(safeHref(applyHref(j)))}" target="_blank" rel="noopener nofollow" data-job="${esc(j.id)}">${I(j.apply_email ? 'Postularme' : j.apply_url ? applyLabel(j) : 'Postularme por WhatsApp')}</a>
      ${j.apply_whatsapp && (j.apply_email || j.apply_url) ? `<a class="btn btn-wa" style="flex:0 1 auto;min-height:52px" href="${esc(safeHref(waHref(j)))}" target="_blank" rel="noopener nofollow" data-apply-extra>${I('Escribir por WhatsApp')}</a>` : ''}
    </div>
    <div class="mia-barra" id="mia" data-title="${esc(j.title)}" data-empresa="${esc(company)}" data-lugar="${esc(jobPlace(j))}"><button class="btn btn-line btn-sm" type="button" data-mia="guardada" aria-pressed="false">${I('Guardar')}</button><button class="btn btn-line btn-sm" type="button" data-mia="postulada" aria-pressed="false">${I('Ya me postulé')}</button><a href="${root}mis-vacancias.html" data-i18n>Mis vacancias guardadas</a></div>
    ${!j.verified && j.source_name ? `<p class="muted" style="font-size:13px;margin:12px 0 0"><span data-i18n>Fuente</span>: ${j.source_url ? `<a href="${esc(safeHref(j.source_url))}" target="_blank" rel="noopener nofollow">${esc(j.source_name)}</a>` : esc(j.source_name)}</p>` : ''}
    ${!j.verified ? `<div class="retiro-box" style="margin:10px 0 0;font-size:13px;color:#5B6478"><span data-i18n>¿Esta vacancia es suya y prefiere que no la publiquemos?</span> <button type="button" id="abrir-retiro" style="background:none;border:0;padding:0;font:inherit;color:#0C6B7A;font-weight:700;text-decoration:underline;cursor:pointer" data-i18n>Solicitar el retiro</button><div id="retiro"></div></div>` : ''}
    ${canalesVacancia()}
    <div style="margin-top:22px;padding-top:20px;border-top:1px solid #EEF1F7;display:flex;flex-wrap:wrap;gap:10px;align-items:center">
      <span style="font-size:15px;font-weight:600;margin-right:4px" data-i18n>¿Conocés a alguien para este puesto?</span>
      <a class="btn btn-wa" id="compartir-wa" href="#" target="_blank" rel="noopener">${I('Compartir por WhatsApp')}</a>
      <button class="btn btn-line" type="button" id="copiar">${I('Copiar enlace')}</button>
    </div>
  </article>
  <aside>
    <div class="panel" style="padding:22px;display:flex;flex-direction:column;gap:12px">
      <h2 style="margin:0;font-size:18px" data-i18n>Sobre la empresa</h2>
      <div style="display:flex;gap:12px;align-items:center">${avatar(j)}<span><strong>${esc(company)}</strong><br>${j.verified ? `<small style="color:#166534;font-weight:600">✓ ${I(j.confidential ? 'Verificada por Se Busca PY' : 'Empresa verificada')}</small>` : `<small class="muted">${I('Información de la fuente original')}</small>`}</span></div>
      ${j.company_industry ? `<span class="muted" style="font-size:14px">${esc(j.company_industry)}</span>` : ''}
      ${j.company_website ? `<a href="${esc(safeHref(j.company_website))}" target="_blank" rel="noopener nofollow" style="font-weight:600;font-size:14px">${I('Sitio web de la empresa')}</a>` : ''}
      ${tienePagina(j) ? `<a href="${companyUrl(j.company_name, root)}" style="font-weight:600;font-size:14px">${I('Ver todas las vacancias de esta empresa')}</a>` : ''}
    </div>
    <div class="safe-box">
      <div style="display:flex;gap:12px">${ICO('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M12 8v5 M12 16h.01', '#C2410C')}<span><strong style="display:block;margin-bottom:4px;font-size:15px" data-i18n>Postularse es gratis</strong><span data-i18n>Ninguna empresa debe cobrarte para postularte, para una entrevista ni por un curso.</span> <a href="${root}seguridad.html" style="font-weight:700;color:#9A3412" data-i18n>Cómo evitar estafas</a></span></div>
      <div id="denuncia"><button class="btn btn-danger btn-sm" type="button" id="abrir-denuncia" data-i18n>Denunciar esta vacancia</button></div>
    </div>
    <div class="panel" style="padding:20px;display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;gap:10px;align-items:center"><svg width="24" height="24" viewBox="0 0 24 24" fill="#0A66C2" aria-hidden="true"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg><strong style="font-size:16px" data-i18n>Vacancias nuevas todos los días</strong></div>
      <span style="font-size:14px;color:#3D4760;line-height:1.55" data-i18n>Seguí a Se Busca PY en LinkedIn y enterate primero.</span>
      <a class="btn btn-li btn-sm" href="https://www.linkedin.com/company/sebuscapy/" target="_blank" rel="noopener" style="align-self:flex-start"><span data-i18n>Seguir en LinkedIn</span></a>
    </div>
    <div class="band grain" style="border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:8px;position:relative">
      <strong style="font-family:var(--display);font-size:18px" data-i18n>¿Venís de otro país?</strong>
      <span style="font-size:14px;color:#C5CDE2;line-height:1.55" data-i18n>Mirá qué documentos necesitás para trabajar en Paraguay.</span>
      <a href="${root}guia.html?situacion=ext" style="color:#FFA94D;font-weight:700;font-size:14px" data-i18n>Leer la guía</a>
    </div>
  </aside>
</div>
${applyDialog(j, company)}`;
}

// Página pública de la empresa: encabezado y lista de vacancias (el navegador actualiza la lista al abrir).
export function companyPageBody(name, jobs, root, url, publica = false) {
  const first = jobs[0] || {};
  const n = jobs.length;
  const wa = `https://wa.me/?text=${encodeURIComponent(`Vacancias de ${name} en Se Busca PY: ${url}`)}`;
  return `
<section class="web-bg" style="background-color:#fff;border-bottom:1px solid var(--line);position:relative;overflow:hidden">
  <div class="glow deco" aria-hidden="true" style="width:520px;height:520px;right:-140px;top:-200px;background:radial-gradient(circle,rgba(247,103,7,.18),rgba(12,133,153,.10) 50%,transparent 72%)"></div>
  <div class="wrap" style="padding-top:clamp(28px,4vw,56px);padding-bottom:28px;position:relative">
    <nav class="crumbs" aria-label="Ruta" data-i18n-aria style="color:var(--muted)"><a href="${root}" style="color:var(--ink-2)">${I('Inicio')}</a> / <a href="${root}vacancias.html" style="color:var(--ink-2)">${I('Vacancias')}</a> / <span>${esc(name)}</span></nav>
    <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-top:14px">
      <span class="avatar" style="flex-basis:64px;height:64px;border-radius:18px;background:#10204A;color:#fff;font-family:var(--display);font-weight:800;font-size:28px" aria-hidden="true">${esc((String(name).match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase())}</span>
      <div style="flex:1;min-width:240px">
        <h1 style="font-weight:800;font-size:clamp(30px,4.4vw,50px);line-height:1.05;letter-spacing:-.02em">${esc(name)}</h1>
        <p style="margin:8px 0 0;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;font-size:15px">
          ${publica ? `<span class="tag tag-orange">${I('Vacancias reunidas de anuncios públicos')}</span>` : `<span class="tag tag-ok">✓ ${I('Empresa verificada por Se Busca PY')}</span>`}
          ${first.company_industry ? `<span class="muted">${esc(first.company_industry)}</span>` : ''}
          ${first.company_website ? `<a href="${esc(safeHref(first.company_website))}" target="_blank" rel="noopener nofollow" style="font-weight:600">${I('Sitio web de la empresa')}</a>` : ''}
        </p>
      </div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:22px">
      <p class="muted" id="conteo" aria-live="polite" style="margin:0 12px 0 0;font-size:15px;font-weight:600">${n} ${I(n === 1 ? 'vacancia abierta' : 'vacancias abiertas')}</p>
      <a class="btn btn-wa btn-sm" href="${esc(safeHref(wa))}" target="_blank" rel="noopener">${I('Compartir por WhatsApp')}</a>
      <button class="btn btn-line btn-sm" type="button" id="copiar">${I('Copiar enlace')}</button>
    </div>
  </div>
</section>
<div class="wrap" style="padding-top:28px;padding-bottom:72px">
  ${publica ? `<div class="alert alert-warn" style="margin-bottom:18px"><span>${I('Esta no es la página oficial de la empresa: la armó Se Busca PY con anuncios públicos.')} ${I('¿Es tu empresa?')} <a href="${root}empresa/registro.html" style="font-weight:700">${I('Publicá gratis con tus propios datos')}</a>.</span></div>` : ''}
  <div id="lista" data-empresa="${esc(name)}"${publica ? ' data-publica="1"' : ''}>${jobs.map((j) => jobCard(j, root)).join('')}</div>
  <div id="vacio" class="empty" ${n ? 'hidden' : ''}><strong data-i18n>Esta empresa no tiene vacancias abiertas en este momento</strong><a class="btn btn-dark" href="${root}vacancias.html" data-i18n>Ver todas las vacancias</a></div>
</div>`;
}
