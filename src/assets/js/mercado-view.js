// Retrato del mercado (mercado/): cuentas simples con las vacancias abiertas del sitio. Lo arma scripts/build.mjs en cada publicación.
import { esc, soloRemota, ciudadUrl, areaUrl, AREAS, SIN_CIUDAD, MIN_PAGINA, MODALITY, JORNADA } from './job-view.js';

const I = (s) => `<span data-i18n>${esc(s)}</span>`;
const contar = (jobs, clave) => { const m = new Map(); for (const j of jobs) { const k = clave(j); if (k) m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
const llano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Qué nombran los avisos que traen requisitos. Cada aviso cuenta una sola vez por tema.
const PEDIDOS = [
  ['Experiencia en el puesto', /experiencia/], ['Inglés', /\bingles\b|\benglish\b/], ['Título o estudios universitarios', /universitari|licenciad|ingenier[oi]a?\b|egresad|titulo de grado/],
  ['Secundaria concluida', /bachiller|secundari|educacion media/], ['Excel o informática', /\bexcel\b|ofimatica|informatica|paquete office|microsoft office/], ['Licencia de conducir', /licencia de conducir|registro de conducir/],
  ['Portugués', /\bportugues\b/], ['Movilidad propia', /movilidad propia|vehiculo propio/], ['Guaraní', /\bguarani\b(?!es)/],
];
const barras = (filas, max = filas[0]?.[1] || 1) => `<ol class="barras">${filas.map(([nombre, n, href, traducir, sufijo = '']) => {
  const txt = traducir ? I(nombre) : esc(nombre);
  return `<li><span class="b-nom">${href ? `<a href="${esc(href)}">${txt}</a>` : txt}</span><span class="b-pista" aria-hidden="true"><i style="width:${Math.max(2, Math.round((n / max) * 100))}%"></i></span><b>${n}${sufijo}</b></li>`;
}).join('')}</ol>`;
const caja = (titulo, dentro, nota = '') => `<section class="panel mercado-caja"><h2>${I(titulo)}</h2>${dentro}${nota ? `<p class="muted">${nota}</p>` : ''}</section>`;

export function mercadoBody(jobs, root, paginas = new Map(), hoy = new Date()) {
  const ciudades = contar(jobs, (j) => (soloRemota(j) || j.city === SIN_CIUDAD ? null : j.city));
  const empresas = contar(jobs, (j) => (j.confidential || /confidencial/i.test(j.company_name || '') ? null : j.company_name));
  const areas = contar(jobs, (j) => (AREAS.includes(j.area) ? j.area : 'Otros'));
  const nuevas = jobs.filter((j) => hoy - new Date(j.published_at) < 7 * 864e5).length;
  const conReq = jobs.filter((j) => j.requirements), pedidos = PEDIDOS.map(([n, re]) => [n, conReq.filter((j) => re.test(llano(`${j.requirements}`))).length]).filter(([, n]) => n >= conReq.length / 100).sort((a, b) => b[1] - a[1]);
  const pct = (n, total) => Math.round((n / total) * 100);
  const mod = contar(jobs, (j) => j.modality), jor = contar(jobs, (j) => j.jornada), nJor = jor.reduce((a, [, n]) => a + n, 0);
  const fecha = new Intl.DateTimeFormat('es-PY', { timeZone: 'America/Asuncion', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(hoy);
  const dato = (n, txt) => `<div class="stat"><span>${I(txt)}</span><b>${n}</b></div>`;
  return `
<section class="web-bg" style="background-color:#fff;border-bottom:1px solid var(--line)">
  <div class="wrap" style="padding-top:clamp(28px,4vw,56px);padding-bottom:28px">
    <nav class="crumbs" aria-label="Ruta" data-i18n-aria style="color:var(--muted)"><a href="${root}" style="color:var(--ink-2)">${I('Inicio')}</a> / ${I('Retrato del mercado')}</nav>
    <h1 style="margin-top:14px;max-width:820px;font-weight:800;font-size:clamp(30px,4.4vw,50px);line-height:1.05;letter-spacing:-.02em">${I('Quién contrata hoy en Paraguay, y dónde')}</h1>
    <p style="margin:14px 0 0;max-width:680px;font-size:17px;line-height:1.55;color:var(--ink-2)">${I('Estas cuentas salen de las vacancias abiertas en Se Busca PY. No son todas las del país, pero muestran hacia dónde mirar.')}</p>
    <p class="muted" style="margin:10px 0 0;font-size:14px">${I('Actualizado el')} ${esc(fecha)} ${I('(hora de Paraguay)')}</p>
  </div>
</section>
<div class="wrap" style="padding-top:28px;padding-bottom:72px">
  <div class="stats" style="margin-bottom:20px">${dato(jobs.length, 'Vacancias abiertas')}${dato(nuevas, 'Nuevas en 7 días')}${dato(empresas.length, 'Empresas con vacancias')}${dato(ciudades.length, 'Ciudades con vacancias')}</div>
  ${jobs.length ? `<div class="mercado">
    ${caja('Áreas con más vacancias', barras(areas.map(([a, n]) => [a, n, a !== 'Otros' && n >= MIN_PAGINA ? areaUrl(a, root) : `${root}vacancias.html?area=${encodeURIComponent(a)}`, true])))}
    ${ciudades.length ? caja('Ciudades con más vacancias', barras(ciudades.slice(0, 10).map(([c, n]) => [c, n, n >= MIN_PAGINA ? ciudadUrl(c, root) : `${root}vacancias.html?ciudad=${encodeURIComponent(c)}`])), I('No incluye las vacancias remotas.')) : ''}
    ${empresas.length ? caja('Empresas con más vacancias', barras(empresas.slice(0, 10).map(([e, n]) => [e, n, paginas.has(e) ? `${root}empresas/${paginas.get(e)}/` : `${root}vacancias.html?empresa=${encodeURIComponent(e)}`]))) : ''}
    ${pedidos.length && conReq.length >= 20 ? caja('Lo que más piden', barras(pedidos.map(([n, c]) => [n, pct(c, conReq.length), null, true, ' %']), 100), `${I('Sobre los avisos que dicen los requisitos:')} ${conReq.length}.`) : ''}
    ${caja('Dónde se trabaja', barras(mod.map(([k, n]) => [MODALITY[k], n, `${root}vacancias.html?mod=${k}`, true])))}
    ${nJor ? caja('Jornada', barras(jor.map(([k, n]) => [JORNADA[k], n, `${root}vacancias.html?jor=${k}`, true])), `${I('Avisos que dicen la jornada:')} ${nJor}.`) : ''}
  </div>` : ''}
  <p style="margin:28px 0 0"><a class="btn btn-orange" href="${root}vacancias.html">${I('Buscar vacancias')}</a> <a class="btn btn-line" href="${root}trabajo/">${I('Vacancias por ciudad y área')}</a></p>
</div>`;
}
