// Boletín de vacancias por correo (newsletter.yml). Lo llama la base cuando hay algo que mandar:
//  1) confirmaciones de suscripción pendientes;
//  2) la edición del turno (06:00 o 18:00 de Paraguay) con las vacancias nuevas del período.
// Con NEWSLETTER_AMOSTRA=true manda solo una muestra al equipo y no registra nada.
// El registro del GitHub es público: aquí solo se escriben cantidades, nunca correos.
import { soloRemota } from '../src/assets/js/job-view.js';
import { norm } from '../src/assets/js/lib.js';
import pg from 'pg';
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const SITE = 'https://sebuscapy.github.io';
const REMETENTE = process.env.REMETENTE;
const SENHA = (process.env.SENHA || '').replace(/\s+/g, '');
const AMOSTRA = process.env.NEWSLETTER_AMOSTRA === 'true';
const MAX_EDICAO = Number(process.env.NEWSLETTER_MAX || 150); // por ejecución: la cuenta gratuita tiene límite diario
const MAX_CONFIRMACOES = 30;
const PAUSA_MS = Number(process.env.NEWSLETTER_PAUSA_MS || 2000);
const SECO = process.env.NEWSLETTER_SECO === 'true'; // pruebas: arma los correos y no los manda
const MAX_VAGAS_CORREO = 20;

const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: /localhost|\/tmp/.test(process.env.SUPABASE_DB_URL || '') ? false : { rejectUnauthorized: false } });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- textos ----------
const resumo = (l, mas) => (l.length > 6 ? `${l.slice(0, 5).join(', ')} + ${l.length - 5} ${mas}` : l.join(', '));
const T = {
  es: {
    marca: 'Se Busca PY',
    assunto: (n, h) => `${n} ${n === 1 ? 'vacancia nueva' : 'vacancias nuevas'} en Paraguay · boletín de las ${h}`,
    titulo: (n) => `${n} ${n === 1 ? 'vacancia nueva' : 'vacancias nuevas'} para vos`,
    periodo: (a, b) => `Publicadas entre ${a} y ${b}.`,
    filtros: (c, a, q) => `Tus filtros: ${q ? `«${q}» · ` : ''}${c.length ? resumo(c, 'más') : 'todas las ciudades'} · ${a.length ? a.join(', ') : 'todas las áreas'}.`,
    mais: (n) => `Y ${n} ${n === 1 ? 'vacancia más' : 'vacancias más'} en el sitio.`,
    verTodas: 'Ver todas las vacancias',
    confidencial: 'Empresa confidencial',
    verificada: 'Publicada por la empresa',
    pt: 'Pide portugués',
    mod: { presencial: 'Presencial', hibrido: 'Híbrido', remoto: 'Remoto' },
    aviso: 'Postularte nunca cuesta dinero. Si te piden un pago, no es un trabajo: denunciá la vacancia en el sitio.',
    porque: (e) => `Recibís este correo porque te suscribiste al boletín de Se Busca PY con ${e}. Llega dos veces por día, a las 06:00 y a las 18:00, solo cuando hay vacancias nuevas para tus filtros.`,
    cambiar: 'Cambiar ciudades o áreas',
    sair: 'Darme de baja',
    amostra: 'Muestra del boletín: así llega a quien se suscribe.',
    conf: {
      assunto: 'Confirmá tu suscripción al boletín de Se Busca PY',
      titulo: 'Falta un paso',
      texto: 'Tocá el botón para empezar a recibir las vacancias nuevas de Paraguay dos veces por día, a las 06:00 y a las 18:00.',
      botao: 'Confirmar mi suscripción',
      ignorar: 'Si no fuiste vos quien pidió la suscripción, ignorá este correo: sin confirmar no te mandamos nada y tu correo se borra.',
    },
  },
  pt: {
    marca: 'Se Busca PY',
    assunto: (n, h) => `${n} ${n === 1 ? 'vaga nova' : 'vagas novas'} no Paraguai · boletim das ${h}`,
    titulo: (n) => `${n} ${n === 1 ? 'vaga nova' : 'vagas novas'} para você`,
    periodo: (a, b) => `Publicadas entre ${a} e ${b}.`,
    filtros: (c, a, q) => `Seus filtros: ${q ? `«${q}» · ` : ''}${c.length ? resumo(c, 'mais') : 'todas as cidades'} · ${a.length ? a.join(', ') : 'todas as áreas'}.`,
    mais: (n) => `E mais ${n} ${n === 1 ? 'vaga' : 'vagas'} no site.`,
    verTodas: 'Ver todas as vagas',
    confidencial: 'Empresa confidencial',
    verificada: 'Publicada pela empresa',
    pt: 'Pede português',
    mod: { presencial: 'Presencial', hibrido: 'Híbrido', remoto: 'Remoto' },
    aviso: 'Candidatar-se nunca custa dinheiro. Se pedirem pagamento, não é trabalho: denuncie a vaga no site.',
    porque: (e) => `Você recebe este e-mail porque se inscreveu no boletim do Se Busca PY com ${e}. Ele chega duas vezes por dia, às 06:00 e às 18:00, só quando há vagas novas para os seus filtros.`,
    cambiar: 'Mudar cidades ou áreas',
    sair: 'Cancelar inscrição',
    amostra: 'Amostra do boletim: é assim que chega para quem se inscreve.',
    conf: {
      assunto: 'Confirme sua inscrição no boletim do Se Busca PY',
      titulo: 'Falta um passo',
      texto: 'Toque no botão para começar a receber as vagas novas do Paraguai duas vezes por dia, às 06:00 e às 18:00.',
      botao: 'Confirmar minha inscrição',
      ignorar: 'Se não foi você quem pediu a inscrição, ignore este e-mail: sem confirmar não enviamos nada e seu e-mail é apagado.',
    },
  },
};
const AREA_PT = { 'Compras y logística': 'Compras e logística', Ventas: 'Vendas', Administración: 'Administração', 'Atención al cliente': 'Atendimento ao cliente', Tecnología: 'Tecnologia', 'Producción y maquila': 'Produção e maquila', Salud: 'Saúde', Educación: 'Educação', Construcción: 'Construção', 'Gastronomía y turismo': 'Gastronomia e turismo', Otros: 'Outros' };
const fmt = (d) => new Intl.DateTimeFormat('es-PY', { timeZone: 'America/Asuncion', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d).replace(',', '');
const hora = (d) => new Intl.DateTimeFormat('es-PY', { timeZone: 'America/Asuncion', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const utm = (u, camp) => `${u}${u.includes('?') ? '&' : '?'}utm_source=boletin&utm_medium=email&utm_campaign=${camp}`;

// ---------- armado del correo ----------
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
const cab = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
function eml({ para, assunto, texto, html, sair }) {
  const limite = 'sbpy-' + randomBytes(8).toString('hex');
  return [
    `From: ${cab('Se Busca PY')} <${REMETENTE}>`,
    `To: <${para}>`,
    `Subject: ${cab(assunto)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${Date.now()}.${randomBytes(6).toString('hex')}@sebuscapy.github.io>`,
    ...(sair ? [`List-Unsubscribe: <${sair}>`] : []),
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${limite}"`,
    '', `--${limite}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(texto),
    `--${limite}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(html), `--${limite}--`, '',
  ].join('\r\n');
}

const casca = (corpo, rodape) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#F3F5FA">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F5FA"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:Arial,Helvetica,sans-serif;color:#10204A">
<tr><td style="background:#10204A;border-radius:16px 16px 0 0;padding:20px 24px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="background:#F76707;border-radius:10px;width:36px;height:36px;text-align:center;font-weight:bold;font-size:18px;color:#10204A">S</td>
    <td style="padding-left:12px;font-size:20px;font-weight:bold;color:#FFFFFF">Se Busca PY</td>
  </tr></table>
</td></tr>
<tr><td style="background:#FFFFFF;padding:24px;border-radius:0 0 16px 16px">${corpo}</td></tr>
<tr><td style="padding:18px 8px;font-size:12px;line-height:1.6;color:#5B6478;text-align:center">${rodape}</td></tr>
</table></td></tr></table></body></html>`;

const botao = (href, txt) => `<a href="${esc(href)}" style="display:inline-block;background:#F76707;color:#10204A;font-weight:bold;font-size:16px;padding:14px 22px;border-radius:10px;text-decoration:none">${esc(txt)}</a>`;

function edicaoCorreo({ lang, email, token, cidades, areas, palavra = '', vagas, desde, ate, amostra = false }) {
  const t = T[lang] || T.es;
  const area = (a) => (lang === 'pt' ? AREA_PT[a] || a : a);
  const lista = vagas.slice(0, MAX_VAGAS_CORREO);
  const resto = vagas.length - lista.length;
  const camp = `boletin-${hora(ate).replace(':', '')}`;
  const sair = token ? `${SITE}/boletin.html?salir=${token}` : `${SITE}/boletin.html`;
  const mudar = token ? `${SITE}/boletin.html?cambiar=${token}` : `${SITE}/boletin.html`;
  const filtros = t.filtros(cidades, areas.map(area), palavra);
  const assunto = (amostra ? '[Muestra] ' : '') + (palavra ? `${palavra}: ` : '') + t.assunto(vagas.length, hora(ate));
  const itensHtml = lista.map((j) => {
    const url = utm(`${SITE}/vacancia/${encodeURIComponent(j.slug)}/`, camp);
    const meta = [j.confidential ? t.confidencial : j.company_name || t.confidencial, soloRemota(j) ? null : j.city, t.mod[j.modality] || ''].filter(Boolean).join(' · ');
    const tags = [area(j.area), j.verified ? t.verificada : null, j.wants_portuguese ? t.pt : null].filter(Boolean)
      .map((x) => `<span style="display:inline-block;background:#EEF1F7;border-radius:999px;padding:3px 10px;margin:6px 6px 0 0;font-size:12px;color:#2A3450">${esc(x)}</span>`).join('');
    return `<tr><td style="padding:14px 0;border-top:1px solid #E4E8F1">
      <a href="${esc(url)}" style="font-size:17px;font-weight:bold;color:#10204A;text-decoration:none">${esc(j.title)}</a>
      <div style="font-size:14px;color:#2A3450;margin-top:4px">${esc(meta)}</div>${tags}</td></tr>`;
  }).join('');
  const corpo = `${amostra ? `<p style="margin:0 0 14px;padding:10px 14px;background:#FFF7ED;border-radius:10px;font-size:14px;color:#7C2D12">${esc(t.amostra)}</p>` : ''}
    <h1 style="margin:0;font-size:24px;line-height:1.2">${esc(t.titulo(vagas.length))}</h1>
    <p style="margin:8px 0 0;font-size:14px;color:#5B6478">${esc(t.periodo(fmt(desde), fmt(ate)))} ${esc(filtros)}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">${itensHtml}</table>
    ${resto > 0 ? `<p style="margin:10px 0 0;font-size:14px;color:#2A3450">${esc(t.mais(resto))}</p>` : ''}
    <p style="margin:20px 0 0">${botao(utm(`${SITE}/vacancias.html`, camp), t.verTodas)}</p>
    <p style="margin:20px 0 0;padding:12px 14px;background:#FFF7ED;border-radius:10px;font-size:13px;line-height:1.5;color:#7C2D12">${esc(t.aviso)}</p>`;
  const rodape = `${esc(t.porque(email))}<br><br><a href="${esc(mudar)}" style="color:#10204A">${esc(t.cambiar)}</a> &nbsp;·&nbsp; <a href="${esc(sair)}" style="color:#10204A">${esc(t.sair)}</a> &nbsp;·&nbsp; <a href="${SITE}/legal.html#privacidad" style="color:#10204A">${lang === 'pt' ? 'Privacidade' : 'Privacidad'}</a>`;
  const texto = [
    ...(amostra ? [t.amostra, ''] : []),
    t.titulo(vagas.length), t.periodo(fmt(desde), fmt(ate)), filtros, '',
    ...lista.map((j) => `• ${j.title} — ${[j.confidential ? t.confidencial : j.company_name || t.confidencial, soloRemota(j) ? t.mod.remoto : j.city].join(', ')}\n  ${SITE}/vacancia/${encodeURIComponent(j.slug)}/`),
    ...(resto > 0 ? ['', t.mais(resto)] : []), '', `${t.verTodas}: ${SITE}/vacancias.html`, '', t.aviso, '', '—', t.porque(email), `${t.cambiar}: ${mudar}`, `${t.sair}: ${sair}`, '',
  ].join('\r\n');
  return { assunto, texto, html: casca(corpo, rodape), sair };
}

function confirmacaoCorreo({ lang, token }) {
  const t = (T[lang] || T.es).conf;
  const link = `${SITE}/boletin.html?confirmar=${token}`;
  const corpo = `<h1 style="margin:0;font-size:24px">${esc(t.titulo)}</h1>
    <p style="margin:10px 0 18px;font-size:16px;line-height:1.55">${esc(t.texto)}</p>${botao(link, t.botao)}
    <p style="margin:22px 0 0;font-size:13px;line-height:1.5;color:#5B6478">${esc(t.ignorar)}</p>`;
  return { assunto: t.assunto, texto: [t.titulo, '', t.texto, '', `${t.botao}: ${link}`, '', t.ignorar, ''].join('\r\n'), html: casca(corpo, 'Se Busca PY · sebuscapy.github.io') };
}

// ---------- envío (SMTP con curl, como los avisos del equipo) ----------
const pasta = mkdtempSync(join(tmpdir(), 'boletin-'));
let falhasSeguidas = 0;
function smtp() {
  if (/@gmail\.com$/i.test(REMETENTE)) return 'smtps://smtp.gmail.com:465';
  if (/@(yahoo|ymail)\.com$/i.test(REMETENTE)) return 'smtps://smtp.mail.yahoo.com:465';
  throw new Error('Proveedor de correo desconocido para el remitente');
}
let previa = 0;
async function enviar(para, msg) {
  if (SECO) {
    if (process.env.NEWSLETTER_PREVIA_DIR) writeFileSync(join(process.env.NEWSLETTER_PREVIA_DIR, `previa-${++previa}.html`), msg.html);
    return true;
  }
  const arq = join(pasta, 'm.eml');
  writeFileSync(arq, eml({ para, ...msg }));
  writeFileSync(join(pasta, 'curl.cfg'), `user = "${REMETENTE}:${SENHA}"\n`, { mode: 0o600 });
  try {
    execFileSync('curl', ['-sS', '--fail', '--ssl-reqd', '--url', smtp(), '-K', join(pasta, 'curl.cfg'), '--mail-from', REMETENTE, '--mail-rcpt', para, '--upload-file', arq], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 60000 });
    falhasSeguidas = 0;
    return true;
  } catch (e) {
    falhasSeguidas++;
    console.log(`::warning::Falla al enviar un correo (${String(e.stderr || e.message).split('\n')[0].replace(/[^\x20-\x7e]/g, '').slice(0, 120)})`);
    return false;
  } finally {
    rmSync(arq, { force: true });
    await espera(PAUSA_MS);
  }
}

const VAGAS_SQL = `select slug, title, area, city, modality, source, description, company_name, confidential, verified, wants_portuguese, published_at
  from public_jobs where published_at > $1 and published_at <= $2 order by verified desc, published_at desc`;
// La palabra se busca igual que en el sitio: cargo, área, descripción y empresa, con o sin tilde.
const filtra = (vagas, cidades, areas, palavra = '') => vagas.filter((j) =>
  (!cidades.length || (cidades.includes(j.city) && !soloRemota(j)) || (cidades.includes('Remoto') && j.modality === 'remoto'))
  && (!areas.length || areas.includes(j.area))
  && (!palavra || [j.title, j.area, j.description, j.company_name].some((x) => norm(x).includes(norm(palavra)))));

async function amostra() {
  const ate = new Date();
  let desde = new Date(ate.getTime() - 12 * 3600e3);
  let vagas = (await db.query(VAGAS_SQL, [desde, ate])).rows;
  if (vagas.length < 5) { desde = new Date(ate.getTime() - 72 * 3600e3); vagas = (await db.query(VAGAS_SQL, [desde, ate])).rows; }
  const equipe = (await db.query('select d from agendador.avisos_destinatarios() d')).rows.map((r) => r.d).filter(Boolean);
  let ok = 0;
  for (const para of equipe) {
    for (const lang of ['es', 'pt']) {
      if (await enviar(para, edicaoCorreo({ lang, email: para, token: null, cidades: [], areas: [], vagas, desde, ate, amostra: true }))) ok++;
    }
    if (await enviar(para, { ...confirmacaoCorreo({ lang: 'es', token: '00000000-0000-0000-0000-000000000000' }), assunto: '[Muestra] ' + T.es.conf.assunto })) ok++;
  }
  console.log(`Muestra: ${vagas.length} vacancias; ${ok} correos enviados al equipo.`);
}

async function confirmacoes() {
  const { rows } = await db.query(`select id, email, token, lang from newsletter_inscritos
    where status = 'pendente' and confirmacao_enviada_em is null order by criado_em limit ${MAX_CONFIRMACOES}`);
  let ok = 0;
  for (const r of rows) {
    if (falhasSeguidas >= 3) break;
    const enviado = await enviar(r.email, confirmacaoCorreo(r));
    await db.query('update newsletter_inscritos set confirmacao_enviada_em = now(), confirmacoes = confirmacoes + 1 where id = $1', [r.id]);
    if (enviado) ok++;
  }
  // Suscripciones nunca confirmadas: se borran a los 7 días.
  const velhas = await db.query(`delete from newsletter_inscritos where status = 'pendente' and criado_em < now() - interval '7 days'`);
  console.log(`Confirmaciones: ${ok} de ${rows.length} enviadas; ${velhas.rowCount} suscripciones sin confirmar borradas.`);
}

async function edicao() {
  const { rows: [m] } = await db.query('select agendador.newsletter_motivo() m, agendador.newsletter_turno() t');
  if (m.m !== 'edicao') { console.log('Ninguna edición pendiente en este turno.'); return; }
  const turno = m.t;
  const { rows: [ant] } = await db.query('select max(ate) a from newsletter_edicoes where turno < $1', [turno]);
  // Desde la edición anterior (como mucho 24 h atrás); la primera vez, las últimas 12 h.
  const desde = ant?.a ? new Date(Math.max(ant.a.getTime(), turno.getTime() - 24 * 3600e3)) : new Date(turno.getTime() - 12 * 3600e3);
  const vagas = (await db.query(VAGAS_SQL, [desde, turno])).rows;
  const { rows: [ed] } = await db.query(`insert into newsletter_edicoes (turno, desde, ate, vagas) values ($1, $2, $1, $3)
    on conflict (turno) do update set vagas = excluded.vagas returning id`, [turno, desde, vagas.length]);
  const { rows: subs } = await db.query(`select i.id, i.email, i.token, i.lang, i.cidades, i.areas, i.palavra from newsletter_inscritos i
    where i.status = 'ativo' and not exists (select 1 from newsletter_envios e where e.edicao_id = $1 and e.inscrito_id = i.id)
    order by i.id`, [ed.id]);
  let enviados = 0; let semVagas = 0; let falhas = 0; let parou = false;
  for (const s of subs) {
    const minhas = filtra(vagas, s.cidades, s.areas, s.palavra);
    if (!minhas.length) { semVagas++; await db.query('insert into newsletter_envios (edicao_id, inscrito_id) values ($1, $2) on conflict do nothing', [ed.id, s.id]); continue; }
    if (enviados >= MAX_EDICAO || falhasSeguidas >= 3) { parou = true; break; }
    if (await enviar(s.email, edicaoCorreo({ ...s, vagas: minhas, desde, ate: turno }))) {
      enviados++;
      await db.query('insert into newsletter_envios (edicao_id, inscrito_id) values ($1, $2) on conflict do nothing', [ed.id, s.id]);
      await db.query('update newsletter_inscritos set ultimo_envio_em = now() where id = $1', [s.id]);
    } else falhas++;
  }
  await db.query(`update newsletter_edicoes set enviados = enviados + $2, sem_vagas = sem_vagas + $3, falhas = falhas + $4,
    fim = case when $5 then null else now() end where id = $1`, [ed.id, enviados, semVagas, falhas, parou]);
  if (parou) console.log(`::warning::Edición incompleta (límite por ejecución o fallas de envío): la base vuelve a llamar en 15 minutos.`);
  console.log(`Edición de las ${hora(turno)}: ${vagas.length} vacancias nuevas; ${enviados} correos enviados, ${semVagas} sin vacancias para sus filtros, ${falhas} fallas.`);
}

try {
  if (!process.env.SUPABASE_DB_URL || (!SECO && (!REMETENTE || !SENHA))) { console.log('::warning::Boletín parado: faltan secretos.'); process.exit(0); }
  await db.connect();
  if (AMOSTRA) await amostra();
  else { await confirmacoes(); await edicao(); }
} finally {
  await db.end().catch(() => {});
  rmSync(pasta, { recursive: true, force: true });
}

