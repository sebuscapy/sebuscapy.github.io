import { boot } from './app.js';
import { $$ } from './lib.js';
import { storage } from './lib.js';

boot({ page: 'guia' });
const LABEL = { es: { py: 'Soy paraguayo/a', ext: 'Soy brasileño/a o de otro país', front: 'Vivo en la frontera y trabajo del otro lado' }, pt: { py: 'Sou paraguaio/a', ext: 'Sou brasileiro/a ou de outro país', front: 'Moro na fronteira e trabalho do outro lado' } };
let sit = new URLSearchParams(location.search).get('situacion') || storage('sebuscapy-sit') || 'ext';
function show() {
  $$('[data-sit]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.sit === sit)));
  $$('[data-docs]').forEach((u) => { u.hidden = u.dataset.docs !== sit; });
  $$('[data-only]').forEach((blk) => { const l = blk.dataset.only; blk.querySelectorAll('[data-sit-label]').forEach((p) => { p.textContent = (l === 'pt' ? 'Segundo a sua situação: ' : 'Según tu situación: ') + LABEL[l][sit]; }); });
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-sit]'); if (!b) return; sit = b.dataset.sit; storage('sebuscapy-sit', sit); show(); });
show();
