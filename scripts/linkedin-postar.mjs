// Publica en la página de LinkedIn, una por vez, las vacancias nuevas (de empresas y de la búsqueda diaria), 1 hora después de salir en el sitio.
// Este script decide QUÉ y CUÁNDO publicar; el Make (plan gratis) publica en la página de LinkedIn.
//
// Segurança:
//  - Lê só a vista pública `public_jobs` (clave publicable, sin secretos).
//  - O endereço do webhook do Make vem de um segredo do GitHub (MAKE_WEBHOOK_URL). Nunca vai no código.
//  - Sem esse segredo, roda em "ensaio": mostra o que postaria e não envia nada.
//  - LINKEDIN_PAUSA=true (variável do repositório) pausa tudo.
//
// Uso:  node scripts/linkedin-postar.mjs            (ensaio ou envio, conforme haja token)
//       VACANCIAS_JSON=ruta.json node scripts/linkedin-postar.mjs   (teste com datos locales)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { canPost, linkedinPost } from '../src/assets/js/linkedin-post.js';

// config.js é para o navegador (usa `location`), então aqui só se leem os valores públicos do texto.
const cfgTxt = await readFile(new URL('../src/assets/js/config.js', import.meta.url), 'utf8');
const pick = (k) => (cfgTxt.match(new RegExp(`${k}:\\s*'([^']*)'`)) || [])[1] || '';
const CONFIG = { SUPABASE_URL: pick('SUPABASE_URL'), SUPABASE_ANON_KEY: pick('SUPABASE_ANON_KEY'), SITE_URL: process.env.SITE_URL || pick('SITE_URL') };

const ESTADO = process.env.ESTADO_JSON || 'data/linkedin-publicadas.json';
const ESPERA_MIN = Number(process.env.LINKEDIN_ESPERA_MIN ?? 60);      // 1 hora después de publicada
const JANELA_H = Number(process.env.LINKEDIN_JANELA_H ?? 48);          // não posta vagas mais antigas que isso
const MAX_EXECUCAO = Number(process.env.LINKEDIN_MAX_EXECUCAO ?? 1);   // posts por execução
const MAX_DIA = Number(process.env.LINKEDIN_MAX_DIA ?? 10);             // posts por dia
const WEBHOOK = process.env.MAKE_WEBHOOK_URL || '';
const ENSAIO = !WEBHOOK || process.env.LINKEDIN_ENSAIO === 'true';

if (process.env.LINKEDIN_PAUSA === 'true') { console.log('Pausado (LINKEDIN_PAUSA=true). Nada a fazer.'); process.exit(0); }

async function vagas() {
  if (process.env.VACANCIAS_JSON) return JSON.parse(await readFile(process.env.VACANCIAS_JSON, 'utf8'));
  const url = `${CONFIG.SUPABASE_URL}/rest/v1/public_jobs?select=*&order=published_at.desc&limit=100`;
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

async function postar(j, texto) {
  const base = CONFIG.SITE_URL.replace(/\/$/, '');
  const link = `${base}/vacancia/${encodeURIComponent(j.slug)}/?utm_source=linkedin`;
  // Todo post leva imagem: a mesma imagem de compartilhamento (1200x630) que o site gera para a vaga.
  const image = `${base}/assets/img/og/${encodeURIComponent(j.slug)}.png`;
  const img = await fetch(image, { method: 'HEAD' }).catch(() => null);
  if (!img?.ok) { const e = new Error(`imagem ainda não está no site (${image})`); e.semImagem = true; throw e; }
  const r = await fetch(WEBHOOK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
const hoje = Object.values(estado.publicadas).filter((p) => agora - new Date(p.em).getTime() < 24 * 3600e3).length;

// public_jobs só mostra vagas publicadas e não vencidas (sem coluna de estado)
const devidas = (await vagas()).map((j) => ({ ...j, status: 'published' }))
  .filter((j) => canPost(j) && !estado.publicadas[j.id])
  .filter((j) => j.published_at && agora - new Date(j.published_at).getTime() >= ESPERA_MIN * 60e3 && agora - new Date(j.published_at).getTime() <= JANELA_H * 3600e3)
  .sort((a, b) => new Date(a.published_at) - new Date(b.published_at));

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
