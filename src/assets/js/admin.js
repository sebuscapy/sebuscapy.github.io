// Painel do Willian (em português)
import './noframe.js';
import { mfaState, mfaEnroll, mfaVerify, adminByRuc, session, signIn, signOut, isAdmin, adminCompanies, adminSetCompany, adminJobs, adminSetJob, adminAddDaily, adminReports, adminArchiveReports, adminSuspendCompanyOfJob, adminSuspended, adminLiftSuspension, adminAppeals, adminAnswerAppeal, adminStats, adminAllJobs, adminTakenDown, adminRestoreJob, jobTotals, jobStats, siteCountries } from './api.js';
import { AREAS } from './job-view.js';
import { cityCombobox, loadCities } from './cities.js';
import { CONFIG } from './config.js';
import { openStats, mapHTML } from './stats.js';
import { bindSalary, readSalary } from './salary.js';
import { mountCaptcha } from './captcha.js';
import PT from './pt.js';
import { $, $$, esc, toast, storage, isSuspended } from './lib.js';
import { canPost, linkedinPost } from './linkedin-post.js';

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

const CONTA = { pending: 'aguardando', approved: 'aprovada', rejected: 'recusada', blocked: 'bloqueada' };

// «Domínio igual ao site» só vale para um domínio próprio da empresa, comparado por inteiro.
const GRATIS = /^(gmail|hotmail|outlook|yahoo|live|msn|aol|icloud|proton|protonmail|ymail)\./;
const PUBLICO = /^((com|net|org|gov|edu|mil)\.)?[a-z]{2,3}$/;
function sameDomain(site, email) {
  try {
    const host = new URL(site).hostname.toLowerCase().replace(/^www\./, '');
    const mail = String(email).split('@')[1].toLowerCase();
    if (GRATIS.test(mail) || PUBLICO.test(mail) || PUBLICO.test(host)) return false;
    return host === mail || host.endsWith('.' + mail) || mail.endsWith('.' + host);
  } catch { return false; }
}

// Por que a vaga está esperando.
const motivos = (j) => [
  j.companies && j.companies.status !== 'approved' ? 'Empresa ainda não aprovada' : '',
  j.review_reason === 'edit' ? 'Alterada depois de publicada: confira o texto e o link' : '',
  j.review_reason === 'link' ? 'Primeiras vagas desta empresa com link externo: abra com cuidado e confira' : '',
  j.flags?.length ? 'Palavras de risco: ' + j.flags.join(', ') : '',
].filter(Boolean);

const when = (d) => (d === 'infinity' ? 'em definitivo' : `até ${new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`);
const punish = () => `<span style="display:flex;flex-wrap:wrap;gap:10px;flex:1 1 100%">
  <label class="f" style="font-size:13px;flex:0 1 220px">Suspender a empresa<select class="input" data-days><option value="0">Não suspender</option><option value="3">Por 3 dias</option><option value="7">Por 7 dias</option><option value="15">Por 15 dias</option><option value="30">Por 30 dias</option><option value="def">Em definitivo</option></select></label>
  <label class="f" style="font-size:13px;flex:1 1 260px">Motivo (a empresa vê)<input class="input" data-why maxlength="500" placeholder="Opcional"></label></span>`;

// Tira a vaga do ar e, se escolhido, suspende a empresa. Com suspensão, pede dois toques.
async function takeDown(button, card, jobId, status) {
  const days = card.querySelector('[data-days]').value;
  const why = card.querySelector('[data-why]').value.trim() || null;
  if (days !== '0' && !button.dataset.sure) {
    button.dataset.sure = '1'; button.dataset.label = button.textContent;
    button.textContent = `Toque de novo para suspender ${days === 'def' ? 'em definitivo' : `por ${days} dias`}`;
    return false;
  }
  await adminSetJob(jobId, { status, admin_note: why });
  const done = status === 'removed' ? 'Vaga retirada' : 'Vaga recusada';
  if (days === '0') toast(done);
  else toast((await adminSuspendCompanyOfJob(jobId, days === 'def' ? null : Number(days), why)) ? `${done} e empresa suspensa` : `${done} (não há empresa para suspender)`);
  return true;
}

let taken = [];
async function loadTaken() {
  taken = await adminTakenDown();
  $('#retiradas').innerHTML = taken.length ? taken.map((j) => {
    const c = j.companies || {};
    const susp = isSuspended(c);
    const forever = susp && c.suspended_until === 'infinity';
    const top = j.reports.length ? REASONS[[...j.reports].sort((x, y) => j.reports.filter((r) => r === y).length - j.reports.filter((r) => r === x).length)[0]] : '';
    return `<div class="card row" data-t="${j.id}" style="border-left:5px solid ${j.status === 'removed' ? '#9A3412' : '#F76707'}">
      <span style="flex:1 1 100%;display:flex;flex-direction:column;gap:6px">
        <strong style="font-size:16px">${esc(j.title)}, <span class="muted" style="font-weight:500">${esc(c.name || j.source_company || '')}, ${esc(j.city)}</span></strong>
        <span class="tags"><span class="tag ${j.status === 'removed' ? '' : 'tag-warn'}"${j.status === 'removed' ? ' style="background:#FEE2E2;color:#9A3412"' : ''}>${j.status === 'removed' ? 'Retirada' : 'Recusada'} em ${new Date(j.updated_at).toLocaleDateString('pt-BR')}</span>${susp ? `<span class="tag tag-violet">Empresa suspensa ${when(c.suspended_until)}</span>` : ''}</span>
        ${j.admin_note ? `<span style="font-size:14px">Motivo informado: ${esc(j.admin_note)}</span>` : ''}
        ${j.reports.length ? `<span class="muted" style="font-size:13px">Denúncias: ${j.reports.length}. Motivo mais citado: ${esc(top || '')}</span>` : ''}
        <details style="font-size:13px"><summary style="cursor:pointer">Ver o texto da vaga</summary><p style="white-space:pre-line">${esc(j.description)}</p></details>
        ${j.company_id && c.status !== 'approved' ? '<span class="muted" style="font-size:13px">A conta desta empresa não está aprovada: a vaga volta para “Aprovações”, e não direto para o site.</span>' : ''}
      </span>
      ${susp ? `<label class="check" style="flex:1 1 100%;font-size:14px"><input type="checkbox" data-lift-too ${forever ? 'checked disabled' : c.suspended_job_id === j.id ? 'checked' : ''}> Encerrar também a suspensão da empresa${forever ? ' (obrigatório: com suspensão definitiva a vaga não aparece)' : ''}</label>` : ''}
      <button type="button" class="btn btn-dark btn-sm" data-restore>Restaurar vaga</button></div>`;
  }).join('') : '<p class="muted">Nenhuma vaga recusada ou retirada.</p>';
}
// Restaurar pede dois toques.
async function restore(button, card) {
  if (!button.dataset.sure) { button.dataset.sure = '1'; button.textContent = 'Toque de novo para restaurar'; return false; }
  button.disabled = true;
  const job = taken.find((j) => j.id === card.dataset.t);
  const lift = !!card.querySelector('[data-lift-too]')?.checked;
  await adminRestoreJob(job, { lift });
  toast(lift ? 'Vaga restaurada e suspensão encerrada' : 'Vaga restaurada');
  return true;
}

document.addEventListener('change', (e) => {
  if (!e.target.matches('[data-days]')) return;
  const b = e.target.closest('[data-j],[data-r]').querySelector('[data-sure]');
  if (b) { b.textContent = b.dataset.label; delete b.dataset.sure; }
});

const STATUS = { published: 'Publicada', review: 'Em revisão', rejected: 'Recusada', removed: 'Retirada', expired: 'Vencida', closed: 'Encerrada' };
let allJobs = [];
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-stats]'); if (!b) return;
  openStats({ title: allJobs.find((j) => j.id === b.dataset.stats)?.title || '', load: () => jobStats(b.dataset.stats), lang: 'pt' });
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-linkedin]'); if (!b) return;
  const j = allJobs.find((x) => x.id === b.dataset.linkedin); if (!j) return;
  const text = linkedinPost(j, CONFIG.SITE_URL);
  try { await navigator.clipboard.writeText(text); toast('Texto copiado. Cole no LinkedIn e publique.'); }
  catch { window.prompt('Copie o texto abaixo e cole no LinkedIn:', text); }
});

document.addEventListener('click', async (e) => {
  const card = e.target.closest('[data-c],[data-j],[data-r],[data-a],[data-s],[data-t]'); if (!card) return;
  const b = e.target;
  try {
    if (b.matches('[data-approve]')) { await adminSetCompany(card.dataset.c, { status: 'approved', ruc_checked: card.querySelector('[data-ruc]').checked }); toast('Empresa aprovada'); }
    else if (b.matches('[data-reject]')) { await adminSetCompany(card.dataset.c, { status: 'rejected' }); toast('Empresa recusada'); }
    else if (b.matches('[data-publish]')) { await adminSetJob(card.dataset.j, { status: 'published' }); toast('Vaga publicada'); }
    else if (b.matches('[data-refuse]')) { if (!(await takeDown(b, card, card.dataset.j, 'rejected'))) return; }
    else if (b.matches('[data-remove]')) { if (!(await takeDown(b, card, card.dataset.r, 'removed'))) return; await adminArchiveReports(card.dataset.r); }
    else if (b.matches('[data-archive]')) { await adminArchiveReports(card.dataset.r); toast('Denúncia arquivada'); }
    else if (b.matches('[data-accept],[data-deny]')) {
      const accept = b.matches('[data-accept]');
      await adminAnswerAppeal(card.dataset.a, accept, card.querySelector('[data-answer]').value.trim() || null);
      toast(accept ? 'Recurso aceito' : 'Recurso negado');
    }
    else if (b.matches('[data-restore]')) { if (!(await restore(b, card))) return; }
    else if (b.matches('[data-lift]')) {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toque de novo para encerrar'; return; }
      await adminLiftSuspension(card.dataset.s); toast('Suspensão encerrada');
    }
    else return;
    loadAll();
  } catch (err) { b.disabled = false; toast('Não foi possível salvar: ' + (err.message || 'erro')); }
});

// Vaga da busca diária
const py = await loadCities();
$('#d-area').innerHTML = AREAS.map((a) => `<option>${esc(a)}</option>`).join('');
cityCombobox($('#d-city'), { root: '../' });
bindSalary($('#f-daily'), (es) => PT[es] ?? es);
$('#f-daily').addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const city = py.ALL.find((x) => x.name === d.city.trim());
  if (!city) { $('#m-daily').innerHTML = '<div class="alert alert-err">Escolha a cidade da lista.</div>'; return; }
  const pay = readSalary(e.target);
  if (pay.error) { $('#m-daily').innerHTML = `<div class="alert alert-err">${esc(PT[pay.error] ?? pay.error)}</div>`; return; }
  const isMail = /@/.test(d.apply) && !/^https?:/.test(d.apply);
  try {
    await adminAddDaily({ title: d.title, source_company: d.source_company || null, area: d.area, city: city.name, department: city.dept === py.CAPITAL ? null : city.dept, modality: d.modality, documents: d.documents, ...pay.values, source_name: d.source_name, source_url: d.source_url, apply_url: isMail ? null : d.apply, apply_email: isMail ? d.apply : null, description: d.description, wants_portuguese: !!d.wants_portuguese, expires_at: new Date(Date.now() + (+d.days || 20) * 86400000).toISOString() });
    e.target.reset(); $('#m-daily').innerHTML = '<div class="alert alert-ok">Vaga publicada. Ela aparece no site agora e ganha página no Google em até 30 minutos.</div>';
  } catch (err) { $('#m-daily').innerHTML = `<div class="alert alert-err">Não foi possível publicar: ${esc(err.message || '')}</div>`; }
});

async function loadStats() {
  const s = await adminStats();
  siteCountries().then(async (rows) => { $('#mapa').innerHTML = await mapHTML(rows, 'pt', { label: 'Visitas' }); }).catch(() => { $('#mapa').innerHTML = '<p class="muted">Não foi possível carregar o mapa.</p>'; });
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
// Segundo fator: pedir o código de quem já ativou; oferecer a ativação a quem ainda não ativou.
let novoFator = null;
function showMfa() {
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  $('#mfa-aviso').hidden = true;
  $('#mfa').hidden = false;
  $('#mfa-novo').hidden = !novoFator;
  if (novoFator) { $('#mfa-qr').src = novoFator.qr; $('#mfa-chave').textContent = novoFator.secret; }
  $('#f-mfa').code.focus();
}
$('#f-mfa').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button.btn-dark'); btn.disabled = true;
  try { await mfaVerify(e.target.code.value.trim(), novoFator?.id); location.reload(); }
  catch (err) { btn.disabled = false; $('#m-mfa').innerHTML = '<div class="alert alert-err">Código não aceito. Confira o relógio do celular e digite o código atual.</div>'; e.target.code.select(); }
});
$('#mfa-voltar').addEventListener('click', () => location.reload());
$$('[data-mfa-ativar]').forEach((b) => b.addEventListener('click', async () => {
  b.disabled = true;
  try { novoFator = await mfaEnroll(); showMfa(); }
  catch (err) { toast('Não foi possível iniciar: ' + (err.message || 'erro')); }
  finally { b.disabled = false; }
}));

$('#turnstile').textContent = CONFIG.TURNSTILE_SITE_KEY ? 'Ligada no cadastro, no login das empresas e neste painel.' : 'Ainda não configurada (falta a chave do Cloudflare Turnstile).';

if (!(await session())) {
  $('#sair').hidden = true;
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  $('#login').hidden = false;
  const captcha = mountCaptcha($('#captcha'));
  $('#f-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const erro = (msg) => { $('#m-login').innerHTML = `<div class="alert alert-err">${msg}</div>`; };
    const FALHOU = 'A verificação de segurança falhou. Recarregue a página ou tente no Chrome ou no Edge.';
    if (captcha.missing()) {
      const falhou = captcha.failed();
      erro(falhou ? FALHOU : 'Aguarde a verificação de segurança e tente de novo.');
      if (falhou) captcha.reset();
      return;
    }
    try { await signIn(e.target.email.value, e.target.password.value, captcha.token()); location.reload(); }
    catch (err) { captcha.reset(); erro(/captcha/i.test(String(err?.message)) ? FALHOU : 'E-mail ou senha incorretos.'); }
  });
} else if ((await mfaState()).askCode) {
  $('#contenido').closest('.app').classList.add('com-sessao');
  showMfa();
} else if (!(await isAdmin())) {
  $('#contenido').closest('.app').classList.add('com-sessao');
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  $('#contenido').insertAdjacentHTML('afterbegin', '<div class="alert alert-err">Esta conta não é de administrador.</div>');
} else {
  $('#contenido').closest('.app').classList.remove('sem-acesso');
  storage('sebuscapy-admin', '1');
  const { hasFactor } = await mfaState();
  $('#mfa-aviso').hidden = hasFactor;
  $('#mfa-estado').textContent = hasFactor ? 'Ativo: além da senha, o painel pede o código do celular.' : 'Desativado: só a senha protege o painel.';
  $('#mfa-botao').hidden = hasFactor;
  await loadAll();
}

async function loadVagas() {
  const [jobs, totals] = await Promise.all([adminAllJobs(), jobTotals()]);
  allJobs = jobs;
  $('#vagas').innerHTML = jobs.length ? jobs.map((j) => `<div class="card row">
      <span style="flex:1 1 260px;display:flex;flex-direction:column;gap:3px"><strong style="font-size:16px">${esc(j.title)}</strong><span class="muted" style="font-size:13px">${esc(j.companies?.name || j.source_company || '')}, ${esc(j.city)}. ${esc(STATUS[j.status] || j.status)}</span></span>
      <span style="font-size:14px">Leituras: <b>${Number(totals[j.id]?.views || 0)}</b></span><span style="font-size:14px">Candidatar: <b>${Number(totals[j.id]?.applies || 0)}</b></span>
      <span class="row" style="gap:8px"><button type="button" class="btn btn-line btn-sm" data-stats="${j.id}">Ver estatísticas</button>${canPost(j) ? `<button type="button" class="btn btn-dark btn-sm" data-linkedin="${j.id}">Post para LinkedIn</button>` : ''}</span></div>`).join('') : '<p class="muted">Nenhuma vaga ainda.</p>';
}

async function loadAll() {
  loadTaken().catch(() => { $('#retiradas').innerHTML = '<p class="muted">Não foi possível carregar as vagas.</p>'; });
  loadVagas().catch(() => { $('#vagas').innerHTML = '<p class="muted">Não foi possível carregar as vagas.</p>'; });
  const [contas, retidas, den, recursos, suspensas] = await Promise.all([adminCompanies('pending'), adminJobs('review'), adminReports(), adminAppeals(), adminSuspended()]);
  $('#b-rec').textContent = recursos.length;
  $('#recursos').innerHTML = recursos.length ? recursos.map((r) => {
    const c = r.companies || {};
    const alvo = r.job_id ? `Vaga ${r.jobs?.status === 'rejected' ? 'recusada' : 'retirada'}: ${r.jobs?.title || ''}` : isSuspended(c) ? `Suspensão ${when(c.suspended_until)}` : c.status === 'blocked' ? 'Conta bloqueada' : c.status === 'rejected' ? 'Conta recusada' : 'Suspensão já encerrada';
    const motivo = r.job_id ? r.jobs?.admin_note : c.suspension_reason;
    return `<div class="card row" data-a="${r.id}" style="border-left:5px solid #7048E8">
      <span style="flex:1 1 100%;display:flex;flex-direction:column;gap:6px"><strong style="font-size:16px">${esc(c.name || '')}</strong><span class="tag tag-violet" style="align-self:flex-start">${esc(alvo)}</span>
      ${motivo ? `<span class="muted" style="font-size:13px">Motivo informado: ${esc(motivo)}</span>` : ''}
      <span style="font-size:14px;line-height:1.55;white-space:pre-line">${esc(r.message)}</span>
      ${r.jobs ? `<details style="font-size:13px"><summary style="cursor:pointer">Ver o texto da vaga</summary><p style="white-space:pre-line">${esc(r.jobs.description)}</p></details>` : ''}
      <span class="muted" style="font-size:13px">Enviado em ${new Date(r.created_at).toLocaleString('pt-BR')}</span></span>
      <label class="f" style="flex:1 1 100%;font-size:13px">Sua resposta (a empresa vê)<input class="input" data-answer maxlength="1000" placeholder="Opcional"></label>
      <span class="row" style="gap:8px"><button class="btn btn-dark btn-sm" data-accept>Aceitar e desfazer</button><button class="btn btn-danger btn-sm" data-deny>Negar</button>
      <a class="btn btn-wa btn-sm" href="https://wa.me/${String(c.whatsapp || '').replace(/[^0-9]/g, '')}" target="_blank" rel="noopener">Chamar no WhatsApp</a></span></div>`;
  }).join('') : '<p class="muted">Nenhum recurso esperando resposta.</p>';
  $('#suspensas').innerHTML = suspensas.length ? suspensas.map((c) => `<div class="card row" data-s="${c.id}">
      <span style="flex:1 1 320px;display:flex;flex-direction:column;gap:4px"><strong style="font-size:16px">${esc(c.name)}</strong><span style="font-size:14px">Sem publicar ${when(c.suspended_until)}</span>${c.suspension_reason ? `<span class="muted" style="font-size:13px">${esc(c.suspension_reason)}</span>` : ''}</span>
      <button class="btn btn-line btn-sm" data-lift>Encerrar suspensão</button></div>`).join('') : '<p class="muted">Nenhuma empresa suspensa.</p>';
  $('#b-aprov').textContent = contas.length + retidas.length;
  $('#b-den').textContent = den.length;
  const mesmoRuc = await adminByRuc(contas.map((c) => c.ruc)).catch(() => []);
  $('#contas').innerHTML = contas.length ? contas.map((c) => {
    const corp = sameDomain(c.website, c.contact_email);
    const outras = mesmoRuc.filter((x) => x.ruc === c.ruc && x.id !== c.id);
    const wa = String(c.whatsapp).replace(/[^0-9]/g, '');
    return `<div class="card row" data-c="${c.id}"><span style="flex:1 1 320px;display:flex;flex-direction:column;gap:5px">
      <strong style="font-size:16px">${esc(c.name)}</strong>
      <span style="font-size:14px">RUC ${esc(c.ruc)}, ${esc(c.city)}, ${esc(c.contact_email)}, WhatsApp ${esc(c.whatsapp)}${c.website ? `, <a href="${esc(c.website)}" target="_blank" rel="noopener">${esc(c.website)}</a>` : ''}</span>
      <span class="muted" style="font-size:13px">Recrutador(a): ${esc(c.recruiter_name)}${c.industry ? `, ${esc(c.industry)}` : ''}</span>
      <span class="tags"><span class="tag ${corp ? 'tag-ok' : 'tag-warn'}">${corp ? 'Domínio igual ao site' : 'E-mail não corporativo'}</span>${outras.length ? `<span class="tag tag-orange">Mesmo RUC em outra conta: ${esc(outras.map((x) => `${x.name} (${CONTA[x.status] || x.status})`).join(', '))}</span>` : ''}${isSuspended(c) ? `<span class="tag tag-orange">RUC com suspensão ativa (${esc(when(c.suspended_until))})</span>` : ''}<label class="check" style="font-size:13px"><input type="checkbox" data-ruc ${c.ruc_checked ? 'checked' : ''}> RUC conferido</label></span></span>
      <span class="row" style="gap:8px"><a class="btn btn-line btn-sm" href="https://www.dnit.gov.py" target="_blank" rel="noopener">Consultar RUC (DNIT)</a>
      <a class="btn btn-wa btn-sm" href="https://wa.me/${wa}?text=${encodeURIComponent(`Olá ${c.recruiter_name}! Aqui é do Se Busca PY. Recebemos o cadastro da empresa ${c.name} e queremos confirmar os dados para aprovar a conta.`)}" target="_blank" rel="noopener">Chamar no WhatsApp</a>
      <button class="btn btn-dark btn-sm" data-approve>Aprovar</button><button class="btn btn-danger btn-sm" data-reject>Recusar</button></span></div>`;
  }).join('') : '<p class="muted">Nenhuma conta esperando aprovação.</p>';
  $('#retidas').innerHTML = retidas.length ? retidas.map((j) => `<div class="card row" style="border-left:5px solid #F76707" data-j="${j.id}" data-company="${j.company_id || ''}">
      <span style="flex:1 1 360px;display:flex;flex-direction:column;gap:6px"><strong style="font-size:16px">${esc(j.title)}, <span class="muted" style="font-weight:500">${esc(j.companies?.name || j.source_company || '')}, ${esc(j.city)}</span></strong>
      <span style="font-size:14px;line-height:1.55;white-space:pre-line">${highlight(j.description, j.flags)}</span>
      ${j.requirements ? `<span style="font-size:14px;line-height:1.55;white-space:pre-line"><strong>Requisitos:</strong> ${highlight(j.requirements, j.flags)}</span>` : ''}
      <span style="font-size:13px;word-break:break-all">Candidatura: ${[j.apply_url ? `<a href="${esc(j.apply_url)}" target="_blank" rel="noopener noreferrer">${esc(j.apply_url)}</a>` : '', esc(j.apply_email || '')].filter(Boolean).join(' · ')}</span>
      <span style="font-size:13px;font-weight:600;color:#9A3412">${esc(motivos(j).join('. '))}</span></span>
      ${punish()}<span class="row" style="gap:8px"><button class="btn btn-dark btn-sm" data-publish>Publicar mesmo assim</button><button class="btn btn-danger btn-sm" data-refuse>Recusar</button></span></div>`).join('') : '<p class="muted">Nenhuma vaga retida.</p>';
  $('#denuncias').innerHTML = den.length ? den.map((r) => `<div class="card row" data-r="${r.job_id}">
      <span style="flex:0 0 auto;background:${r.total > 1 ? '#9A3412' : '#FFEDD5'};color:${r.total > 1 ? '#fff' : '#9A3412'};font-family:var(--display);font-weight:800;font-size:20px;border-radius:12px;width:52px;height:52px;display:flex;align-items:center;justify-content:center">${r.total}</span>
      <span style="flex:1 1 320px;display:flex;flex-direction:column;gap:4px"><strong style="font-size:16px"><a href="../vacancia/${encodeURIComponent(r.slug)}/" target="_blank" rel="noopener">${esc(r.title)}</a>, <span class="muted" style="font-weight:500">${esc(r.company || '')}</span></strong>
      <span style="font-size:14px">Motivo mais citado: ${esc(REASONS[r.top_reason] || '')}</span><span class="muted" style="font-size:13px">Primeira: ${new Date(r.first_at).toLocaleString('pt-BR')}, última: ${new Date(r.last_at).toLocaleString('pt-BR')}</span></span>
      ${punish()}<span class="row" style="gap:8px"><button class="btn btn-sm" style="background:#9A3412;color:#fff" data-remove>Retirar vaga</button><button class="btn btn-line btn-sm" data-archive>Arquivar denúncia</button></span></div>`).join('') : '<p class="muted">Nenhuma denúncia aberta.</p>';
}

