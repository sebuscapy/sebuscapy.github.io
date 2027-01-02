// Reduce la lista mundial gratuita de DB-IP (IP to City Lite, CC BY 4.0, https://db-ip.com) a lo que usa el sitio:
// las conexiones del Paraguay, con los nombres de ciudad del portal, y las ciudades vecinas de Brasil y Argentina.
// Uso: zcat dbip-city-lite-AAAA-MM.csv.gz | node scripts/geo-ip.mjs salida.csv
// Entrada: desde,hasta,continente,país,estado,ciudad,latitud,longitud
import { createWriteStream, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const DIST = JSON.parse(readFileSync(new URL('../src/data/distritos.json', import.meta.url), 'utf8'));
const DEP = new Map(Object.keys(DIST).map((d) => [norm(d.replace(/ \(.*/, '')), d]));
const CIU = new Map(Object.entries(DIST).flatMap(([d, l]) => l.map((c) => [`${norm(d.replace(/ \(.*/, ''))}|${norm(c)}`, c])));
// Nombres que DB-IP escribe de otra manera.
const OTRO = { 'doctor juan eulogio estigarribia': 'doctor j eulogio estigarribia', 'san isidro de curuguaty': 'curuguaty', 'la paloma del espiritu santo': 'la paloma', ybytymi: 'ybytimi', guajayvi: 'guayaibi', 'veinticinco de diciembre': '25 de diciembre', independencia: 'colonia independencia', 'colonia menno': 'loma plata', 'parana country club': 'hernandarias', 'san pablo de ycuamandyyu': 'san pablo' };
const FRONTERA = {
  'BR|parana': ['Foz do Iguaçu', 'Santa Terezinha de Itaipu', 'Medianeira', 'Guaíra'],
  'BR|mato grosso do sul': ['Ponta Porã', 'Mundo Novo', 'Coronel Sapucaia', 'Paranhos', 'Sete Quedas', 'Bela Vista', 'Porto Murtinho'],
  'AR|misiones': ['Posadas', 'Puerto Iguazú'], 'AR|formosa': ['Clorinda', 'Formosa'],
};
const ESTADO = { 'BR|parana': 'Paraná', 'BR|mato grosso do sul': 'Mato Grosso do Sul', 'AR|misiones': 'Misiones', 'AR|formosa': 'Formosa' };

// null: no interesa. En el Paraguay, sin ciudad reconocida queda solo el departamento.
export function lugar(pais, estado, ciudad) {
  if (!['PY', 'BR', 'AR'].includes(pais)) return null;
  const e = norm(estado.replace(/ Department$/i, '')), c = norm(ciudad.replace(/ \(.*/, ''));
  if (pais !== 'PY') { const k = `${pais}|${e}`, x = FRONTERA[k]?.find((y) => norm(y) === c); return x ? { pais, depto: ESTADO[k], ciudad: x } : null; }
  const d = DEP.get(e);
  return d ? { pais, depto: d.replace(' (Distrito Capital)', ' (capital)'), ciudad: CIU.get(`${e}|${OTRO[c] || c}`) || '' } : { pais, depto: '', ciudad: '' };
}
export const partir = (l) => [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2]).replace(/""/g, '"'));

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const out = createWriteStream(process.argv[2], 'utf8'), q = (s) => `"${s.replace(/"/g, '""')}"`;
  const n = { leidas: 0, PY: 0, BR: 0, AR: 0, sin_ciudad: 0 };
  for await (const l of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    n.leidas++;
    if (!/,"?(PY|BR|AR)"?,/.test(l)) continue;
    const [a, b, , pais, est, ciu] = partir(l), x = lugar(pais, est, ciu);
    if (!x || !/^[0-9a-f.:]+$/i.test(a) || !/^[0-9a-f.:]+$/i.test(b)) continue;
    n[pais]++; if (!x.ciudad) n.sin_ciudad++;
    if (!out.write(`${a},${b},${pais},${q(x.depto)},${q(x.ciudad)}\n`)) await once(out, 'drain');
  }
  out.end(); await once(out, 'finish');
  console.log(`Leídas: ${n.leidas}. Guardadas: Paraguay ${n.PY} (sin ciudad ${n.sin_ciudad}), frontera de Brasil ${n.BR}, frontera de Argentina ${n.AR}.`);
}
