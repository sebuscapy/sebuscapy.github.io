// Las 263 ciudades (distritos) del Paraguay y el buscador con sugerencias
import { norm, esc } from './lib.js';
import { t } from './i18n.js';

let _py = null;
export async function loadCities() {
  if (_py) return _py;
  const url = new URL('../../data/distritos.json', import.meta.url);
  const PY = await (await fetch(url)).json();
  const ALL = [];
  Object.keys(PY).forEach((d) => PY[d].forEach((n, i) => ALL.push({ name: n, dept: d, cap: i === 0, key: norm(n) })));
  _py = { PY, ALL, OCC: ['Presidente Hayes', 'Boquerón', 'Alto Paraguay'], CAPITAL: 'Asunción (Distrito Capital)' };
  return _py;
}

export function matchCities(py, q, limit = 8) {
  const t0 = norm(q.trim());
  if (!t0) return { cities: [], depts: [], total: 0 };
  const score = (c) => c.key.startsWith(t0) ? 0 : (c.key.split(/[\s'-]+/).some((w) => w.startsWith(t0)) ? 1 : (c.key.includes(t0) ? 2 : 9));
  const all = py.ALL.map((c) => ({ c, s: score(c) })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s || a.c.name.localeCompare(b.c.name, 'es')).map((x) => x.c);
  const depts = Object.keys(py.PY).filter((d) => d !== py.CAPITAL && norm(d).includes(t0));
  return { cities: all.slice(0, limit), depts, total: all.length };
}

const ICON = {
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z M12 7.5a2.5 2.5 0 1 0 0.01 0',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z M9 4v14 M15 6v14',
  home: 'M3 11l9-7 9 7 M5 10v10h14V10',
  all: 'M12 3a9 9 0 1 0 0.01 0 M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
};
const KIND = { city: ['#FFE8D6', '#C2410C', 'pin'], dept: ['#ECE6FB', '#5F3DC4', 'map'], remote: ['#E3F4F6', '#0C6B7A', 'home'], all: ['#E3F4F6', '#0C6B7A', 'all'] };

// Convierte un <input> en buscador de ciudades. onPick recibe { kind, value, label }.
export async function cityCombobox(input, { onPick, root = '' } = {}) {
  const py = await loadCities();
  const wrap = input.closest('.combo') || input.parentElement;
  wrap.classList.add('combo');
  const id = 'lista-' + Math.random().toString(36).slice(2, 8);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', id);
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('autocomplete', 'off');
  const panel = document.createElement('div');
  panel.className = 'combo-panel'; panel.hidden = true;
  wrap.appendChild(panel);
  let items = [], active = 0;

  const label = (c) => (c.dept === py.CAPITAL ? t('Capital del país') : c.cap ? `${t('Capital de')} ${c.dept}` : c.dept);
  function build() {
    const q = input.value;
    let hint = '';
    if (!q.trim() || input.dataset.picked === q) {
      hint = t('Escribí cualquier ciudad del Paraguay o elegí una opción');
      items = [
        { kind: 'all', value: '', label: t('Todo el país'), sub: t('263 ciudades') },
        { kind: 'remote', value: 'Remoto', label: t('Remoto o desde casa'), sub: t('Trabajo a distancia') },
        ...['Asunción', 'Ciudad del Este', 'Encarnación', 'San Lorenzo', 'Luque'].map((n) => { const c = py.ALL.find((x) => x.name === n); return { kind: 'city', value: n, label: n, sub: label(c) }; }),
      ];
    } else {
      const m = matchCities(py, q);
      items = [
        ...m.depts.map((d) => ({ kind: 'dept', value: d, label: `${t('Todo')} ${d}`, sub: `${t('Departamento')}, ${py.PY[d].length} ${t('ciudades')}` })),
        ...m.cities.map((c) => ({ kind: 'city', value: c.name, label: c.name, sub: label(c) })),
      ];
      hint = items.length ? (m.total > m.cities.length ? `${m.total} ${t('ciudades coinciden')}` : '') : `${t('No encontramos')} “${q.trim()}”. ${t('Revisá cómo se escribe o elegí de la lista completa.')}`;
    }
    active = Math.min(active, Math.max(items.length - 1, 0));
    panel.innerHTML = (hint ? `<p class="combo-hint">${esc(hint)}</p>` : '') +
      `<ul class="combo-list" role="listbox" id="${id}">` + items.map((it, i) => {
        const [bg, fg, ic] = KIND[it.kind];
        return `<li role="option" id="${id}-${i}" aria-selected="${i === active}" data-i="${i}"><span class="combo-ico" style="background:${bg}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[ic]}"/></svg></span><span><strong>${esc(it.label)}</strong><small>${esc(it.sub)}</small></span></li>`;
      }).join('') + '</ul>' +
      `<a class="combo-foot" href="${root}ciudades.html">${esc(t('Ver las 263 ciudades por departamento'))}<span aria-hidden="true">›</span></a>`;
    input.setAttribute('aria-activedescendant', items.length ? `${id}-${active}` : '');
  }
  const open = () => { build(); panel.hidden = false; input.setAttribute('aria-expanded', 'true'); };
  const close = () => { panel.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  function pick(it) {
    input.value = it.kind === 'all' ? '' : it.label;
    input.dataset.picked = input.value;
    input.dataset.kind = it.kind; input.dataset.value = it.value;
    close(); onPick && onPick(it);
  }
  input.addEventListener('focus', open);
  input.addEventListener('input', () => { delete input.dataset.picked; input.dataset.kind = ''; input.dataset.value = ''; active = 0; open(); });
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (panel.hidden) open(); active = Math.min(active + 1, items.length - 1); build(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); build(); }
    else if (e.key === 'Enter' && !panel.hidden && items[active]) { e.preventDefault(); pick(items[active]); }
    else if (e.key === 'Escape') close();
  });
  panel.addEventListener('mousedown', (e) => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pick(items[+li.dataset.i]); } });
  return { py, pick, value: () => ({ kind: input.dataset.kind || (input.value ? 'text' : 'all'), value: input.dataset.value || input.value }) };
}

// Traduce lo que eligió la persona a la lista de ciudades para filtrar
export function citiesFromChoice(py, kind, value) {
  if (!value) return [];
  if (kind === 'dept') return py.PY[value] || [];
  if (kind === 'remote') return ['Remoto'];
  const exact = py.ALL.find((c) => norm(c.name) === norm(value));
  if (exact) return [exact.name];
  const d = Object.keys(py.PY).find((k) => norm(`Todo ${k}`) === norm(value) || norm(k) === norm(value));
  return d ? py.PY[d] : [value];
}
