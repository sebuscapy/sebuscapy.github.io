// Aba «Canal do WhatsApp»: o texto sai pronto, a pessoa copia, cola no canal e avisa que publicou.
import { adminCanal, adminCanalPublicado } from './api.js';
import { CONFIG } from './config.js';
import { $, esc, toast } from './lib.js';
import { elegir, textoCanal } from './canal-post.js';

const quando = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Asuncion', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d));
let vagas = [], fora = new Set(), ultimo = null;

function pinta() {
  const el = $('#canal-corpo'), lista = elegir(vagas.filter((v) => !fora.has(v.id)));
  const topo = `<p class="muted">${ultimo ? `Último post marcado: ${quando(ultimo)}.` : 'Nenhum post marcado ainda.'} ${vagas.length} ${vagas.length === 1 ? 'vaga recente ainda não saiu' : 'vagas recentes ainda não saíram'} no canal.</p>`;
  if (!lista.length) { el.innerHTML = `${topo}<div class="card" style="margin-top:16px">Nenhuma vaga nova para o canal agora. Volte depois da próxima busca.</div>`; return; }
  el.innerHTML = `${topo}
    <section class="card" style="margin-top:16px"><h2 style="font-size:18px">1. Confira as vagas</h2>
      <ul style="list-style:none;margin:8px 0 0;padding:0">${lista.map((v) => `<li class="row" style="justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)"><span>${esc(v.title)}<br><span class="muted">${esc([v.modality === 'remoto' ? 'Remoto' : v.city, v.company_name].filter(Boolean).join(' · '))}</span></span><button type="button" class="btn btn-line btn-sm" data-canal-fora="${esc(v.id)}" aria-label="Trocar ${esc(v.title)}">Trocar</button></li>`).join('')}</ul></section>
    <section class="card" style="margin-top:16px"><h2 style="font-size:18px">2. Copie e cole no canal</h2>
      <label class="sr-only" for="canal-texto">Texto do post</label><textarea id="canal-texto" class="input" rows="14" style="margin-top:8px;width:100%;font-size:16px">${esc(textoCanal(lista, CONFIG.SITE_URL))}</textarea>
      <p class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn btn-dark" data-canal="copiar">Copiar texto</button>${CONFIG.WHATSAPP_CANAL ? `<a class="btn btn-line" href="${esc(CONFIG.WHATSAPP_CANAL)}" target="_blank" rel="noopener">Abrir o canal</a>` : ''}</p></section>
    <section class="card" style="margin-top:16px"><h2 style="font-size:18px">3. Marque como publicado</h2><p class="muted">Assim estas vagas não se repetem no próximo post.</p>
      <p style="margin-top:10px"><button type="button" class="btn btn-dark" data-canal="feito">Já publiquei no canal</button></p></section>`;
  el.dataset.ids = lista.map((v) => v.id).join(',');
}
export async function loadCanal() {
  try { const d = await adminCanal(); vagas = d.vagas || []; ultimo = d.ultimo; pinta(); }
  catch { $('#canal-corpo').innerHTML = '<div class="alert alert-err">Não foi possível carregar. Recarregue a página.</div>'; }
}
$('#canal-corpo').addEventListener('click', async (e) => {
  const troca = e.target.closest('[data-canal-fora]')?.dataset.canalFora, b = e.target.closest('[data-canal]');
  if (troca) { fora.add(troca); pinta(); return; }
  if (!b) return;
  if (b.dataset.canal === 'copiar') {
    const t = $('#canal-texto');
    try { await navigator.clipboard.writeText(t.value); toast('Texto copiado. Agora cole no canal.'); } catch { t.select(); toast('Selecionei o texto: toque em Copiar.'); }
    return;
  }
  b.disabled = true;
  try { await adminCanalPublicado($('#canal-corpo').dataset.ids.split(',')); toast('Marcado como publicado.'); await loadCanal(); }
  catch { b.disabled = false; toast('Não foi possível marcar. Tente de novo.'); }
});
