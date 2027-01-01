// robots.txt: se respeta siempre, con el mismo nombre en todas las lecturas (robo-vagas.mjs y conferir-anuncios.mjs).
export const UA = 'SeBuscaPYBot/1.0 (+https://sebuscapy.github.io/legal.html)';
const robotsCache = new Map();
async function robots(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let regrasR = [];
  try {
    const r = await fetch(origin + '/robots.txt', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (r.ok) {
      const grupos = []; let atual = null, ultimoFoiUA = false;
      for (const linha of (await r.text()).split(/\r?\n/)) {
        const m = linha.replace(/#.*/, '').trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
        const [, k, v] = m; const key = k.toLowerCase();
        if (key === 'user-agent') { if (!ultimoFoiUA) { atual = { uas: [], regras: [] }; grupos.push(atual); } atual.uas.push(v.toLowerCase()); ultimoFoiUA = true; continue; }
        ultimoFoiUA = false;
        if (atual && (key === 'allow' || key === 'disallow')) atual.regras.push({ allow: key === 'allow', path: v });
      }
      const meu = grupos.find((g) => g.uas.some((u) => u !== '*' && 'sebuscapybot'.includes(u))) || grupos.find((g) => g.uas.includes('*'));
      regrasR = meu ? meu.regras.filter((x) => x.path) : [];
    }
  } catch { /* sin robots.txt: se permite */ }
  robotsCache.set(origin, regrasR);
  return regrasR;
}
const casa = (path, padrao) => new RegExp('^' + padrao.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')).test(path);
export async function permitido(url) {
  const u = new URL(url); const path = u.pathname + u.search;
  let melhor = null;
  for (const r of await robots(u.origin)) if (casa(path, r.path) && (!melhor || r.path.length > melhor.path.length || (r.path.length === melhor.path.length && r.allow))) melhor = r;
  return !melhor || melhor.allow;
}
