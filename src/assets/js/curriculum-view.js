// Empresas que reciben currículums sin publicar vacancias: arma la lista de enviar-curriculum.html (se usa al compilar).
import { esc } from './lib.js';
import { companySlug } from './job-view.js';

export const RUBROS = {
  finanzas: ['Bancos, finanzas y seguros', '#0C6B7A'],
  salud: ['Salud y farmacia', '#C2255C'],
  comercio: ['Supermercados y tiendas', '#C2410C'],
  vehiculos: ['Vehículos y maquinaria', '#5F3DC4'],
  industria: ['Industria, alimentos y agro', '#166534'],
  obras: ['Construcción, energía y transporte', '#1E3470'],
  servicios: ['Educación y servicios', '#92400E'],
};
export const ASUNTO = 'Currículum para futuras vacantes (vía Se Busca PY)';
export const mailto = (correo) => `mailto:${correo}?subject=${encodeURIComponent(ASUNTO)}`;

const i18n = (s) => `<span data-i18n>${esc(s)}</span>`;

// Revisa la lista al compilar: un enlace o correo mal escrito no debe llegar al sitio.
export function revisar(lista) {
  const ids = new Set();
  for (const e of lista) {
    const id = companySlug(e.empresa);
    if (ids.has(id)) throw new Error(`empresas-curriculum: ${e.empresa} está repetida`);
    ids.add(id);
    if (!RUBROS[e.rubro]) throw new Error(`empresas-curriculum: rubro desconocido en ${e.empresa}`);
    if (!e.formulario && !e.correo) throw new Error(`empresas-curriculum: ${e.empresa} no tiene formulario ni correo`);
    if (e.formulario && !/^https:\/\/[^\s"<>]+$/.test(e.formulario)) throw new Error(`empresas-curriculum: enlace inválido en ${e.empresa}`);
    if (e.correo && !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(e.correo)) throw new Error(`empresas-curriculum: correo inválido en ${e.empresa}`);
    if (!e.nota_es !== !e.nota_pt) throw new Error(`empresas-curriculum: falta una traducción de la nota de ${e.empresa}`);
  }
  return lista;
}

export function curriculumCards(lista) {
  return [...lista].sort((a, b) => a.empresa.localeCompare(b.empresa, 'es')).map((e) => {
    const [rubro, color] = RUBROS[e.rubro];
    const correoPrincipal = !e.formulario;
    return `<li class="cv-card" id="${companySlug(e.empresa)}" data-rubro="${e.rubro}" data-empresa="${esc(e.empresa)}">
  <div class="cv-top"><span class="avatar" style="background:${color};color:#fff" aria-hidden="true">${esc(e.empresa[0])}</span><div><h3>${esc(e.empresa)}</h3><span class="muted" data-i18n>${esc(rubro)}</span></div></div>
  ${e.nota_es ? `<p class="cv-nota"><span data-only="es">${esc(e.nota_es)}</span><span data-only="pt" lang="pt-BR">${esc(e.nota_pt)}</span></p>` : ''}
  <div class="cv-acciones">${e.formulario ? `<a class="btn btn-orange btn-sm" href="${esc(e.formulario)}" target="_blank" rel="noopener nofollow" data-cv>${i18n(e.boton || 'Abrir el formulario')}<span class="sr-only"> ${esc(e.empresa)}</span></a>` : ''}${e.correo ? `<a class="btn ${correoPrincipal ? 'btn-orange' : 'btn-line'} btn-sm" href="${esc(mailto(e.correo))}" data-cv data-correo="${esc(e.correo)}">${i18n('Enviar por correo')}<span class="sr-only"> ${esc(e.empresa)}</span></a>` : ''}<button class="btn btn-line btn-sm cv-compartir" type="button" data-compartir>${i18n('Compartir')}<span class="sr-only"> ${esc(e.empresa)}</span></button></div>
</li>`;
  }).join('\n');
}

export const rubroChips = (lista) => Object.entries(RUBROS).filter(([k]) => lista.some((e) => e.rubro === k))
  .map(([k, [nombre]]) => `<button class="chip" type="button" data-filtro="${k}" aria-pressed="false" data-i18n>${esc(nombre)}</button>`).join('');
