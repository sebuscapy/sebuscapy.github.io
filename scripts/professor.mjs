// El profesor del robô: después de cada búsqueda, Gemini (gratis) revisa lo que el robô cargó, los textos y el chat.
// Lo que corrige se vuelve regla en robo_regras (origen «gemini»), y el robô la usa desde la próxima corrida. Nunca pisa una regla
// del equipo ni de Claude, no borra nada y, ante una sospecha, retiene la vacancia para que la mire el equipo.
// Privacidad: las preguntas del chat solo van a Gemini si el visitante lo aceptó (las que están en chat_ia_respostas).
//
// Uso: SUPABASE_DB_URL=... node scripts/professor.mjs     (ROBO_ENSAIO=true: muestra lo que haría, sin cambiar nada)
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { entender, palavras } from '../src/assets/js/chat-entender.js';
import { profesor } from './professor-pedir.mjs';

const ENSAIO = process.env.ROBO_ENSAIO === 'true';
const AREAS = ['Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila', 'Salud', 'Educación', 'Construcción', 'Gastronomía y turismo', 'Otros'];
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: /localhost|^$/.test(process.env.SUPABASE_DB_URL || '') ? false : { rejectUnauthorized: false } });
await db.connect();
const q = (s, p = []) => db.query(s, p).then((r) => r.rows);
const ia = profesor(q, { max: Number(process.env.PROFESSOR_MAX || 45) });
const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const n = { vagas_revisadas: 0, corrigidas: 0, retidas: 0, textos_lidos: 0, textos_corrigidos: 0, textos_em_duvida: 0, chat_revisado: 0, respostas_novas: 0, perguntas_para_equipe: 0 };
const cambios = [], erros = [];
const lotes = (l, k) => Array.from({ length: Math.ceil(l.length / k) }, (_, i) => l.slice(i * k, i * k + k));
const paso = async (nome, f) => { try { await f(); } catch (e) { await q('rollback').catch(() => {}); erros.push(`${nome}: ${e.message}`); } };

// ---------------------------------------------------------------- 1. vacancias que cargó el robô
await paso('vacancias', async () => {
  const cidades = new Map((await q('select name from cities')).map((c) => [norm(c.name), c.name]));
  const firmes = new Set((await q(`select tipo || '|' || padrao k from robo_regras where ativo and origem in ('equipe', 'claude') and tipo in ('area_titulo', 'titulo', 'cidade')`)).map((r) => r.k));
  const filas = await q(`select id, title, source_company, city, modality, area, left(concat_ws(E'\\n', description, requirements), 900) texto, coalesce(ingest_meta->>'titulo', title) bruto, coalesce(ingest_meta->>'cidade', '') ciudad_bruta
    from jobs where ingest = 'robo' and status = 'published' and not (coalesce(ingest_meta, '{}') ? 'professor') and created_at > now() - interval '3 days' order by created_at desc limit 120`);
  for (const lote of lotes(filas, 20)) {
    const r = await ia.preguntar('revisar', { areas: AREAS, vacancias: lote.map((v) => ({ id: v.id, bruto: v.bruto, cargo: v.title, empresa: v.source_company, ciudad: v.city, modalidad: v.modality, area: v.area, texto: v.texto })) });
    if (!r) break;
    n.vagas_revisadas += lote.length;
    for (const c of r.cambios) {
      const v = lote.find((x) => x.id === c.id);
      const ciudad = c.campo === 'ciudad' && cidades.get(norm(c.valor));
      if (c.campo === 'ciudad' && !ciudad) continue;
      if ((c.campo === 'area' && firmes.has(`area_titulo|${norm(v.bruto)}`)) || (c.campo === 'cargo' && firmes.has(`titulo|${v.bruto}`)) || (c.campo === 'ciudad' && firmes.has(`cidade|${norm(v.ciudad_bruta)}`))) continue;   // eso ya lo decidió una persona o Claude
      cambios.push({ cargo: v.title, empresa: v.source_company, campo: c.campo, antes: { area: v.area, ciudad: v.city, cargo: v.title }[c.campo], despues: ciudad || c.valor, motivo: c.motivo });
      if (c.campo === 'retener') n.retidas++; else n.corrigidas++;
      if (ENSAIO) continue;
      await q('begin');
      await q(`select set_config('robo.professor', 'gemini', true)`);
      if (c.campo === 'retener') await q(`update jobs set status = 'review', admin_note = $2 where id = $1 and status = 'published'`, [v.id, `robô: o Gemini reteve, ${c.motivo}`]);
      else await q(`update jobs set ${{ area: 'area', ciudad: 'city', cargo: 'title' }[c.campo]} = $2 where id = $1`, [v.id, ciudad || c.valor]);
      await q('commit');
    }
    if (!ENSAIO) await q(`update jobs set ingest_meta = coalesce(ingest_meta, '{}') || jsonb_build_object('professor', now()) where id = any($1)`, [lote.map((v) => v.id)]);
  }
});

// ---------------------------------------------------------------- 2. textos escritos por la otra IA
await paso('textos', async () => {
  const filas = await q(`select id, title cargo, source_company empresa, city ciudad, description descripcion, coalesce(requirements, '') requisitos from jobs
    where status = 'published' and ingest_meta->'texto'->>'estado' = 'listo' and ingest_meta->'texto'->>'revisado' is null order by created_at desc limit 96`);
  for (const lote of lotes(filas, 12)) {
    const r = await ia.preguntar('textos', { fichas: lote });
    if (!r) break;
    n.textos_lidos += lote.length; n.textos_corrigidos += r.corregidas.length; n.textos_em_duvida += r.dudosas.length;
    for (const f of r.corregidas) cambios.push({ cargo: lote.find((x) => x.id === f.id).cargo, campo: 'texto', antes: lote.find((x) => x.id === f.id).descripcion, despues: f.descripcion });
    for (const f of r.dudosas) cambios.push({ cargo: lote.find((x) => x.id === f.id).cargo, campo: 'texto em dúvida', motivo: f.problema });
    if (ENSAIO) continue;
    for (const f of r.corregidas) await q(`update jobs set description = $2, requirements = $3 where id = $1`, [f.id, f.descripcion, f.requisitos]);
    for (const v of lote) {
      const d = r.dudosas.find((x) => x.id === v.id);
      await q(`update jobs set ingest_meta = jsonb_set(ingest_meta, '{texto}', ingest_meta->'texto' || $2::jsonb) where id = $1`, [v.id, JSON.stringify(d ? { revisado: 'duda', problema: d.problema } : { revisado: 'gemini' })]);
    }
  }
});

// ---------------------------------------------------------------- 3. respuestas que dio la IA del chat
await paso('chat', async () => {
  const filas = await q(`select id, pergunta, lang, resposta, estado, util from chat_ia_respostas r where revisao = 'pendente' and estado in ('mostrada', 'reprovada')
    and not exists (select 1 from chat_duvidas d where not d.resolvida and d.consulta is not null and lower(d.pergunta) = lower(r.pergunta)) order by (util is false) desc, criado_em limit 12`);
  if (!filas.length) return;
  const fuentes = await q(`select 'faq:' || chave chave, pergunta_es || ' / ' || pergunta_pt titulo, resposta_es texto, palavras, link from chat_faq where ativo and chave <> 'contato'
    union all select 'sitio:' || chave, titulo, texto, '{}', link from chat_ia_fontes where ativo`);
  for (const x of filas) {
    const r = await ia.preguntar('chat', { respuesta: { id: x.id, pregunta: x.pergunta, lang: x.lang, respuesta: x.resposta || '', estado: x.estado, util: x.util }, fuentes });
    if (!r) break;
    n.chat_revisado++; cambios.push({ campo: 'chat', cargo: x.pergunta, antes: x.resposta, despues: r.correccion || r.juicio, motivo: r.consulta });
    if (r.juicio === 'duda') n.perguntas_para_equipe++;
    if (ENSAIO) continue;
    if (r.juicio === 'duda') {
      const ya = await q(`update chat_duvidas set consulta = $2 where id = (select id from chat_duvidas where not resolvida and lower(pergunta) = lower($1) order by id limit 1) returning id`, [x.pergunta, r.consulta]);
      if (!ya.length) await q(`insert into chat_duvidas (pergunta, lang, consulta) values ($1, $2, $3)`, [x.pergunta, x.lang, r.consulta]);
    } else await q(`update chat_ia_respostas set revisao = $2, correcao = $3, revisado_por = 'gemini' where id = $1 and revisao = 'pendente'`, [x.id, r.juicio, r.correccion || null]);
  }
});

// ---------------------------------------------------------------- 4. preguntas sin respuesta
await paso('preguntas', async () => {
  const filas = await q(`select d.id, d.pergunta, d.lang, d.consulta, d.orientacao, r.revisao, r.id is not null aceptada from chat_duvidas d
    left join lateral (select id, revisao from chat_ia_respostas r where lower(r.pergunta) = lower(d.pergunta) order by criado_em desc limit 1) r on true where not d.resolvida order by d.criado_em limit 40`);
  if (!filas.length) return;
  const faq = await q('select * from chat_faq where ativo'), PY = JSON.parse(await readFile(new URL('../src/data/distritos.json', import.meta.url), 'utf8'));
  const cidades = { CAPITAL: 'Asunción (Distrito Capital)', ALL: Object.keys(PY).flatMap((d) => PY[d].map((name) => ({ name, dept: d }))) };
  for (const d of filas) {
    const resolver = () => (ENSAIO ? null : q('update chat_duvidas set resolvida = true where id = $1', [d.id]));
    if (d.orientacao) {   // el equipo contestó: se vuelve respuesta lista
      const r = await ia.preguntar('faq', { pregunta: d.aceptada ? d.pergunta : '', consulta: d.aceptada ? d.consulta || '' : '', orientacion: d.orientacao });
      if (!r) break;
      cambios.push({ campo: 'resposta nova', cargo: d.pergunta, despues: r.respuesta_pt, motivo: r.error });
      if (ENSAIO) continue;
      if (!r.error) {
        await q(`insert into chat_faq (chave, palavras, pergunta_es, pergunta_pt, resposta_es, resposta_pt, origem) values ($1, $2, $3, $4, $5, $6, 'gemini') on conflict (chave) do nothing`,
          [`equipe-${d.id}`, [...new Set([...palavras(d.pergunta), ...r.palabras])].slice(0, 20), r.pregunta_es, r.pregunta_pt, r.respuesta_es, r.respuesta_pt]);
        n.respostas_novas++; await resolver();
      } else await q(`update chat_duvidas set consulta = left($2, 500), orientacao = null where id = $1`, [d.id, `Não consegui montar a resposta com o que você escreveu. Pode escrever de novo, como quer que o visitante leia? Você tinha escrito: «${d.orientacao}»`]);
      continue;
    }
    if (d.consulta) continue;   // espera al equipo
    let e = {}; try { e = entender(d.pergunta, faq, cidades); } catch { /* se trata como pregunta */ }
    if (['correta', 'corrigida', 'descartada'].includes(d.revisao) || e.busca || e.faq) { await resolver(); continue; }   // ya tiene respuesta, o buscaba vacancias
    n.perguntas_para_equipe++;
    if (!ENSAIO) await q(`update chat_duvidas set consulta = 'O site não tem resposta pronta para esta pergunta. O que devemos responder? Se não for sobre vagas nem sobre o site, toque em Ignorar.' where id = $1`, [d.id]);
  }
});

const resumo = { ...n, ...(ia.uso.fallas ? { sem_resposta_da_ia: ia.uso.fallas } : {}) };
if (ia.uso.seguidas) erros.push(`professor: a IA parou de responder (${ia.uso.ultima}); o que faltou fica para a próxima corrida`);
await q(`update robo_execucoes set resumo = resumo || $1::jsonb, erros = erros || $2::text[], andamento = andamento || jsonb_build_object('fase', 'pronta', 'em', now()) where id = (select max(id) from robo_execucoes)`, [JSON.stringify({ professor: resumo, ...(ENSAIO ? { professor_ensaio: cambios } : {}) }), erros]);
await q(`delete from robo_textos where criado_em < now() - interval '1 hour'`);
console.log(JSON.stringify({ modo: ENSAIO ? 'ensayo' : 'real', ...resumo, ia: ia.uso, cambios: cambios.filter((c) => !/chat|resposta/.test(c.campo)), erros }, null, 2));
await db.end();
