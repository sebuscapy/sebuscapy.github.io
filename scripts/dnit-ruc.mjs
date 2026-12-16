// Filtra la lista pública de RUC de la DNIT (ruc0.txt a ruc9.txt) y deja solo personas jurídicas (80xxxxxx).
// Uso: node scripts/dnit-ruc.mjs carpeta-con-txt salida.csv
// Formato de la DNIT: RUC|NOMBRE|DV|RUC ANTERIOR|ESTADO|
// El registro de GitHub es público: solo se muestran cantidades.
import { createReadStream, createWriteStream, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

const [carpeta, salida] = process.argv.slice(2);
const ESTADOS = new Set(['ACTIVO', 'SUSPENSION TEMPORAL', 'CANCELADO', 'CANCELADO DEFINITIVO', 'BLOQUEADO']);
const dv = (r) => { let s = 0; for (let i = 0; i < r.length; i++) s += Number(r[r.length - 1 - i]) * (i + 2); const m = s % 11; return m > 1 ? 11 - m : 0; };
const csv = (s) => `"${s.replace(/"/g, '""')}"`;

const out = createWriteStream(salida, 'utf8');
const n = { lineas: 0, empresas: 0, activas: 0, descartadas: 0 };
const vistos = new Set();
const archivos = readdirSync(carpeta).filter((f) => /^ruc[0-9]\.txt$/i.test(f)).sort();
for (const f of archivos) {
  for await (const linea of createInterface({ input: createReadStream(`${carpeta}/${f}`, 'utf8'), crlfDelay: Infinity })) {
    if (!linea.trim()) continue;
    n.lineas++;
    const p = linea.replace(/^﻿/, '').split('|').map((x) => x.trim());
    if (!/^80[0-9]{6}$/.test(p[0])) continue;                       // personas físicas: no se guardan
    const nombre = (p[1] || '').replace(/[\u0000-\u001f\\]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!nombre || !ESTADOS.has(p[4]) || p[2] !== String(dv(p[0])) || vistos.has(p[0])) { n.descartadas++; continue; }
    vistos.add(p[0]); n.empresas++; if (p[4] === 'ACTIVO') n.activas++;
    if (!out.write(`${p[0]}-${p[2]},${csv(nombre)},${csv(p[4])}\n`)) await once(out, 'drain');
  }
}
out.end(); await once(out, 'finish');
console.log(`Archivos: ${archivos.length}. Líneas: ${n.lineas}. Empresas: ${n.empresas} (${n.activas} activas). Descartadas: ${n.descartadas}.`);
if (archivos.length !== 10) { console.error('Se esperaban 10 archivos: no se carga nada.'); process.exit(1); }
