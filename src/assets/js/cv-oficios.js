// Oficios y conocimientos que reconoce la lectura del currículum, en español, portugués e inglés, con el área del sitio a la que pertenecen.
// Para enseñar uno nuevo alcanza con sumar una línea: clave, cómo se muestra, área (o null si sirve para cualquiera) y cómo se escribe.
import { norm } from './lib.js';

const LISTA = [
  // oficios
  ['compras', 'Compras', 'Compras y logística', /\bcomprador|\bcompras?\b|\babastecimiento|\bsuprimentos?\b|\bsuministros\b|\bprocurement|\badquisicion|\bbuyer\b|\bsourcing\b|\bsupply chain/],
  ['deposito', 'Depósito y stock', 'Compras y logística', /\bdeposito\b|\bdeposit(?:ero|era|ista)|\balmacen|\balmoxarif|\bestoque|\binventari|\bstock|\brepositor|\bpicking|\bwarehouse|\brepositor/],
  ['logistica', 'Logística', 'Compras y logística', /\blogistic|\bdistribucion\b|\bexpedicao|\bdespachos?\b|\bimportacion|\bexportacion|\bcomercio exterior|\bcomex\b|\bdespachante|\baduan|\bshipping/],
  ['chofer', 'Chofer y reparto', 'Compras y logística', /\bchofer|\bconductor|\bmotorista|\bmotoboy|\brepartidor|\bdelivery\b|\bcamioner|\bentregador|\bdriver\b/],
  ['ventas', 'Ventas', 'Ventas', /\bvendedor|\bventas?\b|\bvendas\b|\bcomercial(?:es)?\b(?! exterior)|\bpreventista|\bsales\b|\baccount executive|\bbusiness development|\bingenieria comercial|\bpromotor|\bimpulsador|\btelemarketing|\btelevent/],
  ['caja', 'Caja', 'Ventas', /\bcajer|\bcaixa\b|\bcaja\b|\barqueo|\bcashier/],
  ['tienda', 'Tienda y salón', 'Ventas', /\bencargad\w+ de (?:tienda|sucursal|salon|local)|\bsucursal|\bsalon de venta|\btienda|\bloja\b|\brepositor|\bvitrin|\bmerchandis|\bretail/],
  ['marketing', 'Marketing', 'Ventas', /\bmarketing|\bcommunity manager|\bredes sociales|\bredes sociais|\bsocial media|\bpublicidad|\btrade\b|\bbrand\b|\bseo\b|\bpublicidade|\binfluencer/],
  ['administracion', 'Administración', 'Administración', /\badministrativ|\badministracao|\badministracion\b|\badministrador|\bsecretari|\bauxiliar de oficina|\basistente de oficina|\bingenieria comercial|\boffice manager|\bescritorio\b|\badministrative|\barchivo\b/],
  ['contabilidad', 'Contabilidad', 'Administración', /\bcontab|\bcontador|\baccountant|\baccounting|\btributari|\bimpuestos|\bauditor|\bbalance\b|\bcontadur|\bfiscal\b/],
  ['finanzas', 'Finanzas', 'Administración', /\bfinanz|\bfinance|\bfinanceir|\btesorer|\bcreditos?\b|\bbancari|\bfinancier|\bcuentas a pagar|\bcontas a pagar/],
  ['facturacion', 'Facturación', 'Administración', /\bfactura|\bfaturamento|\bbilling/],
  ['rrhh', 'Recursos humanos', 'Administración', /\brecursos humanos|\brr\.? ?hh|\btalento humano|\brecrut|\breclutamiento|\bseleccion de personal|\bhuman resources|\brecruiter|\bnomina\b|\bfolha de pagamento|\bpayroll|\bplanillas? de ips|\bpsicologia (?:laboral|organizacional|del trabajo)/],
  ['legal', 'Derecho', 'Administración', /\babogad|\badvogad|\bjuridic|\bderecho\b|\bdireito\b|\blegal\b|\bescriban|\blawyer/],
  ['atencion', 'Atención al cliente', 'Atención al cliente', /\batencion al (?:cliente|publico)|\batencion a clientes|\batendimento|\batendente|\bcustomer (?:service|success|support|care)|\bcall ?center|\bservicio al cliente|\bteleoperador|\bcontact center|\bsac\b/],
  ['recepcion', 'Recepción', 'Atención al cliente', /\brecepcion(?:ista|es)?\b(?! de )|\brecepcao|\brecepcionista|\breceptionist|\bfront desk/],
  ['cobranza', 'Cobranzas', 'Atención al cliente', /\bcobran|\bcobrador|\btelecobran|\bcollections\b/],
  ['desarrollo', 'Programación', 'Tecnología', /\bprogramador|\bdesarrollador|\bdesenvolvedor|\bdeveloper|\bsoftware\b|\bfull ?stack|\bfront ?end|\bback ?end|\bjavascript|\btypescript|\breact\b|\bnode\b|\bjava\b|\bpython\b|\bphp\b|\.net\b|\bprogramacion\b|\bprogramacao/],
  ['datos', 'Datos', 'Tecnología', /\bdata (?:analyst|scien|engineer)|\banalista de dados|\banalista de datos|\bciencia de datos|\bsql\b|\bbig data|\banalytics|\bbusiness intelligence/],
  ['nube', 'Nube e infraestructura', 'Tecnología', /\bcloud\b|\baws\b|\bazure|\bdevops|\bkubernetes|\blinux|\bsysadmin|\binfraestructura (?:ti|it|tecnolog)|\bsite reliability|\bsre\b|\bubuntu/],
  ['soporte', 'Soporte técnico', 'Tecnología', /\bsoporte tecnico|\bsuporte tecnico|\bhelp ?desk|\btecnico (?:en|de|em) informatica|\btechnical support|\bit support|\bredes y|\bsoporte (?:ti|it)|\bmesa de ayuda|\breparacion de (?:pc|computador)/],
  ['qa', 'Pruebas de software', 'Tecnología', /\bqa\b|\btester\b|\bquality assurance|\btesting\b/],
  ['diseno', 'Diseño', 'Tecnología', /\bdisenador|\bdiseno (?:grafico|web|ux|de producto)|\bdesigner|\bdesign\b|\bphotoshop|\billustrator|\bux\b|\bui\b|\bcoreldraw/],
  ['produccion', 'Producción', 'Producción y maquila', /\boperari|\bproduccion\b|\bproducao|\bmaquila|\boperador\w* de (?:maquina|produc|planta)|\bfabrica|\bcostura industrial|\bplanta industrial|\blinea de montaje|\bembalador|\benvasad|\bempaque|\bembalagem|\bfaena/],
  ['costura', 'Costura', 'Producción y maquila', /\bcostur|\bconfeccion|\bconfeccao|\bmodista|\btextil/],
  ['calidad', 'Control de calidad', 'Producción y maquila', /\bcontrol de calidad|\bcontrole de qualidade|\bcalidad\b|\bqualidade|\biso 9|\bquality control/],
  ['mecanica', 'Mecánica', 'Producción y maquila', /\bmecanic|\bautomotr|\bautomotiv|\bchaper|\bgomer/],
  ['electricidad', 'Electricidad', 'Producción y maquila', /\belectric(?:ista|idad|o|a)\b|\beletric|\belectromecanic|\beletromecanic|\belectronic|\beletronic|\brefrigeracion/],
  ['mantenimiento', 'Mantenimiento', 'Producción y maquila', /\bmantenimiento|\bmanutencao|\bmaintenance/],
  ['soldadura', 'Soldadura', 'Producción y maquila', /\bsoldador|\bsoldadura|\bsoldagem|\bherrer|\bmetalurg|\bcalder|\btorner/],
  ['agro', 'Agro y campo', 'Producción y maquila', /\bagronom|\bagricol|\bagropecuar|\bganader|\bveterinar|\btractorist|\bsilo\b|\bagronegocio/],
  ['enfermeria', 'Enfermería', 'Salud', /\benfermer|\bnurse|\bnursing|\bsignos vitales|\binyectables/],
  ['salud', 'Salud', 'Salud', /\bmedic[oa]s?\b|\bodontolog|\bfisioterap|\bkinesiolog|\bnutricion|\bbioquimic|\blaboratorio|\bradiolog|\bpaciente|\binstrumentador|\bhospital|\bpsicolog(?!ia laboral)/],
  ['farmacia', 'Farmacia', 'Salud', /\bfarmac/],
  ['docencia', 'Docencia', 'Educación', /\bdocen|\bprofesor|\bprofessor|\bmaestr[oa]\b|\bteacher|\btutor|\bpedagog|\binstructor|\bparvular/],
  ['construccion', 'Construcción', 'Construcción', /\balbanil|\bpedreiro|\bobra civil|\bobras\b|\bingenier\w* civil|\bengenh\w* civil|\bconstruccion\b|\bconstrucao|\barquitect|\bmaestro de obra|\bplomer|\bencanador|\bpintor|\bcarpinter|\bautocad|\btopograf/],
  ['cocina', 'Cocina', 'Gastronomía y turismo', /\bcocin|\bcozinh|\bchef\b|\bpanader|\bpadeir|\breposter|\bpasteler|\bconfeiteir|\bpizzer|\bparriller|\bgastronom/],
  ['mozo', 'Mozo y barra', 'Gastronomía y turismo', /\bmoz[oa]s?\b|\bgarcon|\bgarcom|\bcamarer|\bbarman|\bbartender|\bbarista|\bmeser[oa]|\bwaiter/],
  ['hoteleria', 'Hotelería y turismo', 'Gastronomía y turismo', /\bhotel|\bturismo|\bmucam|\bhousekeep|\bagencia de viajes|\bhospitality/],
  ['seguridad', 'Seguridad', 'Otros', /\bguardia|\bvigilan|\bseguridad (?:privada|fisica|patrimonial)|\bsereno\b|\bporter[oi]|\bsecurity guard/],
  ['limpieza', 'Limpieza', 'Otros', /\blimpieza|\blimpeza|\bservicios generales|\bservicos gerais|\blimpiador|\bcleaning/],
  ['higiene', 'Seguridad e higiene', 'Otros', /\bseguridad (?:e higiene|ocupacional|industrial|y salud)|\bseguranca do trabalho|\bprevencionista|\bhse\b/],
  ['ninera', 'Cuidado de personas', 'Otros', /\bniner|\bcuidador|\bbaba\b|\bempleada domestica|\bdomestic/],
  ['belleza', 'Belleza', 'Otros', /\bpeluquer|\bcabeleireir|\bmanicur|\bestetic|\bbarber|\bmaquillad/],
  // niveles de mando: no dan área, ayudan a comparar
  ['jefatura', 'Jefatura', null, /\bgerente|\bgerencia\b|\bjefe|\bjefa\b|\bdirector|\bhead of|\bmanager\b|\bsupervisor|\bcoordinador|\bcoordenador|\bencargad[oa]\b(?! de (?:la )?(?:caja|limpieza|archivo))|\blider\b|\bteam lead|\bcoordinacion/],
  ['proyectos', 'Proyectos', null, /\bproyectos\b|\bprojetos\b|\bproject manage|\bscrum|\bproduct (?:manager|owner)/],
  ['auxiliar', 'Auxiliar', null, /\bauxiliar|\basistente|\bassistente|\bayudante|\bajudante|\bassistant|\bpasante|\bestagiari/],
  ['analista', 'Analista', null, /\banalista|\banalyst/],
  ['tecnico', 'Técnico', null, /\btecnic[oa]\b/],
  ['ingeniero', 'Ingeniería', null, /\bingenier|\bengenheir|\bengineer/],
  ['asesor', 'Asesor', null, /\basesor|\bejecutiv[oa]|\bconsultor|\bespecialista|\bagente|\brepresentante|\bgestor|\boperador/],
];
export const OFICIO = Object.fromEntries(LISTA.map(([id, nombre, area]) => [id, { nombre, area }]));
// Lo que el robô aprendió después (tabla cv_palabras): frases que también nombran un oficio, { «gomero»: 'mecanica' }.
let aprendidas = [];
export function ensenar(palabras) { aprendidas = Object.entries(palabras || {}).filter(([f, id]) => OFICIO[id] && f.length > 2).map(([f, id]) => [` ${norm(f).replace(/[^a-z0-9+#]+/g, ' ').trim()} `, id]); }
export function conceptos(s) {
  const n = norm(s), ids = LISTA.filter(([, , , re]) => re.test(n)).map(([id]) => id);
  if (aprendidas.length) { const x = ` ${n.replace(/[^a-z0-9+#]+/g, ' ').trim()} `; for (const [f, id] of aprendidas) if (!ids.includes(id) && x.includes(f)) ids.push(id); }
  return ids;
}
