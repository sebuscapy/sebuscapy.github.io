// Lectura del currículum y vacancias sugeridas (src/assets/js/cv-*.js). Uso: node testes/cv.mjs. Las personas son inventadas.
import { entender, titulo, fechas, anosDeExperiencia } from '../src/assets/js/cv-entender.js';
import { recomendar, anosPedidos, estudiosPedidos } from '../src/assets/js/cv-vacancias.js';
import { readFileSync } from 'node:fs';
const PY = JSON.parse(readFileSync(new URL('../src/data/distritos.json', import.meta.url)));
const ciudades = Object.values(PY).flat();
const CVS = {
 clasico: `CURRICULUM VITAE
DATOS PERSONALES
Nombre y Apellido: María Liz Benítez Ramírez
C.I. N°: 4.567.890
Fecha de Nacimiento: 12/03/1998
Estado Civil: Soltera
Dirección: Avda. Fernando de la Mora c/ Ytororó, Luque
Teléfono: 0981 234 567
Correo: maliz.benitez@gmail.com

OBJETIVO
Formar parte de una empresa donde pueda crecer
y aportar mis conocimientos.

ESTUDIOS REALIZADOS
Primaria: Escuela Básica N° 123 San José 2004 - 2009
Secundaria: Colegio Nacional de Luque (2010-2015)
Universitario: Universidad Nacional de Asunción - Contabilidad, 2do año en curso

EXPERIENCIA LABORAL
Empresa: Supermercado Stock
Cargo: Cajera
Periodo: marzo 2017 a diciembre 2019
Funciones: Cobro a clientes, arqueo de caja

Empresa: Farmacenter S.A.
Cargo: Vendedora
Período: 2020 hasta la fecha
Funciones:
- Atención al cliente
- Reposición de productos

CURSOS
Excel intermedio - SNPP 2018
Atención al cliente - SINAFOCAL 2019

IDIOMAS
Español y Guaraní

REFERENCIAS PERSONALES
Juan Pérez: 0971 111 222
Lic. Ana López
Cel: 0982 333 444`,
 canva: `JUAN CARLOS
GONZÁLEZ
Auxiliar administrativo
C O N T A C T O
+595 971 555 666
juan.g@hotmail.com
San Lorenzo, Paraguay
linkedin.com/in/juan-gonzalez-123
H A B I L I D A D E S
• Excel avanzado
• Facturación electrónica
• Trabajo en equipo
I D I O M A S
Español nativo
Inglés básico
S O B R E  M Í
Auxiliar administrativo con 4 años de experiencia en facturación y compras.
E X P E R I E N C I A  L A B O R A L
Auxiliar administrativo
Distribuidora del Sur S.R.L. | San Lorenzo
Feb 2021 - Actualidad
• Emisión de facturas y notas de crédito.
• Control de stock y pedidos a proveedores nacionales
e internacionales.
Cadete
Estudio Contable Ramos
01/2019 – 12/2020
• Trámites bancarios
E D U C A C I Ó N
Lic. en Administración de Empresas
Universidad Americana
2018 - 2023`,
 portugues: `Rafael Souza Lima
Ciudad del Este - Paraguai | (45) 99912-3456 | rafael.lima@outlook.com

Resumo profissional
Comprador com 8 anos de experiência em suprimentos, negociação com fornecedores e importação.

Experiência Profissional
Comprador Pleno – Indústria Foz Ltda (03/2018 – atual)
- Cotações e negociação com fornecedores
- Importação do Paraguai
Assistente de Compras – Mercado Iguaçu (2014 – 2018)
- Pedidos de compra

Formação Acadêmica
Administração de Empresas – Unioeste – 2013

Idiomas
Português nativo, Espanhol avançado, Inglês intermediário

Conhecimentos
SAP, Excel avançado, Power BI`,
 fechaPrimero: `Pedro Duarte
Chofer
Capiatá
0991-222333
EXPERIENCIAS LABORALES
2019 - 2023
Chofer de camión
Transportadora Guaraní
Reparto de mercaderías en todo el país.
2015 - 2019	Repartidor	Bebidas SA
Entregas en Central.
FORMACIÓN
Bachiller Técnico, Colegio Nacional de Capiatá, 2014
CONOCIMIENTOS: Licencia profesional B, mecánica básica, Google Maps`,
 primerEmpleo: `Hoja de Vida
Lucía Fernández
Tel. (0985) 123-456   lucia@mail.com
Encarnación
Perfil: Joven responsable, busco mi primer empleo en atención al cliente.
Educación: Bachillerato en Ciencias Sociales
Centro Regional de Educación
2023
Habilidades: Computación, redes sociales, trato amable`,
 mayus: `CURRICULUM VITAE
ROBERTO DANIEL AQUINO
C.I. 3.222.111 - TEL. 0975 888 999
BARRIO SAN PABLO - ASUNCION
FORMACION ACADEMICA
- SECUNDARIO CONCLUIDO: COLEGIO TECNICO NACIONAL
- CURSO DE ELECTRICIDAD INDUSTRIAL - SNPP
EXPERIENCIA
- ELECTRICISTA EN CONSTRUCTORA HEISECKE S.A. DESDE 2018 HASTA 2022
- AYUDANTE DE OBRAS EN INGENIERIA DEL SUR DE 2015 A 2017
REFERENCIAS LABORALES
ING. CARLOS MEZA 0981 222 333`,
 titulosPrimero: `Sofía Cáceres Ojeda
Analista de Recursos Humanos
Asunción | 0983 111 000 | sofia@mail.com | linkedin.com/in/sofiac
Experiencia profesional
Banco Regional	Ene. 2022 – Presente
Analista de Recursos Humanos
Selección de personal y liquidación de salarios.
Coordinación de capacitaciones internas para 300 colaboradores de todo el país,
con seguimiento mensual.
Grupo Vierci	Jun. 2018 – Dic. 2021
Asistente de RRHH
Control de asistencia.
Formación
Universidad Católica	2013 – 2018
Licenciatura en Psicología Laboral
Idiomas: Inglés avanzado, Portugués intermedio
Herramientas: Excel, SAP; Power BI`,
 sinTitulos: `Hola soy Marta, tengo 30 años y busco trabajo de limpieza en Lambaré. 0961 222 333`,
 vacio: ``,
};

const casos = []; const ok = (n, a, b) => casos.push([n, JSON.stringify(a), JSON.stringify(b)]);
const R = Object.fromEntries(Object.entries(CVS).map(([k, v]) => [k, entender(v, { ciudades, grandes: k === 'canva' ? ['JUAN CARLOS', 'GONZÁLEZ'] : [] }).datos]));
const exp = (k) => R[k].exp.map((e) => [e.puesto, e.lugar, e.desde, e.hasta]), est = (k) => R[k].est.map((e) => [e.puesto, e.lugar]);
ok('nombre con etiqueta', R.clasico.nombre, 'María Liz Benítez Ramírez'); ok('nombre en dos renglones', R.canva.nombre, 'Juan Carlos González'); ok('nombre en mayúsculas', R.mayus.nombre, 'Roberto Daniel Aquino');
ok('la cédula no es el teléfono', [R.clasico.telefono, R.mayus.telefono], ['0981 234 567', '0975 888 999']);
ok('la cédula y el nacimiento no pasan a ningún campo', /4\.567\.890|12\/03\/1998|Soltera/.test(JSON.stringify(R.clasico)), false);
ok('la calle no es la ciudad', R.clasico.ciudad, 'Luque'); ok('el apellido no es la ciudad', R.portugues.ciudad, 'Ciudad del Este');
ok('trabajos con etiquetas', exp('clasico'), [['Cajera', 'Supermercado Stock', 'marzo 2017', 'diciembre 2019'], ['Vendedora', 'Farmacenter S.A.', '2020', 'actual']]);
ok('título antes de la fecha', exp('canva'), [['Auxiliar administrativo', 'Distribuidora del Sur S.R.L. | San Lorenzo', 'feb 2021', 'actual'], ['Cadete', 'Estudio Contable Ramos', '01/2019', '12/2020']]);
ok('fecha antes del título', exp('fechaPrimero'), [['Chofer de camión', 'Transportadora Guaraní', '2019', '2023'], ['Repartidor', 'Bebidas SA', '2015', '2019']]);
ok('un trabajo por viñeta', exp('mayus'), [['Electricista', 'Constructora Heisecke S.A.', '2018', '2022'], ['Ayudante de Obras', 'Ingenieria del Sur', '2015', '2017']]);
ok('en portugués', [R.portugues.idioma, ...exp('portugues')[0]], ['pt', 'Comprador Pleno', 'Indústria Foz Ltda', '03/2018', 'actual']);
ok('empresa y fecha en el mismo renglón', exp('titulosPrimero')[1], ['Asistente de RRHH', 'Grupo Vierci', 'jun. 2018', 'dic. 2021']);
ok('estudios', est('titulosPrimero'), [['Licenciatura en Psicología Laboral', 'Universidad Católica']]); ok('estudios sin fecha', est('mayus')[1], ['Curso de Electricidad Industrial', 'SNPP']);
ok('renglón cortado se une', R.canva.exp[0].detalle.split('\n').length, 2); ok('idiomas', R.clasico.idiomas, 'Español\nGuaraní'); ok('conocimientos', R.titulosPrimero.habilidades, 'Excel\nSAP\nPower BI');
ok('texto vacío no rompe', [R.vacio.nombre, R.vacio.exp.length], ['', 0]);
ok('títulos', ['Experiencia Laboral y Profesional', 'FORMAÇÃO ACADÊMICA', 'Cursos realizados', 'Vendedor de cursos', 'Sobre mí'].map(titulo), ['exp', 'est', 'est', null, 'perfil']);
ok('fechas', ['Marzo a junio de 2021', 'Desde 2019', '05/2020 al 07/2021', '(2018 - Presente)', 'Ruta 2 km 15'].map((x) => { const f = fechas(x); return f && [f.desde, f.hasta]; }), [['marzo 2021', 'junio 2021'], ['2019', 'actual'], ['05/2020', '07/2021'], ['2018', 'actual'], null]);
ok('años sin contar dos veces', anosDeExperiencia([{ desde: '2018', hasta: '2022' }, { desde: '2020', hasta: '2023' }]), 5);

const V = (title, area, city, x = {}) => ({ slug: title + city, title, area, city, modality: 'presencial', source: 'daily', company_name: title, description: `La empresa busca ${title}.`, requirements: null, published_at: '2027-01-01', ...x });
const JOBS = [V('Cajero/a minorista', 'Atención al cliente', 'Asunción'), V('Vendedor/a de tienda', 'Ventas', 'Luque'), V('Analista de Compras Internacionales', 'Compras y logística', 'Ciudad del Este', { requirements: 'Mínimo 12 años de experiencia' }), V('Desarrollador/a Backend', 'Tecnología', 'Asunción'),
  V('Auxiliar de Limpieza', 'Otros', 'Asunción'), V('Chofer Corporativo', 'Compras y logística', 'Ciudad del Este'), V('Sales Manager, Customer Success', 'Ventas', 'Asunción', { modality: 'remoto' }), V('Asistente de Nómina', 'Administración', 'Asunción'), V('Auxiliar de administración', 'Administración', 'San Lorenzo')];
const dep = {}; for (const [d, cs] of Object.entries(PY)) for (const c of cs) dep[c] = d.startsWith('Asunción') ? 'Central' : d;
const rec = (k, o) => recomendar(R[k], JOBS, { deptoDe: (c) => dep[c] || null, ...o }), tit = (k, o) => rec(k, o).map((r) => r.j.title);
ok('cajera: caja y ventas, no programación', [tit('clasico').slice(0, 2).sort(), tit('clasico').includes('Desarrollador/a Backend')], [['Cajero/a minorista', 'Vendedor/a de tienda'], false]);
ok('comprador: avisa los años que pide', recomendar({ ...R.portugues, exp: [{ puesto: 'Comprador', desde: '2018', hasta: '2022' }] }, JOBS)[0].avisos, ['pide 12']);
ok('sin inglés, la vacancia en inglés no va primera', tit('clasico')[0] !== 'Sales Manager, Customer Success', true);
ok('solo cerca', tit('fechaPrimero', { cerca: true }).includes('Chofer Corporativo'), false); ok('chofer', tit('fechaPrimero')[0], 'Chofer Corporativo');
ok('recursos humanos', tit('titulosPrimero')[0], 'Asistente de Nómina'); ok('administración', tit('canva')[0], 'Auxiliar de administración'); ok('primer empleo: sale de la presentación', tit('sinTitulos'), ['Auxiliar de Limpieza']);
ok('sin datos no inventa', tit('vacio'), []);
ok('años pedidos', ['Mínimo 3 años de experiencia', 'Experiencia de dos años', 'Tener 18 años o más', 'Entre 4 a 10 años de experiencia', 'Se valoran hasta 2 años de experiencia'].map((x) => anosPedidos(V('x', 'Otros', 'y', { requirements: x }))), [3, 2, null, 4, null]);
{ // Cruce de experiencia, estudios y lugar, y lo que se aprende
  const yo = { cargo: 'Auxiliar administrativo', ciudad: 'Luque', exp: [{ puesto: 'Auxiliar administrativo', desde: '2020', hasta: '2024' }], est: [{ puesto: 'Licenciatura en Contabilidad', lugar: 'UNA', hasta: 'en curso' }] };
  const L = [V('Auxiliar administrativo A', 'Administración', 'Luque', { requirements: 'Estudiante de Contabilidad' }), V('Auxiliar administrativo B', 'Administración', 'Encarnación'), V('Auxiliar administrativo C', 'Administración', 'Luque', { requirements: 'Título universitario en Contabilidad' }), V('Gomero', 'Otros', 'Luque'), V('Gestor', 'Otros', 'Luque')];
  const r = (x = {}, q = yo) => recomendar(q, L, { deptoDe: (c) => dep[c] || null, ...x }), de = (l, n) => l.find((y) => y.j.title.endsWith(n));
  const a = r(); ok('cruza los tres', [a[0].j.title, a[0].experiencia, a[0].estudios.que, a[0].lugar, de(a, 'B').lugar, de(a, 'C').estudios.que], ['Auxiliar administrativo A', { oficio: 'Administración', anos: 4 }, 'carrera', 'ciudad', 'lejos', 'falta']);
  ok('estudios pedidos', ['Estudiante o egresado de Derecho', 'Bachillerato concluido\nEstudios universitarios', 'Secundaria completa\nSe valora título universitario', 'Estudiante o egresado de bachillerato técnico', 'Buen trato'].map((x) => estudiosPedidos({ requirements: x })), [3, 4, 1, 2, null]);
  ok('la ficha de la IA dice qué oficio es', [!!de(a, 'Gestor'), !!de(r({ aprendido: { fichas: { GestorLuque: { oficios: ['administracion'] } } } }), 'Gestor')], [false, true]);
  const g = { ...yo, cargo: 'Chapista', exp: [{ puesto: 'Chapista', desde: '2020', hasta: '2022' }], est: [] };
  const M = [V('Auxiliar Mecánico', 'Otros', 'Luque')]; ok('una palabra aprendida alcanza', [recomendar(g, M).length, recomendar(g, M, { aprendido: { palabras: { chapista: 'mecanica' } } }).length], [0, 1]);
  ok('las respuestas mueven el puntaje', de(r({ aprendido: { afinidad: { 'administracion>administracion': -10 } } }), 'A').puntos, a[0].puntos - 10);
}
const mal = casos.filter(([, a, b]) => a !== b);
mal.forEach(([n, a, b]) => console.log(`FALLA ${n}: ${a} en vez de ${b}`));
console.log(`${casos.length - mal.length} de ${casos.length} pruebas de currículum OK`);
process.exit(mal.length ? 1 : 0);
