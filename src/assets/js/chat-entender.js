// Qué quiere la persona que escribe en el chat: buscar vacancias o hacer una pregunta. Sin pantalla ni red: se prueba en testes/chat-entender.mjs.
import { norm } from './lib.js';

// Palabras que no dicen nada sobre el tema
const VAZIAS = new Set('el la los las un una unos unas de del al a en y o que como cual cuales donde quien para por con sin mi mis tu tus su sus es son se me te le lo hay hola buenas buenos dias tardes noches quiero quero quisiera necesito puedo saber gracias favor os as um uma do da dos das no na nos nas em e ou qual quais onde quem com sem meu minha seu sua eu voce voces vos usted ustedes esta estan estas estao estou estoy ser sao tem ter tengo tenho tiene tienen ola oi bom boa dia tarde noite preciso posso queria obrigado obrigada pra ha hace cuanto cuantos cuanta cuantas quanto quantos quanta quantas algum alguma alguns alguno alguna algunos algunas algun site sitio diga dime dizer decir me si sim isso esto eso'.split(' '));
// Palabras de relleno que no sirven para buscar un puesto
const RECHEIO = new Set('mas mais detalle detalles detalhe detalhes informacion informaciones informacao informacoes sobre disponible disponibles disponivel disponiveis abierta abiertas aberta abertas existe existen existem ver mostrar mostrame mostra mostre nueva nuevas nova novas hoy hoje ahora agora area zona region regiao cerca perto proximo proxima proximas ciudad cidade ciudades cidades remoto todas todos todo conseguir consigo encontrar encuentro encontro achar acho hacer fazer trabajar trabalhar gustaria gostaria oferta ofertas lista aqui paraguay paraguai pais alla la aca algo cualquier qualquer urgente'.split(' '));
const limpo = (s) => norm(s).replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const palavras = (s) => limpo(s).split(' ').filter((w) => w.length > 1 && !VAZIAS.has(w));

// Lenguaje ofensivo: el asistente no lo repite ni lo registra, y responde con cortesía.
export const OFENSA = /\b(put[ao]s?|mierda|carajo|pelotud[oa]|boludo|idiota|imbecil|estupid[oa]|hdp|concha|forr[oa]|caralho|porra|merda|buceta|viad[oa]|arrombad[oa]|fdp|otari[oa]|desgraciad[oa]|tarad[oa])\b/;

const VAGA = '(?:vacancias?|vacantes?|vagas?|empleos?|empregos?|puestos?|trabajos?|trabalhos?|cargos?)';
const SO_VAGA = new RegExp(`^${VAGA}$`);
const TEM_VAGA = new RegExp(`\\b${VAGA}\\b`);
// «busco trabajo», «tem vaga», «quero trabalhar», «¿qué vacancias hay?»
const PEDE = new RegExp(`\\b(busco|buscando|buscar|procuro|procurando|procurar|hay|tem|tienen|existen?|existem|quiero|quero|queria|quisiera|necesito|preciso|ver|mostra\\w*|mostre|encontrar|encuentro|encontro|conseguir|consigo|achar|acho)\\b.*\\b(${VAGA}|trabajar|trabalhar)\\b|\\b(que|cuales|quais|cuantas|quantas|cuantos|quantos) ${VAGA}\\b`);
const BUSCO = /\b(busco|buscando|procuro|procurando)\b/;
const COMECA = new RegExp(`^${VAGA} (de|del|da|do|en|em|no|na|para|como|remot\\w+|cerca|perto)\\b`);
// Temas sobre los que se pregunta: no son puestos.
const TEMA = /\b(vacaciones|ferias|aguinaldo|ips|horas? extras?|despid\w*|demit\w*|demiss\w*|indemniza\w*|indeniza\w*|liquidacion|rescis\w*|renunci\w*|derechos?|direitos?|(salario|sueldo) minimo|maternidad|maternidade|feriados?|documentos?|cedula|residencia|migraci\w*|migrac\w*|apostill?a\w*|traduc\w*|traduz\w*|publicar|publico|anunciar|retirar|borrar|eliminar|excluir|candidatar\w*|candidato|postul\w*|aplicar|cobran?|cobram|estafas?|golpes?|denunci\w*|boletin|boletim|correo|email|e mail|privacidad|privacidade|responsable|responsavel|fotos?|edad|idade|me pagan|me pagam|no pagan|nao pagam)\b/;
const PERGUNTA = /\b(cuant[oa]s?|quant[oa]s?|puedo|posso|pued[eo]n?|pode[mn]?|debo|devo|debe|deve|tengo que|tenho que|es verdad|e verdade|por que)\b/;
const INICIO = /^(?:(?:hola|oi|ola|buenas?|bom dia|boa tarde|boa noite|y|e|pero|mas|de|a|para|en|em) )*(que|como|cual|cuales|qual|quais|quien|quienes|quem|cuando|quando|donde|onde|es|eh|sera|hace|faz|si|se)\b/;
// Los anuncios están en español: puestos escritos en portugués (la raíz sirve para «cocinero» y «cocinera»).
const EM_ESPANHOL = { motorista: 'chofer', motoristas: 'chofer', cozinheiro: 'cociner', cozinheira: 'cociner', limpeza: 'limpieza', faxineira: 'limpieza', faxineiro: 'limpieza', caixa: 'cajer', garcom: 'mozo', garconete: 'moza', pedreiro: 'albañil', enfermeiro: 'enfermer', enfermeira: 'enfermer', costureira: 'costurer', eletricista: 'electricista', eletrico: 'eléctric', seguranca: 'seguridad', atendente: 'atención', atendimento: 'atención', estoquista: 'depósito', estoque: 'depósito', desenvolvedor: 'desarrollador', desenvolvedora: 'desarrollador', programador: 'programador', engenheiro: 'ingenier', engenheira: 'ingenier', professor: 'docente', professora: 'docente', vendas: 'ventas', compras: 'compras', estagio: 'pasant', estagiario: 'pasant', assistente: 'asistente', auxiliar: 'auxiliar', gestor: 'gerente', acougueiro: 'carnicer', padeiro: 'panader', cabeleireira: 'peluquer', cabeleireiro: 'peluquer', baba: 'niñera', entregador: 'delivery' };
const APELIDOS = { cde: 'Ciudad del Este', asu: 'Asunción', 'pj caballero': 'Pedro Juan Caballero' };

function melhorFaq(texto, faq) {
  // Las claves de varias palabras («de donde son») se buscan como frase: pueden estar hechas solo de palabras vacías.
  const frase = ` ${limpo(texto)} `;
  const directa = faq.find((f) => (f.palavras || []).some((k) => k.includes(' ') && frase.includes(` ${k} `)));
  if (directa) return { f: directa, nota: 1 };
  // «Vacancia» o «trabajo» aparecen en casi todas las preguntas: solo cuentan para «quiero buscar trabajo».
  const todas = palavras(texto), semVaga = todas.filter((w) => !SO_VAGA.test(w));
  let melhor = null, nota = 0;
  for (const f of faq) {
    const ws = f.chave === 'buscar' ? todas : semVaga;
    if (!ws.length) continue;
    const chaves = new Set([...(f.palavras || []), ...palavras(f.pergunta_es), ...palavras(f.pergunta_pt)]);
    const n = ws.reduce((x, w) => x + (chaves.has(w) ? 1 : [...chaves].some((k) => k.length > 4 && w.length > 3 && (k.startsWith(w) || w.startsWith(k))) ? 0.9 : 0), 0);
    const s = n / Math.max(2, Math.min(ws.length, 4));
    if (s > nota || (s === nota && melhor?.chave === 'buscar')) { nota = s; melhor = f; }
  }
  return nota >= 0.45 ? { f: melhor, nota } : { f: null, nota };
}

function acharCidade(n, cidades) {
  for (const [k, v] of Object.entries(APELIDOS)) if (n.includes(` ${k} `)) return { nome: v, achado: k };
  let c = null;
  for (const x of cidades?.ALL || []) { const k = limpo(x.name); if (k.length > 3 && n.includes(` ${k} `) && (!c || k.length > c.achado.length)) c = { nome: x.name, achado: k }; }
  return c;
}

// { faq, busca }: la respuesta lista que corresponde y, si es una búsqueda, { termo, consulta (el puesto en español), cidade, remoto, pergunta }.
export function entender(texto, faq, cidades) {
  const n = ` ${limpo(texto)} `, t = n.trim();
  const { f, nota } = melhorFaq(texto, faq);
  const c = acharCidade(n, cidades);
  const remoto = /\b(remot[oa]s?|home office|desde casa|em casa|teletrabajo)\b/.test(n);
  const pede = PEDE.test(t), tema = TEMA.test(t);
  const pergunta = PERGUNTA.test(t) || String(texto).split(/[,;.:?¿!¡\n]+/).some((x) => INICIO.test(limpo(x)));
  const curto = palavras(texto).length <= 3;
  const busca = tema ? BUSCO.test(t) || (COMECA.test(t) && !!c && !pergunta)
    : pede || COMECA.test(t) || (!pergunta && (!!c || remoto || (TEM_VAGA.test(t) && curto)));
  // Una respuesta lista que coincide casi del todo gana, salvo que se nombre una ciudad.
  if (!busca || (f && f.chave !== 'buscar' && nota >= 0.75 && !c && !BUSCO.test(t))) return { faq: f, busca: null };
  const resto = c ? n.replace(` ${c.achado} `, ' ') : n;
  const termo = palavras(resto.replace(/\b(home office|desde casa|em casa|teletrabajo|remot[oa]s?)\b/g, ' ')).filter((w) => !SO_VAGA.test(w) && !/^(busc|procur)(o|ar|ando)$/.test(w) && !RECHEIO.has(w)).join(' ');
  return { faq: f, busca: { termo, consulta: termo.split(' ').map((w) => EM_ESPANHOL[w] || w).join(' '), cidade: c?.nome || null, remoto, pergunta: pergunta || tema || palavras(texto).length > 4 } };
}

// Las demás ciudades del departamento (Asunción y Central van juntas).
export function departamento(cidade, cidades) {
  const c = cidades?.ALL.find((x) => x.name === cidade);
  if (!c) return null;
  const capital = (d) => d === cidades.CAPITAL || d === 'Central';
  const mesmos = cidades.ALL.filter((x) => x.name !== cidade && (x.dept === c.dept || (capital(x.dept) && capital(c.dept))));
  return { nome: capital(c.dept) ? 'Asunción y Central' : c.dept, cidades: mesmos.map((x) => x.name) };
}
