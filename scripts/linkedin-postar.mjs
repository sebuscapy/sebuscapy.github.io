// Publica en la página de LinkedIn las vacancias nuevas de empresas, 1 hora después de salir en el sitio.
// Usa solo la API oficial de LinkedIn (Posts API). No usa cuentas ni navegador de nadie.
//
// Segurança:
//  - Lê só a vista pública `public_jobs` (clave publicable, sin secretos).
//  - O token do LinkedIn vem de um segredo do GitHub (LINKEDIN_ACCESS_TOKEN). Nunca vai no código.
//  - Sem token, roda em "ensaio": mostra o que postaria e não envia nada.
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
const MAX_EXECUCAO = Number(process.env.LINKEDIN_MAX_EXECUCAO ?? 2);   // posts por execução
const MAX_DIA = Number(process.env.LINKEDIN_MAX_DIA ?? 5);             // posts por dia
const PAGINA = process.env.LINKEDIN_ORG_ID || '145579736';             // identificador numérico da página (não é segredo)
const VERSAO = process.env.LINKEDIN_VERSION || '202511';
const TOKEN = process.env.LINKEDIN_ACCESS_TOKEN || '';
const ENSAIO = !TOKEN || process.env.LINKEDIN_ENSAIO === 'true';

if (process.env.LINKEDIN_PAUSA === 'true') { console.log('Pausado (LINKEDIN_PAUSA=true). Nada a fazer.'); process.exit(0); }

// Caracteres reservados do formato de texto do LinkedIn. O # fica sem escapar para virar hashtag.
// Os endereços (URL) ficam intactos, senão o `_` de utm_source viraria `\_` e quebraria o link.
const escapar = (t) => t.split(/(https?:\/\/\S+)/).map((p, i) => (i % 2 ? p : p.replace(/([\\|{}@\[\]()<>*_~])/g, '\\$1'))).join('');

async function vagas() {
  if (process.env.VACANCIAS_JSON) return JSON.parse(await readFile(process.env.VACANCIAS_JSON, 'utf8'));
  const url = `${CONFIG.SUPABASE_URL}/rest/v1/public_jobs?select=*&source=eq.company&order=published_at.desc&limit=100`;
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
  const link = `${CONFIG.SITE_URL.replace(/\/$/, '')}/vacancia/${encodeURIComponent(j.slug)}/?utm_source=linkedin`;
  const corpo = {
    author: `urn:li:organization:${PAGINA}`,
    commentary: escapar(texto),
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    content: { article: { source: link, title: `${j.title} · ${j.city}`, description: 'Vacancia gratis en Se Busca PY. Postulate directo a la empresa.' } },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };
  const r = await fetch((process.env.LINKEDIN_API_BASE || 'https://api.linkedin.com') + '/rest/posts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'LinkedIn-Version': VERSAO, 'X-Restli-Protocol-Version': '2.0.0', 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  if (r.status !== 201) {
    const msg = (await r.text()).slice(0, 300);
    const e = new Error(`LinkedIn respondeu ${r.status}: ${msg}`); e.status = r.status; throw e;
  }
  return r.headers.get('x-restli-id') || '';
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

const vez = devidas.slice(0, Math.max(0, Math.min(MAX_EXECUCAO, MAX_DIA - hoje)));
console.log(`${devidas.length} vaga(s) no ponto; hoje já foram ${hoje}; esta execução: ${vez.length}${ENSAIO ? ' (ENSAIO, nada é enviado)' : ''}.`);

let falhou = false;
for (const j of vez) {
  const texto = linkedinPost(j, CONFIG.SITE_URL);
  if (ENSAIO) { console.log(`\n--- ${j.slug} ---\n${texto}\n`); continue; }
  try {
    const urn = await postar(j, texto);
    estado.publicadas[j.id] = { em: new Date().toISOString(), urn, slug: j.slug };
    console.log(`Publicada: ${j.slug} -> ${urn}`);
  } catch (e) {
    console.error(`Falhou ${j.slug}: ${e.message}`);
    falhou = true;
    if (e.status === 401 || e.status === 403) break;   // token vencido ou sem permissão: não insiste
  }
}
if (!ENSAIO) await gravarEstado(estado);
process.exit(falhou ? 1 : 0);
