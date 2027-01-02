// Aprendizaje de «Armá tu currículum»: lo que la IA diga pasa por controles fijos. Uso: node testes/cv-ia.mjs (Node 22.18+ o 24)
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const src = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/cv-ia/nucleo.ts', import.meta.url), 'utf8'));
const { limpiarFicha, leerVacancias, clasificar } = await import(`data:text/javascript,${encodeURIComponent(src)}`);
const { OFICIO } = await import('../src/assets/js/cv-oficios.js');
let mal = 0, n = 0; const ok = (m, a, b) => { n += 1; if (JSON.stringify(a) !== JSON.stringify(b)) { mal += 1; console.log(`FALLA ${m}: ${JSON.stringify(a)}`); } };
const O = [['ventas', 'Ventas'], ['caja', 'Caja']], v = { id: '1', titulo: 'Cajero', texto: 'Dos años de experiencia. Secundaria completa.' };
ok('acepta lo que está en el anuncio', limpiarFicha({ oficios: ['caja', 'inventado'], equivalentes: ['Cajera', 'a@b.com'], anos: 2, estudios: 'secundaria', carreras: ['Contabilidad'] }, v, O), { oficios: ['caja'], equivalentes: ['Cajera'], anos: 2, estudios: 'secundaria' });
ok('no acepta años ni estudios inventados', limpiarFicha({ oficios: ['caja'], anos: 5, estudios: 'universitario' }, { titulo: 'Cajero', texto: 'Buen trato.' }, O), { oficios: ['caja'] });
ok('respuesta rota no rompe', limpiarFicha(null, v, O), {});
ok('ignora vacancias que no pidió', await leerVacancias([v], O, async () => ({ fichas: [{ id: '9', oficios: ['caja'] }] })), { fichas: {} });
let k = 0; const ia = async () => ({ frases: [{ frase: 'gomero', es_trabajo: true, oficio: 'ventas' }, { frase: 'dudoso', es_trabajo: true, oficio: k++ ? 'caja' : 'ventas' }, { frase: 'juan perez', es_trabajo: false, oficio: '' }] });
ok('aprende solo si coincide dos veces y borra lo que no es un trabajo', (await clasificar(['gomero', 'dudoso', 'juan perez'], O, ia)).palabras.map((x) => x.estado), ['aprendida', 'revisar', 'borrar']);
const sql = readFileSync(new URL('../supabase/migrations/20270101000017_cv_aprendizaje.sql', import.meta.url), 'utf8');
ok('todos los oficios están en la base', Object.keys(OFICIO).filter((id) => !sql.includes(`('${id}', '${OFICIO[id].nombre}'`)), []);
console.log(`${n - mal} de ${n} pruebas de aprendizaje OK`); process.exit(mal ? 1 : 0);
