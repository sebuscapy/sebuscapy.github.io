// Del texto de un currículum a los campos del formulario. Sin dependencias del navegador: se prueba con testes/cv.mjs.
// Trabaja con reglas, no con inteligencia artificial: por eso puede correr gratis en el dispositivo de la persona.
// Lo que no se entiende queda vacío o en el detalle; la persona siempre revisa antes de usarlo.
import { norm } from './lib.js';
import { conceptos } from './cv-oficios.js';

const MAX = { nombre: 80, cargo: 80, telefono: 40, correo: 120, ciudad: 80, enlace: 160, perfil: 700, habilidades: 800, idiomas: 400, referencias: 600 };
const MAX_FILA = { exp: { puesto: 80, lugar: 100, desde: 30, hasta: 30, detalle: 700 }, est: { puesto: 100, lugar: 100, desde: 30, hasta: 30 } };
export const MAX_FILAS = 8;

// ---------- títulos de las secciones ----------
const SECCION = {
  perfil: 'perfil presentacion resumen resumo apresentacao objetivo objetivos objective summary profile sobremi sobremim sobreeu acercademi quiensoy quemsou aboutme about',
  exp: 'experiencia experiencias experience trayectoria trajetoria antecedentes historial historico employment empleos empregos',
  est: 'educacion educacao education formacion formacao estudio estudios academicos academica academico escolaridad escolaridade curso cursos capacitacion capacitaciones capacitacao certificacion certificaciones certificacoes certificado certificados certifications seminarios talleres diplomados titulos',
  habilidades: 'habilidad habilidades habilidade conocimiento conocimientos conhecimento conhecimentos competencia competencias aptitudes aptitud aptidoes destrezas skills skill herramientas ferramentas informatica fortalezas cualidades qualidades qualificacoes software',
  idiomas: 'idioma idiomas lenguas linguas languages language',
  referencias: 'referencia referencias references',
  datos: 'datos dados contacto contactos contato contatos contact informacionpersonal informacoespessoais',
  otros: 'intereses interesses hobbies hobby pasatiempos logros conquistas voluntariado disponibilidad disponibilidade anexos proyectos projetos publicaciones publicacoes observaciones observacoes expectativa pretension pretensao',
};
const CLAVE = new Map(Object.entries(SECCION).flatMap(([k, v]) => v.split(' ').map((w) => [w, k])));
const RELLENO = new Set('y e de del da do das dos la el los las en em a o mis mi meus minhas laboral laborales laborais labor profesional profesionales profissional profissionais personal personales pessoal pessoais trabajo trabajos trabalho realizado realizados realizadas realizada cursados cursadas complementario complementarios complementaria complementarias complementares complementar extracurriculares tecnico tecnicos tecnicas tecnica blandas duras digitales digital generales clave chave adquiridos principales otros otras outros outras adicional adicionales adicionais relevante relevantes work professional history academic soft hard key salarial horaria informacion informacoes informaciones carrera basica basicos sociales programas and of laborativa anteriores anterior cursos superior superiores universitarios universitaria secundarios'.split(' '));
const JUNTAS = [['sobre mi', 'sobremi'], ['sobre mim', 'sobremim'], ['sobre eu', 'sobreeu'], ['acerca de mi', 'acercademi'], ['quien soy', 'quiensoy'], ['quem sou', 'quemsou'], ['about me', 'aboutme'], ['informacion personal', 'informacionpersonal'], ['informacion de contacto', 'contacto'], ['informacoes pessoais', 'informacoespessoais']];

export function titulo(s) {
  let x = norm(s).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!x || x.length > 60) return null;
  for (const [a, b] of JUNTAS) x = x.replace(new RegExp(`(^| )${a}( |$)`), `$1${b}$2`);
  const ws = x.split(' ');
  if (ws.length > 7) return null;
  const k = ws.map((w) => CLAVE.get(w)).find(Boolean);
  return k && ws.every((w) => CLAVE.has(w) || RELLENO.has(w)) ? k : null;
}

// ---------- limpieza ----------
const VINETA = /^\s*(?:[•●▪■◦○·‣⁃∙➢➤►▶✓✔❖◆♦※*»]|[-–—+](?=\s)|o(?=\s{2,}))\s*/u;
// «E X P E R I E N C I A   L A B O R A L» (letras separadas por diseño) → «EXPERIENCIA LABORAL»
function juntar(s) {
  const p = s.trim().split(/\s+/);
  if (p.length < 5 || p.filter((w) => w.length === 1).length < p.length * 0.8) return s;
  return s.trim().split(/\s{2,}|\t/).map((w) => w.replace(/\s/g, '')).join(' ');
}
function preparar(texto) {
  return String(texto || '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200b-\u200f\ufeff\u00ad\ue000-\uf8ff]/g, (c) => (c >= '\ue000' && c <= '\uf8ff' ? '•' : '')).replace(/\u00a0/g, ' ')
    .split('\n').map((l) => {
      const vineta = VINETA.test(l), t = juntar(l.replace(VINETA, '')).replace(/[ ]*\t[ \t]*/g, '\t').replace(/ {2,}/g, ' ').replace(/^[\t ]+|[\t ]+$/g, '');
      return { t, vineta };
    }).filter((l) => l.t && !/^[\W_]+$/u.test(norm(l.t)) && !/^(pagina |page )?\d{1,2}( ?(de|of|\/) ?\d{1,2})?$/i.test(norm(l.t)));
}
const plano = (s) => s.replace(/\t/g, ' ').trim();
const limpio = (s) => String(s || '').replace(/\t/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,;:|–—\-./(]+|[\s,;:|–—\-/(]+$/g, '').replace(/\(\s*\)/g, '').trim();
const SIGLAS = /^(SA|SRL|SAECA|EAS|LTDA|SNPP|SINAFOCAL|SENAI|SENAC|UNA|UCA|UNI|UNE|IPS|MEC|BNF|ANDE|ESSAP|COPACO|CDE|TI|IT|RRHH|II|III|IV|USA|PDV|CRM|ERP|SAP)$/;
const MENORES = new Set('de del la las los y e da do das dos en'.split(' '));
export function mayusculas(s) {
  if (!/[A-ZÁÉÍÓÚÑÃÕÇ]{3}/.test(s) || /[a-záéíóúñãõç]{2}/.test(s)) return s;   // solo lo que vino TODO EN MAYÚSCULAS
  const ws = s.split(' ');
  if (ws.length === 1 && (s.length <= 5 || SIGLAS.test(s))) return s;
  return ws.map((w) => (SIGLAS.test(w.replace(/[.,]/g, '')) ? w : w.toLowerCase())).map((w, i) => (i && MENORES.has(w) ? w : w.replace(/(^|[-'’(/.])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()))).join(' ');
}
const frase = (s) => (/[A-ZÁÉÍÓÚÑÃÕÇ]{3}/.test(s) && !/[a-záéíóúñãõç]{2}/.test(s) && s.length > 12 ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
function cortar(s, max) {
  if (s.length <= max) return s;
  const x = s.slice(0, max), p = Math.max(x.lastIndexOf('. '), x.lastIndexOf('\n'));
  return (p > max * 0.5 ? x.slice(0, p + 1) : x.slice(0, x.lastIndexOf(' ') > 0 ? x.lastIndexOf(' ') : max)).trim();
}

// ---------- fechas ----------
const MES = '(?:ene(?:ro)?|jan(?:eiro|uary)?|feb(?:rero|ruary)?|fev(?:ereiro)?|mar(?:zo|ço|co|ch)?|abr(?:il)?|apr(?:il)?|may(?:o)?|mai(?:o)?|jun(?:io|ho|e)?|jul(?:io|ho|y)?|ago(?:sto)?|aug(?:ust)?|set(?:iembre|embro)?|sep(?:tiembre|tember|t)?|oct(?:ubre|ober)?|out(?:ubro)?|nov(?:iembre|embro|ember)?|dic(?:iembre)?|dez(?:embro)?|dec(?:ember)?)';
const ANO = "(?:19[5-9]\\d|20[0-4]\\d)";
const PUNTO = `(?:${MES}\\.?\\s*(?:de[l]?\\s+|[/\\-,’']\\s*)?(?:${ANO}|\\d{2}(?!\\d))|\\d{1,2}\\s*[/.\\-]\\s*\\d{1,2}\\s*[/.\\-]\\s*${ANO}|\\d{1,2}\\s*[/.\\-]\\s*${ANO}|${ANO})`;
const AHORA = '(?:(?:la\\s+|el\\s+|o\\s+)?(?:actual(?:idad|mente)?|presente|atual(?:mente)?|fecha|hoy|hoje|momento(?:\\s+atual)?|present|current|now|cursando|en\\s+curso|em\\s+andamento|cursando actualmente))';
const SEP = '\\s*(?:-|–|—|/|\\ba\\b|\\bal\\b|\\bhasta\\b|\\baté\\b|\\bate\\b|\\bto\\b|\\by\\b|\\be\\b|\\bhasta\\s+el\\b)+\\s*(?:la\\s+|el\\s+|o\\s+)?';
const PRE = '(?:\\b(?:desde|del|de|from|per[ií]odo|año|ano|a[nñ]os)\\s*:?\\s*(?:el\\s+)?)?';
const RANGO = new RegExp(`\\(?${PRE}(?<![\\d])(${PUNTO})${SEP}(${PUNTO}|${AHORA})(?![\\d])\\)?`, 'iu');
const DESDE = new RegExp(`\\(?\\b(?:desde|since)\\s*:?\\s*(?:el\\s+)?(${PUNTO})(?:\\s*,?\\s*(${AHORA}))?\\)?`, 'iu');
// «Marzo a junio de 2021»: el año está una sola vez.
const MISMO = new RegExp(`\\(?\\b(${MES})\\.?${SEP}(${MES})\\.?\\s*(?:de[l]?\\s+|[/\\-]\\s*)?(${ANO})\\)?`, 'iu');
const SUELTA = new RegExp(`\\(?(?:\\b(?:en|em|año|ano|egresad[oa](?:\\s+en)?|promoci[oó]n|conclu[ií]do(?:\\s+(?:en|em))?)\\s*:?\\s*)?(?<![\\d.,/-])(${PUNTO})(?![\\d/])\\)?`, 'iu');
const ES_AHORA = new RegExp(`^${AHORA}$`, 'iu');
const fecha = (s) => { const x = limpio(s); return ES_AHORA.test(x) ? (/curs|andamento/i.test(x) ? 'en curso' : 'actual') : x.replace(/\s*([/])\s*/g, '$1').toLowerCase(); };

// Busca la fecha de una línea: { desde, hasta, resto }. Las sueltas («2018») solo valen si se piden.
export function fechas(s, sueltas = false) {
  let m = RANGO.exec(s);
  if (m) return { desde: fecha(m[1]), hasta: fecha(m[2]), resto: quitar(s, m), rango: true };
  if ((m = MISMO.exec(s))) return { desde: `${m[1].toLowerCase()} ${m[3]}`, hasta: `${m[2].toLowerCase()} ${m[3]}`, resto: quitar(s, m), rango: true };
  if ((m = DESDE.exec(s))) return { desde: fecha(m[1]), hasta: 'actual', resto: quitar(s, m), rango: true };
  if (sueltas && (m = SUELTA.exec(s))) return { desde: '', hasta: fecha(m[1]), resto: quitar(s, m), rango: false };
  return null;
}
const quitar = (s, m) => `${s.slice(0, m.index).replace(/[\s,;|–—-]+$/, '')}\t${s.slice(m.index + m[0].length).replace(/^[\s,;:|–—-]+/, '')}`.replace(/^\t|\t$/g, '').trim();
const anos = (s) => { const m = String(s || '').match(new RegExp(ANO)); if (m) return +m[0]; const c = String(s || '').match(/[a-z.\s/'’-](\d{2})$/i); return c ? (+c[1] > 50 ? 1900 : 2000) + +c[1] : null; };
// Años de experiencia, sin contar dos veces los trabajos que se pisan.
export function anosDeExperiencia(exp, hoy = new Date().getFullYear()) {
  const t = exp.map((e) => { const a = anos(e.desde), b = /actual|curso/.test(e.hasta || '') ? hoy : anos(e.hasta); return a && b && b >= a ? [a, Math.max(b, a + 0.5)] : null; }).filter(Boolean).sort((x, y) => x[0] - y[0]);
  let total = 0, fin = 0;
  for (const [a, b] of t) { total += Math.max(0, b - Math.max(a, fin)); fin = Math.max(fin, b); }
  return t.length ? Math.round(total * 2) / 2 : null;
}

// ---------- contacto ----------
const DOCUMENTO = /\b(c\.?\s?i\.?|cedula|documento|ruc|cpf|rg|dni|cnpj|nacimiento|nascimento|edad|idade|ips|pasaporte|registro|matricula)\b/;
const TEL_ETIQ = /\b(tel|telef\w*|cel|celular|movil|whatsapp|wsp|wpp|fone|phone|contacto|contato)\b/;
function telefono(l) {
  const n = norm(l);
  for (const m of l.matchAll(/(?:\+|\b00)?\(?\d[\d\s().\-–/]{6,20}\d/g)) {
    const crudo = m[0].split(/\s*\/\s*|\s{3,}/)[0].trim(), d = crudo.replace(/\D/g, '');
    if (d.length < 8 || d.length > 14 || new RegExp(`^\\(?${ANO}\\s*[-–/ ]\\s*${ANO}`).test(crudo) || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}/.test(crudo)) continue;
    const antes = n.slice(Math.max(0, m.index - 28), m.index);
    if (DOCUMENTO.test(antes) && !TEL_ETIQ.test(antes)) continue;
    if (TEL_ETIQ.test(antes) || /^(\+|\(?0\d|595|9[5-9]\d{7}$|55\d{10})/.test(crudo.replace(/[\s().-]/g, '')) || /^\(\d{2}\)/.test(crudo)) return crudo;
  }
  return '';
}
const CORREO = /[\p{L}\d._%+-]+\s?@\s?[\p{L}\d-]+(?:\s?\.\s?[\p{L}\d-]+)*\.[a-z]{2,}/iu;
const ENLACE = /(?:https?:\/\/)?(?:[\w-]+\.)?(?:linkedin\.com\/[\w%./-]+|github\.com\/[\w-]+|behance\.net\/[\w-]+|[\w-]+\.github\.io)/i;
const ETIQ_LUGAR = /^(?:ciudad(?: de residencia)?|cidade|localidad|residencia|lugar de residencia|domicilio|direccion|endereco|domicilio actual|ubicacion|localizacao|address)\s*[:.\-]\s*/;

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function buscarCiudad(s, ciudades) {
  let mejor = null; const n = norm(s);
  for (const c of ciudades) {
    const m = new RegExp(`(?:^|[^a-z0-9])${escRe(norm(c))}(?![a-z0-9])`, 'g'); let x, ult = -1;
    while ((x = m.exec(n))) ult = x.index;
    if (ult >= 0 && (!mejor || c.length > mejor.c.length + (ult < mejor.p ? 4 : 0))) mejor = { c, p: ult };
  }
  if (!mejor && /\bcde\b/.test(n)) return 'Ciudad del Este';
  return mejor?.c || '';
}

// En «Avda. Fernando de la Mora c/ Ytororó, Luque» la ciudad es Luque: las calles también llevan nombres de ciudades.
function ciudadDeDireccion(s, ciudades) {
  const sinCalle = s.split(/\s*[,|•·\t]\s*|\s+[-–—]\s+/).filter((x) => !/^(avda|av|avenida|calle|ruta|rua|barrio|bo|b°|cia|compania|km|mcal|gral|tte|cap|esq)\b/.test(norm(x)) && !/\bc\/|\besq/.test(norm(x)));
  for (const x of sinCalle.reverse()) { const c = buscarCiudad(x, ciudades); if (c) return c; }
  return sinCalle.length ? '' : buscarCiudad(s, ciudades);
}

// ---------- nombre ----------
const NO_NOMBRE = /\b(curriculum|curriculo|vitae|hoja de vida|resume|cv|datos|dados|calle|avda|avenida|barrio|ruta|km|casa|paraguay|paraguaya?|brasil|brasileir[oa]|universidad|colegio|soltero|casado|solteira|ingeniero|licenciad[oa]|tecnico|telefono|correo|email|foto|nacionalidad|fecha|profesional)\b/;
const quitarCv = (s) => s.replace(/^\s*(curr[ií]cul(?:um|o)(?:\s+v[ií]t(?:ae|æ|a))?|hoja de vida|c\.?v\.?)\b\s*(?:de\b)?\s*[:\-–|]?\s*/i, '');
function pareceNombre(s) {
  const x = limpio(s);
  if (!x || x.length > 60 || /[\d@:/\\,;()]/.test(x) || titulo(x) || NO_NOMBRE.test(norm(x))) return false;
  const ws = x.split(' ');
  return ws.length >= 2 && ws.length <= 7 && ws.every((w) => /^\p{Lu}[\p{L}.'’-]*$/u.test(w) || MENORES.has(w.toLowerCase())) && !conceptos(x).length;
}

// ---------- experiencia y estudios ----------
const EMPRESA = /\b(s\.?\s?a\.?(?: ?c\.?i\.?)?|s\.?r\.?l\.?|e\.?a\.?s\.?|ltda|inc|llc|cia|banco|financiera|cooperativa|supermercados?|hotel|hospital|clinica|sanatorio|farmacia|ferreteria|tienda|comercial|grupo|estudio|restaurante|industrias?|empresa|ministerio|municipalidad|colegio|escuela|universidad|shopping|distribuidora|importadora|consultora|construtora|constructora|loja|mercado)\b\.?/;
const INSTITUCION = /\b(universidade?|university|unioeste|uni\w{1,6}$|una|uca|uni|uc|facultad|faculdade|colegio|instituto|institute|escuela|escola|centro|snpp|sinafocal|senai|senac|sebrae|academia|academy|cebinae|cte?n|liceo|coursera|udemy|platzi|fundacion|fundacao|conservatorio|politecnica)\b/;
const ETIQ = {
  puesto: /^(?:cargos?(?: desempenad[oa]s?| ocupad[oa])?|puestos?|funcion|funcao|posicion|ocupacion|titulo(?: obtenido)?|carrera|curso|nivel|position)\s*:\s*/,
  lugar: /^(?:empresa|empleador|empregador|compania|institucion|instituicao|lugar(?: de trabajo)?|local|company|colegio|universidad|entidad)\s*:\s*/,
  fecha: /^(?:periodo|fechas?|tiempo|antiguedad|duracion|duracao|ano|ano de egreso|data|desde)\s*:\s*/,
  detalle: /^(?:(?:principales )?(?:funciones|tareas|actividades|responsabilidades|atividades|funcoes|logros|descripcion|descricao|responsibilities)(?: (?:realizadas|desempenadas|principales|principais|exercidas))?)\s*:?\s*/,
};
const etiqueta = (s) => { const n = norm(s); for (const [k, re] of Object.entries(ETIQ)) { const m = re.exec(n); if (m && (k !== 'detalle' || m[0].includes(':') || m[0].trim().length === n.length)) return [k, s.slice(m[0].length).trim()]; } return null; };
const VERBO = /^(?!(?:auxiliar|titular|chofer|bachiller|canciller|taller|escolar|militar|hogar|lugar|bar)\b)(?:\p{L}+(?:ar|er|ir|ando|endo|iendo|indo)\b|responsable|responsavel|encargad[oa] de |atencion |atendimento |control |manejo |gestion |gestao |apoyo |apoio |realizacion |elaboracion |carga |registro |soporte |limpieza |cobro |venta de |preparacion |recepcion de |seguimiento )/u;

// «Cajera – Superseis, Luque» → puesto y lugar. En los estudios, el lugar es la institución.
function repartir(partes, tipo) {
  const ps = partes.map(limpio).filter(Boolean);
  if (!ps.length) return { puesto: '', lugar: '' };
  const esLugar = (s) => (tipo === 'est' ? INSTITUCION : EMPRESA).test(norm(s));
  const esPuesto = (s) => tipo === 'exp' && conceptos(s).length > 0;
  if (ps.length === 1) {
    let m;
    if (tipo === 'exp' && (m = /^(.{3,60}?)\s+(?:en|EN|em|EM|at|@)\s+(?:la empresa\s+|a empresa\s+)?(\p{Lu}.+)$/u.exec(ps[0])) && esPuesto(m[1])) return { puesto: limpio(m[1]), lugar: limpio(m[2]) };
    const c = ps[0].split(/\s+[–—|•·]\s+|\s+-\s+|\s*\|\s*|:\s+|(?<=\p{L}{3})\.\s+(?=\p{Lu})/u).filter((x) => limpio(x));
    if (c.length > 1) return repartir(c, tipo);
    const i = ps[0].indexOf(', ');
    if (i > 2) { const a = ps[0].slice(0, i), b = ps[0].slice(i + 2); if (esLugar(a) !== esLugar(b) || (esPuesto(a) && !esPuesto(b))) return repartir([a, b], tipo); }
    return esLugar(ps[0]) && !esPuesto(ps[0]) ? { puesto: '', lugar: ps[0] } : { puesto: ps[0], lugar: '' };
  }
  let p = ps.findIndex((s) => esPuesto(s) && !esLugar(s));
  if (p < 0) { const l = ps.findIndex(esLugar); p = l < 0 ? 0 : ps.findIndex((_, i) => i !== l); }
  // «Universitario: UNA, Contabilidad»: en los estudios todo lo que no es la institución describe el curso.
  const inst = tipo === 'est' ? ps.filter(esLugar) : [];
  if (inst.length) return { puesto: ps.filter((s) => !esLugar(s)).join(', '), lugar: inst.join(', ') };
  return { puesto: ps[p], lugar: ps.filter((_, i) => i !== p).join(', ') };
}

// Junta los renglones que el ancho de la hoja cortó por la mitad.
function renglones(ls) {
  const out = [];
  for (const l of ls) {
    const t = plano(l.t), ant = out.at(-1);
    if (ant && !l.vineta && (/^[\p{Ll}(]/u.test(t) || (ant.vineta && ant.largo > 55 && !/[.;:]$/.test(ant.t)))) { ant.t += ` ${t}`; ant.largo = t.length; } else out.push({ t, vineta: l.vineta, largo: t.length });
  }
  return out.map((x) => x.t);
}

function armar(tipo, { partes, desde = '', hasta = '', detalle = [], puesto = '', lugar = '' }) {
  const r = puesto && lugar ? { puesto, lugar } : puesto ? { puesto, lugar: limpio(partes.join(', ')) } : lugar ? { puesto: limpio(partes.join(', ')), lugar } : repartir(partes, tipo);
  const M = MAX_FILA[tipo], f = { puesto: cortar(mayusculas(limpio(r.puesto)), M.puesto), lugar: cortar(mayusculas(limpio(r.lugar)), M.lugar), desde: desde.slice(0, M.desde), hasta: hasta.slice(0, M.hasta) };
  if (tipo === 'est' && !f.desde && !f.hasta && /\b(en curso|cursando|em andamento|cursando actualmente)\b/.test(norm(`${f.puesto} ${f.lugar}`))) f.hasta = 'en curso';
  if (tipo === 'exp') f.detalle = cortar(renglones(detalle).map(limpio).map(frase).filter(Boolean).join('\n'), M.detalle);
  return f;
}

function filas(ls, tipo) {
  if (!ls.length) return [];
  const out = [];
  // 1) Con etiquetas: «Empresa: …», «Cargo: …», «Período: …». Cada vez que se repite la primera etiqueta empieza otra.
  const et = ls.map((l) => etiqueta(plano(l.t)));
  const cabeceras = et.filter((e) => e && (e[0] === 'puesto' || e[0] === 'lugar'));
  if (cabeceras.length >= (tipo === 'est' ? 2 : 1) && cabeceras.some((e) => e[0] === 'lugar' || tipo === 'exp')) {
    const primera = cabeceras[0][0]; let x = null; const nueva = () => { x = { partes: [], detalle: [] }; out.push(x); };
    ls.forEach((l, i) => {
      const e = et[i], sig = et.slice(i + 1).find(Boolean);
      if (!e) {
        const f = fechas(l.t);
        // Un renglón suelto justo antes de la primera etiqueta es el nombre de la empresa o la fecha del trabajo que sigue.
        if (!x || (f && x.desde && !l.vineta) || (!l.vineta && sig?.[0] === primera && x[primera] && et[i + 1] && plano(l.t).length < 60 && !VERBO.test(norm(l.t)))) nueva();
        if (f && !x.desde) { x.desde = f.desde; x.hasta = f.hasta; if (limpio(f.resto)) x.partes.push(f.resto); } else if (!x.detalle.length && !x[primera]) x.partes.push(l.t); else x.detalle.push(l);
        return;
      }
      const [k, v] = e;
      if (!x || ((k === 'puesto' || k === 'lugar') && x[k])) nueva();
      if (k === 'fecha') { const f = fechas(v, true) || fechas(`desde ${v}`); if (f) { x.desde = f.desde; x.hasta = f.hasta; } else x.desde = limpio(v); }
      else if (k === 'detalle') { if (v) x.detalle.push({ t: v, vineta: true }); } else { const f = fechas(v); if (f && !x.desde) { x.desde = f.desde; x.hasta = f.hasta; } x[k] = limpio(f ? f.resto : v); }
    });
    return out.map((e) => armar(tipo, e)).filter((e) => e.puesto || e.lugar);
  }
  // 2) Con fechas: cada fecha marca un trabajo. ¿El título va antes o después de la fecha? Lo dice el primero.
  const soloVinetas = !ls.some((l) => !l.vineta && fechas(l.t));   // cada viñeta es un trabajo
  const marcas = ls.map((l, i) => { const f = l.vineta && tipo === 'exp' && !soloVinetas ? null : fechas(l.t, tipo === 'est'); return f && plano(l.t).length < 160 ? { i, ...f } : null; }).filter(Boolean);
  const corto = (l) => l && !l.vineta && plano(l.t).length <= 75 && !/[.;]$/.test(l.t.replace(/\b(s\.?a|s\.?r\.?l|ltda)\.$/i, '')) && !VERBO.test(norm(l.t)) && !etiqueta(l.t);
  if (marcas.length) {
    const antes = marcas[0].i; // renglones antes de la primera fecha
    const atras = antes === 0 ? 0 : antes <= 3 ? antes : 1;
    const inicios = marcas.map((m, n) => {
      let a = m.i; const tope = n ? marcas[n - 1].i : -1;
      for (let k = 0; k < atras && a - 1 > tope && corto(ls[a - 1]); k += 1) a -= 1;
      // Si la fecha trae el título en el mismo renglón, lo de arriba solo cuenta si así venía el primero.
      return a;
    });
    marcas.forEach((m, n) => {
      const fin = n + 1 < marcas.length ? inicios[n + 1] : ls.length;
      const partes = ls.slice(inicios[n], m.i).map((l) => l.t), resto = m.resto ? m.resto.split('\t').filter((x) => limpio(x)) : [];
      partes.push(...resto);
      let i = m.i + 1; const falta = () => { const r = repartir(partes, tipo); return !r.puesto || !r.lugar; };
      while (i < fin && partes.length < (tipo === 'est' ? 2 : 3) && corto(ls[i]) && falta() && (partes.length === 0 || tipo === 'est' || ls[i].t.length < 60)) { partes.push(...ls[i].t.split('\t')); i += 1; }
      out.push(armar(tipo, { partes, desde: m.desde, hasta: m.hasta, detalle: tipo === 'exp' ? ls.slice(i, fin).map((l) => { const e = etiqueta(plano(l.t)); return e?.[0] === 'detalle' ? { t: e[1], vineta: true } : l; }).filter((l) => l.t) : [] }));
      // En los estudios, lo que sobra entre dos fechas son cursos sin fecha.
      if (tipo === 'est') for (const l of ls.slice(i, fin)) if (plano(l.t).length <= 110) out.push(armar(tipo, { partes: [l.t] }));
    });
    if (tipo === 'est' || atras === 1) for (const l of ls.slice(0, inicios[0]).reverse()) if (corto(l)) out.unshift(armar(tipo, { partes: [l.t] }));
    return out.filter((e) => e.puesto || e.lugar);
  }
  // 3) Sin fechas ni etiquetas.
  if (tipo === 'est') {
    for (let i = 0; i < ls.length; i += 1) {
      const a = ls[i], b = ls[i + 1], n1 = INSTITUCION.test(norm(a.t)), n2 = b && INSTITUCION.test(norm(b.t));
      const r = repartir(a.t.split('\t'), tipo);
      if (b && !b.vineta && n1 !== n2 && !(r.puesto && r.lugar)) { out.push(armar(tipo, { partes: [a.t, b.t] })); i += 1; } else out.push(armar(tipo, { partes: a.t.split('\t') }));
    }
    return out.filter((e) => e.puesto || e.lugar);
  }
  for (const l of ls) {
    const cab = corto(l) && (conceptos(l.t).length > 0 || EMPRESA.test(norm(l.t)) || !out.length), x = out.at(-1);
    if (cab && x && !x.detalle.length && x.partes.length < 2) { const r = repartir(x.partes, tipo); if (!r.puesto || !r.lugar) { x.partes.push(l.t); continue; } }
    if (cab || !x) out.push({ partes: l.t.split('\t'), detalle: [] }); else x.detalle.push(l);
  }
  return out.map((e) => armar(tipo, e)).filter((e) => e.puesto || e.lugar);
}

// ---------- listas ----------
const IDIOMA = /\b(espanol|castellano|espanhol|guarani|portugues|ingles|aleman|alemao|frances|italiano|chino|mandarin|chines|coreano|japones|arabe|ruso|polaco|ucraniano|jopara|english|spanish|portuguese|german|french)\b/;
function lista(ls) {
  const out = [];
  for (const s of renglones(ls)) {
    const x = s.replace(/^[^:,]{3,40}:\s*(?=.*,)/, '');
    const c = x.split(/\s*[;•|]\s*|\t/).flatMap((y) => (/\.\s+\p{Lu}|\(.*,.*\)/u.test(y) || ((y.match(/,/g) || []).length < 2 && y.split(',').some((w) => w.trim().split(' ').length > 2)) ? [y] : y.split(/,\s+(?:y\s+|e\s+)?|,(?=\p{L})/u)));
    out.push(...c.map((y) => limpio(y).replace(/\.$/, '')).filter((y) => y.length > 1));
  }
  return [...new Set(out.map(frase))];
}
function idiomas(ls) {
  const out = [];
  for (const s of ls.flatMap((l) => l.t.split(/\t|\s*[;•|]\s*/))) for (const p of s.split(/,\s*|\s+[ye]\s+(?=\p{L})|\.\s+/u)) {
    const x = limpio(p); if (!x) continue;
    if (IDIOMA.test(norm(x)) || !out.length) out.push(x); else if (!/^(leo|escribo|hablo|habla|lee|escribe|entiendo)$/i.test(x) || !out.at(-1).includes(x)) out[out.length - 1] += `, ${x.toLowerCase()}`;
  }
  return out.filter((x) => IDIOMA.test(norm(x))).map(mayusculas).map((x) => x[0].toUpperCase() + x.slice(1));
}
function referencias(ls) {
  const out = [];
  for (const l of ls) {
    const t = limpio(plano(l.t)); if (!t) continue;
    if (out.length && (/^(tel|cel|telef|celular|contacto|\+?\(?\d)/i.test(norm(t)) || /^(?:cargo|empresa)\b/i.test(t) || (!l.vineta && !/\d{5}/.test(out.at(-1)) && !/\d{5}/.test(t) && out.at(-1).length < 40 && !pareceNombre(t)))) out[out.length - 1] += `, ${t}`; else out.push(mayusculas(t));
  }
  return out;
}
export function idiomaDelTexto(s) {
  const n = ` ${String(s).toLowerCase()} `, c = (re) => (n.match(re) || []).length;
  const pt = c(/[ãõ]|ç/g) + 2 * c(/[^\p{L}](?:não|com|em|uma?|ou|experiência|formação|empresa de|atendimento|vendas|conhecimentos|até)(?=[^\p{L}])/gu);
  const es = c(/ñ|ción\b/g) * 1.5 + 2 * c(/[^\p{L}](?:con|en|una?|y|experiencia|formación|atención|ventas|conocimientos|hasta|el|los)(?=[^\p{L}])/gu);
  return pt > es ? 'pt' : 'es';
}

// ---------- todo junto ----------
// texto: lo que salió del archivo, un renglón por línea y «\t» donde había un espacio grande.
// grandes: los renglones con letra más grande de la primera página (ahí suele estar el nombre).
export function entender(texto, { ciudades = [], grandes = [] } = {}) {
  const ls = preparar(texto), sec = { cabeza: [], perfil: [], exp: [], est: [], habilidades: [], idiomas: [], referencias: [], datos: [], otros: [] };
  let actual = 'cabeza';
  for (const l of ls) {
    const celdas = l.t.split('\t');
    if (actual !== 'cabeza' && grandes.some((g) => limpio(g) === limpio(l.t)) && !titulo(l.t)) actual = 'cabeza';   // el nombre arriba de la segunda columna
    if (!l.vineta || celdas.length === 1) {
      const k = titulo(l.t);
      // «Objetivo» o «Cargo» dentro de un trabajo no abre otra sección si es una viñeta larga; un título es corto.
      if (k) { actual = k; continue; }
      const dos = /^([^:]{3,45}):\s*(.+)$/.exec(plano(l.t)), k2 = celdas.length > 1 && titulo(celdas[0]) ? titulo(celdas[0]) : dos && titulo(dos[1]);
      if (k2) {
        const resto = celdas.length > 1 && titulo(celdas[0]) ? celdas.slice(1).join('\t') : dos[2];
        if (k2 === 'datos') { sec.datos.push({ t: l.t, vineta: false }); continue; }
        if (actual === 'exp' && ['referencias', 'otros', 'habilidades', 'perfil', 'est'].includes(k2) && !/s$/.test(norm(dos ? dos[1] : celdas[0]))) { if (k2 !== 'perfil') sec[k2].push({ t: resto, vineta: false }); continue; }
        if (!(l.vineta && actual === 'exp')) { actual = k2; sec[k2].push({ t: resto, vineta: false }); continue; }
      }
    }
    sec[actual].push(l);
  }
  const d = { nombre: '', cargo: '', telefono: '', correo: '', ciudad: '', enlace: '', perfil: '' };
  const zona = [...sec.cabeza, ...sec.datos], todas = [...zona, ...sec.perfil, ...sec.otros, ...sec.habilidades, ...sec.idiomas, ...sec.est, ...sec.exp];
  const primero = (fn, l = todas) => { for (const x of l) { const v = fn(x.t); if (v) return v; } return ''; };
  d.correo = primero((t) => (CORREO.exec(t)?.[0] || '').replace(/\s/g, '').toLowerCase());
  d.telefono = primero((t) => telefono(t.replace(CORREO, '')));
  d.enlace = primero((t) => ENLACE.exec(t.replace(CORREO, ''))?.[0]?.replace(/[./]+$/, '') || '');

  // Nombre: primero lo que dice «Nombre:», después la letra más grande, después el primer renglón que parece un nombre.
  const dato = (re) => primero((t) => { for (const c of t.split('\t').length > 1 && re.test(norm(t.replace(/\t/g, ' '))) ? [t.replace(/\t/g, ' ')] : t.split('\t')) { const m = re.exec(norm(c)); if (m) return limpio(c.slice(m[0].length)); } return ''; }, zona);
  const nom = dato(/^(?:nombres?(?: y apellidos?)?|nombre completo|apellidos? y nombres?|nome(?: completo)?|name)\s*[:\-]\s*/), ape = dato(/^(?:apellidos?|sobrenome)\s*[:\-]\s*/);
  const unidos = grandes.map((g) => quitarCv(juntar(g))).filter((g) => limpio(g) && !titulo(g));
  const candidatos = [nom && ape ? `${nom} ${ape}` : nom, unidos.length > 1 && unidos.length <= 3 ? unidos.join(' ') : '', ...unidos, ...zona.slice(0, 12).flatMap((l) => quitarCv(l.t).split('\t')), ...ls.slice(0, 4).map((l) => quitarCv(l.t))];
  d.nombre = mayusculas(limpio(candidatos.find((c, i) => c && (i === 0 ? c.length < 80 : pareceNombre(mayusculas(limpio(c))))) || ''));

  const sinNombre = zona.filter((l) => !d.nombre || !norm(d.nombre).includes(norm(limpio(l.t))));
  d.ciudad = primero((t) => t.split('\t').map((c) => { const m = ETIQ_LUGAR.exec(norm(c)); return m ? ciudadDeDireccion(c.slice(m[0].length).replace(CORREO, ''), ciudades) : ''; }).find(Boolean) || '', zona)
    || primero((t) => (titulo(t) || /naci(miento|do|da|mento)|nasc|nacionalidad/.test(norm(t)) || t.length > 110 ? '' : ciudadDeDireccion(t.replace(CORREO, '').replace(ENLACE, ''), ciudades)), sinNombre);

  d.cargo = dato(/^(?:cargo(?: pretendido| deseado| al que aspira)?|puesto(?: deseado| al que aspira| pretendido)?|profesion|profissao|vaga(?: pretendida)?|area de interes|area de interesse|ocupacion)\s*[:\-]\s*/)
    || primero((t) => t.split('\t').map(limpio).find((x) => x.length > 3 && x.length <= 70 && !/[@:\d]/.test(x) && conceptos(x).length && norm(x) !== norm(d.nombre) && !/[.]$/.test(x)) || '', sinNombre.slice(0, 8));
  const exp = filas(sec.exp, 'exp');
  if (!d.cargo) d.cargo = exp.find((e) => e.puesto && conceptos(e.puesto).length)?.puesto || '';
  d.cargo = mayusculas(d.cargo);

  let perfil = renglones(sec.perfil).join(' ');
  if (!perfil) perfil = renglones(sec.cabeza.map((l) => ({ ...l, t: l.t.replace(CORREO, '').replace(telefono(l.t), '').trim() })).filter((l) => (l.t.match(/(?<=\s)\p{Ll}+/gu) || []).length >= 6 && !DOCUMENTO.test(norm(l.t)) && !ETIQ_LUGAR.test(norm(l.t)))).join(' ');
  d.perfil = frase(limpio(perfil));

  const r = { ...d, idioma: idiomaDelTexto(texto), exp, est: filas(sec.est, 'est'), habilidades: lista(sec.habilidades).join('\n'), idiomas: idiomas(sec.idiomas).join('\n'), referencias: referencias(sec.referencias).join('\n') };
  for (const [k, m] of Object.entries(MAX)) r[k] = cortar(r[k], m);
  const sobran = { exp: Math.max(0, r.exp.length - MAX_FILAS), est: Math.max(0, r.est.length - MAX_FILAS) };
  r.exp = r.exp.slice(0, MAX_FILAS); r.est = r.est.slice(0, MAX_FILAS);
  return { datos: r, sobran };
}
