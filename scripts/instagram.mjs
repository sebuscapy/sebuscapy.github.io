// Publica en Instagram un carrusel con hasta 5 vacancias nuevas, por la API oficial. El de GitHub (INSTAGRAM_TOKEN) es el primer token; el vigente queda en agendador.instagram.
// Las apps nuevas usan el login unificado: token «EA…», graph.facebook.com y el plazo elegido en el panel de Meta (aquí solo se avisa antes de que venza).
// El token antiguo «IG…» usa graph.instagram.com, dura 60 días y se renueva solo cada semana.
// El registro del GitHub es público: aquí no se escriben el token ni textos de error completos.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { elegir } from '../src/assets/js/canal-post.js';
import { textoInstagram } from '../src/assets/js/instagram-post.js';
import { avisarEquipe } from './avisa-equipe.mjs';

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
    const [rec] = await q(`select 1 from instagram_posts where erro is null and em > now() - interval '2 hours'`);
    const novas = await q(`select id, slug, title, city, modality, company_name, confidential, source, salary from public_jobs j
      where published_at between now() - interval '28 hours' and now() - interval '20 minutes' and not exists (select 1 from instagram_posts p where p.erro is null and j.id = any (p.vagas)) order by published_at desc limit 300`);
    const existe = async (u) => process.env.SEM_REDE === 'true' || !!(await fetch(u, { method: 'HEAD' }).catch(() => null))?.ok;
    const img = (v) => `${SITE}/assets/img/ig/${encodeURIComponent(v.slug)}.jpg`, vagas = [];
    for (const v of elegir(novas, 40)) { if (vagas.length >= 5) break; if (await existe(img(v))) vagas.push(v); }
    const texto = textoInstagram(vagas);
    if (rec && !ENSAIO) console.log('Instagram: ya publicó hace poco.');
    else if (vagas.length < 2) console.log('Instagram: no hay suficientes vacancias nuevas.');
    else if (ENSAIO) console.log(`--- Instagram (${vagas.length}) ---\n${texto}\n${vagas.map(img).join('\n')}`);
    else {
      let erro = null;
      try {
        const eu = unificado()
          ? (await ig('me/assigned_instagram_accounts', { metodo: 'GET', campos: 'id,username' })).data?.find((c) => c.username === CONTA)?.id
          : (await ig('me', { metodo: 'GET', campos: 'user_id,username' })).user_id, filhos = [];
        if (!eu) throw new Error(`o token não dá acesso à conta ${CONTA}`);
        for (const u of [`${SITE}/assets/img/ig/portada.jpg`, ...vagas.map(img)]) filhos.push((await ig(`${eu}/media`, { image_url: u, is_carousel_item: 'true' })).id);
        const pai = (await ig(`${eu}/media`, { media_type: 'CAROUSEL', children: filhos.join(','), caption: texto })).id;
        for (let i = 0; i < 12; i++) { const c = (await ig(pai, { metodo: 'GET', campos: 'status_code' })).status_code; if (c === 'FINISHED') break; if (c === 'ERROR' || i === 11) throw new Error('as imagens não foram aceitas'); await espera(10000); }
        await ig(`${eu}/media_publish`, { creation_id: pai });
      } catch (e) { erro = `Instagram: ${e.code === 190 ? 'a autorização venceu, é preciso gerar outro token' : e.message}`; }
      await q('insert into instagram_posts (vagas, erro) values ($1, $2)', [vagas.map((v) => v.id), erro]);
      if (erro) await avisarEquipe(q, { titulo: 'O Instagram não publicou', texto: erro, aba: 'canal', grupo: 'instagram' });
      console.log(erro ? 'Instagram: falló.' : `Instagram: publicado con ${vagas.length} vacancias.`);
    }
  }
} finally { await db.end(); }
