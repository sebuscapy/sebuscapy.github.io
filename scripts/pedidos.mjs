// Atiende los pedidos del panel («Pedidos ao robô»): entiende el pedido con Gemini, arma las publicaciones, las muestra o las publica.
// Lo dispara la base al llegar un pedido y cada vez que toca una publicación aprobada (agendador.pedidos_tick).
// El registro del GitHub es público: aquí no se escriben los pedidos, los textos ni errores de terceros.
// Ensayo: PEDIDOS_ENSAIO=true arma todo y marca como publicado sin enviar nada (solo con una base de prueba).
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import jpeg from 'jpeg-js';
import { Resvg } from '@resvg/resvg-js';
import { avisoArte, resumenDeTurno, RESUMENES } from './arte.mjs';
import { avisarEquipe, pl } from './avisa-equipe.mjs';
import { profesor } from './professor-pedir.mjs';
import { whatsapp } from './whatsapp.mjs';
import { hechos, elegirVagas, filtrar, textoAviso, textoVagas, destinos, horaPedida, INTERVALO, MAX, LINKEDIN_MES, NOMBRE } from './pedidos-nucleo.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), cfg = await readFile(join(HERE, '../src/assets/js/config.js'), 'utf8');
const CONFIG = Object.fromEntries([...cfg.matchAll(/^ {2}(\w+):\s*'([^']*)'/gm)].map((m) => [m[1], m[2]]));
const SITE = CONFIG.SITE_URL.replace(/\/$/, ''), ENSAIO = process.env.PEDIDOS_ENSAIO === 'true', REPO = process.env.GITHUB_REPOSITORY || 'sebuscapy/sebuscapy.github.io';
const url = process.env.SUPABASE_DB_URL || '';
if (ENSAIO && !/localhost/.test(url)) throw new Error('El ensayo es solo para una base de prueba.');
const db = new pg.Client({ connectionString: url, ssl: /localhost/.test(url) ? false : { rejectUnauthorized: false } });
await db.connect();
const q = (s, a = []) => db.query(s, a).then((r) => r.rows);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const existe = async (u) => process.env.SEM_REDE === 'true' || !!(await fetch(u, { method: 'HEAD' }).catch(() => null))?.ok;
const LI = join(HERE, '../data/linkedin-publicadas.json'), LIP = join(HERE, '../data/linkedin-pedidos.json');
const leer = (f) => readFile(f, 'utf8').then(JSON.parse).catch(() => ({}));
const HECHOS = hechos(CONFIG);

// ---------- imágenes propias ----------
const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false };
const jpg = (svg, ancho = 1080, calidad = 84) => { const r = new Resvg(svg, { font, fitTo: { mode: 'width', value: ancho } }).render(); return jpeg.encode({ data: r.pixels, width: r.width, height: r.height }, calidad).data; };
const dibuja = (i, ancho, calidad) => jpg(avisoArte(i.arte, i.rede === 'historia' ? 1920 : 1350), ancho, calidad);
// Las redes piden una dirección pública: la imagen se guarda en el repositorio y se usa fijada a ese commit.
async function github(ruta, datos, mensaje, sha) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${ruta}`, { method: 'PUT', headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
    body: JSON.stringify({ message: `${mensaje} [skip ci]`, content: Buffer.from(datos).toString('base64'), branch: 'main', ...(sha ? { sha } : {}) }), signal: AbortSignal.timeout(30000) });
  if (!r.ok) { const e = new Error(`GitHub respondeu ${r.status}`); e.status = r.status; throw e; }
  return (await r.json()).commit.sha;
}
const subidas = new Map();
async function propia(i) {
  const clave = `${i.pedido_id}-${i.ordem}${i.rede === 'historia' ? '-h' : ''}-${i.id}`;
  const igual = `${i.pedido_id}|${i.ordem}|${i.rede === 'historia'}|${i.arte.pie[0]}`;
  if (!subidas.has(igual)) {
    const ruta = `data/pedidos/${clave}.jpg`, sha = await github(ruta, dibuja(i), 'Pedidos: imagen de una publicación');
    const u = `https://raw.githubusercontent.com/${REPO}/${sha}/${ruta}`;
    for (let n = 0; n < 6 && !(await existe(u)); n++) await espera(5000);
    subidas.set(igual, u);
  }
  return subidas.get(igual);
}

// ---------- armar ----------
async function usadas() {
  const s = Object.fromEntries(['linkedin', 'instagram', 'historia', 'telegram', 'whatsapp'].map((r) => [r, new Set()]));
  for (const x of await q(`select distinct canal r, unnest(vagas) v from canal_posts where erro is null union select distinct case tipo when 'historia' then 'historia' else 'instagram' end, unnest(vagas) from instagram_posts where erro is null
    union select distinct rede, unnest(vagas) from pedidos_itens where estado in ('espera', 'enviando', 'pronto')`)) s[x.r].add(x.v);
  for (const f of [LI, LIP]) for (const id of Object.keys((await leer(f)).publicadas || {})) s.linkedin.add(id);
  const lote = await leer(join(HERE, '../data/linkedin-lote.json')), hechas = (await leer(LI)).resumos || {};
  for (const p of lote.posts || []) if (!hechas[p.chave]) for (const id of p.vagas || []) s.linkedin.add(id);
  return s;
}
// Extras de los últimos 30 días en LinkedIn: los de los pedidos y los lotes (todo lo que no es el resumen de cada día).
async function extrasLinkedin() {
  const desde = Date.now() - 30 * 86400e3, lotes = Object.entries((await leer(LI)).resumos || {}).filter(([k, r]) => !/resumo-(manha|noite)$/.test(k) && Date.parse(r.em) > desde).length;
  const [x] = await q(`select count(*)::int n from pedidos_itens i join pedidos_robo p on p.id = i.pedido_id where i.rede = 'linkedin' and ((i.estado = 'pronto' and i.feito_em > now() - interval '30 days') or (i.estado in ('espera', 'enviando') and p.estado in ('aguarda', 'aprovado')))`);
  return lotes + x.n;
}
async function armar(p, acciones) {
  const itens = [], notas = [], LEIDAS = 'id, slug, title, area, city, modality, company_name, confidential, source, salary, wants_portuguese, documents, published_at, expires_at';
  const vagas = await q(`select ${LEIDAS} from public_jobs where published_at < now() - interval '20 minutes' and expires_at > now() + interval '1 day' order by published_at desc`);
  const ya = await usadas();
  let ordem = 0, minutos = 0, cupoLi = Math.max(0, LINKEDIN_MES - await extrasLinkedin());
  for (const a of acciones) {
    const em = horaPedida(a.cuando);
    if (em === undefined) { notas.push('A hora pedida já passou ou está a mais de 14 dias.'); continue; }
    const cantidad = a.clase === 'aviso' ? 1 : Math.min(a.cantidad, Math.max(...a.redes.map((r) => MAX[r])));
    if (cantidad < a.cantidad && a.clase !== 'aviso') notas.push(`Cada pedido leva no máximo ${cantidad} posts em ${a.redes.map((r) => NOMBRE[r]).join(' e ')}.`);
    const sirve = async (v) => (await existe(`${SITE}/vacancia/${encodeURIComponent(v.slug)}/`)) && (!a.redes.some((r) => ['instagram', 'historia'].includes(r)) || (await existe(ig(v))));
    const grupos = a.clase === 'aviso' ? [null] : await elegirVagas(vagas, { ...a, cantidad }, ya, sirve);
    if (!grupos.length) { notas.push(filtrar(vagas, a.filtros).length ? 'As vagas que combinam com o pedido já saíram nessas redes ou ainda não têm imagem.' : 'Não há vaga aberta que combine com o pedido.'); continue; }
    if (a.clase !== 'aviso' && grupos.length < cantidad && !a.filtros.enlace) notas.push(`Só achei ${pl(grupos.length, 'post possível', 'posts possíveis')} com vagas que ainda não saíram nessas redes.`);
    let enEsta = 0; const puestas = {};
    for (const g of grupos) {
      ordem++; let puso = false;
      for (const red of a.redes) {
        if ((puestas[red] || 0) >= MAX[red]) { if (!notas.some((n) => n.includes(`${NOMBRE[red]} recebe`))) notas.push(`O ${NOMBRE[red]} recebe só ${MAX[red]} destes posts, para não parecer spam nem passar do limite grátis.`); continue; }
        if (red === 'linkedin' && cupoLi < 1) { if (!notas.some((n) => n.includes('grátis do Make'))) notas.push('O LinkedIn ficou de fora: o limite de posts extras do mês no plano grátis do Make acabou.'); continue; }
        const h = g ? null : HECHOS.find((x) => x.clave === a.aviso.enlace), t = g ? textoVagas(g, red, CONFIG) : { texto: textoAviso(a.aviso, h, red, SITE), vagas: [] };
        const arte = g ? null : { titulo: a.aviso.titulo, sello: a.aviso.sello, dibujo: a.aviso.dibujo, semilla: `pedido ${p.id} ${ordem} ${p.tentativas} ${p.texto.length}`, pie: [red === 'instagram' || red === 'historia' ? 'Enlace en el perfil: sebuscapy.github.io' : 'sebuscapy.github.io', 'Gratis para vos. Nunca pagues por conseguir un empleo'] };
        for (const destino of destinos(red, a.onde)) {
          const i = { pedido_id: p.id, ordem, rede: red, destino, titulo: g ? (t.vagas.length === 1 ? t.vagas[0].title : `Resumo com ${t.vagas.length} vagas`) : a.aviso.titulo, texto: t.texto, vagas: t.vagas.map((v) => v.id), imagens: g ? await imagenes(red, t.vagas, ordem) : [], arte,
            link: g ? (t.vagas.length === 1 ? `${SITE}/vacancia/${encodeURIComponent(t.vagas[0].slug)}/` : `${SITE}/vacancias.html`) : h.url, minutos: em ? 0 : minutos + enEsta * INTERVALO, em: em ? new Date(+em + enEsta * INTERVALO * 60e3) : null };
          if (arte) i.foto = Buffer.from(dibuja(i, 540, 72)).toString('base64');
          itens.push(i); puso = true;
        }
        puestas[red] = (puestas[red] || 0) + 1; if (red === 'linkedin') cupoLi--;
        for (const v of t.vagas) ya[red].add(v.id);
      }
      if (puso) enEsta++; else ordem--;
    }
    if (!em) minutos += enEsta * INTERVALO;
  }
  return { itens, notas };
}
const ig = (v, h) => `${SITE}/assets/img/ig/${encodeURIComponent(v.slug)}${h ? '-historia' : ''}.jpg`;
async function imagenes(red, vs, n) {
  if (red === 'historia') return [(await existe(ig(vs[0], true))) ? ig(vs[0], true) : ig(vs[0])];
  if (red === 'instagram') return vs.length === 1 ? [ig(vs[0])] : [`${SITE}/assets/img/ig/portada-${(resumenDeTurno(6) + n) % RESUMENES + 1}.jpg`, ...vs.map((v) => ig(v))];
  const og = `${SITE}/assets/img/og/${encodeURIComponent(vs[0].slug)}.png`;
  return [vs.length === 1 && (await existe(og)) ? og : `${SITE}/assets/img/og-resumo-${(resumenDeTurno() + n) % RESUMENES + 1}.png`];
}

// ---------- leer los pedidos nuevos ----------
async function atender(p) {
  const fin = async (estado, resposta) => { await q(`update pedidos_robo set estado = $2, resposta = $3, mudou_em = now() where id = $1`, [p.id, estado, resposta]); };
  const areas = (await q('select distinct area from public_jobs order by 1')).map((x) => x.area);
  const ahora = new Date(Date.now() - 3 * 3600e3), dia = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][ahora.getUTCDay()];
  const ia = process.env.PEDIDOS_PLAN ? { preguntar: async () => JSON.parse(process.env.PEDIDOS_PLAN), uso: {} } : profesor(q, { max: 4 });
  const r = await ia.preguntar('pedido', { pedido: p.texto, ahora: `${dia} ${ahora.toISOString().slice(0, 16)}`, areas, hechos: HECHOS.map(({ clave, titulo, texto }) => ({ clave, titulo, texto })) });
  const avisa = (titulo, texto) => avisarEquipe(q, { titulo, texto, aba: 'pedidos', grupo: 'pedidos' });
  if (!r) { await fin('falhou', 'O Gemini não respondeu. Toque em «Tentar de novo» daqui a alguns minutos.'); return avisa('O robô não leu o pedido', 'O Gemini não respondeu. Tente de novo no painel.'); }
  if (r.no_puedo) { await fin('nao_deu', r.no_puedo); return avisa('O robô respondeu o seu pedido', r.no_puedo); }
  const { itens, notas } = await armar(p, r.acciones), resposta = [r.entendido, ...notas].filter(Boolean).join(' ');
  if (!itens.length) { await fin('nao_deu', notas.join(' ') || 'Não achei nada para publicar.'); return avisa('O robô respondeu o seu pedido', notas.join(' ')); }
  await q('begin');
  try {
    const [vivo] = await q(`select estado from pedidos_robo where id = $1 for update`, [p.id]);
    if (vivo.estado !== 'pensando') { await q('rollback'); return; }
    for (const i of itens) await q(`insert into pedidos_itens (pedido_id, ordem, rede, destino, titulo, texto, vagas, imagens, arte, foto, link, minutos, em) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, coalesce($13::timestamptz, case when $14 then null else now() + make_interval(mins => $12) end))`,
      [i.pedido_id, i.ordem, i.rede, i.destino, i.titulo, i.texto, i.vagas, i.imagens, i.arte && JSON.stringify(i.arte), i.foto || null, i.link, i.minutos, i.em, p.mostrar]);
    await fin(p.mostrar ? 'aguarda' : 'aprovado', resposta);
    await q('commit');
  } catch (e) { await q('rollback'); throw e; }
  const n = new Set(itens.map((i) => i.ordem)).size;
  console.log(`Pedido ${p.id}: ${n} publicaciones armadas.`);
  if (p.mostrar) await avisa(`${pl(n, 'post pronto', 'posts prontos')} para você ver`, 'Abra o painel e toque em «Publicar».');
}

// ---------- publicar ----------
const tg = (chat, corpo) => fetch(`https://api.telegram.org/bot${(process.env.TELEGRAM_TOKEN || '').trim()}/sendPhoto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, parse_mode: 'HTML', ...corpo }), signal: AbortSignal.timeout(30000) }).then((x) => x.json()).catch(() => ({ description: 'sem resposta' }));
async function enviarTelegram(i, imagen) {
  const [s] = await q('select grupo_telegram from agendador.canal_sessao where id = 1'), chat = i.destino === 'grupo' ? s.grupo_telegram : '@' + CONFIG.TELEGRAM_CANAL.replace(/\/$/, '').split('/').pop();
  if (!chat) throw new Error('o grupo do Telegram não está ligado');
  const r = await tg(chat, { photo: imagen, caption: i.texto, ...(i.vagas.length === 1 ? { reply_markup: { inline_keyboard: [[{ text: 'Ver la vacancia', url: `${i.link}?utm_source=telegram` }]] } } : {}) });
  if (!r.ok) throw new Error(`Telegram: ${String(r.description || 'erro').slice(0, 120)}`);
}
async function enviarInstagram(i, imgs) {
  const [s] = await q('select token from agendador.instagram where id = 1');
  if (!s?.token?.startsWith('EA')) throw new Error('o Instagram não está autorizado');
  const api = async (camino, corpo, get) => {
    const p = new URLSearchParams({ ...corpo, access_token: s.token }), r = await fetch(`https://graph.facebook.com/v27.0/${camino}${get ? `?${p}` : ''}`, get ? { signal: AbortSignal.timeout(30000) } : { method: 'POST', body: p, signal: AbortSignal.timeout(60000) }).then((x) => x.json()).catch(() => ({ error: { message: 'sem resposta' } }));
    if (r.error) throw new Error(r.error.code === 190 ? 'a autorização do Instagram venceu, é preciso gerar outro token' : `Instagram: ${String(r.error.message || 'erro').slice(0, 140)}`);
    return r;
  };
  const eu = (await api('me/assigned_instagram_accounts', { fields: 'id,username' }, true)).data?.find((c) => c.username === 'sebuscapy')?.id;
  if (!eu) throw new Error('o token não dá acesso ao Instagram');
  const hijos = [];
  if (imgs.length > 1) for (const u of imgs) hijos.push((await api(`${eu}/media`, { image_url: u, is_carousel_item: 'true' })).id);
  const pai = (await api(`${eu}/media`, i.rede === 'historia' ? { media_type: 'STORIES', image_url: imgs[0] } : hijos.length ? { media_type: 'CAROUSEL', children: hijos.join(','), caption: i.texto } : { image_url: imgs[0], caption: i.texto })).id;
  for (let n = 0; ; n++) { const c = (await api(pai, { fields: 'status_code' }, true)).status_code; if (c === 'FINISHED') break; if (c === 'ERROR' || n >= 11) throw new Error('o Instagram não aceitou a imagem'); await espera(10000); }
  await api(`${eu}/media_publish`, { creation_id: pai });
}
async function enviarLinkedin(i, imagen) {
  if (process.env.LINKEDIN_ATIVO !== 'true' || process.env.LINKEDIN_PAUSA === 'true' || !process.env.MAKE_WEBHOOK_URL) throw new Error('as publicações no LinkedIn estão pausadas');
  const chave = `pedido-${i.pedido_id}-${i.ordem}`, r = await fetch(process.env.MAKE_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(process.env.MAKE_CHAVE ? { 'x-make-apikey': process.env.MAKE_CHAVE } : {}) },
    body: JSON.stringify({ id: chave, slug: chave, title: i.titulo, city: 'Paraguay', link: i.link.startsWith(SITE) ? `${i.link}?utm_source=linkedin` : i.link, image: imagen, text: i.texto }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`o Make respondeu ${r.status}`);
  if (!i.vagas.length) return;
  // Registro propio, aparte del de linkedin-postar.mjs, para que nadie repita estas vacancias.
  const e = await leer(LIP), em = new Date().toISOString(); e.publicadas ||= {};
  for (const v of await q('select id, slug from jobs where id = any ($1)', [i.vagas])) e.publicadas[v.id] = { em, slug: v.slug, ...(i.vagas.length > 1 ? { resumo: chave } : {}) };
  const datos = JSON.stringify(e, null, 2) + '\n'; await writeFile(LIP, datos);
  for (let n = 0; n < 3; n++) {
    try {
      const act = await fetch(`https://api.github.com/repos/${REPO}/contents/data/linkedin-pedidos.json?ref=main`, { headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } }).then((x) => (x.ok ? x.json() : {}));
      await github('data/linkedin-pedidos.json', datos, 'LinkedIn: registro de un pedido', act.sha); return;
    } catch { await espera(3000); }
  }
  console.log('::warning::No se guardó el registro de LinkedIn.');
}
async function publicar() {
  for (let vuelta = 0; vuelta < 10; vuelta++) {
    // Se toman de a una publicación con todos sus destinos; quedan marcadas antes de enviar, para no repetir si el trabajo se corta.
    const lote = await q(`update pedidos_itens set estado = 'enviando' where estado = 'espera' and (pedido_id, ordem) in (select i.pedido_id, i.ordem from pedidos_itens i join pedidos_robo p on p.id = i.pedido_id
      where i.estado = 'espera' and p.estado = 'aprovado' and i.em <= now() + interval '1 minute' order by i.em, i.pedido_id, i.ordem limit 1) returning *`);
    if (!lote.length) return;
    await q('update pedidos_robo set mudou_em = now() where id = $1', [lote[0].pedido_id]);
    const cierra = async (i, erro) => {
      await q(`update pedidos_itens set estado = $2, erro = $3, feito_em = now() where id = $1`, [i.id, erro ? 'falhou' : 'pronto', erro]);
      if (['telegram', 'whatsapp'].includes(i.rede)) await q(`insert into canal_posts (canal, destino, tipo, vagas, erro) values ($1, $2, 'avulsa', $3, $4)`, [i.rede, i.destino, i.vagas, erro]);
      if (['instagram', 'historia'].includes(i.rede)) await q(`insert into instagram_posts (vagas, erro, tipo, extra) values ($1, $2, $3, true)`, [i.vagas, erro, i.rede === 'historia' ? 'historia' : i.vagas.length === 1 ? 'suelta' : 'general']);
      console.log(`${i.rede} (${i.destino}): ${erro ? 'falló' : 'publicado'}.`);
    };
    const abiertas = new Set((await q('select id from public_jobs where id = any ($1)', [lote.flatMap((i) => i.vagas)])).map((x) => x.id)), wa = [];
    for (const i of lote) {
      let erro = null;
      try {
        if (i.vagas.some((v) => !abiertas.has(v))) throw new Error('uma vaga deste post saiu do ar antes da publicação');
        const imgs = ENSAIO ? [] : i.arte ? [await propia(i)] : i.imagens;
        if (ENSAIO) await writeFile(join(process.env.PEDIDOS_SAIDA || '/tmp', `item-${i.id}.txt`), `${i.rede}/${i.destino}\n${i.texto}`);
        else if (i.rede === 'whatsapp') { wa.push([i, imgs[0]]); continue; }
        else if (i.rede === 'telegram') await enviarTelegram(i, imgs[0]);
        else if (i.rede === 'linkedin') await enviarLinkedin(i, imgs[0]);
        else await enviarInstagram(i, imgs);
      } catch (e) { erro = String(e.message || 'erro').slice(0, 200); }
      await cierra(i, erro);
    }
    if (wa.length) {
      const [s] = await q('select estado, arquivos, grupo from agendador.canal_sessao where id = 1');
      let r = { erro: 'o WhatsApp não está conectado' };
      if (s.estado === 'ligado') {
        const envios = wa.map(([i]) => (i.destino === 'grupo' ? { destino: 'grupo', id: s.grupo?.id } : { destino: 'canal', convite: CONFIG.WHATSAPP_CANAL.split('/').pop() }));
        r = await whatsapp({ arquivos: s.arquivos, envios, texto: wa[0][0].texto, imagem: wa[0][1] });
        if (r.caiu) await q(`update agendador.canal_sessao set estado = 'caiu', arquivos = null, mudou_em = now() where id = 1`);
        else if (r.arquivos) await q('update agendador.canal_sessao set arquivos = $1, mudou_em = now() where id = 1', [JSON.stringify(r.arquivos)]);
      }
      for (const [i] of wa) await cierra(i, r[i.destino] === 'ok' ? null : r.caiu ? 'O WhatsApp desconectou o número' : `WhatsApp: ${r[i.destino] || r.erro || 'sem resposta'}`);
    }
  }
}
async function cerrar() {
  for (const p of await q(`select p.id, count(*) filter (where i.estado = 'pronto')::int prontos, count(*) filter (where i.estado = 'falhou')::int falhas from pedidos_robo p join pedidos_itens i on i.pedido_id = p.id
    where p.estado = 'aprovado' group by p.id having count(*) filter (where i.estado in ('espera', 'enviando')) = 0`)) {
    await q(`update pedidos_robo set estado = $2, mudou_em = now() where id = $1`, [p.id, p.prontos ? 'pronto' : 'falhou']);
    await avisarEquipe(q, { titulo: p.falhas ? 'Pedido com falha' : 'Pedido publicado', texto: [p.prontos && pl(p.prontos, 'publicação saiu', 'publicações saíram'), p.falhas && `${pl(p.falhas, 'falhou', 'falharam')}: veja no painel`].filter(Boolean).join('. '), aba: 'pedidos', grupo: 'pedidos' });
  }
}

try {
  for (;;) {
    const [p] = await q(`update pedidos_robo set estado = 'pensando', tentativas = tentativas + 1, mudou_em = now() where id = (select id from pedidos_robo where estado = 'novo' order by id limit 1) returning *`);
    if (!p) break;
    await atender(p);
  }
  await publicar();
  await cerrar();
} finally { await db.end(); }
