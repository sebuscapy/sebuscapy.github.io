// Painel do Willian (em português)
import { session, signIn, signOut, isAdmin, adminCompanies, adminSetCompany, adminJobs, adminSetJob, adminAddDaily, adminReports, adminArchiveReports, adminStats } from './api.js';
import { AREAS } from './job-view.js';
import { cityCombobox, loadCities } from './cities.js';
import { CONFIG } from './config.js';
import { $, $$, esc, toast, storage } from './lib.js';

const REASONS = ['Pediram dinheiro, depósito ou curso pago', 'A empresa não existe ou não responde', 'Informação falsa ou enganosa', 'Requisitos discriminatórios', 'Outro motivo'];
document.documentElement.lang = 'pt-BR';

function tab(name) {
  $$('[data-tab]').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false'));
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
  if (name === 'res') loadStats();
}
$$('[data-tab]').forEach((b) => b.addEventListener('click', () => tab(b.dataset.tab)));
$('#sair').addEventListener('click', async () => { await signOut(); location.reload(); });

const highlight = (text, words) => {
  let h = esc(text);
  (words || []).forEach((w) => { h = h.replace(new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark class="flag">${m}</mark>`); });
  return h;
};

document.addEventListener('click', async (e) => {
  const card = e.target.closest('[data-c],[data-j],[data-r]'); if (!card) return;
  try {
    if (e.target.matches('[data-approve]')) { await adminSetCompany(card.dataset.c, { status: 'approved', ruc_checked: card.querySelector('[data-ruc]').checked }); toast('Empresa aprovada'); }
    else if (e.target.matches('[data-reject]')) { await adminSetCompany(card.dataset.c, { status: 'rejected' }); toast('Empresa recusada'); }
    else if (e.target.matches('[data-publish]')) { await adminSetJob(card.dataset.j, { status: 'published' }); toast('Vaga publicada'); }
    else if (e.target.matches('[data-refuse]')) { await adminSetJob(card.dataset.j, { status: 'rejected' }); toast('Vaga recusada'); }
    else if (e.target.matches('[data-block]')) { await adminSetJob(card.dataset.j, { status: 'rejected' }); if (card.dataset.company) await adminSetCompany(card.dataset.company, { status: 'blocked' }); toast('Vaga recusada e empresa bloqueada'); }
    else if (e.target.matches('[data-remove]')) { await adminSetJob(card.dataset.r, { status: 'removed' }); await adminArchiveReports(card.dataset.r); toast('Vaga retirada'); }
    else if (e.target.matches('[data-archive]')) { await adminArchiveReports(card.dataset.r); toast('Denúncia arquivada'); }
    else return;
    loadAll();
  } catch (err) { toast('Não foi possível salvar: ' + (err.message || 'erro')); }
});

// Vaga da busca diária
const py = await loadCities();
$('#d-area').innerHTML = AREAS.map((a) => `<option>${esc(a)}</option>`).join('');
cityCombobox($('#d-city'), { root: '../' });
$('#f-daily').addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const city = py.ALL.find((x) => x.name === d.city.trim());
  if (!city) { $('#m-daily').innerHTML = '<div class="alert alert-err">Escolha a cidade da lista.</div>'; return; }
  const isMail = /@/.test(d.apply) && !/^https?:/.test(d.apply);
  try {
    await adminAddDaily({ title: d.title, source_company: d.source_company || null, area: d.area, city: city.name, department: city.dept === py.CAPITAL ? null : city.dept, modality: d.modality, documents: d.documents, source_name: d.source_name, source_url: d.source_url, apply_url: isMail ? null : d.apply, apply_email: isMail ? d.apply : null, description: d.description, wants_portuguese: !!d.wants_portuguese, expires_at: new Date(Date.now() + (+d.days || 20) * 86400000).toISOString() });
    e.target.reset(); $('#m-daily').innerHTML = '<div class="alert alert-ok">Vaga publicada. Ela aparece no site agora e ganha página no Google em até 30 minutos.</div>';
  } catch (err) { $('#m-daily').innerHTML = `<div class="alert alert-err">Não foi possível publicar: ${esc(err.message || '')}</div>`; }
});

async function loadStats() {
  const s = await adminStats();
  const start = s.first_event ? new Date(s.first_event) : null;
  $('#dia').textContent = start ? `Dia ${Math.min(90, Math.floor((Date.now() - start) / 86400000) + 1)} de 90. Estatísticas sem cookies: ninguém é identificado.` : 'O teste começa com a primeira visita. Estatísticas sem cookies: ninguém é identificado.';
  const k = [['Visitas', s.views, 'acessos vindos de fora do site'], ['Cliques em “Postularme”', s.applies, 'a métrica principal do teste'], ['Vagas publicadas', s.jobs_company + s.jobs_daily, `empresas ${s.jobs_company}, busca diária ${s.jobs_daily}`], ['Empresas cadastradas', s.companies, `aprovadas ${s.companies_approved}`], ['Compartilhamentos', s.shares, 'WhatsApp e link copiado'], ['Denúncias', s.reports, `vagas retiradas ${s.removed}`]];
  $('#kpis').innerHTML = k.map(([l, v, n]) => `<div class="stat"><span>${esc(l)}</span><b>${v}</b><small class="muted">${esc(n)}</small></div>`).join('');
  const bars = (rows, key, color) => { const max = Math.max(1, ...rows.map((r) => r.n)); return rows.length ? rows.map((r) => `<div class="bar-row"><span>${esc(r[key])}</span><span class="track"><span class="fill" style="width:${Math.round(r.n / max * 100)}%;background:${color}"></span></span><b style="text-align:right">${r.n}</b></div>`).join('') : '<p class="muted">Ainda sem dados.</p>'; };
  $('#por-cidade').innerHTML = bars(s.by_city || [], 'city', '#C2410C');
  $('#por-fonte').innerHTML = bars(s.by_source || [], 'source', '#0C8599');
  const h = s.hires || {};
  $('#contratou').innerHTML = [['Sim', h.si || 0, 'tag-ok'], ['Não', h.no || 0, ''], ['Não sei', h.aun || 0, 'tag-warn']].map(([l, v, c]) => `<span class="tag ${c}" style="padding:10px 16px;font-size:15px">${l}: <b>${v}</b></span>`).join('');
}
$('#turnstile').textContent = CONFIG.TURNSTILE_SITE_KEY ? 'Ligada no cadastro e no login das empresas.' : 'Ainda não configurada (falta a chave do Cloudflare Turnstile).';

if (!(await session())) {
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  $('#login').hidden = false;
  $('#f-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await signIn(e.target.email.value, e.target.password.value); location.reload(); }
    catch { $('#m-login').innerHTML = '<div class="alert alert-err">E-mail ou senha incorretos.</div>'; }
  });
} else if (!(await isAdmin())) {
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  $('#contenido').insertAdjacentHTML('afterbegin', '<div class="alert alert-err">Esta conta não é de administrador.</div>');
} else {
  storage('sebuscapy-admin', '1');
  await loadAll();
}

async function loadAll() {
  const [contas, retidas, den] = await Promise.all([adminCompanies('pending'), adminJobs('review'), adminReports()]);
  $('#b-aprov').textContent = contas.length + retidas.length;
  $('#b-den').textContent = den.length;
  $('#contas').innerHTML = contas.length ? contas.map((c) => {
    const corp = c.website && c.contact_email.split('@')[1] && c.website.includes(c.contact_email.split('@')[1]);
    const wa = String(c.whatsapp).replace(/[^0-9]/g, '');
    return `<div class="card row" data-c="${c.id}"><span style="flex:1 1 320px;display:flex;flex-direction:column;gap:5px">
      <strong style="font-size:16px">${esc(c.name)}</strong>
      <span style="font-size:14px">RUC ${esc(c.ruc)}, ${esc(c.city)}, ${esc(c.contact_email)}, WhatsApp ${esc(c.whatsapp)}${c.website ? `, <a href="${esc(c.website)}" target="_blank" rel="noopener">${esc(c.website)}</a>` : ''}</span>
      <span class="muted" style="font-size:13px">Recrutador(a): ${esc(c.recruiter_name)}${c.industry ? `, ${esc(c.industry)}` : ''}</span>
      <span class="tags"><span class="tag ${corp ? 'tag-ok' : 'tag-warn'}">${corp ? 'Domínio igual ao site' : 'E-mail não corporativo'}</span><label class="check" style="font-size:13px"><input type="checkbox" data-ruc ${c.ruc_checked ? 'checked' : ''}> RUC conferido</label></span></span>
      <span class="row" style="gap:8px"><a class="btn btn-line btn-sm" href="https://www.dnit.gov.py" target="_blank" rel="noopener">Consultar RUC (DNIT)</a>
      <a class="btn btn-wa btn-sm" href="https://wa.me/${wa}?text=${encodeURIComponent(`Olá ${c.recruiter_name}! Aqui é do Se Busca PY. Recebemos o cadastro da empresa ${c.name} e queremos confirmar os dados para aprovar a conta.`)}" target="_blank" rel="noopener">Chamar no WhatsApp</a>
      <button class="btn btn-dark btn-sm" data-approve>Aprovar</button><button class="btn btn-danger btn-sm" data-reject>Recusar</button></span></div>`;
  }).join('') : '<p class="muted">Nenhuma conta esperando aprovação.</p>';
  $('#retidas').innerHTML = retidas.length ? retidas.map((j) => `<div class="card row" style="border-left:5px solid #F76707" data-j="${j.id}" data-company="${j.company_id || ''}">
      <span style="flex:1 1 360px;display:flex;flex-direction:column;gap:6px"><strong style="font-size:16px">${esc(j.title)}, <span class="muted" style="font-weight:500">${esc(j.companies?.name || j.source_company || '')}, ${esc(j.city)}</span></strong>
      <span style="font-size:14px;line-height:1.55">${highlight(j.description, j.flags)}</span>
      <span style="font-size:13px;font-weight:600;color:#9A3412">${j.flags?.length ? 'Palavras de risco: ' + esc(j.flags.join(', ')) : 'Empresa ainda não aprovada'}</span></span>
      <span class="row" style="gap:8px"><button class="btn btn-dark btn-sm" data-publish>Publicar mesmo assim</button><button class="btn btn-danger btn-sm" data-refuse>Recusar</button><button class="btn btn-danger btn-sm" data-block>Recusar e bloquear empresa</button></span></div>`).join('') : '<p class="muted">Nenhuma vaga retida.</p>';
  $('#denuncias').innerHTML = den.length ? den.map((r) => `<div class="card row" data-r="${r.job_id}">
      <span style="flex:0 0 auto;background:${r.total > 1 ? '#9A3412' : '#FFEDD5'};color:${r.total > 1 ? '#fff' : '#9A3412'};font-family:var(--display);font-weight:800;font-size:20px;border-radius:12px;width:52px;height:52px;display:flex;align-items:center;justify-content:center">${r.total}</span>
      <span style="flex:1 1 320px;display:flex;flex-direction:column;gap:4px"><strong style="font-size:16px"><a href="../vacancia/${encodeURIComponent(r.slug)}/" target="_blank">${esc(r.title)}</a>, <span class="muted" style="font-weight:500">${esc(r.company || '')}</span></strong>
      <span style="font-size:14px">Motivo mais citado: ${esc(REASONS[r.top_reason] || '')}</span><span class="muted" style="font-size:13px">Primeira: ${new Date(r.first_at).toLocaleString('pt-BR')}, última: ${new Date(r.last_at).toLocaleString('pt-BR')}</span></span>
      <span class="row" style="gap:8px"><button class="btn btn-sm" style="background:#9A3412;color:#fff" data-remove>Retirar vaga</button><button class="btn btn-danger btn-sm" data-archive>Arquivar</button></span></div>`).join('') : '<p class="muted">Nenhuma denúncia aberta.</p>';
}

