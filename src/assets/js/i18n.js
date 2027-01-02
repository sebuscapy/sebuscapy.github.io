// Español (por defecto) y portugués. El texto en español es la clave.
import { storage } from './lib.js';
import { preferencias, recordarPreferencias } from './cookies.js';
import PT from './pt.js';
import { salaryLabel } from './salary.js';

export function lang() { return document.documentElement.dataset.lang || 'es'; }
// Cada texto que pasa por t() queda anotado con su original, para poder traducirlo si cambian el idioma con la página abierta.
const origen = new Map();
export function t(es) { const x = lang() === 'pt' ? (PT[es] ?? es) : es; if (typeof es === 'string') origen.set(x, es); return x; }

// Título da aba: o original em espanhol fica guardado; em português usa o dicionário ou, nas páginas de vagas
// e de empresas, troca só as palavras fixas («en» → «em»). O cargo é texto da vaga e não se traduz.
let tituloEs = null, tituloPosto = null;
function titlePt(es) {
  if (PT[es]) return PT[es];
  return es.replace(/^Vacancias de trabajo en (.+), Paraguay \| Se Busca PY$/, 'Vagas de emprego em $1, Paraguai | Se Busca PY')
    .replace(/^Vacancias de (.+) en Paraguay \| Se Busca PY$/, (m, a) => (PT[a] ? `Vagas de ${PT[a]} no Paraguai | Se Busca PY` : m))
    .replace(/^Vacancias de (.+) en Paraguay \| Se Busca PY$/, 'Vagas de $1 no Paraguai | Se Busca PY')
    .replace(/ en Paraguay(,| \|)/, ' no Paraguai$1')
    .replace(/^(.+) en (.+ \| Se Busca PY)$/, '$1 em $2');
}
function applyTitle(pt) {
  if (document.title !== tituloPosto) tituloEs = document.title; // a página mudou o título por conta própria
  tituloPosto = pt ? titlePt(tituloEs) : tituloEs;
  document.title = tituloPosto;
}

export function applyI18n(root = document) {
  const pt = lang() === 'pt';
  applyTitle(pt);
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    if (!el.dataset.es) el.dataset.es = el.textContent.trim();
    el.textContent = pt ? (PT[el.dataset.es] ?? el.dataset.es) : el.dataset.es;
  });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    if (!el.dataset.esPh) el.dataset.esPh = el.getAttribute('placeholder') || '';
    el.setAttribute('placeholder', pt ? (PT[el.dataset.esPh] ?? el.dataset.esPh) : el.dataset.esPh);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    if (!el.dataset.esAria) el.dataset.esAria = el.getAttribute('aria-label') || '';
    el.setAttribute('aria-label', pt ? (PT[el.dataset.esAria] ?? el.dataset.esAria) : el.dataset.esAria);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    if (!el.dataset.esTitle) el.dataset.esTitle = el.title;
    el.title = pt ? (PT[el.dataset.esTitle] ?? el.dataset.esTitle) : el.dataset.esTitle;
  });
  // Frases con partes que no se traducen: «{Vence en} 5 {días}». Solo cambia lo que va entre llaves.
  root.querySelectorAll('[data-i18n-frase]').forEach((el) => {
    el.textContent = el.dataset.i18nFrase.replace(/\{([^{}]+)\}/g, (m, es) => (pt ? (PT[es] ?? es) : es));
  });
  root.querySelectorAll('[data-i18n-alt]').forEach((el) => {
    if (!el.dataset.esAlt) el.dataset.esAlt = el.getAttribute('alt') || '';
    el.setAttribute('alt', pt ? (PT[el.dataset.esAlt] ?? el.dataset.esAlt) : el.dataset.esAlt);
  });
  root.querySelectorAll('[data-salary]').forEach((el) => {
    el.textContent = pt ? salaryLabel(el.dataset.salary, (es) => PT[es] ?? es) : el.dataset.salary;
  });
  root.querySelectorAll('[data-date]').forEach((el) => {
    const d = new Date(el.dataset.date);
    if (!isNaN(d)) el.textContent = d.toLocaleDateString(pt ? 'pt-BR' : 'es-PY', { day: 'numeric', month: 'long' });
  });
  document.documentElement.lang = pt ? 'pt-BR' : 'es-PY';
  document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang())));
}

// Al cambiar el idioma: lo que el navegador ya había escrito con t() (avisos, formularios abiertos, listas de opciones)
// se vuelve a escribir en el otro idioma sin perder lo que la persona completó. No toca los textos de las vacancias ni lo que ella escribió.
const AJENO = '[data-i18n],[data-i18n-frase],[data-only],[lang]:not(html),h1,.prose,.job-main strong,#chat-sbpy,script,style,textarea';
function retraducir() {
  const otro = (x) => { const es = origen.get(x.trim()); return es === undefined ? null : t(es); };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode, m = /^([\s.:,]*)([^]*?)(\s*)$/.exec(n.data);
    if (!m[2] || n.parentElement.closest(AJENO)) continue;
    const x = otro(m[2]);
    if (x !== null && x !== m[2]) n.data = m[1] + x + m[3];
  }
  for (const a of ['aria-label', 'placeholder', 'title', 'label']) {
    document.querySelectorAll(`[${a}]:not([data-i18n-aria],[data-i18n-ph],[data-i18n-title])`).forEach((el) => {
      if (el.closest('#chat-sbpy,[data-only]')) return;
      const x = otro(el.getAttribute(a));
      if (x !== null) el.setAttribute(a, x);
    });
  }
}

export function initLang() {
  const q = new URLSearchParams(location.search).get('lang');
  const saved = q || storage('sebuscapy-lang') || preferencias().idioma || ((navigator.language || '').startsWith('pt') ? 'pt' : 'es');
  document.documentElement.dataset.lang = saved === 'pt' ? 'pt' : 'es';
  applyI18n();
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.lang button[data-lang]');
    if (!b) return;
    document.documentElement.dataset.lang = b.dataset.lang;
    storage('sebuscapy-lang', b.dataset.lang);
    recordarPreferencias({ idioma: b.dataset.lang });
    applyI18n();
    retraducir();
    document.dispatchEvent(new CustomEvent('langchange'));
  });
}
