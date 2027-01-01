// Saca de la página de una vacancia el texto del anuncio (para resumirlo; no se publica ni se guarda).
const entidades = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', ndash: '–', mdash: '—', bull: '•', iquest: '¿', iexcl: '¡', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…' };
const decodifica = (s) => s.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => { const c = /^x/i.test(n) ? parseInt(n.slice(1), 16) : +n; return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ' '; }).replace(/&([a-z]+);/gi, (m, n) => entidades[n] ?? m);
const sinMarcas = (h) => String(h ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr|\/dd|\/section)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');
export const aTexto = (h) => decodifica(sinMarcas(decodifica(sinMarcas(h)))).replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim();
// Los datos de contacto no salen hacia la IA.
const tapar = (s) => s.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[correo]').replace(/\+?\d[\d\s().-]{7,}\d/g, (m) => (m.replace(/\D/g, '').length >= 9 && !/^[\d.\s]*\.000\b/.test(m) ? '[número]' : m));
const plano = (v) => (v == null ? '' : typeof v === 'object' ? [v].flat().map((x) => (typeof x === 'object' ? x.name || x.description || x.credentialCategory || (x.monthsOfExperience ? `${x.monthsOfExperience} meses` : '') : x)).filter(Boolean).join(', ') : String(v));
const CAMPOS = { responsibilities: 'Funciones', qualifications: 'Requisitos', skills: 'Conocimientos', educationRequirements: 'Estudios', experienceRequirements: 'Experiencia', workHours: 'Horario', employmentType: 'Jornada', jobBenefits: 'Beneficios', industry: 'Rubro' };
const FIN = /\n[^\n]{0,40}(vacantes|ofertas|empleos|trabajos|puestos|oportunidades|vacancias)[^\n]{0,20}(similares|relacionad[oa]s|parecid[oa]s|recomendad[oa]s)|\n(similar jobs|te puede interesar|tambi[eé]n te puede|recib[ií] (alertas|empleos|ofertas))/i;

export function textoAnuncio(h, jp) {
  const partes = [];
  const desc = aTexto(jp?.description);
  if (desc) partes.push(desc);
  for (const [k, n] of Object.entries(CAMPOS)) { const t = aTexto(plano(jp?.[k])); if (t && !desc.includes(t)) partes.push(`${n}: ${t}`); }
  if (desc.length < 400) {
    const limpio = h.replace(/<(script|style|nav|header|footer|form|aside|select)\b[\s\S]*?<\/\1>/gi, ' ');
    const cuerpo = (limpio.match(/<main\b[\s\S]*<\/main>/i) || limpio.match(/<article\b[\s\S]*?<\/article>/i) || limpio.match(/<body\b[\s\S]*/i) || [limpio])[0];
    let t = '\n' + aTexto(cuerpo); const f = t.search(FIN); if (f > 200) t = t.slice(0, f);
    partes.push(t.trim());
  }
  return tapar(partes.join('\n')).slice(0, 7000);
}
