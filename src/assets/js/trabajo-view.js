// Páginas por ciudad y por área (trabajo/…). Sin dependencias del navegador: las arma scripts/build.mjs en cada publicación.
import { esc, jobCard, soloRemota, ciudadUrl, areaUrl, AREAS, SIN_CIUDAD, MIN_PAGINA } from './job-view.js';

const I = (s) => `<span data-i18n>${esc(s)}</span>`;
export const EN_PAGINA = 30;   // el resto se ve en el buscador, con filtros
const agrupar = (jobs, clave) => { const m = new Map(); for (const j of jobs) { const k = clave(j); if (k) m.set(k, [...(m.get(k) || []), j]); } return [...m].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])); };
const ciudadDe = (j) => (soloRemota(j) || j.city === SIN_CIUDAD ? null : j.city);

// Lista de páginas que corresponden hoy: cada ciudad y cada área con tres vacancias o más, y las remotas.
export function paginasTrabajo(jobs) {
  const pags = [
    ...agrupar(jobs, ciudadDe).map(([nombre, lista]) => ({ tipo: 'ciudad', nombre, lista, ruta: ciudadUrl(nombre) })),
    { tipo: 'ciudad', nombre: 'Remoto', lista: jobs.filter((j) => j.modality === 'remoto'), ruta: ciudadUrl('Remoto') },
    ...agrupar(jobs, (j) => (AREAS.includes(j.area) && j.area !== 'Otros' ? j.area : null)).map(([nombre, lista]) => ({ tipo: 'area', nombre, lista, ruta: areaUrl(nombre) })),
  ];
  return pags.filter((p) => p.lista.length >= MIN_PAGINA);
}
export const tituloTrabajo = (p) => (p.nombre === 'Remoto' ? 'Trabajo remoto desde Paraguay | Se Busca PY' : p.tipo === 'ciudad' ? `Vacancias de trabajo en ${p.nombre}, Paraguay | Se Busca PY` : `Vacancias de ${p.nombre} en Paraguay | Se Busca PY`);
export function descripcionTrabajo(p) {
  const n = p.lista.length, emp = agrupar(p.lista, (j) => (j.confidential || /confidencial/i.test(j.company_name || '') ? null : j.company_name)).slice(0, 3).map(([e]) => e);
  const donde = p.nombre === 'Remoto' ? 'vacancias para trabajar desde casa' : p.tipo === 'ciudad' ? `vacancias abiertas en ${p.nombre}` : `vacancias abiertas de ${p.nombre}`;
  return `${n} ${donde}${emp.length ? `, entre ellas de ${emp.join(', ')}` : ''}. Postularte es gratis. Se actualiza varias veces al día.`;
}
const chips = (arr) => `<div class="chips">${arr.join('')}</div>`;
const chip = (href, nombre, n, traducir) => `<a class="chip-pill" href="${esc(href)}">${traducir ? I(nombre) : esc(nombre)} <span class="muted" style="font-weight:500">${n}</span></a>`;
const cabecera = (root, migas, h1, extra = '') => `
<section class="web-bg" style="background-color:#fff;border-bottom:1px solid var(--line);position:relative;overflow:hidden">
  <div class="glow deco" aria-hidden="true" style="width:520px;height:520px;right:-140px;top:-200px;background:radial-gradient(circle,rgba(247,103,7,.18),rgba(12,133,153,.10) 50%,transparent 72%)"></div>
  <div class="wrap" style="padding-top:clamp(28px,4vw,56px);padding-bottom:28px;position:relative">
    <nav class="crumbs" aria-label="Ruta" data-i18n-aria style="color:var(--muted)"><a href="${root}" style="color:var(--ink-2)">${I('Inicio')}</a> / ${migas}</nav>
    <h1 style="margin-top:14px;font-weight:800;font-size:clamp(30px,4.4vw,50px);line-height:1.05;letter-spacing:-.02em">${h1}</h1>${extra}
  </div>
</section>`;

export function trabajoBody(p, todas, root) {
  const esCiudad = p.tipo === 'ciudad', n = p.lista.length, remoto = p.nombre === 'Remoto';
  const filtro = `${root}vacancias.html?${esCiudad ? 'ciudad' : 'area'}=${encodeURIComponent(p.nombre)}`;
  const h1 = remoto ? I('Trabajo remoto desde Paraguay') : esCiudad ? `${I('Vacancias en')} ${esc(p.nombre)}` : `${I('Vacancias de')} ${I(p.nombre)}`;
  const dentro = (esCiudad ? agrupar(p.lista, (j) => j.area) : agrupar(p.lista, (j) => ciudadDe(j) || (soloRemota(j) ? 'Remoto' : null))).slice(0, 8)
    .map(([k, l]) => chip(`${filtro}&${esCiudad ? 'area' : 'ciudad'}=${encodeURIComponent(k)}`, k, l.length, esCiudad || k === 'Remoto'));
  const otras = todas.filter((x) => x !== p && x.tipo === p.tipo).slice(0, 12).map((x) => chip(root + x.ruta, x.nombre, x.lista.length, !esCiudad || x.nombre === 'Remoto'));
  const cruz = todas.filter((x) => x.tipo !== p.tipo).slice(0, 12).map((x) => chip(root + x.ruta, x.nombre, x.lista.length, esCiudad || x.nombre === 'Remoto'));
  return `${cabecera(root, `<a href="${root}trabajo/" style="color:var(--ink-2)">${I('Ciudades y áreas')}</a> / <span${esCiudad && !remoto ? '' : ' data-i18n'}>${esc(p.nombre)}</span>`, h1, `
    <p class="muted" id="conteo" aria-live="polite" style="margin:12px 0 18px;font-size:16px;font-weight:600">${n} ${I('vacancias abiertas')}</p>
    ${chips(dentro)}`)}
<div class="wrap" style="padding-top:28px;padding-bottom:72px">
  <div id="lista" data-tipo="${p.tipo}" data-nombre="${esc(p.nombre)}">${p.lista.slice(0, EN_PAGINA).map((j) => jobCard(j, root)).join('')}</div>
  <p style="text-align:center;margin:22px 0 0"><a class="btn btn-dark" href="${esc(filtro)}">${I(n > EN_PAGINA ? 'Ver todas y filtrar' : 'Abrir en el buscador')}</a></p>
  ${otras.length ? `<h2 style="font-weight:800;font-size:24px;margin:48px 0 14px">${I(esCiudad ? 'Otras ciudades con vacancias' : 'Otras áreas')}</h2>${chips(otras)}` : ''}
  ${cruz.length ? `<h2 style="font-weight:800;font-size:24px;margin:36px 0 14px">${I(esCiudad ? 'Vacancias por área' : 'Vacancias por ciudad')}</h2>${chips(cruz)}` : ''}
</div>`;
}
export function indiceTrabajoBody(todas, root, empresas = []) {
  const grupo = (tipo, tit) => { const l = todas.filter((p) => p.tipo === tipo); return l.length ? `<h2 style="font-weight:800;font-size:26px;margin:0 0 14px">${I(tit)}</h2><div style="margin-bottom:40px">${chips(l.map((x) => chip(root + x.ruta, x.nombre, x.lista.length, tipo === 'area' || x.nombre === 'Remoto')))}</div>` : ''; };
  return `${cabecera(root, I('Ciudades y áreas'), I('Vacancias por ciudad y por área'), `
    <p style="margin:14px 0 0;max-width:640px;font-size:17px;line-height:1.55;color:var(--ink-2)">${I('Elegí una ciudad o un área y mirá todo lo que está abierto hoy. La lista se actualiza sola.')}</p>`)}
<div class="wrap" style="padding-top:32px;padding-bottom:56px">${grupo('ciudad', 'Por ciudad')}${grupo('area', 'Por área')}${empresas.length ? `<h2 style="font-weight:800;font-size:26px;margin:0 0 14px">${I('Por empresa')}</h2><div style="margin-bottom:40px">${chips(empresas.map((e) => chip(`${root}empresas/${e.slug}/`, e.name, e.jobs.length)))}</div>` : ''}<a class="btn btn-dark" href="${root}mercado/">${I('Ver el retrato del mercado')}</a> <a class="btn btn-line" href="${root}ciudades.html">${I('Ver las 263 ciudades')}</a></div>`;
}
export const migasLd = (p, site) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
  { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${site}/` }, { '@type': 'ListItem', position: 2, name: 'Ciudades y áreas', item: `${site}/trabajo/` },
  ...(p ? [{ '@type': 'ListItem', position: 3, name: p.nombre, item: `${site}/${p.ruta}` }] : [])] });
