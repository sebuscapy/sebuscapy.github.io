// Cuentas de la calculadora de sueldo. Reglas del Paraguay, revisadas el 1 de enero de 2027.
// Jornal = sueldo mensual / 26 (así sale el jornal mínimo oficial) e IPS del trabajador: 9 %.
// Aguinaldo: lo cobrado en el año dividido 12, sin descuento de IPS. Vacaciones: Código del Trabajo, art. 218.
export const MINIMO = 3044000, IPS = 0.09, JORNALES = 26;
export const VACACIONES = { menos1: 0, hasta5: 12, hasta10: 18, mas10: 30 };

export function calcular({ monto, por = 'mes', horas = 8, extra = 0, meses = 12, antiguedad = 'hasta5' }) {
  const mes = por === 'hora' ? monto * horas * JORNALES : por === 'dia' ? monto * JORNALES : monto;
  const jornal = mes / JORNALES, bruto = mes + extra, ips = bruto * IPS, dias = VACACIONES[antiguedad] ?? 0;
  return {
    mes, jornal, hora: jornal / horas, bruto, ips, neto: bruto - ips,
    aguinaldo: (bruto * meses) / 12, anio: bruto * meses + (bruto * meses) / 12,
    dias, vacaciones: jornal * dias,
    bajoMinimo: horas >= 8 && Math.round(mes) < MINIMO - JORNALES,   // tolera el redondeo del jornal mínimo
  };
}
// «3.500.000», «3500000» o «3 500 000» son lo mismo; en guaraníes no hay centavos.
export const numero = (s) => Number(String(s ?? '').replace(/\D/g, '').slice(0, 12)) || 0;
export const gs = (n) => `Gs. ${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
