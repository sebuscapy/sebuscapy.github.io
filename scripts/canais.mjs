// Publica en los canales (y grupos) de Telegram y WhatsApp, o conecta WhatsApp si alguien lo pidió en el panel.
// Lo que toca publicar está en agendador.canal_agenda: tres resúmenes y trece vacancias sueltas por día, una publicación por hora (WhatsApp recibe solo seis de las sueltas). Sin nada pendiente, no publica.
// El registro del GitHub es público: aquí no se escriben números, códigos ni textos de error de terceros.
// Ensayo: CANAIS_ENSAIO=true muestra los textos y no envía nada.
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { elegir, textoWhatsapp, textoTelegram, sortear, avulsaWhatsapp, avulsaTelegram } from '../src/assets/js/canal-post.js';
import { resumenDeTurno, tonoDe } from './arte.mjs';
import { avisarEquipe } from './avisa-equipe.mjs';

const cfg = await readFile(process.env.CONFIG_JS || new URL('../src/assets/js/config.js', import.meta.url), 'utf8');
const pick = (k) => (cfg.match(new RegExp(`${k}:\\s*'([^']*)'`)) || [])[1] || '';
const SITE = pick('SITE_URL'), WA = pick('WHATSAPP_CANAL'), TG = pick('TELEGRAM_CANAL');
const TOKEN = (process.env.TELEGRAM_TOKEN || '').trim(), ENSAIO = process.env.CANAIS_ENSAIO === 'true';
const url = process.env.SUPABASE_DB_URL || '';
const db = new pg.Client({ connectionString: url, ssl: /localhost/.test(url) ? false : { rejectUnauthorized: false } });
await db.connect();
const q = (s, a = []) => db.query(s, a).then((r) => r.rows);

function whatsapp(pedido, aoChegar) {
  return new Promise((fim) => {
    const r = {}, f = spawn(process.execPath, [fileURLToPath(new URL('./canal-whatsapp.mjs', import.meta.url))], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ...(process.env.BAILEYS ? { BAILEYS: process.env.BAILEYS } : {}) }, stdio: ['pipe', 'pipe', 'ignore'] });
    let resto = '', fila = Promise.resolve();
    const mata = setTimeout(() => f.kill('SIGKILL'), 10 * 60e3);
    f.stdout.on('data', (d) => { resto += d; const l = resto.split('\n'); resto = l.pop(); for (const x of l) { let m; try { m = JSON.parse(x); } catch { continue; } if (/^[a-zó ]+\d*$/.test(m.passo || '')) console.log(`WhatsApp: ${m.passo}`); Object.assign(r, m); fila = fila.then(() => aoChegar?.(m)).catch(() => {}); } });
    f.on('close', async () => { clearTimeout(mata); await fila; fim(r); });
    f.stdin.end(JSON.stringify(pedido));
  });
}
const sessao = async (campos) => { const k = Object.keys(campos); await q(`update agendador.canal_sessao set ${k.map((c, i) => `${c} = $${i + 1}`).join(', ')}, mudou_em = now() where id = 1`, k.map((c) => (c === 'arquivos' && campos[c] ? JSON.stringify(campos[c]) : campos[c]))); };

const tg = (metodo, corpo = {}) => fetch(`${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${TOKEN}/${metodo}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(30000) }).then((x) => x.json()).catch(() => ({ description: 'sem resposta' }));
const canalTg = '@' + TG.replace(/\/$/, '').split('/').pop();
// Busca el grupo donde agregaron al robô. Solo vale si lo creó la misma persona del canal: cualquiera puede agregar el robô a un grupo suyo.
async function buscaGrupoTelegram() {
  const donos = async (chat) => ((await tg('getChatAdministrators', { chat_id: chat })).result || []).filter((a) => a.status === 'creator').map((a) => a.user.id);
  const dono = (await donos(canalTg))[0], eu = (await tg('getMe')).result?.id;
  const u = await tg('getUpdates', { limit: 100, allowed_updates: ['message', 'my_chat_member'] });
  const ids = [...new Set((u.result || []).map((x) => (x.my_chat_member || x.message)).flatMap((m) => [m?.message?.migrate_to_chat_id, m?.migrate_to_chat_id, /group/.test(m?.chat?.type || '') && m.chat.id]).filter(Boolean))].reverse();
  console.log(`Telegram: ${ids.length} grupo(s) con novedades${u.ok ? '' : ', lectura rechazada'}.`);
  for (const id of ids) {
    if (!dono || !(await donos(id)).includes(dono)) continue;
    const m = (await tg('getChatMember', { chat_id: id, user_id: eu })).result?.status;
    if (m !== 'administrator') { console.log('Telegram: el robô está en el grupo, pero no es administrador.'); continue; }
    const p = await tg('setChatPermissions', { chat_id: id, permissions: { can_send_messages: false, can_invite_users: true } });
    await q('update agendador.canal_sessao set grupo_telegram = $1 where id = 1', [String(id)]);
    console.log(`Telegram: grupo encontrado y guardado; solo escribe el robô: ${p.ok ? 'sí' : 'no se pudo'}.`);
    return true;
  }
  console.log('Telegram: no encontré el grupo.');
}

const [s] = await q('select * from agendador.canal_sessao where id = 1');
if (s.estado === 'pedido' && s.telefone && Date.now() - new Date(s.pedido_em) < 10 * 60e3) {
  const r = await whatsapp({ telefone: s.telefone }, async (m) => { if (m.codigo) await sessao({ estado: 'codigo', codigo: m.codigo, codigo_em: new Date() }); });
  const ok = r.ligado && r.arquivos;
  await sessao({ estado: ok ? 'ligado' : 'desligado', telefone: null, codigo: null, ...(ok ? { arquivos: r.arquivos } : {}) });
  console.log(ok ? 'WhatsApp conectado.' : 'WhatsApp no se conectó.');
} else if (process.env.CANAIS_GRUPO === 'true') {
  if (TG && TOKEN && !s.grupo_telegram) await buscaGrupoTelegram();
  else if (s.estado !== 'ligado') console.log('WhatsApp: sin conectar.');
  else if (s.grupo) {
    console.log(`El grupo ya existe: https://chat.whatsapp.com/${s.grupo.convite}`);
    const r = await whatsapp({ arquivos: s.arquivos, grupoAberto: s.grupo.mae });
    if (r.arquivos) await sessao({ arquivos: r.arquivos });
    if (r.erro) console.log('No se pudo revisar el grupo.');
  }
  else {
    const r = await whatsapp({ arquivos: s.arquivos, criarGrupo: { nome: 'Se Busca PY · Vacancias', descricao: `Vacancias de trabajo de todo el Paraguay, todos los días y gratis. Solo publica Se Busca PY. Nunca pagues por conseguir un empleo. ${SITE}` } });
    if (r.arquivos) await sessao({ arquivos: r.arquivos });
    if (r.grupo) await q('update agendador.canal_sessao set grupo = $1 where id = 1', [JSON.stringify(r.grupo)]);
    console.log(r.grupo ? `Grupo creado: https://chat.whatsapp.com/${r.grupo.convite}` : 'No se pudo crear el grupo.');
    if (!r.grupo) process.exitCode = 1;
  }
} else {
  const agenda = ENSAIO ? [{ tipo: 'resumo', whatsapp: true }, { tipo: 'avulsa', whatsapp: true }] : await q(`update agendador.canal_agenda set feito_em = now() where feito_em is null and em between now() - interval '90 minutes' and now() returning tipo, whatsapp`);
  const tipos = [...new Set(agenda.map((x) => x.tipo))], sueltaNoWa = agenda.some((x) => x.tipo === 'avulsa' && x.whatsapp);
  if (!tipos.length) console.log('No hay nada en la agenda para este horario.');
  const existe = async (u) => process.env.SEM_REDE === 'true' || !!(await fetch(u, { method: 'HEAD' }).catch(() => null))?.ok;
  const noAr = (v) => existe(`${SITE}/vacancia/${encodeURIComponent(v.slug)}/`);   // el sitio se reconstruye cada 30 minutos
  const girada = `${SITE}/assets/img/og-resumo-${resumenDeTurno()}.png`, IMAGEM = (await existe(girada)) ? girada : `${SITE}/assets/img/og-resumo.png`;   // cada resumen sale con otra imagen
  const COLUNAS = 'id, slug, title, city, modality, company_name, confidential, source, salary, wants_portuguese';
  const novas = (canal) => q(`select ${COLUNAS} from public_jobs j
    where published_at between now() - interval '26 hours' and now() - interval '20 minutes' and not exists (select 1 from canal_posts c where c.canal = $1 and c.erro is null and j.id = any (c.vagas))
    order by published_at desc limit 300`, [canal]);
  const ateOito = async (l) => { const r = []; for (const v of l) { if (r.length >= 8) break; if (await noAr(v)) r.push(v); } return r; };
  const falhas = [];
  const registra = async (canal, destino, tipo, vagas, erro) => {
    await q('insert into canal_posts (canal, destino, tipo, vagas, erro) values ($1, $2, $3, $4, $5)', [canal, destino, tipo, vagas.map((v) => v.id), erro || null]);
    if (erro) falhas.push(erro);
    console.log(`${canal === 'telegram' ? 'Telegram' : 'WhatsApp'} (${destino}, ${tipo}): ${erro ? 'falló' : `publicado, ${vagas.length}`}.`);
  };
  const noTelegram = TG && TOKEN ? [['canal', canalTg], ...(s.grupo_telegram ? [['grupo', s.grupo_telegram]] : [])] : [];
  const noWhatsapp = WA && s.estado === 'ligado' ? [{ destino: 'canal', convite: WA.split('/').pop() }, ...(s.grupo ? [{ destino: 'grupo', id: s.grupo.id }] : [])] : [];
  let arquivos = s.arquivos, caiu = false;

  async function telegram(tipo, { texto, vagas }, imagem, botao) {
    if (ENSAIO) return console.log(`--- Telegram, ${tipo} (${vagas.length}) ---\n${texto}\n`);
    for (const [destino, chat] of noTelegram) {
      const teclado = [...(botao ? [[botao]] : []), ...(WA ? [[{ text: 'También en WhatsApp', url: WA }]] : [])];
      const envia = (para) => tg('sendPhoto', { chat_id: para, photo: imagem, caption: texto, parse_mode: 'HTML', reply_markup: { inline_keyboard: teclado } });
      let r = await envia(chat);
      const novo = destino === 'grupo' && r.parameters?.migrate_to_chat_id;   // Telegram cambia el número al ampliar el grupo
      if (novo) { await q('update agendador.canal_sessao set grupo_telegram = $1 where id = 1', [String(novo)]); r = await envia(novo); }
      await registra('telegram', destino, tipo, vagas, r.ok ? null : `Telegram (${destino}): ${String(r.description || 'erro').slice(0, 120)}`);
    }
  }
  async function noWa(tipo, texto, vagas, imagem) {
    if (ENSAIO) return console.log(`--- WhatsApp, ${tipo} (${vagas.length}) ---\n${texto}\n`);
    if (!noWhatsapp.length || caiu) return;
    const r = await whatsapp({ arquivos, envios: noWhatsapp, texto, imagem });
    if (r.arquivos) { arquivos = r.arquivos; await sessao({ arquivos }); }
    if (r.caiu) { caiu = true; await sessao({ estado: 'caiu', arquivos: null }); }
    for (const { destino } of noWhatsapp) await registra('whatsapp', destino, tipo, vagas, r[destino] === 'ok' ? null : r.caiu ? 'O WhatsApp desconectou o número' : `WhatsApp (${destino}): ${r[destino] || r.erro || 'sem resposta'}`);
  }

  if (tipos.includes('resumo')) {
    // Nunca dos resúmenes seguidos en el mismo canal, aunque la tarea corra dos veces.
    const recentes = new Set(ENSAIO ? [] : (await q(`select canal from canal_posts where erro is null and tipo = 'resumo' and em > now() - interval '2 hours'`)).map((x) => x.canal));
    for (const canal of ['telegram', 'whatsapp']) {
      if (recentes.has(canal)) { console.log(`${canal}: ya publicó hace poco.`); continue; }
      const vagas = await ateOito(elegir(await novas(canal), 20));
      if (!vagas.length) { console.log(`${canal}: nada nuevo.`); continue; }
      if (canal === 'telegram') await telegram('resumo', textoTelegram(vagas, SITE), IMAGEM);
      else await noWa('resumo', textoWhatsapp(vagas, SITE), vagas, IMAGEM);
    }
  }
  if (tipos.includes('avulsa')) {
    // La misma vacancia en todos los canales. Primero las que nunca salieron; ninguna se repite sola antes de 30 días.
    const ultimas = await q(`select ${COLUNAS} from public_jobs j join (select vagas[1] v, max(em) m from canal_posts where tipo = 'avulsa' and erro is null group by 1 order by 2 desc limit 4) u on u.v = j.id`);
    let lista = await q(`select ${COLUNAS}, exists (select 1 from canal_posts c where c.erro is null and j.id = any (c.vagas)) saiu from public_jobs j
      where published_at between now() - interval '15 days' and now() - interval '20 minutes' and expires_at > now() + interval '1 day'
        and not exists (select 1 from canal_posts c where c.tipo = 'avulsa' and c.erro is null and c.em > now() - interval '30 days' and j.id = any (c.vagas))`);
    if (lista.some((v) => !v.saiu)) lista = lista.filter((v) => !v.saiu);
    const tonos = new Set(ultimas.map((x) => tonoDe(x.slug)));   // que no salgan seguidas del mismo color
    if (lista.some((x) => !tonos.has(tonoDe(x.slug)))) lista = lista.filter((x) => !tonos.has(tonoDe(x.slug)));
    let v = null;
    for (let i = 0; i < 6 && lista.length; i++) { const x = sortear(lista, ultimas); if (await noAr(x)) { v = x; break; } lista = lista.filter((y) => y !== x); }
    if (!v) console.log('Suelta: nada para publicar.');
    else {
      const propia = `${SITE}/assets/img/og/${encodeURIComponent(v.slug)}.png`, imagem = (await existe(propia)) ? propia : IMAGEM;
      await telegram('avulsa', { texto: avulsaTelegram(v, SITE), vagas: [v] }, imagem, { text: 'Ver la vacancia', url: `${SITE}/vacancia/${encodeURIComponent(v.slug)}/?utm_source=telegram` });
      if (sueltaNoWa) await noWa('avulsa', avulsaWhatsapp(v, SITE, TG), [v], imagem);
    }
  }
  if (falhas.length) await avisarEquipe(q, { titulo: 'Um canal não publicou', texto: falhas.join('\n'), aba: 'canal', grupo: 'canal' });
}
await db.end();
