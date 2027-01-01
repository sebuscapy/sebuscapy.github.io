// Estadísticas de una vacancia y mapa de accesos (panel de la empresa y administrador).
import { esc } from './lib.js';

const T = {
  es: {
    views: 'Lecturas de la vacancia', applies: 'Tocaron «Postularme»', rate: 'De cada 100 que leen, tocan', shares: 'Veces compartida',
    note: 'Cada persona cuenta una vez por día. No sabemos quién envió el currículum: llega directo a tu correo.',
    map: 'De dónde la leyeron', country: 'País', colViews: 'Lecturas', colApplies: 'Postularme', visits: 'Visitas',
    unknown: 'Sin identificar', empty: 'Todavía no hay accesos registrados.', since: 'Contando desde el', hint: 'Tocá un país para ver el número.',
    less: 'Menos', more: 'Más', close: 'Cerrar', error: 'No pudimos cargar las estadísticas. Probá de nuevo.',
  },
  pt: {
    views: 'Leituras da vaga', applies: 'Tocaram em «Candidatar-me»', rate: 'De cada 100 que leem, tocam', shares: 'Vezes compartilhada',
    note: 'Cada pessoa conta uma vez por dia. Não sabemos quem enviou o currículo: ele vai direto para o e-mail do RH.',
    map: 'De onde leram', country: 'País', colViews: 'Leituras', colApplies: 'Candidatar', visits: 'Visitas',
    unknown: 'Não identificado', empty: 'Ainda não há acessos registrados.', since: 'Contando desde', hint: 'Toque em um país para ver o número.',
    less: 'Menos', more: 'Mais', close: 'Fechar', error: 'Não foi possível carregar as estatísticas. Tente de novo.',
  },
};
const RAMP = ['#FB923C', '#EA580C', '#C2410C', '#9A3412', '#6A2410'];

function countryName(code, L) {
  if (!code) return T[L].unknown;
  try { return new Intl.DisplayNames([L], { type: 'region' }).of(code) || code; } catch { return code; }
}

// Mapa + tabla. rows: [{ country, views, applies? }]
export async function mapHTML(rows, L, { label = T[L].colViews, applies = false } = {}) {
  if (!rows.length) return `<p class="muted">${esc(T[L].empty)}</p>`;
  const { WIDTH, HEIGHT, COUNTRIES, OTHER } = await import('./world-map.js');
  const byCode = Object.fromEntries(rows.filter((r) => r.country).map((r) => [r.country, r]));
  const max = Math.max(1, ...Object.values(byCode).map((r) => r.views));
  const paths = Object.entries(COUNTRIES).map(([code, d]) => {
    const r = byCode[code];
    if (!r || !r.views) return `<path d="${d}" fill="#E5E7EB"/>`;
    const text = `${countryName(code, L)}: ${r.views}`;
    return `<path d="${d}" fill="${RAMP[Math.max(0, Math.ceil(Math.sqrt(r.views / max) * RAMP.length) - 1)]}" data-n="${esc(text)}"><title>${esc(text)}</title></path>`;
  }).join('');
  return `<div class="world">
    <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${esc(T[L].map)}" style="width:100%;height:auto;display:block;stroke:#fff;stroke-width:.6"><path d="${OTHER}" fill="#E5E7EB"/>${paths}</svg>
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;font-size:12px;margin-top:6px">
      <span class="muted world-readout" aria-live="polite">${esc(T[L].hint)}</span>
      <span class="muted" style="display:flex;align-items:center;gap:3px">${esc(T[L].less)} ${RAMP.map((c) => `<i style="width:16px;height:10px;border-radius:2px;background:${c}"></i>`).join('')} ${esc(T[L].more)}</span>
    </div>
    <div style="max-height:220px;overflow:auto;margin-top:12px" tabindex="0" role="region" aria-label="${esc(T[L].country)}"><table class="t" style="width:100%;min-width:0"><thead><tr><th>${esc(T[L].country)}</th><th style="text-align:right">${esc(label)}</th>${applies ? `<th style="text-align:right">${esc(T[L].colApplies)}</th>` : ''}</tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(countryName(r.country, L))}</td><td style="text-align:right">${Number(r.views)}</td>${applies ? `<td style="text-align:right">${Number(r.applies)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
  </div>`;
}

// En el celular no hay «pasar el mouse»: al tocar un país se muestra su número.
if (typeof document !== 'undefined') {
  const show = (e) => {
    const p = e.target.closest?.('.world path[data-n]');
    if (p) p.closest('.world').querySelector('.world-readout').textContent = p.dataset.n;
  };
  document.addEventListener('pointerover', show);
  document.addEventListener('click', show);
}

export async function openStats({ title, load, lang: L }) {
  let d = document.getElementById('d-stats');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'd-stats';
    d.style.cssText = 'width:min(760px,94vw);max-height:92vh;border:0;border-radius:18px;padding:22px';
    document.body.appendChild(d);
  }
  const head = `<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><h2 style="margin:0;font-size:22px;font-weight:800">${esc(title)}</h2><form method="dialog"><button class="btn btn-line btn-sm">${esc(T[L].close)}</button></form></div>`;
  d.innerHTML = `${head}<p class="muted">…</p>`;
  if (!d.open) d.showModal();
  try {
    const s = await load();
    const rate = s.views && s.applies <= s.views ? Math.round(s.applies / s.views * 100) : '—';
    const tiles = [[T[L].views, s.views], [T[L].applies, s.applies], [T[L].rate, rate], [T[L].shares, s.shares]];
    d.innerHTML = `${head}
      <div class="stats" style="margin-top:14px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">${tiles.map(([l, v]) => `<div class="stat"><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}</div>
      <p class="muted" style="font-size:13px">${esc(T[L].note)}${s.since ? ` ${esc(T[L].since)} ${esc(new Date(s.since).toLocaleDateString(L === 'pt' ? 'pt-BR' : 'es-PY'))}.` : ''}</p>
      <h3 style="font-size:17px;margin:6px 0 10px">${esc(T[L].map)}</h3>
      ${await mapHTML(s.countries, L, { applies: true })}`;
  } catch {
    d.innerHTML = `${head}<div class="alert alert-err" style="margin-top:14px">${esc(T[L].error)}</div>`;
  }
}
