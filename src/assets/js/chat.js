// Asistente del sitio: chat automático (sin personas; la IA generativa usa un plan gratis y solo redacta con datos del sitio).
// Responde con las preguntas frecuentes guardadas en la base (chat_faq), busca vacancias por cargo y ciudad,
// si no alcanza, pregunta a la IA (supabase/functions/chat-ia), y cuando nadie sabe, registra la duda (para que el equipo o Claude agreguen la respuesta) y ofrece el formulario de contacto.
import { jobPlace } from './job-view.js';
import { chatFaq, chatDuvida, chatUsou, chatIA, chatIAUtil, contactSend, listJobs } from './api.js';
import { loadCities } from './cities.js';
import { lang } from './i18n.js';
import { norm, esc } from './lib.js';

const T = {
  es: {
    abrir: '¿Te ayudo?', titulo: 'Asistente de Se Busca PY', sub: 'Respuestas automáticas, al instante', cerrar: 'Cerrar el chat',
    hola: '¡Hola! Soy el asistente de Se Busca PY. Preguntame lo que necesites o escribí el puesto y la ciudad que buscás (por ejemplo «vendedor en Luque»).',
    placeholder: 'Escribí tu pregunta…', enviar: 'Enviar', ver: 'Ver más',
    vagas: (n, q) => n ? `Encontré ${n} vacancia${n === 1 ? '' : 's'} abierta${n === 1 ? '' : 's'}${q ? ` para «${q}»` : ''}:` : `No encontré vacancias abiertas${q ? ` para «${q}»` : ''} ahora. Probá con otra palabra o mirá todas:`,
    todas: 'Ver todas en la página de vacancias', noSe: 'Desconozco ese tema. Solo puedo ayudarte con vacancias y con el funcionamiento de Se Busca PY. Si te interesa, podés completar el formulario de contacto y el equipo te responde.',
    respeito: 'Estoy para ayudarte con vacancias y con el sitio. Si querés, contame qué puesto buscás o en qué ciudad.',
    siMsg: 'Completar el formulario', otra: 'No, gracias', nome: 'Tu nombre', email: 'Tu correo', msg: 'Tu mensaje', mandar: 'Enviar mensaje',
    ok: '¡Listo! Recibimos tu mensaje y te respondemos por correo.', erro: 'No se pudo enviar. Revisá el correo y probá de nuevo.',
    nada: 'Nunca pidas ni des dinero para postularte. No escribas datos personales, contraseñas ni datos de tarjetas en el chat.', maisAlgo: '¿Algo más?',
    pensando: 'Buscando la respuesta…', ia: 'Respuesta escrita por IA con la información del sitio. Puede tener errores.', sirvio: 'Me sirvió', noSirvio: 'No me sirvió', gracias: '¡Gracias! Lo usamos para mejorar.',
    aceite: 'No tengo una respuesta lista. Puedo pedirle una a la inteligencia artificial de Google (Gemini). Google usa lo que se le envía para mejorar sus productos, y puede haber personas que lo lean: no escribas tu nombre ni otros datos personales. ¿Tenés 18 años o más y querés seguir?',
    sim: 'Sí, tengo 18 o más', nao: 'No, seguir sin IA', priv: 'Cómo cuidamos tus datos',
  },
  pt: {
    abrir: 'Posso ajudar?', titulo: 'Assistente do Se Busca PY', sub: 'Respostas automáticas, na hora', cerrar: 'Fechar o chat',
    hola: 'Olá! Sou o assistente do Se Busca PY. Pergunte o que precisar ou escreva o cargo e a cidade que procura (por exemplo «vendedor em Luque»).',
    placeholder: 'Escreva sua pergunta…', enviar: 'Enviar', ver: 'Ver mais',
    vagas: (n, q) => n ? `Encontrei ${n} vaga${n === 1 ? '' : 's'} aberta${n === 1 ? '' : 's'}${q ? ` para «${q}»` : ''}:` : `Não encontrei vagas abertas${q ? ` para «${q}»` : ''} agora. Tente outra palavra ou veja todas:`,
    todas: 'Ver todas na página de vagas', noSe: 'Desconheço esse tema. Só posso ajudar com vagas e com o funcionamento do Se Busca PY. Se tiver interesse, você pode preencher o formulário de contato e a equipe responde.',
    respeito: 'Estou aqui para ajudar com vagas e com o site. Se quiser, me conte que cargo procura ou em que cidade.',
    siMsg: 'Preencher o formulário', otra: 'Não, obrigado', nome: 'Seu nome', email: 'Seu e-mail', msg: 'Sua mensagem', mandar: 'Enviar mensagem',
    ok: 'Pronto! Recebemos sua mensagem e respondemos por e-mail.', erro: 'Não foi possível enviar. Confira o e-mail e tente de novo.',
    nada: 'Nunca peça nem dê dinheiro para se candidatar. Não escreva dados pessoais, senhas nem dados de cartão no chat.', maisAlgo: 'Algo mais?',
    pensando: 'Procurando a resposta…', ia: 'Resposta escrita por IA com as informações do site. Pode ter erros.', sirvio: 'Ajudou', noSirvio: 'Não ajudou', gracias: 'Obrigado! Usamos isso para melhorar.',
    aceite: 'Não tenho uma resposta pronta. Posso pedir uma à inteligência artificial do Google (Gemini). O Google usa o que é enviado para melhorar os produtos dele, e pode haver pessoas que leiam: não escreva seu nome nem outros dados pessoais. Você tem 18 anos ou mais e quer continuar?',
    sim: 'Sim, tenho 18 ou mais', nao: 'Não, seguir sem IA', priv: 'Como cuidamos dos seus dados',
  },
};
const L = () => T[lang() === 'pt' ? 'pt' : 'es'];
const ROOT = document.documentElement.dataset.root || '/';
const url = (p) => (p && p.startsWith('/') ? ROOT + p.slice(1) : p);

// Palabras que no dicen nada sobre el tema
const VAZIAS = new Set('el la los las un una unos unas de del al a en y o que como cual cuales donde quien para por con sin mi mis tu tus su sus es son se me te le lo hay hola buenas buenos dias tardes noches quiero quisiera necesito puedo saber gracias favor o os as um uma de do da dos das no na nos nas em e ou que como qual quais onde quem para por com sem meu minha seu sua eu voce tem ter olá ola oi preciso posso queria obrigado por favor pra'.split(' '));
const palavras = (s) => norm(s).replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !VAZIAS.has(w));
// Lenguaje ofensivo: el asistente no lo repite ni lo registra, y responde con cortesía.
const OFENSA = /\b(put[ao]s?|mierda|carajo|pelotud[oa]|boludo|idiota|imbecil|estupid[oa]|hdp|concha|forr[oa]|caralho|porra|merda|buceta|viad[oa]|arrombad[oa]|fdp|otari[oa]|desgraciad[oa]|tarad[oa])\b/;
const BUSCA = /\b(vacancia|vacancias|vacante|vacantes|vaga|vagas|empleo|emprego|empleos|empregos|trabajo|trabalho|puesto|cargo|busco|procuro|buscando|procurando)\b/;

let faq = null, cidades = null, aberto = false, box, log, input, montado = false;

function responder(texto) {
  // Las claves de varias palabras («de donde son») se buscan como frase: pueden estar hechas solo de palabras vacías.
  const frase = ` ${norm(texto).replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const directa = faq.find((f) => (f.palavras || []).some((k) => k.includes(' ') && frase.includes(` ${k} `)));
  if (directa) return directa;
  const ws = palavras(texto);
  if (!ws.length) return null;
  let melhor = null, nota = 0;
  for (const f of faq) {
    const chaves = new Set([...(f.palavras || []), ...palavras(f.pergunta_es), ...palavras(f.pergunta_pt)]);
    let n = 0;
    for (const w of ws) if (chaves.has(w) || [...chaves].some((k) => k.length > 4 && (k.startsWith(w) || w.startsWith(k)))) n++;
    const s = n / Math.max(2, Math.min(ws.length, 4));
    if (s > nota) { nota = s; melhor = f; }
  }
  return nota >= 0.5 ? melhor : null;
}

// «vendedor en Luque», «vagas de motorista em Ciudad del Este», «trabajo en CDE»
function pedidoDeBusca(texto) {
  const n = ' ' + norm(texto).replace(/[^a-z0-9ñ ]+/g, ' ') + ' ';
  let cidade = null;
  const apelidos = { cde: 'Ciudad del Este', asu: 'Asunción', 'pj caballero': 'Pedro Juan Caballero' };
  for (const [k, v] of Object.entries(apelidos)) if (n.includes(` ${k} `)) cidade = v;
  if (!cidade) for (const c of cidades?.ALL || []) if (c.key.length > 3 && n.includes(` ${c.key} `) && (!cidade || c.key.length > norm(cidade).length)) cidade = c.name;
  let resto = n;
  if (cidade) resto = resto.replace(` ${norm(cidade)} `, ' ').replace(/ (cde|asu) /, ' ');
  const termo = palavras(resto).filter((w) => !BUSCA.test(w) && !['ciudad', 'cidade', 'remoto'].includes(w)).join(' ');
  const remoto = /\b(remoto|home office|desde casa|teletrabajo)\b/.test(n);
  if (!BUSCA.test(n) && !cidade && !remoto) return null;
  return { termo, cidade, remoto };
}

function bolha(html, quem = 'bot') {
  const d = document.createElement('div');
  d.className = `chat-msg chat-${quem}`;
  d.innerHTML = html;
  log.append(d);
  log.scrollTop = log.scrollHeight;
  return d;
}
function botoes(lista) {
  const d = document.createElement('div');
  d.className = 'chat-chips';
  for (const [rotulo, fn] of lista) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = rotulo;
    b.addEventListener('click', () => { d.remove(); fn(); });
    d.append(b);
  }
  log.append(d);
  log.scrollTop = log.scrollHeight;
}
function rapidas() {
  const pt = lang() === 'pt';
  botoes(faq.filter((f) => f.rapida).map((f) => [pt ? f.pergunta_pt : f.pergunta_es, () => { bolha(esc(pt ? f.pergunta_pt : f.pergunta_es), 'eu'); mostrar(f, ''); }]));
}

async function mostrar(f, texto) {
  const pt = lang() === 'pt';
  chatUsou(f.chave);
  if (f.chave === 'contato') { bolha(esc(pt ? f.resposta_pt : f.resposta_es)); formulario(texto); return; }
  bolha(`${esc(pt ? f.resposta_pt : f.resposta_es)}${f.link ? `<br><a href="${esc(url(f.link))}">${esc(L().ver)}</a>` : ''}`);
  botoes([[L().maisAlgo, () => rapidas()]]);
}

async function buscar(p, texto) {
  const espera = bolha('…');
  try {
    const cs = p.remoto ? ['Remoto'] : p.cidade ? [p.cidade] : [];
    const { rows, total } = await listJobs({ q: p.termo || undefined, cities: cs, limit: 5 });
    const rotulo = [p.termo, p.cidade || (p.remoto ? 'remoto' : '')].filter(Boolean).join(' · ');
    const qs = new URLSearchParams(); if (p.termo) qs.set('q', p.termo); cs.forEach((c) => qs.append('c', c));
    espera.innerHTML = `${esc(L().vagas(total, rotulo))}${rows.length ? `<ul class="chat-vagas">${rows.map((j) => `<li><a href="${ROOT}vacancia/${encodeURIComponent(j.slug)}/">${esc(j.title)}</a><span>${esc(j.company_name || j.source_company || '')} · ${esc(jobPlace(j, (s) => (s === 'Remoto' && lang() === 'pt' ? 'Remota' : s)))}</span></li>`).join('')}</ul>` : ''}<a href="${ROOT}vacancias.html${qs.toString() ? '?' + qs : ''}">${esc(L().todas)}</a>`;
    if (!total && texto) chatDuvida(texto, lang(), location.pathname);
  } catch { espera.innerHTML = `<a href="${ROOT}vacancias.html">${esc(L().todas)}</a>`; }
  botoes([[L().maisAlgo, () => rapidas()]]);
}

function formulario(texto) {
  const d = bolha(`<form class="chat-form">
    <input name="nome" required maxlength="80" autocomplete="name" placeholder="${esc(L().nome)}" aria-label="${esc(L().nome)}">
    <input name="email" type="email" required maxlength="200" autocomplete="email" placeholder="${esc(L().email)}" aria-label="${esc(L().email)}">
    <textarea name="mensagem" required minlength="5" maxlength="2000" rows="3" placeholder="${esc(L().msg)}" aria-label="${esc(L().msg)}">${esc(texto || '')}</textarea>
    <input name="site" tabindex="-1" autocomplete="off" class="chat-hp" aria-hidden="true">
    <button type="submit">${esc(L().mandar)}</button></form>`);
  const f = d.querySelector('form');
  f.nome.focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (f.site.value) return;   // trampa para robots
    const b = f.querySelector('button'); b.disabled = true;
    try {
      await contactSend({ nome: f.nome.value.trim(), email: f.email.value.trim(), mensagem: f.mensagem.value.trim(), pagina: location.pathname, lang: lang() });
      d.innerHTML = esc(L().ok);
    } catch { b.disabled = false; bolha(esc(L().erro)); }
  });
}

// El permiso para usar la IA dura lo que dura la pestaña abierta.
let permissao = null;
try { permissao = sessionStorage.getItem('chat-ia'); } catch { /* sin almacenamiento: se pregunta de nuevo */ }
function permitir(v) { permissao = v; try { sessionStorage.setItem('chat-ia', v); } catch { /* idem */ } }

function semResposta(texto) {
  chatDuvida(texto, lang(), location.pathname);
  bolha(esc(L().noSe));
  botoes([[L().siMsg, () => formulario(texto)], [L().otra, () => rapidas()]]);
}

async function perguntarIA(texto) {
  if (permissao === 'nao') { semResposta(texto); return; }
  const espera = bolha(esc(L().pensando));
  const r = await chatIA(texto, lang(), location.pathname, permissao === 'sim');
  if (r?.estado === 'aceite') {
    espera.innerHTML = `${esc(L().aceite)}<br><a href="${ROOT}legal.html#privacidad">${esc(L().priv)}</a>`;
    botoes([[L().sim, () => { permitir('sim'); perguntarIA(texto); }], [L().nao, () => { permitir('nao'); semResposta(texto); }]]);
    return;
  }
  if (!r?.resposta) { espera.remove(); semResposta(texto); return; }
  espera.innerHTML = `${esc(r.resposta)}${r.link && r.link.startsWith('/') ? `<br><a href="${esc(url(r.link))}">${esc(L().ver)}</a>` : ''}<small class="chat-ia">${esc(L().ia)}</small>`;
  const voto = (v) => () => { chatIAUtil(r.id, v); bolha(esc(L().gracias)); if (!v) botoes([[L().siMsg, () => formulario(texto)], [L().maisAlgo, () => rapidas()]]); };
  botoes([[L().sirvio, voto(true)], [L().noSirvio, voto(false)], [L().maisAlgo, () => rapidas()]]);
}

async function perguntar(texto) {
  bolha(esc(texto), 'eu');
  if (/\b(contrase|senha|tarjeta|cartao|cartão|cvv)\b/i.test(texto)) { bolha(esc(L().nada)); return; }
  if (OFENSA.test(norm(texto))) { bolha(esc(L().respeito)); botoes([[L().maisAlgo, () => rapidas()]]); return; }
  const f = responder(texto);
  const p = pedidoDeBusca(texto);
  if (p && (!f || f.chave === 'buscar' || (p.termo && f.chave !== 'contato'))) { await buscar(p, texto); return; }
  if (f) { mostrar(f, texto); return; }
  await perguntarIA(texto);
}

async function abrir() {
  if (!montado) {
    montado = true;
    box.querySelector('.chat-painel').hidden = false;
    log = box.querySelector('.chat-log');
    input = box.querySelector('.chat-entrada input');
    try { [faq, cidades] = await Promise.all([chatFaq(), loadCities().catch(() => null)]); } catch { faq = []; }
    bolha(esc(L().hola));
    rapidas();
    box.querySelector('.chat-entrada').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim(); if (!v) return;
      input.value = '';
      perguntar(v.slice(0, 300));
    });
  }
  aberto = true;
  box.classList.add('aberto');
  box.querySelector('.chat-painel').hidden = false;
  box.querySelector('.chat-botao').setAttribute('aria-expanded', 'true');
  input?.focus();
}
function fechar() {
  aberto = false;
  box.classList.remove('aberto');
  box.querySelector('.chat-painel').hidden = true;
  const b = box.querySelector('.chat-botao');
  b.setAttribute('aria-expanded', 'false');
  b.focus();
}

// Enlaces a «#contacto»: abren el asistente directamente en el formulario.
export async function abrirContacto() {
  iniciarChat();
  if (!box) return;
  await abrir();
  const f = log.querySelector('.chat-form');
  if (f) { f.scrollIntoView({ block: 'nearest' }); f.nome.focus(); } else formulario('');
}

export function iniciarChat() {
  if (document.getElementById('chat-sbpy') || location.pathname.includes('/admin/')) return;
  const css = document.createElement('style');
  css.textContent = `
#chat-sbpy{position:fixed;right:16px;bottom:16px;z-index:60;font-family:inherit}
#chat-sbpy .chat-botao{display:flex;align-items:center;gap:8px;background:#10204A;color:#fff;border:0;border-radius:999px;padding:12px 18px;font-weight:700;font-size:15px;box-shadow:0 8px 24px rgba(16,32,74,.28);cursor:pointer;min-height:48px}
#chat-sbpy.aberto .chat-botao{display:none}
@media (max-width:700px){#chat-sbpy .chat-botao{padding:0;width:52px;height:52px;justify-content:center}#chat-sbpy .chat-botao span{display:none}#chat-sbpy.cede:not(.aberto){visibility:hidden}}
#chat-sbpy .chat-painel{width:min(370px,calc(100vw - 32px));height:min(560px,calc(100vh - 32px));background:#fff;border:1px solid #DDE3EE;border-radius:18px;box-shadow:0 16px 48px rgba(16,32,74,.25);display:flex;flex-direction:column;overflow:hidden}
#chat-sbpy .chat-topo{background:#10204A;color:#fff;padding:14px 16px;display:flex;align-items:center;gap:10px}
#chat-sbpy .chat-topo strong{display:block;font-size:15px}#chat-sbpy .chat-topo small{color:#C5CDE2;font-size:12px}
#chat-sbpy .chat-fechar{margin-left:auto;background:transparent;border:0;color:#fff;font-size:22px;line-height:1;cursor:pointer;min-width:44px;min-height:44px}
#chat-sbpy .chat-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#F6F8FC}
#chat-sbpy .chat-msg{max-width:88%;padding:10px 12px;border-radius:14px;font-size:14px;line-height:1.5;color:#1B2440}
#chat-sbpy .chat-bot{background:#fff;border:1px solid #E3E8F2;align-self:flex-start;border-bottom-left-radius:4px}
#chat-sbpy .chat-eu{background:#F76707;color:#fff;align-self:flex-end;border-bottom-right-radius:4px}
#chat-sbpy .chat-msg a{color:#0C6B7A;font-weight:700}
#chat-sbpy .chat-ia{display:block;margin-top:6px;font-size:12px;color:#5B6478}
#chat-sbpy .chat-chips{display:flex;flex-wrap:wrap;gap:6px}
#chat-sbpy .chat-chips button{background:#fff;border:1px solid #CBD5E1;border-radius:999px;padding:8px 12px;font-size:13px;cursor:pointer;color:#10204A;font-weight:600;min-height:36px}
#chat-sbpy .chat-chips button:hover{border-color:#10204A}
#chat-sbpy .chat-vagas{list-style:none;margin:8px 0;padding:0;display:flex;flex-direction:column;gap:6px}
#chat-sbpy .chat-vagas span{display:block;font-size:12px;color:#5B6478}
#chat-sbpy .chat-form{display:flex;flex-direction:column;gap:6px}
#chat-sbpy .chat-form input,#chat-sbpy .chat-form textarea{border:1px solid #D1D5DB;border-radius:8px;padding:8px;font:inherit;font-size:14px}
#chat-sbpy .chat-form button{background:#10204A;color:#fff;border:0;border-radius:8px;padding:9px;font-weight:700;cursor:pointer}
#chat-sbpy .chat-hp{position:absolute;left:-9999px;width:1px;height:1px}
#chat-sbpy .chat-entrada{display:flex;gap:6px;padding:10px;border-top:1px solid #E3E8F2;background:#fff}
#chat-sbpy .chat-entrada input{flex:1;border:1px solid #D1D5DB;border-radius:999px;padding:10px 14px;font:inherit;font-size:14px;min-width:0}
#chat-sbpy .chat-entrada button{background:#F76707;color:#fff;border:0;border-radius:999px;padding:0 16px;font-weight:700;cursor:pointer;min-height:44px}
#chat-sbpy .chat-aviso{font-size:11px;color:#5B6478;padding:0 12px 8px;background:#fff}
@media (prefers-reduced-motion:no-preference){#chat-sbpy .chat-painel{animation:chatIn .18s ease-out}@keyframes chatIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}}
@media print{#chat-sbpy{display:none}}`;
  document.head.append(css);
  box = document.createElement('div');
  box.id = 'chat-sbpy';
  const l = L();
  box.innerHTML = `<button type="button" class="chat-botao" aria-expanded="false" aria-controls="chat-painel" aria-label="${esc(l.abrir)}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/></svg><span>${esc(l.abrir)}</span></button>
  <div class="chat-painel" id="chat-painel" role="dialog" aria-label="${esc(l.titulo)}" hidden>
    <div class="chat-topo"><span><strong>${esc(l.titulo)}</strong><small>${esc(l.sub)}</small></span><button type="button" class="chat-fechar" aria-label="${esc(l.cerrar)}">×</button></div>
    <div class="chat-log" aria-live="polite"></div>
    <form class="chat-entrada"><input maxlength="300" placeholder="${esc(l.placeholder)}" aria-label="${esc(l.placeholder)}"><button type="submit">${esc(l.enviar)}</button></form>
    <div class="chat-aviso">${esc(l.nada)}</div>
  </div>`;
  document.body.append(box);
  box.querySelector('.chat-botao').addEventListener('click', abrir);
  // En el celular el botón se aparta mientras «Postularme» está a la vista, para no taparlo.
  const postular = document.getElementById('postular');
  if (postular && 'IntersectionObserver' in window) new IntersectionObserver(([x]) => box.classList.toggle('cede', x.isIntersecting)).observe(postular);
  box.querySelector('.chat-fechar').addEventListener('click', fechar);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aberto) fechar(); });
}
