// Qué vacancias abiertas se parecen a un currículum. Todo se calcula en el navegador: al sitio solo se le piden las vacancias, iguales para todos.
import { norm } from './lib.js';
import { conceptos, OFICIO } from './cv-oficios.js';
import { anosDeExperiencia } from './cv-entender.js';
import { soloRemota, companyLabel } from './job-view.js';

const VACIAS = new Set('para con del las los una uno que por sus sin mas como the and for with you our are will em com dos das nos nas uma seu sua anos ano empresa empresas persona personas trabajo trabajar trabalho trabalhar busca puesto vacancia vacancias vaga paraguay asuncion experiencia experiencias conocimiento conocimientos manejo nivel area areas tareas funciones minimo minima modalidad presencial remoto remota hibrido tiempo completo capacidad habilidad habilidades equipo anuncio original linkedin detalles completos postulacion publicada estan esta este desde hasta entre otros otras titulo universitario universidad estudiante egresado egresada carrera carreras afines valora valorara excluyente disponibilidad disponible inmediata buena buen bueno dominio sobre todo tambien cargo encargara seleccionada incluyen diarias brindar realizar responsable actual ciudad este lunes viernes horario actividades'.split(' '));
const tallo = (w) => (w.length > 7 ? w.slice(0, w.length > 9 ? 7 : 6) : w.length > 4 ? w.replace(/s$/, '').replace(/[oa]$/, '') : w);   // «cajera» y «cajeros» valen lo mismo
const fichas = (s) => new Set(norm(s).split(/[^a-z0-9+#.]+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter((w) => (w.length > 2 || /^[a-z]{2}$/.test(w) && ['bi', 'qa', 'ux', 'ui', 'ti'].includes(w)) && !VACIAS.has(w) && !/^\d+$/.test(w)).map(tallo));
const GENERICO = /(publicada en LinkedIn\. Los detalles completos|las funciones, los requisitos y la postulación están en el anuncio original)/;
const texto = (j) => `${GENERICO.test(j.description || '') ? '' : j.description || ''}\n${j.requirements || ''}`;
// Sin área propia, estos oficios solo dicen el nivel: «Auxiliar» no alcanza para decir que dos puestos se parecen.
const conArea = (ids) => ids.filter((x) => OFICIO[x].area);
const INGLES = /\b(the|and|manager|engineer|developer|specialist|senior|lead|head of|success|sales|remote|analyst|officer|associate|intern|writer|assistant|representative)\b/gi;
const enIngles = (j) => (j.title.match(INGLES) || []).length >= 2 || (soloRemota(j) && /^[\x00-\x7f]+$/.test(j.title) && (j.title.match(INGLES) || []).length > 0);
const NUM = { un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, diez: 10 };
export function anosPedidos(j) {
  const n = norm(texto(j)); let min = null;
  for (const m of n.matchAll(/\b(\d{1,2}|un|uno|dos|tres|cuatro|cinco|seis|siete|ocho|diez)\+?\s*(?:(?:a|o|-|y)\s*\d{1,2}\s*)?(?:\(\d+\)\s*)?(?:anos?)\b(?! de edad| cumplidos| o mas de edad)/g)) {
    const antes = n.slice(Math.max(0, m.index - 90), m.index).split(/[\n.;]/).pop(), cerca = antes + n.slice(m.index, m.index + 60).split(/[\n.;]/)[0];
    if (!/(experiencia|trayectoria|antecedentes)/.test(cerca) || /hasta\s*$|valora|deseable/.test(antes)) continue;
    const v = NUM[m[1]] ?? +m[1]; if (v <= 15) min = Math.max(min ?? 0, v);
  }
  return min;
}

export function perfilDe(d, deptoDe = () => null) {
  const peso = {};   // oficio → cuánto pesa
  const sumar = (s, p) => { for (const c of conceptos(s || '')) peso[c] = Math.max(peso[c] || 0, p); };
  sumar(d.cargo, 1);
  (d.exp || []).forEach((e, i) => { sumar(e.puesto, i < 2 ? 0.85 : 0.6); sumar(e.detalle, 0.45); });
  (d.est || []).forEach((e) => sumar(e.puesto, 0.55));
  // Sin cargo ni experiencia (primer empleo), lo que cuenta de sí es lo único que hay.
  const sinTrabajo = !d.cargo && !(d.exp || []).length;
  sumar(d.perfil, sinTrabajo ? 0.9 : 0.45); sumar(d.habilidades, 0.45);
  const areas = {};
  for (const [c, p] of Object.entries(peso)) { const a = OFICIO[c].area; if (a) areas[a] = Math.max(areas[a] || 0, p); }
  const todo = [d.cargo, d.perfil, d.habilidades, ...(d.exp || []).flatMap((e) => [e.puesto, e.detalle]), ...(d.est || []).map((e) => e.puesto)].join('\n');
  const idiomas = norm(`${d.idiomas || ''}\n${d.habilidades || ''}\n${(d.est || []).map((e) => e.puesto).join('\n')}`);
  const ciudad = (d.ciudad || '').trim();
  return { peso, areas, fichas: fichas(todo), titulos: fichas([d.cargo, ...(d.exp || []).map((e) => e.puesto)].join(' ')),
    ingles: /\bingl|\benglish/.test(idiomas), inglesBasico: /\bingl\w*[^\n]{0,25}(basic|elemental|inicial|principiante)/.test(idiomas), portugues: d.idioma === 'pt' || /\bportug/.test(idiomas),
    ciudad: norm(ciudad), depto: deptoDe(ciudad), anos: anosDeExperiencia(d.exp || []), sirve: Object.keys(areas).length > 0 || fichas(d.cargo || '').size > 0 };
}

// Devuelve [{ j, puntos, mucho, motivos: [texto], avisos: [texto] }] de mayor a menor.
export function recomendar(d, vacancias, { max = 12, deptoDe = () => null, cerca = false } = {}) {
  const p = perfilDe(d, deptoDe); if (!p.sirve) return [];
  const textos = vacancias.map((j) => ({ j, t: fichas(j.title), x: fichas(texto(j)) })), df = new Map();
  for (const { t, x } of textos) for (const w of new Set([...t, ...x])) df.set(w, (df.get(w) || 0) + 1);
  const idf = (w) => Math.log((vacancias.length + 1) / ((df.get(w) || 0) + 0.5));
  const out = [];
  for (const { j, t, x } of textos) {
    const local = !soloRemota(j), misma = local && p.ciudad && norm(j.city) === p.ciudad, depto = local && !misma && p.depto && deptoDe(j.city) === p.depto;
    if (cerca && p.ciudad && !misma && !depto && j.modality !== 'remoto') continue;
    const cT = conceptos(j.title), oficios = conArea(cT), comunes = oficios.filter((c) => p.peso[c] >= 0.45);
    const nivel = cT.filter((c) => !OFICIO[c].area && p.peso[c] >= 0.55);
    const mejor = Math.max(0, ...comunes.map((c) => p.peso[c]));
    const enTitulo = [...t].filter((w) => p.titulos.has(w) && !['senior', 'junior'].includes(w));
    const palabras = [...x].filter((w) => p.fichas.has(w)), suma = palabras.reduce((a, w) => a + idf(w), 0);
    const area = j.area !== 'Otros' ? p.areas[j.area] || 0 : 0;
    // El oficio manda; las palabras en común y el área completan.
    let s = mejor * 42 + Math.min(comunes.length - 1, 2) * (comunes.length > 1 ? 4 : 0) + Math.min(nivel.length, 2) * (mejor || area ? 5 : 0)
      + Math.min(enTitulo.reduce((a, w) => a + idf(w), 0) * 2.2, 18) + Math.min(suma * 0.9, 18) + area * 14;
    if (!mejor && !(area >= 0.85 && (nivel.length || palabras.length >= 3)) && !(enTitulo.length >= 2)) continue;
    if (oficios.length && !mejor) s *= 0.7;   // el título pide otro oficio
    const avisos = [], motivos = [];
    if (misma) s += 14; else if (depto) s += 8; else if (p.ciudad && local && j.city !== 'Ciudad no informada') s -= 12;
    if (j.wants_portuguese) s += p.portugues ? 7 : -6;
    const pideIngles = enIngles(j) || /\bingles\b|\benglish\b/.test(norm(j.requirements));
    if (pideIngles && (!p.ingles || p.inglesBasico)) { s -= enIngles(j) ? 26 : /ingles[^\n]*(valora|deseable)|valora[^\n]*ingles/.test(norm(j.requirements)) ? 2 : 12; avisos.push('Puede pedir inglés'); }
    const pide = anosPedidos(j); let masAlto = false;   // un puesto de mando para quien todavía no tuvo uno
    if (pide != null && pide > 0 && p.anos != null && pide > p.anos + 0.5) { s -= Math.min((pide - p.anos) * 4, 20); avisos.push(`pide ${pide}`); } else if (pide && p.anos == null) { avisos.push(`pide ${pide}`); s -= Math.min(pide * 2, 12); }
    if (/\b(senior|sr|gerente|director|head|principal|jefe|jefa|manager)\b/.test(norm(j.title)) && !p.peso.jefatura) { s -= (p.anos ?? 0) >= 5 ? 4 : 14; masAlto = true; }
    else if (/\b(supervisor|supervisora|coordinador|lider|encargad|responsable)/.test(norm(j.title)) && !p.peso.jefatura && (p.anos ?? 0) < 5) { s -= 10; masAlto = true; }
    if ((j.jornada === 'pasantia' || /pasant|intern\b|trainee/.test(norm(j.title))) && (p.anos ?? 0) > 4) s -= 15;
    const nombres = [...new Set([...comunes, ...conArea(conceptos(texto(j))).filter((c) => p.peso[c] >= 0.45)])].sort((a, b) => p.peso[b] - p.peso[a]).slice(0, 3);
    if (nombres.length) motivos.push(...nombres.map((c) => OFICIO[c].nombre)); else if (area) motivos.push(j.area);
    out.push({ j, puntos: Math.round(s), mucho: s >= 62 && mejor >= 0.6 && !masAlto, motivos, avisos, lugar: misma ? 'ciudad' : depto ? 'depto' : null });
  }
  out.sort((a, b) => b.puntos - a.puntos || String(b.j.published_at).localeCompare(String(a.j.published_at)));
  const porEmpresa = {}, vistos = new Set();
  return out.filter((r) => r.puntos >= 36).filter(({ j }) => {
    const e = norm(companyLabel(j)), clave = `${norm(j.title)}|${e}|${j.city}`;
    if (vistos.has(clave)) return false; vistos.add(clave);
    porEmpresa[e] = (porEmpresa[e] || 0) + 1; return j.confidential || porEmpresa[e] <= 3;
  }).slice(0, max);
}
