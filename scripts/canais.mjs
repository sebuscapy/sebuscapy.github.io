// Publica en los canales de Telegram y WhatsApp un resumen con las vacancias nuevas, o conecta WhatsApp si alguien lo pidió en el panel.
// El registro del GitHub es público: aquí no se escriben números, códigos ni textos de error de terceros.
// Ensayo: CANAIS_ENSAIO=true muestra los textos y no envía nada.
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { elegir, textoWhatsapp, textoTelegram } from '../src/assets/js/canal-post.js';
import { avisarEquipe } from './avisa-equipe.mjs';

const cfg = await readFile(process.env.CONFIG_JS || new URL('../src/assets/js/config.js', import.meta.url), 'utf8');
const pick = (k) => (cfg.match(new RegExp(`${k}:\\s*'([^']*)'`)) || [])[1] || '';
const SITE = pick('SITE_URL'), WA = pick('WHATSAPP_CANAL'), TG = pick('TELEGRAM_CANAL');
const TOKEN = (process.env.TELEGRAM_TOKEN || '').trim(), ENSAIO = process.env.CANAIS_ENSAIO === 'true';
const IMAGEM = `${SITE}/assets/img/og-resumo.png`;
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

const [s] = await q('select * from agendador.canal_sessao where id = 1');
if (s.estado === 'pedido' && s.telefone && Date.now() - new Date(s.pedido_em) < 10 * 60e3) {
  const r = await whatsapp({ telefone: s.telefone }, async (m) => { if (m.codigo) await sessao({ estado: 'codigo', codigo: m.codigo, codigo_em: new Date() }); });
  const ok = r.ligado && r.arquivos;
  await sessao({ estado: ok ? 'ligado' : 'desligado', telefone: null, codigo: null, ...(ok ? { arquivos: r.arquivos } : {}) });
  console.log(ok ? 'WhatsApp conectado.' : 'WhatsApp no se conectó.');
} else {
  const novas = (canal) => q(`select id, slug, title, city, modality, company_name, confidential, source from public_jobs j
    where published_at between now() - interval '26 hours' and now() - interval '20 minutes' and not exists (select 1 from canal_posts c where c.canal = $1 and c.erro is null and j.id = any (c.vagas))
    order by published_at desc limit 300`, [canal]);
  // Solo vacancias con la página ya publicada: el sitio se reconstruye cada 30 minutos.
  const noAr = async (l) => { const r = []; for (const v of l) { if (r.length >= 8) break; if (process.env.SEM_REDE === 'true' || (await fetch(`${SITE}/vacancia/${encodeURIComponent(v.slug)}/`, { method: 'HEAD' }).catch(() => null))?.ok) r.push(v); } return r; };
  const registra = (canal, vagas, erro) => q('insert into canal_posts (canal, vagas, erro) values ($1, $2, $3)', [canal, vagas.map((v) => v.id), erro || null]);
  const falhas = [];
  // Nunca dos resúmenes seguidos en el mismo canal, aunque la tarea corra dos veces.
  const recentes = new Set((await q(`select canal from canal_posts where erro is null and em > now() - interval '2 hours'`)).map((x) => x.canal));

  if (!ENSAIO && recentes.has('telegram')) console.log('Telegram: ya publicó hace poco.');
  else if (TG && TOKEN || ENSAIO) {
    const { texto, vagas } = textoTelegram(await noAr(elegir(await novas('telegram'), 20)), SITE);
    if (!vagas.length) console.log('Telegram: nada nuevo.');
    else if (ENSAIO) console.log(`--- Telegram (${vagas.length}) ---\n${texto}\n`);
    else {
      const chat = '@' + TG.replace(/\/$/, '').split('/').pop();
      const r = await fetch(`${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${TOKEN}/sendPhoto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, photo: IMAGEM, caption: texto, parse_mode: 'HTML' }), signal: AbortSignal.timeout(30000) }).then((x) => x.json()).catch(() => ({ description: 'sem resposta' }));
      const erro = r.ok ? null : `Telegram: ${String(r.description || 'erro').slice(0, 120)}`;
      await registra('telegram', vagas, erro); if (erro) falhas.push(erro);
      console.log(`Telegram: ${erro ? 'falló' : `publicado con ${vagas.length} vacancias`}.`);
    }
  } else console.log('Telegram: sin configurar.');

  if (!ENSAIO && recentes.has('whatsapp')) console.log('WhatsApp: ya publicó hace poco.');
  else if (WA && s.estado === 'ligado' || ENSAIO) {
    const vagas = await noAr(elegir(await novas('whatsapp'), 20));
    const texto = textoWhatsapp(vagas, SITE);
    if (!vagas.length) console.log('WhatsApp: nada nuevo.');
    else if (ENSAIO) console.log(`--- WhatsApp (${vagas.length}) ---\n${texto}\n`);
    else {
      const r = await whatsapp({ arquivos: s.arquivos, convite: WA.split('/').pop(), texto, imagem: IMAGEM });
      if (r.arquivos) await sessao({ arquivos: r.arquivos });
      const erro = r.enviado ? null : r.caiu ? 'O WhatsApp desconectou o número' : `WhatsApp: ${r.erro || 'sem resposta'}`;
      if (r.caiu) await sessao({ estado: 'caiu', arquivos: null });
      await registra('whatsapp', vagas, erro); if (erro) falhas.push(erro);
      console.log(`WhatsApp: ${erro ? 'falló' : `publicado con ${vagas.length} vacancias`}.`);
    }
  } else console.log('WhatsApp: sin conectar.');
  if (falhas.length) await avisarEquipe(q, { titulo: 'Um canal não publicou', texto: falhas.join('\n'), aba: 'canal', grupo: 'canal' });
}
await db.end();
