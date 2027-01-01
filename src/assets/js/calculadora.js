import { boot } from './app.js';
import { calcular, numero, gs, MINIMO } from './calculo.js';
import { t } from './i18n.js';
import { $, esc } from './lib.js';

boot({ page: 'guia' });
const f = $('#calc'), miles = (n) => (n ? gs(n).slice(4) : '');
function pintar() {
  const r = calcular({ monto: numero(f.monto.value), por: f.por.value, horas: Number(f.horas.value), extra: numero(f.extra.value), meses: Number(f.meses.value), antiguedad: f.antiguedad.value });
  const fila = ([txt, v, nota, clase]) => `<div class="calc-fila ${clase || ''}"><dt>${esc(t(txt))}${nota ? `<small>${esc(nota)}</small>` : ''}</dt><dd>${esc(v)}</dd></div>`;
  $('#calc-res').innerHTML = r.mes ? `<dl>${[
    ['Te queda por mes', gs(r.neto), t('después del descuento del IPS'), 'fuerte'],
    ['Sueldo bruto por mes', gs(r.bruto)],
    ['Descuento del IPS (9 %)', `− ${gs(r.ips)}`],
    ['Por día de trabajo', gs(r.jornal)],
    ['Por hora', gs(r.hora)],
    ['Aguinaldo', gs(r.aguinaldo), t('lo cobrado en el año dividido 12')],
    ['Total del año, con aguinaldo', gs(r.anio), t('antes del descuento del IPS')],
    ['Vacaciones pagadas', r.dias ? `${r.dias} ${t('días')}` : t('Todavía no'), r.dias ? `${t('equivalen a')} ${gs(r.vacaciones)}` : t('se ganan al cumplir un año de trabajo')],
  ].map(fila).join('')}</dl>${r.bajoMinimo ? `<div class="alert alert-warn" style="margin-top:16px"><span>${esc(t('Es menos que el salario mínimo para jornada completa:'))} <strong>${gs(MINIMO)}</strong></span></div>` : ''}` : `<p class="muted" style="margin:0">${esc(t('Escribí tu sueldo para ver el resultado.'))}</p>`;
}
for (const c of [f.monto, f.extra]) c.addEventListener('input', () => { c.value = miles(numero(c.value)); });
f.addEventListener('input', pintar);
f.addEventListener('submit', (e) => e.preventDefault());
$('#calc-minimo').addEventListener('click', () => { f.por.value = 'mes'; f.monto.value = miles(MINIMO); pintar(); });
document.addEventListener('langchange', pintar);
pintar();
