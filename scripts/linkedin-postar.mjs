// Publica en la página de LinkedIn, una por vez, las vacancias nuevas (de empresas y de la búsqueda diaria), 1 hora después de salir en el sitio.
// Este script decide QUÉ y CUÁNDO publicar; el Make (plan gratis) publica en la página de LinkedIn.
//
// Segurança:
//  - Lê só a vista pública `public_jobs` (clave publicable, sin secretos).
//  - O endereço do webhook do Make vem de um segredo do GitHub (MAKE_WEBHOOK_URL). Nunca vai no código.
//  - Sem esse segredo, roda em "ensaio": mostra o que postaria e não envia nada.
//  - LINKEDIN_PAUSA=true (variável do repositório) pausa tudo.
//
// Modos (LINKEDIN_MODO):
//  - individual (padrão): 1 vaga por execução, no máximo 8 por dia.
//  - resumo-manha (16h30): um post com até 10 vagas que entraram hoje entre 0h e 13h e ainda não saíram.
//  - resumo-noite (10h): um post com até 10 vagas que entraram ontem entre 13h e 23h59 e ainda não saíram.
//  - lote: o próximo post ainda não publicado de data/linkedin-lote.json (5 vagas escolhidas a dedo + 1 imagem).
//    Um post por execução. As vagas reservadas para um lote não ganham post individual.
//  Horários no fuso do Paraguai (igual ao de Brasília). Vaga que entra num resumo não ganha post individual.
//  Depois de LINKEDIN_ATE (AAAA-MM-DD) não publica mais nada.
//
// Uso:  node scripts/linkedin-postar.mjs            (ensaio ou envio, conforme haja token)
//       VACANCIAS_JSON=ruta.json node scripts/linkedin-postar.mjs   (teste com datos locales)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { canPost, linkedinPost, FRASE, RETIRO_VARIAS } from '../src/assets/js/linkedin-post.js';
import { resumenDeTurno, tonoDe } from './arte.mjs';
import { titleWithPlace, soloRemota, placeName } from '../src/assets/js/job-view.js';

// config.js é para o navegador (usa `location`), então aqui só se leem os valores públicos do texto.
const cfgTxt = await readFile(new URL('../src/assets/js/config.js', import.meta.url), 'utf8');
const pick = (k) => (cfgTxt.match(new RegExp(`${k}:\\s*'([^']*)'`)) || [])[1] || '';
const CONFIG = { SUPABASE_URL: pick('SUPABASE_URL'), SUPABASE_ANON_KEY: pick('SUPABASE_ANON_KEY'), SITE_URL: process.env.SITE_URL || pick('SITE_URL') };

const ESTADO = process.env.ESTADO_JSON || 'data/linkedin-publicadas.json';
const ESPERA_MIN = Number(process.env.LINKEDIN_ESPERA_MIN ?? 60);      // 1 hora después de publicada
const JANELA_H = Number(process.env.LINKEDIN_JANELA_H ?? 48);          // não posta vagas mais antigas que isso
const MAX_EXECUCAO = Number(process.env.LINKEDIN_MAX_EXECUCAO ?? 1);   // posts por execução
const MAX_DIA = Number(process.env.LINKEDIN_MAX_DIA ?? 8);              // posts individuais por dia
const MAX_RESUMO = Number(process.env.LINKEDIN_MAX_RESUMO ?? 10);      // vagas por post de resumo
const MODO = process.env.LINKEDIN_MODO || 'individual';
const ATE = process.env.LINKEDIN_ATE || '';
const WEBHOOK = process.env.MAKE_WEBHOOK_URL || '';
// Segunda trava: com o segredo MAKE_CHAVE no GitHub, cada envio leva a chave e o Make recusa pedidos sem ela
// (webhook com «API Key authentication», cabeçalho x-make-apikey). Sem o segredo, o envio segue como antes.
const CHAVE = process.env.MAKE_CHAVE || '';
const ENSAIO = !WEBHOOK || process.env.LINKEDIN_ENSAIO === 'true';

if (process.env.LINKEDIN_PAUSA === 'true') { console.log('Pausado (LINKEDIN_PAUSA=true). Nada a fazer.'); process.exit(0); }
if (!['individual', 'resumo-manha', 'resumo-noite', 'resumo-agora', 'lote'].includes(MODO)) { console.error(`Modo desconhecido: ${MODO}`); process.exit(1); }

// Data e hora no Paraguai, como texto 'AAAA-MM-DDTHH:MM' (dá para comparar como texto).
const PY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const local = (d) => { const p = Object.fromEntries(PY.formatToParts(new Date(d)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
const HOJE = local(Date.now()).slice(0, 10);
const ONTEM = local(Date.now() - 86400e3).slice(0, 10);
if (ATE && HOJE > ATE) { console.log(`Período encerrado em ${ATE}. Nada a fazer.`); process.exit(0); }

async function vagas() {
  if (process.env.VACANCIAS_JSON) return JSON.parse(await readFile(process.env.VACANCIAS_JSON, 'utf8'));
  const url = `${CONFIG.SUPABASE_URL}/rest/v1/public_jobs?select=*&order=published_at.desc&limit=300`;
  const r = await fetch(url, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}` } });
  if (!r.ok) throw new Error(`No se pudo leer public_jobs: ${r.status}`);
  return r.json();
}

async function lerEstado() {
  try { return JSON.parse(await readFile(ESTADO, 'utf8')); } catch { return { publicadas: {} }; }
}
async function gravarEstado(e) {
  await mkdir(dirname(ESTADO), { recursive: true });
  await writeFile(ESTADO, JSON.stringify(e, null, 2) + '\n');
}

async function postar(j, texto, imagem) {
  const base = CONFIG.SITE_URL.replace(/\/$/, '');
  const link = j.link || `${base}/vacancia/${encodeURIComponent(j.slug)}/?utm_source=linkedin`;
  // Todo post leva imagem: a mesma imagem de compartilhamento (1200x630) que o site gera para a vaga.
  const image = imagem || `${base}/assets/img/og/${encodeURIComponent(j.slug)}.png`;
  const img = await fetch(image, { method: 'HEAD' }).catch(() => null);
  if (!img?.ok) { const e = new Error(`imagem ainda não está no site (${image})`); e.semImagem = true; throw e; }
  const r = await fetch(WEBHOOK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(CHAVE ? { 'x-make-apikey': CHAVE } : {}) },
    body: JSON.stringify({ id: j.id, slug: j.slug, title: j.title, city: j.city, link, image, text: texto }),
  });
  if (!r.ok) {
    const e = new Error(`Make respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`); e.status = r.status; throw e;
  }
  return 'make-' + new Date().toISOString();
}

const agora = Date.now();
const estado = await lerEstado();
estado.publicadas ||= {};
estado.resumos ||= {};
// Lo que salió por un pedido del panel (scripts/pedidos.mjs) tiene su propio registro y no se repite.
const PEDIDAS = (await readFile('data/linkedin-pedidos.json', 'utf8').then(JSON.parse).catch(() => ({}))).publicadas || {};
const base = CONFIG.SITE_URL.replace(/\/$/, '');
const LOTE = await readFile(process.env.LOTE_JSON || 'data/linkedin-lote.json', 'utf8').then(JSON.parse).catch(() => ({ posts: [] }));
const lotePendente = (LOTE.posts || []).filter((p) => !estado.resumos[p.chave]);
const reservadas = new Set(lotePendente.flatMap((p) => p.vagas));
const noAr = await vagas();
const todas = noAr.map((j) => ({ ...j, status: 'published' }))   // public_jobs só mostra vagas publicadas e não vencidas
  .filter((j) => canPost(j) && !estado.publicadas[j.id] && !PEDIDAS[j.id] && !reservadas.has(j.id) && j.published_at)
  .sort((a, b) => new Date(a.published_at) - new Date(b.published_at));

if (MODO === 'individual') await individual(); else if (MODO === 'lote') await lote(); else if (MODO === 'resumo-agora') await resumoAgora(); else await resumo();

async function lote() {
  const p = lotePendente[0];
  // Todo post lleva el aviso de retiro, también los lotes escritos antes de existir el aviso.
  // (Salvo los posts que no son de vacancias, como el aviso del boletín: «aviso_retiro»: false.)
  if (p && p.aviso_retiro !== false && !p.texto.includes('Solicitar el retiro')) p.texto = p.texto.replace(/\n\n(#Paraguay[^\n]*)$/, `\n\n${RETIRO_VARIAS}\n\n$1`);
  if (!p) { console.log('Lote: nenhum post pendente. Nada a fazer.'); process.exit(0); }
  const porId = new Map(noAr.map((j) => [j.id, j]));
  p.vagas ||= [];
  const fora = p.vagas.filter((id) => !porId.has(id));
  if (fora.length) { console.error(`Lote ${p.chave}: ${fora.length} vaga(s) já não estão no ar (${fora.join(', ')}). Post não enviado.`); process.exit(1); }
  console.log(`Lote ${p.chave}: ${p.vagas.length} vagas${ENSAIO ? ' (ENSAIO, nada é enviado)' : ''}.\n\n${p.texto}\n`);
  if (ENSAIO) process.exit(0);
  try {
    const urn = await postar({ id: p.chave, slug: p.chave, title: p.titulo.join(' '), city: 'Paraguay', link: p.link || `${base}/vacancias.html?utm_source=linkedin` }, p.texto, `${base}/assets/img/linkedin/${encodeURIComponent(p.imagem)}`);
    const em = new Date().toISOString();
    for (const id of p.vagas || []) estado.publicadas[id] = { em, urn, slug: porId.get(id).slug, resumo: p.chave };
    estado.resumos[p.chave] = { em, urn, vagas: p.vagas.length };
    await gravarEstado(estado);
    console.log(`Lote publicado: ${p.chave} -> ${urn}`);
  } catch (e) {
    console.error(`Falhou o lote ${p.chave}: ${e.message}`);
    process.exit(1);
  }
}

// Cada resumo sai com uma imagem diferente da dos canais (o site gera 24). Se ela ainda não estiver no ar, vale a fixa.
async function imagemResumo() {
  const u = `${base}/assets/img/og-resumo-${resumenDeTurno(12)}.png`;
  return (await fetch(u, { method: 'HEAD' }).catch(() => null))?.ok ? u : `${base}/assets/img/og-resumo.png`;
}

async function individual() {
  // Conta só os posts individuais do dia no Paraguai (as vagas que saíram em resumo não contam).
  // Contar 24 horas corridas fazia um horário ser pulado quando o post de ontem tinha saído uns segundos mais tarde.
  const hoje = Object.values(estado.publicadas).filter((p) => !p.resumo && p.em && local(p.em).slice(0, 10) === HOJE).length;
  const devidas = todas.filter((j) => agora - new Date(j.published_at).getTime() >= ESPERA_MIN * 60e3 && agora - new Date(j.published_at).getTime() <= JANELA_H * 3600e3);
  // Entre as vagas no ponto, primeiro as de cor diferente da dos últimos posts.
  const tons = new Set(Object.values(estado.publicadas).filter((p) => !p.resumo && p.em && p.slug).sort((a, b) => b.em.localeCompare(a.em)).slice(0, 3).map((p) => tonoDe(p.slug)));
  devidas.sort((a, b) => tons.has(tonoDe(a.slug)) - tons.has(tonoDe(b.slug)));
  const cota = Math.max(0, Math.min(MAX_EXECUCAO, MAX_DIA - hoje));
  const vez = ENSAIO ? devidas.slice(0, cota) : devidas.slice(0, cota ? cota + 5 : 0);   // folga para pular vagas sem imagem
  console.log(`${devidas.length} vaga(s) no ponto; hoje já foram ${hoje}; esta execução: até ${cota}${ENSAIO ? ' (ENSAIO, nada é enviado)' : ''}.`);
  let falhou = false;
  let feitas = 0;
  for (const j of vez) {
    if (feitas >= cota) break;
    const texto = linkedinPost(j, CONFIG.SITE_URL);
    if (ENSAIO) { console.log(`\n--- ${j.slug} ---\n${texto}\n`); continue; }
    try {
      const urn = await postar(j, texto);
      estado.publicadas[j.id] = { em: new Date().toISOString(), urn, slug: j.slug };
      feitas++;
      console.log(`Publicada: ${j.slug} -> ${urn}`);
    } catch (e) {
      console.error(`Falhou ${j.slug}: ${e.message}`);
      if (e.semImagem) continue;   // tenta de novo na próxima execução, quando o site já tiver a imagem
      falhou = true;
      if (e.status === 401 || e.status === 403 || e.status === 410 || e.status === 429) break;   // webhook inválido/desligado ou limite: não insiste
    }
  }
  if (!ENSAIO) await gravarEstado(estado);
  process.exit(falhou ? 1 : 0);
}

async function resumo() {
  const manha = MODO === 'resumo-manha';
  const dia = manha ? HOJE : ONTEM;
  const chave = `${dia}-${MODO}`;
  if (estado.resumos[chave]) { console.log(`O resumo ${chave} já foi publicado. Nada a fazer.`); process.exit(0); }
  const naJanela = todas.filter((j) => {
    const l = local(j.published_at);
    return l.slice(0, 10) === dia && (manha ? l.slice(11) < '13:00' : l.slice(11) >= '13:00');
  });
  if (!naJanela.length) { console.log(`Resumo ${chave}: nenhuma vaga pendente. Nada é publicado (nenhum crédito gasto).`); process.exit(0); }
  const { texto, incluidas } = textoResumo(naJanela, manha);
  console.log(`Resumo ${chave}: ${naJanela.length} vaga(s) pendente(s), ${incluidas.length} no post${ENSAIO ? ' (ENSAIO, nada é enviado)' : ''}.\n\n${texto}\n`);
  if (ENSAIO) process.exit(0);
  try {
    const urn = await postar({ id: `resumo-${chave}`, slug: `resumo-${chave}`, title: 'Nuevas vacancias en Paraguay', city: 'Paraguay', link: `${base}/vacancias.html?utm_source=linkedin` }, texto, await imagemResumo());
    const em = new Date().toISOString();
    for (const j of incluidas) estado.publicadas[j.id] = { em, urn, slug: j.slug, resumo: chave };
    estado.resumos[chave] = { em, urn, vagas: incluidas.length };
    await gravarEstado(estado);
    console.log(`Resumo publicado: ${chave} -> ${urn}`);
  } catch (e) {
    console.error(`Falhou o resumo ${chave}: ${e.message}`);
    process.exit(1);
  }
}

// A pedido: publica ya, en posts de resumen (hasta 10 vacancias cada uno), todas las vacancias recientes que aún no salieron.
async function resumoAgora() {
  const pend = todas.filter((j) => agora - new Date(j.published_at).getTime() <= JANELA_H * 3600e3);
  if (!pend.length) { console.log('Resumo agora: nenhuma vaga pendente.'); process.exit(0); }
  const maxPosts = Number(process.env.LINKEDIN_MAX_POSTS ?? 3);
  let resto = pend, n = 0, falhou = false;
  while (resto.length && n < maxPosts) {
    const { texto, incluidas } = textoResumo(resto, null);
    const chave = `${HOJE}-agora-${new Date().toISOString().slice(11, 16).replace(':', '')}-${n + 1}`;
    console.log(`Resumo ${chave}: ${incluidas.length} vaga(s)${ENSAIO ? ' (ENSAIO, nada é enviado)' : ''}.\n\n${texto}\n`);
    if (!ENSAIO) {
      try {
        const urn = await postar({ id: `resumo-${chave}`, slug: `resumo-${chave}`, title: 'Nuevas vacancias en Paraguay', city: 'Paraguay', link: `${base}/vacancias.html?utm_source=linkedin` }, texto, await imagemResumo());
        const em = new Date().toISOString();
        for (const j of incluidas) estado.publicadas[j.id] = { em, urn, slug: j.slug, resumo: chave };
        estado.resumos[chave] = { em, urn, vagas: incluidas.length };
        await gravarEstado(estado);
      } catch (e) { console.error(`Falhou o resumo ${chave}: ${e.message}`); falhou = true; break; }
    }
    resto = resto.filter((j) => !incluidas.includes(j));
    n++;
  }
  process.exit(falhou ? 1 : 0);
}

function textoResumo(lista, manha) {
  const linha = (j) => `• ${soloRemota(j) ? titleWithPlace(j) : `${j.title} – ${placeName(j.city)}`}: ${base}/vacancia/${encodeURIComponent(j.slug)}/?utm_source=linkedin`;
  const montar = (inc, resto) => [
    manha == null ? 'Nuevas vacancias en Paraguay 👇' : manha ? 'Nuevas vacancias en Paraguay publicadas esta mañana 👇' : 'Nuevas vacancias en Paraguay publicadas ayer por la tarde 👇',
    '',
    ...inc.map(linha),
    resto ? `\nY ${resto === 1 ? 'otra vacancia' : `otras ${resto} vacancias`} en ${base}/vacancias.html?utm_source=linkedin` : null,
    '',
    FRASE,
    `Más vacancias en todo el Paraguay: ${base}/`,
    '',
    RETIRO_VARIAS,
    '',
    '#Paraguay #Empleo #Vacancias #TrabajoEnParaguay',
  ].filter((l) => l !== null).join('\n');
  let inc = lista.slice(0, MAX_RESUMO);
  let texto = montar(inc, lista.length - inc.length);
  while (texto.length > 2900 && inc.length > 1) { inc = inc.slice(0, -1); texto = montar(inc, lista.length - inc.length); }   // limite do LinkedIn: 3.000 caracteres
  return { texto, incluidas: inc };
}
