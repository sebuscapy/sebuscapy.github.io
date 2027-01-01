// La búsqueda por palabras (src/assets/js/busca.js). Uso: node testes/busca.mjs
import { palabras, raiz, conPalabra } from '../src/assets/js/busca.js';
const V = [
  { id: 1, title: 'Vendedor/a de salón', area: 'Ventas', city: 'Luque', modality: 'presencial', description: 'Atención en la tienda.', company_name: 'Uno' },
  { id: 2, title: 'Agente de atención al cliente', area: 'Atención al cliente', city: 'Asunción', modality: 'remoto', description: 'Responder correos.', company_name: 'Dos' },
  { id: 3, title: 'Cajero/a', area: 'Ventas', city: 'Asunción', modality: 'presencial', description: 'Cobrar.', company_name: null },
  { id: 4, title: 'Analista de compras', area: 'Compras y logística', city: 'Luque', modality: 'presencial', description: 'Comprar.', company_name: 'Uno' },
  { id: 5, title: 'Analista contable', area: 'Administración', city: 'Luque', modality: 'presencial', description: 'Registrar compras.', company_name: 'Uno' },
];
const ids = (q) => conPalabra(V, q).map((v) => v.id).join();
const casos = [
  ['vacía no filtra', ids(''), '1,2,3,4,5'], ['solo espacios', ids('  '), '1,2,3,4,5'],
  ['femenino', ids('cajera'), '3'], ['plural', ids('vendedores'), '1'], ['cargo y ciudad', ids('vendedora luque'), '1'],
  ['sin la preposición', ids('atencion cliente'), '2'], ['palabras en otro orden', ids('compras analista'), '4,5'],
  ['la frase exacta gana', ids('analista de compras'), '4'], ['una remota no es de la ciudad', ids('agente asuncion'), ''],
  ['no existe', ids('astronauta'), ''], ['solo signos', ids('%%'), ''],
  ['signos fuera', /[%,()"*\\_]/.test(palabras('ven%ta,(x)"y*_z\\').join('')) ? 'sí' : 'no', 'no'],
  ['ventas no se corta', raiz('ventas'), 'ventas'], ['gerentes', raiz('gerentes'), 'gerente'], ['enfermera', raiz('enfermera'), 'enfermer'],
  ['hasta seis palabras', palabras('uno dos tres cuatro cinco seis siete ocho').length, 6],
];
const mal = casos.filter(([, a, b]) => a !== b);
mal.forEach(([n, a, b]) => console.log(`FALLA ${n}: «${a}» en vez de «${b}»`));
console.log(`${casos.length - mal.length} de ${casos.length} pruebas de búsqueda OK`);
process.exit(mal.length ? 1 : 0);
