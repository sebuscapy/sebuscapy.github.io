// Publica en Instagram, por la API oficial: cada día 8 vacancias sueltas, 3 generales (carrusel con hasta 5) y 6 historias. El de GitHub (INSTAGRAM_TOKEN) es el primer token; el vigente queda en agendador.instagram.
// Las apps nuevas usan el login unificado: token «EA…», graph.facebook.com y el plazo elegido en el panel de Meta (aquí solo se avisa antes de que venza).
// El token antiguo «IG…» usa graph.instagram.com, dura 60 días y se renueva solo cada semana.
// El registro del GitHub es público: aquí no se escriben el token ni textos de error completos.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { elegir, sortear } from '../src/assets/js/canal-post.js';
import { textoInstagram, textoInstagramSuelta } from '../src/assets/js/instagram-post.js';
import { resumenDeTurno, tonoDe } from './arte.mjs';
import { diaPY, rutaFrase } from './frases.mjs';
import { avisarEquipe } from './avisa-equipe.mjs';

// Horas de Paraguay de los generales y las historias; lo que falla sale en la vuelta siguiente.
const GENERALES = [10, 15, 18], HISTORIAS = [7, 9, 11, 13, 17, 20], SUELTAS = 8;

const cfg = await readFile(new URL('../src/assets/js/config.js', import.meta.url), 'utf8');
const SITE = cfg.match(/SITE_URL:\s*'([^']*)'/)[1].replace(/\/$/, '');
const CONTA = 'sebuscapy', ENSAIO = process.env.INSTAGRAM_ENSAIO === 'true', SEMENTE = (process.env.INSTAGRAM_TOKEN || '').trim();
const url = process.env.SUPABASE_DB_URL || '';
const db = new pg.Client({ connectionString: url, ssl: /localhost/.test(url) ? false : { rejectUnauthorized: false } });
await db.connect();
const q = (s, a = []) => db.query(s, a).then((r) => r.rows);
const espera = (ms) => new Promise((r) => setTimeout(r, Number(process.env.ESPERA_MS ?? ms)));
let token = '';
const unificado = () => token.startsWith('EA');
const api = () => process.env.INSTAGRAM_API || (unificado() ? 'https://graph.facebook.com/v27.0' : 'https://graph.instagram.com');
async function ig(caminho, corpo) {
  const p = new URLSearchParams({ ...corpo, access_token: token });
  const r = await fetch(`${api()}/${caminho}${corpo?.metodo === 'GET' || !corpo ? `?${new URLSearchParams({ ...(corpo?.campos ? { fields: corpo.campos } : {}), ...corpo?.extra, access_token: token })}` : ''}`, corpo && corpo.metodo !== 'GET' ? { method: 'POST', body: p, signal: AbortSignal.timeout(60000) } : { signal: AbortSignal.timeout(30000) }).then((x) => x.json()).catch(() => ({ error: { message: 'sem resposta' } }));
  if (r.error) { const e = new Error(String(r.error.message || 'erro').slice(0, 140)); e.code = r.error.code; throw e; }
  return r;
}
try {
  const [s] = await q('select * from agendador.instagram where id = 1');
  const huella = SEMENTE && createHash('sha256').update(SEMENTE).digest('hex');
  token = SEMENTE && huella !== s.semente ? SEMENTE : s.token || '';
  if (!token && !ENSAIO) { console.log('Instagram: sin configurar.'); process.exitCode = 0; }
  else {
    if (!ENSAIO && token === SEMENTE && huella !== s.semente) await q('update agendador.instagram set token = $1, semente = $2, renovado_em = now() where id = 1', [token, huella]);
    else if (!ENSAIO && unificado()) {
      const vence = (await ig('debug_token', { metodo: 'GET', extra: { input_token: token } }).catch(() => null))?.data?.expires_at;
      if (vence && vence * 1000 - Date.now() < 10 * 86400e3) await avisarEquipe(q, { titulo: 'O Instagram vai desconectar', texto: 'A autorização vence em poucos dias. Gere outro token.', aba: 'canal', grupo: 'instagram' });
    }
    else if (!ENSAIO && Date.now() - new Date(s.renovado_em) > 7 * 86400e3) {
      const r = await fetch(`${api()}/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token })}`).then((x) => x.json()).catch(() => ({}));
      if (r.access_token) { token = r.access_token; await q('update agendador.instagram set token = $1, renovado_em = now() where id = 1', [token]); console.log('Instagram: permiso renovado.'); }
      else if (Date.now() - new Date(s.renovado_em) > 40 * 86400e3) await avisarEquipe(q, { titulo: 'O Instagram vai desconectar', texto: 'O robô não conseguiu renovar a autorização. Gere outro token.', aba: 'canal', grupo: 'instagram' });
    }
    const [rec] = await q(`select 1 from instagram_posts where erro is null and not extra and em > now() - interval '40 minutes'`);
    const [hoy] = await q(`select extract(hour from l)::int hora, (select count(*) from instagram_posts where erro is null and not extra and tipo = 'general' and em >= d)::int generales,
      (select count(*) from instagram_posts where erro is null and not extra and tipo = 'suelta' and em >= d)::int sueltas, (select count(*) from instagram_posts where erro is null and not extra and tipo = 'historia' and em >= d)::int historias, (select count(*) from instagram_posts where erro is null and tipo = 'frase' and em >= d)::int frases
      from (select l, (date_trunc('day', l) + interval '3 hours') at time zone 'UTC' d from (select (now() at time zone 'UTC') - interval '3 hours' l) a) b`);
    const faltan = (horas, hechas) => hechas < horas.filter((h) => h <= hoy.hora).length;
    const existe = async (u) => process.env.SEM_REDE === 'true' || !!(await fetch(u, { method: 'HEAD' }).catch(() => null))?.ok;
    const img = (v) => `${SITE}/assets/img/ig/${encodeURIComponent(v.slug)}.jpg`, vertical = (v) => img(v).replace(/\.jpg$/, '-historia.jpg');
    // Vacancias con imagen en el sitio que todavía no salieron como historia o como publicación
    const nuevas = (historia) => q(`select id, slug, title, city, modality, company_name, confidential, source, salary, wants_portuguese from public_jobs j
      where published_at between now() - interval '72 hours' and now() - interval '20 minutes' and not exists (select 1 from instagram_posts p where p.erro is null and (p.tipo = 'historia') = $1 and j.id = any (p.vagas)) order by published_at desc limit 300`, [historia]);
    const una = async (tipo, menos) => {
      const ultimas = await q(`select j.slug, j.company_name, j.confidential, j.city, j.modality from public_jobs j join (select vagas[1] v, em from instagram_posts where erro is null and tipo = $1 order by em desc limit 4) u on u.v = j.id`, [tipo]);
      let lista = elegir((await nuevas(tipo === 'historia')).filter((v) => !menos.includes(v.id)), 300);
      const tonos = new Set(ultimas.map((v) => tonoDe(v.slug)));   // que no salgan seguidas del mismo color
      if (lista.some((v) => !tonos.has(tonoDe(v.slug)))) lista = lista.filter((v) => !tonos.has(tonoDe(v.slug)));
      for (let i = 0; i < 40 && lista.length; i++) { const v = sortear(lista, ultimas); if (await existe(img(v))) return [v]; lista = lista.filter((x) => x !== v); }
      return [];
    };
    const cuenta = async () => {
      const eu = unificado()
        ? (await ig('me/assigned_instagram_accounts', { metodo: 'GET', campos: 'id,username' })).data?.find((c) => c.username === CONTA)?.id
        : (await ig('me', { metodo: 'GET', campos: 'user_id,username' })).user_id;
      if (!eu) throw new Error(`o token não dá acesso à conta ${CONTA}`);
      return eu;
    };
    const frase = `${SITE}/${rutaFrase(diaPY(), 'historia')}`;   // el mensaje positivo del día sale como historia: la API no publica notas
    async function publicar(tipo, vagas) {
      const texto = tipo === 'general' ? textoInstagram(vagas) : tipo === 'suelta' ? textoInstagramSuelta(vagas[0]) : '';
      if (ENSAIO) return console.log(`--- Instagram: ${tipo} (${vagas.length}) ---\n${texto}\n${tipo === 'frase' ? frase : vagas.map(tipo === 'historia' ? vertical : img).join('\n')}`);
      let erro = null;
      try {
        const eu = await cuenta(), filhos = [];
        const girada = `${SITE}/assets/img/ig/portada-${resumenDeTurno(6)}.jpg`, capa = tipo === 'general' && (await existe(girada)) ? girada : `${SITE}/assets/img/ig/portada.jpg`;   // cada general con otra portada
        if (tipo === 'general') for (const u of [capa, ...vagas.map(img)]) filhos.push((await ig(`${eu}/media`, { image_url: u, is_carousel_item: 'true' })).id);
        const pai = (await ig(`${eu}/media`, tipo === 'general' ? { media_type: 'CAROUSEL', children: filhos.join(','), caption: texto }
          : tipo === 'suelta' ? { image_url: img(vagas[0]), caption: texto }
            : { media_type: 'STORIES', image_url: tipo === 'frase' ? frase : (await existe(vertical(vagas[0]))) ? vertical(vagas[0]) : img(vagas[0]) })).id;
        for (let i = 0; i < 12; i++) { const c = (await ig(pai, { metodo: 'GET', campos: 'status_code' })).status_code; if (c === 'FINISHED') break; if (c === 'ERROR' || i === 11) throw new Error('as imagens não foram aceitas'); await espera(10000); }
        await ig(`${eu}/media_publish`, { creation_id: pai });
      } catch (e) { erro = `Instagram: ${e.code === 190 ? 'a autorização venceu, é preciso gerar outro token' : e.message}`; }
      await q('insert into instagram_posts (vagas, erro, tipo) values ($1, $2, $3)', [vagas.map((v) => v.id), erro, tipo]);
      if (erro) await avisarEquipe(q, { titulo: 'O Instagram não publicou', texto: erro, aba: 'canal', grupo: 'instagram' });
      console.log(erro ? `Instagram: falló (${tipo}).` : `Instagram: publicado, ${tipo}, ${vagas.length} vacancias.`);
    }
    if (rec && !ENSAIO) console.log('Instagram: ya publicó hace poco.');
    else {
      const tipo = faltan(GENERALES, hoy.generales) ? 'general' : 'suelta', vagas = [];
      if (tipo === 'general') for (const v of elegir(await nuevas(false), 100)) { if (vagas.length >= 5) break; if (await existe(img(v))) vagas.push(v); }
      else if (hoy.sueltas < SUELTAS) vagas.push(...await una(tipo, []));
      if (vagas.length >= (tipo === 'general' ? 2 : 1)) await publicar(tipo, vagas); else console.log(`Instagram: nada para publicar (${tipo}).`);
      const toca = faltan(HISTORIAS, hoy.historias);
      if (toca) { const h = await una('historia', vagas.map((v) => v.id)); if (h.length) await publicar('historia', h); }
      // El mensaje del día, en una vuelta sin historia de vacancia; desde el mediodía, aunque coincidan.
      if (hoy.hora >= (toca ? 12 : 8) && !hoy.frases && (await existe(frase))) await publicar('frase', []);
    }
  }
} finally { await db.end(); }
