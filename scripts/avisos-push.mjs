// Avisos de vacancias nuevas en el celular (avisos-push.yml). Lo llama la base tres veces por día si hay a quién avisar.
// La primera vez crea las claves con que el sitio firma los avisos; quedan en la base (agendador.push_chaves).
// El registro del GitHub es público: aquí solo se escriben cantidades.
import pg from 'pg';
import * as webpush from 'web-push';
import { avisarEquipe } from './avisa-equipe.mjs';
import { soloRemota } from '../src/assets/js/job-view.js';
import { conPalabra } from '../src/assets/js/busca.js';
import PT from '../src/assets/js/pt.js';

const SITE = 'https://sebuscapy.github.io';
const url = process.env.SUPABASE_DB_URL || '';
// Apple exige que el tema sea base64url válido: el largo no puede dejar resto 1 al dividir por 4 («vacancias», con 9 letras, daba error 400).
const TEMA = 'vacantes';
const SECO = process.env.PUSH_SECO === 'true';   // pruebas: arma los avisos y no los manda

export function filtrar(vagas, s) {
  return conPalabra(vagas.filter((j) => j.published_at > s.visto_ate
    && (!s.cidades.length || (s.cidades.includes(j.city) && !soloRemota(j)) || (s.cidades.includes('Remoto') && j.modality === 'remoto'))
    && (!s.areas.length || s.areas.includes(j.area))), s.palavra);
}
export function aviso(vagas, s) {
  const pt = s.lang === 'pt', n = vagas.length, uno = vagas[0];
  const titulo = n === 1 ? (pt ? '1 vaga nova para você' : '1 vacancia nueva para vos') : pt ? `${n} vagas novas para você` : `${n} vacancias nuevas para vos`;
  const lugar = (j) => (soloRemota(j) ? (pt ? PT.Remoto || 'Remoto' : 'Remoto') : j.city);
  const texto = [...vagas.slice(0, 3).map((j) => `${j.title} (${lugar(j)})`), ...(n > 3 ? [pt ? `e mais ${n - 3}` : `y ${n - 3} más`] : [])].join('\n').slice(0, 300);
  const p = new URLSearchParams();
  if (s.palavra) p.set('q', s.palavra);
  s.cidades.forEach((c) => p.append('c', c)); s.areas.forEach((a) => p.append('area', a));
  return { titulo, texto, lang: s.lang, url: n === 1 ? `vacancia/${encodeURIComponent(uno.slug)}/` : `vacancias.html${p.size ? `?${p}` : ''}` };
}

// Solo el motivo corto que da el servicio («BadWebPushTopic»): nunca la dirección del aparato.
const motivo = (e) => { const m = String(e.body || '').match(/"reason"\s*:\s*"(\w{1,40})"/); return m ? `, ${m[1]}` : ''; };

async function main() {
  if (!url) { console.log('::warning::Avisos parados: falta SUPABASE_DB_URL.'); return; }
  const db = new pg.Client({ connectionString: url, ssl: /localhost|\/tmp/.test(url) ? false : { rejectUnauthorized: false } });
  await db.connect();
  try {
    let { rows: [k] } = await db.query('select publica, privada from agendador.push_chaves where id = 1');
    if (!k) {
      const n = webpush.generateVAPIDKeys();
      await db.query('insert into agendador.push_chaves (publica, privada) values ($1, $2) on conflict do nothing', [n.publicKey, n.privateKey]);
      ({ rows: [k] } = await db.query('select publica, privada from agendador.push_chaves where id = 1'));
      console.log('Claves de los avisos creadas.');
    }
    webpush.setVapidDetails(SITE, k.publica, k.privada);
    const eq = await avisarEquipe((t, p) => db.query(t, p).then((r) => r.rows), { titulo: 'Avisos do painel ativados', texto: 'Este é um teste. Aqui chegam o resultado das buscas e os erros.', aba: 'inicio', grupo: 'teste' }, { soTeste: true });
    if (eq.enviados || eq.falhas) console.log(`Pruebas del equipo: ${eq.enviados} enviadas, ${eq.falhas} fallas.`);
    const ahora = (await db.query('select now() t')).rows[0].t;
    const { rows: subs } = await db.query('select * from push_inscritos order by id');
    if (!subs.length) { console.log('Nadie con avisos activados.'); return; }
    // Como mucho las últimas 24 horas: después de una parada no se manda una lista vieja.
    const { rows: vagas } = await db.query(`select slug, title, area, city, modality, source, description, company_name, published_at from public_jobs where published_at > now() - interval '24 hours' order by published_at desc`);
    let enviados = 0, sin = 0, bajas = 0, fallas = 0;
    for (const s of subs) {
      const mias = filtrar(vagas, s);
      if (!mias.length) { sin++; continue; }
      const a = aviso(mias, s);
      if (SECO) { console.log(JSON.stringify(a)); enviados++; continue; }
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(a), { TTL: 12 * 3600, timeout: 15000, topic: TEMA });
        await db.query('update push_inscritos set visto_ate = $2, falhas = 0 where id = $1', [s.id, ahora]);
        enviados++;
      } catch (e) {
        // 404 y 410: la persona quitó el permiso o desinstaló; se borra. Con 10 fallas seguidas, también.
        if ([404, 410].includes(e.statusCode) || s.falhas >= 9) { await db.query('delete from push_inscritos where id = $1', [s.id]); bajas++; }
        else { await db.query('update push_inscritos set falhas = falhas + 1 where id = $1', [s.id]); fallas++; console.log(`::warning::Un aviso no salió (código ${Number(e.statusCode) || 'sin respuesta'}${motivo(e)}).`); }
      }
    }
    console.log(`Avisos: ${enviados} enviados, ${sin} sin vacancias para sus filtros, ${bajas} dados de baja, ${fallas} fallas.`);
  } finally { await db.end(); }
}
if (process.argv[1]?.endsWith('avisos-push.mjs')) await main();
