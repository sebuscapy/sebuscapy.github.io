// Avisos en el celular del equipo (los activa cada persona en el panel). Gratis: web push, con las claves de avisos-push.mjs.
// Si falla, el trabajo que lo llama sigue igual. El registro del GitHub es público: aquí solo se escriben cantidades.
// Uso directo: node scripts/avisa-equipe.mjs parou | pendencias conteudo.json
import { readFileSync } from 'node:fs';
import pg from 'pg';
import * as webpush from 'web-push';

const SITE = 'https://sebuscapy.github.io';
export const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Textos de la búsqueda. «pedida»: la pidió alguien en el panel; las del horario avisan solo el resultado.
export function avisoResultado({ publicadas, revisao = 0, sitios = [], erros = 0 }) {
  const por = sitios.filter((s) => s.pub).sort((a, b) => b.pub - a.pub), partes = por.slice(0, 4).map((s) => `${s.n}: ${s.pub}`);
  if (por.length > 4) partes.push(`e mais ${pl(por.length - 4, 'site', 'sites')}`);
  const linhas = [partes.join(', '), revisao ? pl(revisao, 'vaga espera a sua revisão', 'vagas esperam a sua revisão') : '', erros ? `${pl(erros, 'erro', 'erros')}: veja o informe no painel` : ''];
  return { titulo: publicadas ? pl(publicadas, 'vaga publicada', 'vagas publicadas') : 'Nenhuma vaga nova publicada', texto: linhas.filter(Boolean).join('\n') || 'Busca sem erros.', aba: 'robo', grupo: 'busca' };
}
export function avisoPendencias(c) {
  const n = (x) => Number(x) || 0;
  const l = [[n(c.empresas) + n(c.auto), 'empresa para conferir', 'empresas para conferir'], [n(c.vagas), 'vaga em revisão', 'vagas em revisão'], [n(c.denuncias), 'denúncia', 'denúncias'], [n(c.recursos), 'recurso', 'recursos'], [n(c.retiros), 'pedido de retirada', 'pedidos de retirada'], [n(c.duvidas), 'pergunta do chat', 'perguntas do chat'], [n(c.contatos), 'mensagem de contato', 'mensagens de contato']].filter(([q]) => q);
  const alertas = c.alertas || [];
  if (!c.motivo || (!l.length && !alertas.length)) return null;
  return { titulo: alertas.length ? 'Alerta do site' : pl(l.reduce((s, [q]) => s + q, 0), 'item esperando você', 'itens esperando você'), texto: [...alertas, l.map((x) => pl(...x)).join(', ')].filter(Boolean).join('\n').slice(0, 300), aba: 'inicio', grupo: 'pendencias' };
}

export async function avisarEquipe(q, a, { soTeste = false } = {}) {
  const n = { enviados: 0, falhas: 0 };
  try {
    const subs = await q(`select e.* from push_equipe e join admins a on a.user_id = e.user_id ${soTeste ? 'where e.teste_em is not null' : ''} order by e.id`);
    const [k] = subs.length ? await q('select publica, privada from agendador.push_chaves where id = 1') : [];
    if (!k) return n;
    webpush.setVapidDetails(SITE, k.publica, k.privada);
    for (const s of subs) {
      if (process.env.PUSH_SECO === 'true') { console.log(JSON.stringify(a)); n.enviados++; continue; }
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(a), { TTL: 6 * 3600, timeout: 15000, urgency: 'high' });
        await q('update push_equipe set falhas = 0, teste_em = null where id = $1', [s.id]); n.enviados++;
      } catch (e) {
        n.falhas++;
        if ([404, 410].includes(e.statusCode) || s.falhas >= 9) await q('delete from push_equipe where id = $1', [s.id]);   // desinstaló o quitó el permiso
        else await q('update push_equipe set falhas = falhas + 1, teste_em = null where id = $1', [s.id]);
        console.log(`::warning::Un aviso del equipo no salió (código ${Number(e.statusCode) || 'sin respuesta'}).`);
      }
    }
  } catch (e) { console.log(`::warning::Avisos del equipo: ${e.code || 'error'}`); }
  return n;
}

if (process.argv[1]?.endsWith('avisa-equipe.mjs')) {
  const url = process.env.SUPABASE_DB_URL || '', [que, arquivo] = process.argv.slice(2);
  const db = new pg.Client({ connectionString: url, ssl: /localhost/.test(url) ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = (s, p = []) => db.query(s, p).then((r) => r.rows);
  let a = null;
  if (que === 'pendencias') a = avisoPendencias(JSON.parse(readFileSync(arquivo, 'utf8').trim() || '{}'));
  if (que === 'parou') {   // la búsqueda se cortó sin terminar: se cierra y se avisa
    const r = await q(`update robo_execucoes set fim = now(), erros = coalesce(erros, '{}') || '{"robô: la búsqueda se cortó antes de terminar"}'::text[], andamento = coalesce(andamento, '{}') || '{"fase":"parou"}' where id = (select max(id) from robo_execucoes where modo = 'real') and fim is null returning id`);
    if (r.length) a = { titulo: 'A busca de vagas parou no meio', texto: 'Abra o painel para ver o erro e começar de novo.', aba: 'robo', grupo: 'busca' };
  }
  const r = a ? await avisarEquipe(q, a) : { enviados: 0, falhas: 0 };
  console.log(`Avisos del equipo: ${r.enviados} enviados, ${r.falhas} fallas.`);
  await db.end();
}
