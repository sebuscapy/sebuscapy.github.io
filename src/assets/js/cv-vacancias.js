// Qué vacancias abiertas se parecen a un currículum. Todo se calcula en el navegador: al sitio solo se le piden las vacancias, iguales para todos.
import { norm } from './lib.js';
import { conceptos, ensenar, OFICIO } from './cv-oficios.js';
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


// ---------- estudios ----------
export const ESTUDIOS = { ninguno: 0, secundaria: 1, tecnico: 2, universitario_curso: 3, universitario: 4 };
// Lo que la persona estudió: el nivel más alto y si lo terminó.
export function nivelEstudios(est) {
  let max = null;
  for (const e of est || []) {
    const n = norm(`${e.puesto} ${e.lugar}`), curso = /curso|cursando|actual/.test(norm(e.hasta)) || /\b(en curso|cursando|em andamento|estudiante|\d(?:er|do|ro|to)? (?:ano|semestre)|inconclus|incomplet|trunco)\b/.test(n);
    const v = /\b(licenciad|licenciatura|lic\b|ingenier|engenhar|universi|universitari|facultad|faculdade|abogad|contador|medicina|arquitect|maestria|mestrado|posgrado|grado en|bacharel|administracao de empresas|psicolog|derecho|direito|economia)/.test(n) ? (curso ? 3 : 4)
      : /\b(tecnic|tecnolog|superior en)/.test(n) ? (curso ? 1 : 2) : /\b(bachiller|secundari|ensino medio|media completa|colegio|liceo)/.test(n) ? (curso ? 0 : 1) : null;
    if (v != null) max = Math.max(max ?? 0, v);
  }
  return max;
}
// Lo que pide la vacancia. Lo que «se valora» no cuenta como pedido. La ficha que hizo la IA manda; si no hay, se lee el texto.
export function estudiosPedidos(j, ficha) {
  if (ficha?.estudios && ficha.estudios in ESTUDIOS) return ESTUDIOS[ficha.estudios];
  let v = null;
  for (const l of norm(j.requirements).split(/[\n;]|\.\s/)) {
    if (/valora|deseable|preferente/.test(l)) continue;
    const secund = /\b(bachiller|secundari|ensenanza media|nivel medio)/.test(l);
    const x = !secund && /\b(estudiante|cursando|en curso|ultimos? anos?|estudios en)\b/.test(l) ? 3
      : /\b(titulo|egresad|graduad|licenciad|licenciatura|profesional universitari|formacion universitaria|estudios universitarios|ingenier[oa])\b/.test(l) && !/tecnico en|secundari|bachiller/.test(l) ? 4
        : /\b(formacion tecnica|estudios tecnicos|bachiller(?:ato)? tecnico|tecnico en|tecnicatura)\b/.test(l) ? 2 : secund ? 1 : null;
    if (x != null) v = Math.max(v ?? 0, x);
  }
  return v;
}
const carrerasPedidas = (j, ficha) => new Set([...(ficha?.carreras || []).flatMap((c) => conceptos(c)), ...norm(j.requirements).split('\n').filter((l) => /(titulo|egresad|licenciat|graduad|carrera|formacion|estudi|cursando)/.test(l)).flatMap((l) => conceptos(l))].filter((c) => OFICIO[c].area));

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
  // Cuántos años trabajó la persona en cada oficio, según las fechas; y de qué oficios hablan sus estudios.
  const porOficio = {}, anosEn = {}, estudio = new Set((d.est || []).flatMap((e) => conArea(conceptos(e.puesto))));
  for (const e of d.exp || []) for (const c of conArea([...new Set([...conceptos(e.puesto)])])) (porOficio[c] ||= []).push(e);
  for (const [c, l] of Object.entries(porOficio)) anosEn[c] = anosDeExperiencia(l);
  const idiomas = norm(`${d.idiomas || ''}\n${d.habilidades || ''}\n${(d.est || []).map((e) => e.puesto).join('\n')}`);
  const ciudad = (d.ciudad || '').trim();
  return { peso, areas, anosEn, estudio, estudios: nivelEstudios(d.est), fichas: fichas(todo), titulos: fichas([d.cargo, ...(d.exp || []).map((e) => e.puesto)].join(' ')),
    ingles: /\bingl|\benglish/.test(idiomas), inglesBasico: /\bingl\w*[^\n]{0,25}(basic|elemental|inicial|principiante)/.test(idiomas), portugues: d.idioma === 'pt' || /\bportug/.test(idiomas),
    ciudad: norm(ciudad), depto: deptoDe(ciudad), anos: anosDeExperiencia(d.exp || []), sirve: Object.keys(areas).length > 0 || fichas(d.cargo || '').size > 0 };
}

// Devuelve [{ j, puntos, mucho, motivos: [texto], avisos: [texto] }] de mayor a menor.
export function recomendar(d, vacancias, { max = 12, deptoDe = () => null, cerca = false, aprendido = null } = {}) {
  ensenar(aprendido?.palabras);
  const fichasIa = aprendido?.fichas || {}, afin = aprendido?.afinidad || {}, F = { lejos: 1, nivel: 1, estudios: 1, ...aprendido?.factores };
  const p = perfilDe(d, deptoDe); if (!p.sirve) return [];
  const textos = vacancias.map((j) => ({ j, f: fichasIa[j.slug] || null, t: fichas(`${j.title} ${(fichasIa[j.slug]?.equivalentes || []).join(' ')}`), x: fichas(texto(j)) })), df = new Map();
  for (const { t, x } of textos) for (const w of new Set([...t, ...x])) df.set(w, (df.get(w) || 0) + 1);
  const idf = (w) => Math.log((vacancias.length + 1) / ((df.get(w) || 0) + 0.5));
  const out = [];
  for (const { j, f, t, x } of textos) {
    const local = !soloRemota(j), misma = local && p.ciudad && norm(j.city) === p.ciudad, depto = local && !misma && p.depto && deptoDe(j.city) === p.depto;
    if (cerca && p.ciudad && !misma && !depto && j.modality !== 'remoto') continue;
    const cT = conceptos(j.title), delTitulo = conArea(cT), deIa = conArea((f?.oficios || []).filter((c) => OFICIO[c]));
    // Si el título no dice el oficio («Gestor», «Operador de Robot»), lo dice la ficha que hizo la IA leyendo el anuncio.
    const oficios = [...new Set([...delTitulo, ...(delTitulo.length ? deIa.slice(0, 1) : deIa)])], comunes = oficios.filter((c) => p.peso[c] >= 0.45);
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
    // Cruce 1, experiencia: los años en ese mismo oficio. Y lo que enseñaron las respuestas de la gente para ese par de oficios.
    const enOficio = Math.max(0, ...comunes.map((c) => p.anosEn[c] || 0)), fuerte = [...comunes].sort((a, b) => p.peso[b] - p.peso[a])[0];
    s += Math.min(enOficio, 5) * 1.4;
    if (fuerte) { const mio = Object.keys(p.peso).filter((c) => OFICIO[c].area).sort((a, b) => p.peso[b] - p.peso[a])[0]; s += Math.max(-10, Math.min(10, afin[`${mio}>${fuerte}`] || 0)); }
    // Cruce 2, estudios: si alcanza el nivel que piden y si la carrera es del tema.
    const pideEst = estudiosPedidos(j, f), carreras = carrerasPedidas(j, f), carrera = [...p.estudio].find((c) => carreras.has(c)) || [...p.estudio].find((c) => oficios.includes(c)) || null;
    let estudios = null;
    if (pideEst != null && pideEst > 0 && p.estudios != null) { if (p.estudios >= pideEst) { estudios = 'alcanza'; s += 3; } else { estudios = 'falta'; s -= Math.min((pideEst - p.estudios) * 5, 14) * F.estudios; } }
    if (carrera) { s += 7; estudios = estudios === 'falta' ? 'falta' : 'carrera'; }
    // Cruce 3, lugar.
    if (misma) s += 14; else if (depto) s += 8; else if (p.ciudad && local && j.city !== 'Ciudad no informada') s -= 12 * F.lejos;
    if (j.wants_portuguese) s += p.portugues ? 7 : -6;
    const pideIngles = enIngles(j) || /\bingles\b|\benglish\b/.test(norm(j.requirements));
    if (pideIngles && (!p.ingles || p.inglesBasico)) { s -= enIngles(j) ? 26 : /ingles[^\n]*(valora|deseable)|valora[^\n]*ingles/.test(norm(j.requirements)) ? 2 : 12; avisos.push('Puede pedir inglés'); }
    const pide = anosPedidos(j) ?? f?.anos ?? null; let masAlto = false;   // un puesto de mando para quien todavía no tuvo uno
    if (pide != null && pide > 0 && p.anos != null && pide > p.anos + 0.5) { s -= Math.min((pide - p.anos) * 4, 20) * F.nivel; avisos.push(`pide ${pide}`); } else if (pide && p.anos == null) { avisos.push(`pide ${pide}`); s -= Math.min(pide * 2, 12); }
    if (/\b(senior|sr|gerente|director|head|principal|jefe|jefa|manager)\b/.test(norm(j.title)) && !p.peso.jefatura) { s -= (p.anos ?? 0) >= 5 ? 4 : 14; masAlto = true; }
    else if (/\b(supervisor|supervisora|coordinador|lider|encargad|responsable)/.test(norm(j.title)) && !p.peso.jefatura && (p.anos ?? 0) < 5) { s -= 10; masAlto = true; }
    if ((j.jornada === 'pasantia' || /pasant|intern\b|trainee/.test(norm(j.title))) && (p.anos ?? 0) > 4) s -= 15;
    const nombres = [...new Set([...comunes, ...conArea(conceptos(texto(j))).filter((c) => p.peso[c] >= 0.45)])].sort((a, b) => p.peso[b] - p.peso[a]).slice(0, 3);
    if (nombres.length) motivos.push(...nombres.map((c) => OFICIO[c].nombre)); else if (area) motivos.push(j.area);
    out.push({ j, puntos: Math.round(s), mucho: s >= 66 && mejor >= 0.6 && !masAlto && estudios !== 'falta', motivos, avisos, lugar: misma ? 'ciudad' : depto ? 'depto' : soloRemota(j) ? 'remoto' : p.ciudad && j.city !== 'Ciudad no informada' ? 'lejos' : null,
      experiencia: enOficio && fuerte ? { oficio: OFICIO[comunes.find((c) => p.anosEn[c] === enOficio) || fuerte].nombre, anos: enOficio } : null, estudios: estudios && { que: estudios, pide: pideEst, carrera: carrera && OFICIO[carrera].nombre },
      par: fuerte ? { perfil: Object.keys(p.peso).filter((c) => OFICIO[c].area).sort((a, b) => p.peso[b] - p.peso[a])[0], vaga: fuerte } : null });
  }
  out.sort((a, b) => b.puntos - a.puntos || String(b.j.published_at).localeCompare(String(a.j.published_at)));
  const porEmpresa = {}, vistos = new Set();
  return out.filter((r) => r.puntos >= 36).filter(({ j }) => {
    const e = norm(companyLabel(j)), clave = `${norm(j.title)}|${e}|${j.city}`;
    if (vistos.has(clave)) return false; vistos.add(clave);
    porEmpresa[e] = (porEmpresa[e] || 0) + 1; return j.confidential || porEmpresa[e] <= 3;
  }).slice(0, max);
}
