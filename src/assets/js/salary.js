// Salario: solo números. Mismas reglas que la base de datos (salary_text).
// Las primeras funciones no usan el navegador: también las usa scripts/build.mjs.
const SIGN = { PYG: 'Gs.', BRL: 'R$', USD: 'US$' };

// «4.000.000» o «1.500,50»: punto para los miles, coma para los decimales.
export function parseAmount(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return NaN;
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return n > 0 && n < 1e10 ? n : NaN;
}
export function formatAmount(n) {
  const [int, dec] = Number(n).toFixed(2).split('.');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec === '00' ? '' : `,${dec}`);
}
export function salaryText(cur, lo, hi, commission) {
  const s = SIGN[cur] || SIGN.PYG;
  let text = '';
  if (lo != null && hi != null) text = lo === hi ? `${s} ${formatAmount(lo)}` : `${s} ${formatAmount(lo)} a ${formatAmount(hi)}`;
  else if (lo != null) text = `Desde ${s} ${formatAmount(lo)}`;
  else if (hi != null) text = `Hasta ${s} ${formatAmount(hi)}`;
  else if (commission) text = 'A convenir';
  return text && commission ? `${text} + comisiones` : text || null;
}
// El texto se guarda en español; aquí se traducen solo las palabras fijas.
export function salaryLabel(text, t) {
  return String(text)
    .replace(/^Desde /, () => `${t('Desde')} `)
    .replace(/^Hasta /, () => `${t('Hasta')} `)
    .replace(/^A convenir/, () => t('A convenir'))
    .replace(/ \+ comisiones$/, () => ` + ${t('comisiones')}`);
}

// ---------- formulario ----------
const ERRORS = {
  format: 'Usá punto para los miles y coma para los decimales (ej.: 4.500.000).',
  range: 'El «Hasta» tiene que ser igual o mayor que el «Desde».',
};
export function readSalary(form) {
  const lo = parseAmount(form.elements.salary_min.value), hi = parseAmount(form.elements.salary_max.value);
  const error = Number.isNaN(lo) || Number.isNaN(hi) ? ERRORS.format : lo != null && hi != null && hi < lo ? ERRORS.range : null;
  return { error, values: { salary_currency: form.elements.salary_currency.value, salary_min: lo, salary_max: hi, salary_commission: form.elements.salary_commission.checked } };
}
export function fillSalary(form, j) {
  form.elements.salary_currency.value = j.salary_currency || 'PYG';
  form.elements.salary_min.value = j.salary_min != null ? formatAmount(j.salary_min) : '';
  form.elements.salary_max.value = j.salary_max != null ? formatAmount(j.salary_max) : '';
  form.elements.salary_commission.checked = !!j.salary_commission;
}
// Muestra, mientras se escribe, cómo va a aparecer el salario. Devuelve la función que la actualiza.
export function bindSalary(form, t) {
  const box = form.querySelector('.salario-vista');
  const update = () => {
    const { error, values: v } = readSalary(form);
    const text = error ? null : salaryText(v.salary_currency, v.salary_min, v.salary_max, v.salary_commission);
    box.classList.toggle('mal', !!error);
    box.querySelector('span').hidden = !!error;
    box.querySelector('strong').textContent = error ? t(error) : text ? salaryLabel(text, t) : t('Salario a convenir');
  };
  for (const name of ['salary_min', 'salary_max']) {
    form.elements[name].addEventListener('input', (e) => {
      const clean = e.target.value.replace(/[^\d.,]/g, '');
      if (clean !== e.target.value) e.target.value = clean;
    });
  }
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('reset', () => setTimeout(update));
  update();
  return update;
}
