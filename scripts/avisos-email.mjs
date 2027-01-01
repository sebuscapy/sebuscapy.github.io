// Monta o e-mail de aviso para a equipe a partir do que a base devolveu (agendador.avisos_conteudo).
// Uso: node scripts/avisos-email.mjs conteudo.json saida/
// Grava saida/mensagem.eml e saida/destinatarios.txt. O registro do GitHub é público:
// aqui só se escrevem quantidades, nunca os e-mails da equipe.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const [arquivo, pasta] = process.argv.slice(2);
const REMETENTE = process.env.REMETENTE;
const PAINEL = 'https://sebuscapy.github.io/admin/';
const saida = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

const c = JSON.parse(readFileSync(arquivo, 'utf8').trim() || '{}');
const destinatarios = (c.destinatarios || []).filter((d) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(d));
if (!c.motivo || !destinatarios.length || !REMETENTE) {
  console.log(c.motivo ? 'Ninguém da equipe para receber.' : 'Nada para avisar agora.');
  saida('enviar', '0');
  process.exit(0);
}

const n = (x) => Number(x) || 0;
const plural = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;
const itens = [
  [n(c.empresas), plural(n(c.empresas), 'empresa aguardando aprovação', 'empresas aguardando aprovação'), plural(n(c.empresas), 'empresa por aprobar', 'empresas por aprobar')],
  [n(c.auto), plural(n(c.auto), 'empresa aprovada sozinha pelo e-mail corporativo, para conferir', 'empresas aprovadas sozinhas pelo e-mail corporativo, para conferir'), plural(n(c.auto), 'empresa aprobada por su correo corporativo, para revisar', 'empresas aprobadas por su correo corporativo, para revisar')],
  [n(c.vagas), plural(n(c.vagas), 'vaga em revisão', 'vagas em revisão'), plural(n(c.vagas), 'vacancia en revisión', 'vacancias en revisión')],
  [n(c.denuncias), plural(n(c.denuncias), 'denúncia aberta', 'denúncias abertas'), plural(n(c.denuncias), 'denuncia abierta', 'denuncias abiertas')],
  [n(c.recursos), plural(n(c.recursos), 'recurso aberto', 'recursos abertos'), plural(n(c.recursos), 'apelación abierta', 'apelaciones abiertas')],
  [n(c.retiros), plural(n(c.retiros), 'pedido de retirada de vaga para confirmar', 'pedidos de retirada de vaga para confirmar'), plural(n(c.retiros), 'pedido de retiro por confirmar', 'pedidos de retiro por confirmar')],
  [n(c.duvidas), plural(n(c.duvidas), 'pergunta do chat que precisa da sua orientação', 'perguntas do chat que precisam da sua orientação'), plural(n(c.duvidas), 'pregunta del chat que necesita tu orientación', 'preguntas del chat que necesitan tu orientación')],
  [n(c.contatos), plural(n(c.contatos), 'mensagem nova do formulário de contato', 'mensagens novas do formulário de contato'), plural(n(c.contatos), 'mensaje nuevo del formulario de contacto', 'mensajes nuevos del formulario de contacto')],
].filter(([q]) => q > 0);
const total = itens.reduce((s, [q]) => s + q, 0);

const assunto = c.motivo === 'teste' ? 'Se Busca PY: e-mail de teste dos avisos'
  : c.motivo === 'lembrete' ? `Lembrete Se Busca PY: ${plural(total, 'item', 'itens')} para analisar`
  : `Se Busca PY: ${plural(total, 'item novo', 'itens')} para analisar`;

const linhasPt = itens.map(([, pt]) => `• ${pt}`);
const linhasEs = itens.map(([, , es]) => `• ${es}`);
const intro = c.motivo === 'teste'
  ? 'Este é um e-mail de teste: os avisos da equipe estão funcionando.'
  : c.motivo === 'lembrete' ? 'Bom dia. Ainda há itens esperando análise no painel:' : 'Chegou coisa nova para analisar no painel:';
const corpoPt = [intro, '', ...(total ? linhasPt : ['• nada pendente agora']), ''];
const corpoEs = [c.motivo === 'teste' ? 'Correo de prueba: los avisos del equipo funcionan.' : 'Pendientes en el panel de Se Busca PY:', ...(total ? linhasEs : ['• nada pendiente ahora'])];
const rodape = 'Você recebe este e-mail por fazer parte da equipe do Se Busca PY. Para parar de receber: painel > Sistema > Avisos por e-mail.';

const texto = [...corpoPt, `Abrir o painel: ${PAINEL}`, '', '—', ...corpoEs, '', rodape, ''].join('\r\n');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lista = (l) => `<ul style="padding-left:20px;margin:8px 0 16px">${l.map((x) => `<li>${esc(x.slice(2))}</li>`).join('')}</ul>`;
const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#10204A;font-size:16px;line-height:1.5">
<p style="font-size:20px;font-weight:bold;margin:0 0 12px">Se Busca PY</p>
<p style="margin:0">${esc(intro)}</p>${lista(total ? linhasPt : ['• nada pendente agora'])}
<p><a href="${PAINEL}" style="display:inline-block;background:#F76707;color:#10204A;font-weight:bold;padding:12px 20px;border-radius:8px;text-decoration:none">Abrir o painel</a></p>
<p style="color:#555;font-size:14px;margin-top:24px">${esc(corpoEs[0])}</p>${lista(corpoEs.slice(1))}
<p style="color:#777;font-size:13px">${esc(rodape)}</p></body></html>`;

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
const cab = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const limite = 'sbpy-' + randomBytes(8).toString('hex');
const eml = [
  `From: ${cab('Se Busca PY - Avisos')} <${REMETENTE}>`,
  `To: ${cab('Equipe Se Busca PY')} <${REMETENTE}>`,
  `Subject: ${cab(assunto)}`,
  `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
  `Message-ID: <${Date.now()}.${randomBytes(6).toString('hex')}@sebuscapy.github.io>`,
  'MIME-Version: 1.0',
  `Content-Type: multipart/alternative; boundary="${limite}"`,
  '',
  `--${limite}`,
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  b64(texto),
  `--${limite}`,
  'Content-Type: text/html; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  b64(html),
  `--${limite}--`,
  '',
].join('\r\n');

mkdirSync(pasta, { recursive: true });
writeFileSync(`${pasta}/mensagem.eml`, eml);
writeFileSync(`${pasta}/destinatarios.txt`, destinatarios.join('\n') + '\n');
console.log(`Aviso «${c.motivo}»: ${total} pendência(s), ${destinatarios.length} pessoa(s) da equipe.`);
saida('enviar', '1');
