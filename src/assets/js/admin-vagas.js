// «Vagas e acessos»: filtros, ações em várias vagas e edição (painel da equipe, em português).
import { adminAllJobs, adminJob, adminSaveJob, adminVagasLote, jobTotals, jobStats } from './api.js';
import { AREAS, waNumber, soloRemota } from './job-view.js';
import { cityCombobox, loadCities } from './cities.js';
import { bindSalary, readSalary, fillSalary } from './salary.js';
import { canPost, linkedinPost } from './linkedin-post.js';
import { openStats } from './stats.js';
import { CONFIG } from './config.js';
import { motivosRetida, motivoRobo } from './admin-motivos.js';
import PT from './pt.js';
import { $, $$, esc, toast, norm, debounce } from './lib.js';

const STATUS = { published: 'No ar', review: 'Em revisão', rejected: 'Recusada', removed: 'Retirada', expired: 'Vencida', closed: 'Encerrada', fora: 'Fora do ar: empresa não aprovada ou bloqueada' };
const PAGINA = 40;
let todas = [], totais = {}, filtradas = [], mostrar = PAGINA;
const marcadas = new Set();
const num = (v) => Number(v || 0).toLocaleString('pt-BR');
const empresa = (j) => j.companies?.name || j.source_company || '';
const fonte = (j) => (j.source === 'company' ? 'Empresas cadastradas' : j.source_name || 'Sem fonte');
const lugar = (j) => (soloRemota(j) ? 'Remoto' : j.city);
// A tarefa que vence as vagas roda uma vez por hora: entre uma e outra, o prazo já passou mas o estado ainda diz «no ar».
// O mesmo critério do site (public_jobs): vaga de empresa recusada ou bloqueada não aparece, mesmo publicada.
const estado = (j) => (j.status !== 'published' ? j.status : new Date(j.expires_at) <= Date.now() ? 'expired' : j.companies && (j.companies.status !== 'approved' || j.companies.suspended_until === 'infinity') ? 'fora' : 'published');
const diasAte = (d) => Math.ceil((new Date(d) - Date.now()) / 86400000);
const fechadaNaFonte = (j) => j.status === 'expired' && /^conferencia:/.test(j.admin_note || '');
export const tituloPorSlug = (slug) => todas.find((j) => j.slug === slug)?.title;

const F = () => $('#f-vagas');
function opcoes(sel, pares, todos) {
  const atual = sel.value;
  sel.innerHTML = `<option value="">${esc(todos)}</option>${pares.map(([v, n, t = v]) => `<option value="${esc(v)}">${esc(t)} (${num(n)})</option>`).join('')}`;
  sel.value = pares.some(([v]) => v === atual) ? atual : '';
}
const contar = (f) => [...todas.reduce((m, j) => m.set(f(j), (m.get(f(j)) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(b[0]));

let carregando = null;
export function loadVagas() {
  return (carregando = Promise.all([adminAllJobs(), jobTotals()]).then(([jobs, t]) => {
    todas = jobs; totais = t;
    const ids = new Set(jobs.map((j) => j.id));
    for (const id of marcadas) if (!ids.has(id)) marcadas.delete(id);
    opcoes(F().status, contar(estado).map(([s, n]) => [s, n, STATUS[s] || s]), 'Todas');
    opcoes(F().cidade, contar(lugar), 'Todas');
    opcoes(F().fonte, contar(fonte), 'Todas');
    filtrar(false);
  }));
}
export const vagasProntas = () => carregando || loadVagas();

function filtrar(inicio = true) {
  if (inicio) mostrar = PAGINA;
  const f = F(), q = norm(f.q.value.trim());
  filtradas = todas.filter((j) => {
    if (q && !norm(`${j.title} ${empresa(j)} ${j.area || ''}`).includes(q)) return false;
    if (f.status.value && estado(j) !== f.status.value) return false;
    if (f.cidade.value && lugar(j) !== f.cidade.value) return false;
    if (f.fonte.value && fonte(j) !== f.fonte.value) return false;
    const t = totais[j.id] || {};
    if (f.extra.value === 'vence' && !(estado(j) === 'published' && diasAte(j.expires_at) <= 3)) return false;
    if (f.extra.value === 'lida0' && !(estado(j) === 'published' && !Number(t.views))) return false;
    if (f.extra.value === 'clique0' && !(Number(t.views) >= 3 && !Number(t.applies))) return false;
    return true;
  });
  const v = (j, k) => Number(totais[j.id]?.[k] || 0);
  if (f.ordem.value === 'leituras') filtradas.sort((a, b) => v(b, 'views') - v(a, 'views'));
  if (f.ordem.value === 'cliques') filtradas.sort((a, b) => v(b, 'applies') - v(a, 'applies'));
  if (f.ordem.value === 'prazo') filtradas.sort((a, b) => new Date(a.expires_at) - new Date(b.expires_at));
  // Trocar o filtro não pode deixar marcada uma vaga que a pessoa já não vê.
  if (inicio) marcadas.clear();
  pintar();
}
function prazo(j) {
  if (fechadaNaFonte(j)) return 'Fechada no site de origem';
  if (estado(j) !== 'published') return STATUS[estado(j)] || j.status;
  const d = diasAte(j.expires_at);
  return `No ar, vence ${d <= 0 ? 'hoje' : d === 1 ? 'em 1 dia' : `em ${d} dias`}`;
}
function porque(j) {
  const m = j.status === 'review' ? motivosRetida(j).join('. ') : ['removed', 'rejected', 'expired'].includes(j.status) ? motivoRobo(j.admin_note) : '';
  return m ? `<span data-motivo style="font-size:13px;color:#9A3412">${j.status === 'review' ? 'Por que foi retida' : 'Motivo'}: ${esc(m)}.</span>` : '';
}
function pintar() {
  $('#vagas-total').textContent = `${num(filtradas.length)} ${filtradas.length === 1 ? 'vaga' : 'vagas'}`;
  $('#vagas').innerHTML = filtradas.length ? filtradas.slice(0, mostrar).map((j) => `<div class="card row vaga-linha">
      <label class="vaga-marca"><input type="checkbox" data-marca="${j.id}" ${marcadas.has(j.id) ? 'checked' : ''} aria-label="Marcar ${esc(j.title)}"></label>
      <span style="flex:1 1 220px;display:flex;flex-direction:column;gap:3px"><strong style="font-size:16px">${esc(j.title)}</strong><span class="muted" style="font-size:13px">${esc([empresa(j), lugar(j), fonte(j)].filter(Boolean).join(' · '))}</span><span class="muted" style="font-size:13px">${esc(prazo(j))}</span>${porque(j)}</span>
      <span style="font-size:14px">Leituras: <b>${num(totais[j.id]?.views)}</b></span><span style="font-size:14px">Cliques: <b>${num(totais[j.id]?.applies)}</b></span>
      <span class="row" style="gap:8px"><button type="button" class="btn btn-line btn-sm" data-editar="${j.id}">Editar</button><button type="button" class="btn btn-line btn-sm" data-stats="${j.id}">Estatísticas</button>${canPost(j) && estado(j) === 'published' ? `<button type="button" class="btn btn-line btn-sm" data-linkedin="${j.id}">Post para LinkedIn</button>` : ''}</span></div>`).join('')
    + (filtradas.length > mostrar ? `<button type="button" class="btn btn-line" data-mais>Mostrar mais ${num(Math.min(PAGINA, filtradas.length - mostrar))}</button>` : '') : '<p class="muted">Nenhuma vaga com esses filtros.</p>';
  barra();
}
function barra() {
  const n = marcadas.size;
  $('#lote').hidden = !n;
  $('#lote-n').textContent = `${num(n)} ${n === 1 ? 'marcada' : 'marcadas'}`;
  const t = $('#marcar-todas');
  t.checked = !!filtradas.length && filtradas.every((j) => marcadas.has(j.id));
  t.indeterminate = !t.checked && n > 0;
  desarmar();
}
const desarmar = () => $$('#lote [data-lote]').forEach((b) => { if (b.dataset.sure) { b.textContent = b.dataset.label; delete b.dataset.sure; } });

F().addEventListener('input', debounce((e) => { if (e.target.name === 'q') filtrar(); }, 150));
F().addEventListener('change', (e) => { if (e.target.name !== 'q') filtrar(); });
F().addEventListener('submit', (e) => { e.preventDefault(); filtrar(); });
F().addEventListener('reset', () => setTimeout(filtrar));
$('#marcar-todas').addEventListener('change', (e) => {
  if (e.target.checked) filtradas.forEach((j) => marcadas.add(j.id)); else marcadas.clear();
  pintar();
});
$('#lote-dias').addEventListener('change', desarmar);
$('#vagas').addEventListener('change', (e) => {
  const id = e.target.dataset?.marca; if (!id) return;
  if (e.target.checked) marcadas.add(id); else marcadas.delete(id);
  barra();
});
$('#vagas').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if ('mais' in b.dataset) { mostrar += PAGINA; pintar(); return; }
  if (b.dataset.stats) { openStats({ title: todas.find((j) => j.id === b.dataset.stats)?.title || '', load: () => jobStats(b.dataset.stats), lang: 'pt' }); return; }
  if (b.dataset.editar) { abrirEdicao(b.dataset.editar); return; }
  const j = todas.find((x) => x.id === b.dataset.linkedin); if (!j) return;
  const text = linkedinPost(j, CONFIG.SITE_URL);
  try { await navigator.clipboard.writeText(text); toast('Texto copiado. Cole no LinkedIn e publique.'); }
  catch { window.prompt('Copie o texto abaixo e cole no LinkedIn:', text); }
});

// Várias de uma vez: o segundo toque confirma, com a quantidade escrita no botão.
$('#lote').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-lote]'); if (!b) return;
  const acao = b.dataset.lote, ids = [...marcadas], dias = Number($('#lote-dias').value);
  if (ids.length > 500) { toast('Marque no máximo 500 vagas por vez.'); return; }
  if (!b.dataset.sure) {
    desarmar();
    b.dataset.label = b.textContent; b.dataset.sure = '1';
    b.textContent = acao === 'retirar' ? `Toque de novo: retirar ${num(ids.length)}` : `Toque de novo: renovar ${num(ids.length)} por ${dias} dias`;
    return;
  }
  b.disabled = true;
  try {
    const r = await adminVagasLote(ids, acao, dias);
    marcadas.clear();
    toast(`${num(r.mudaram)} ${acao === 'retirar' ? (r.mudaram === 1 ? 'retirada' : 'retiradas') : (r.mudaram === 1 ? 'renovada' : 'renovadas')}${r.iguais ? `. ${num(r.iguais)} sem mudança: já retirada, fechada no site de origem ou de empresa sem aprovação` : ''}.`, r.iguais ? 6000 : 2600);
    await loadVagas();
    document.dispatchEvent(new Event('vagas-mudaram'));
  } catch (err) { toast('Não foi possível: ' + (err.message || 'erro')); }
  finally { b.disabled = false; desarmar(); }
});

// ---------- editar uma vaga ----------
const fe = () => $('#f-editar');
let editando = null, montado = false;
async function abrirEdicao(id) {
  const d = $('#d-editar'), f = fe();
  try { editando = await adminJob(id); } catch { editando = null; }
  if (!editando) { toast('Não foi possível abrir a vaga.'); return; }
  if (!montado) {
    montado = true;
    f.area.innerHTML = AREAS.map((a) => `<option>${esc(a)}</option>`).join('');
    await cityCombobox(f.city, { root: '../' });
    bindSalary(f, (es) => PT[es] ?? es);
  }
  f.reset();
  for (const k of ['title', 'source_company', 'area', 'city', 'modality', 'jornada', 'documents', 'apply_url', 'apply_email', 'description', 'requirements']) f.elements[k].value = editando[k] ?? '';
  f.apply_whatsapp.value = editando.apply_whatsapp ? `+${editando.apply_whatsapp}` : '';
  f.wants_portuguese.checked = !!editando.wants_portuguese;
  f.expira.value = new Date(editando.expires_at).toLocaleDateString('en-CA');
  f.expira.min = new Date().toLocaleDateString('en-CA');
  f.expira.max = new Date(Date.now() + 59 * 86400000).toLocaleDateString('en-CA');
  fillSalary(f, editando);
  setTimeout(() => f.title.dispatchEvent(new Event('change', { bubbles: true })));
  const daEmpresa = editando.source === 'company';
  f.source_company.closest('label').hidden = daEmpresa;
  $('#editar-nota').textContent = daEmpresa ? 'Esta vaga é de uma empresa cadastrada: ela vê o texto novo no painel dela.' : editando.ingest === 'robo' ? 'Vaga do robô: mudar cargo, área ou cidade também ensina o robô para as próximas.' : '';
  $('#editar-salario').textContent = editando.salary && editando.salary_min == null && editando.salary_max == null && !editando.salary_commission ? `Salário atual, em texto: ${editando.salary}. Ele continua se os campos ficarem vazios.` : '';
  $('#m-editar').innerHTML = '';
  d.showModal(); d.scrollTop = 0;
}
$('#d-editar').addEventListener('click', (e) => { if (e.target.closest('[data-fecha-edicao]')) $('#d-editar').close(); });
fe().addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = fe(), d = Object.fromEntries(new FormData(f)), py = await loadCities();
  const erro = (m) => { $('#m-editar').innerHTML = `<div class="alert alert-err">${esc(m)}</div>`; };
  const cidade = d.city.trim(), c = py.ALL.find((x) => x.name === cidade);
  if (!c && cidade !== editando.city) return erro('Escolha a cidade da lista.');
  const pay = readSalary(f);
  if (pay.error) return erro(PT[pay.error] ?? pay.error);
  const wa = d.apply_whatsapp.trim() ? waNumber(d.apply_whatsapp) : null;
  if (d.apply_whatsapp.trim() && !wa) return erro('O número de WhatsApp não é válido. Exemplo: 0981 123 456.');
  if (!d.apply_url.trim() && !d.apply_email.trim() && !wa) return erro('Preencha pelo menos um jeito de se candidatar: link, e-mail ou WhatsApp.');
  if (d.apply_url.trim() && !/^https?:\/\//i.test(d.apply_url.trim())) return erro('O link precisa começar com https://');
  const novo = {
    title: d.title.trim(), area: d.area, city: cidade, modality: d.modality, jornada: d.jornada || null, documents: d.documents,
    ...(c ? { department: c.dept === py.CAPITAL ? null : c.dept } : {}),
    description: d.description.trim(), requirements: d.requirements.trim() || null, wants_portuguese: !!d.wants_portuguese, ...pay.values,
    apply_url: d.apply_url.trim() || null, apply_email: d.apply_email.trim() || null, apply_whatsapp: wa,
    ...(editando.source === 'company' ? {} : { source_company: d.source_company.trim() || null }),
  };
  // Só vai o que mudou: outra pessoa (ou o robô) pode ter mexido em outro campo enquanto isso.
  const muda = Object.fromEntries(Object.entries(novo).filter(([k, v]) => (v ?? null) !== (typeof v === 'number' && editando[k] != null ? Number(editando[k]) : editando[k] ?? null)));
  if (d.expira && d.expira !== new Date(editando.expires_at).toLocaleDateString('en-CA')) muda.expires_at = new Date(`${d.expira}T23:59:00`).toISOString();
  if (!Object.keys(muda).length) { $('#d-editar').close(); toast('Nada mudou.'); return; }
  const b = f.querySelector('[type=submit]'); b.disabled = true;
  try {
    await adminSaveJob(editando.id, muda);
    $('#d-editar').close();
    toast(editando.status === 'published' ? 'Vaga salva. A página dela se atualiza em até 30 minutos.' : 'Vaga salva.');
    await loadVagas();
  } catch (err) { erro(`Não foi possível salvar: ${err.message || 'erro'}`); }
  finally { b.disabled = false; }
});
