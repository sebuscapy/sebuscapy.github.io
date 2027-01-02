// Painel da equipe (em português)
import { motivosRetida, motivoRobo } from './admin-motivos.js';
import './noframe.js';
import { updatePassword, mfaState, mfaEnroll, mfaVerify, adminByRuc, session, signIn, signOut, adminCompanies, adminAutoCompanies, adminAutoCompany, adminDnit, adminSetCompany, adminJobs, adminSetJob, adminAddDaily, adminReports, adminArchiveReports, adminSuspendCompanyOfJob, adminSuspended, adminLiftSuspension, adminAppeals, adminAnswerAppeal, adminTakenDown, adminRestoreJob, myRole, claimInvite, staffMembership, adminAccounts, adminReset2fa, adminConfirmEmail, adminBlock, adminDeleteAccount, adminSendReset, staffList, staffSet, staffRemove, staffSignUp, resetPassword, myEmailNotices, setMyEmailNotices, adminTakedowns, adminTakedownRestore, adminTakedownClose, adminBlocks, adminBlockAdd, adminBlockDelete, adminRobo, adminRoboBuscar, adminRoboEstado, adminRoboRegra, adminContatos, adminContatoStatus, adminDuvidaResolvida, adminDuvidaOrientar, adminChatIA, adminChatIARevisar, adminChatIAAtivar, adminNewsletter } from './api.js';
import { AREAS, waNumber, safeHref } from './job-view.js';
import { cityCombobox, loadCities } from './cities.js';
import { CONFIG } from './config.js';
import { loadInicio, loadResultados, loadRelatorio, loadLinkedin, loadLinks } from './admin-resultados.js';
import { loadEstrategicos } from './admin-estrategicos.js';
import { bindSalary, readSalary } from './salary.js';
import { mountCaptcha } from './captcha.js';
import PT from './pt.js';
import { $, $$, esc, toast, isSuspended } from './lib.js';
import { mantenerSesion } from './cookies.js';
import { vazada } from './senha.js';
import { loadVagas } from './admin-vagas.js';

const REASONS = ['Pediram dinheiro, depósito ou curso pago', 'A empresa não existe ou não responde', 'Informação falsa ou enganosa', 'Requisitos discriminatórios', 'Outro motivo', 'A vaga já fechou', 'Dados errados (cidade, salário, contato)'];
document.documentElement.lang = 'pt-BR';

// Papéis da equipe. O analista não mexe em empresas: os botões marcados com data-so="gestor" somem para ele.
const PAPEL = { superadmin: 'Superadministrador', admin: 'Administrador', analista: 'Analista' };
let papel = null;
const gestor = () => papel === 'superadmin' || papel === 'admin';
document.head.insertAdjacentHTML('beforeend', '<style>body[data-papel=analista] [data-so=gestor]{display:none!important}</style>');

// No celular o menu fica recolhido numa barra: mostra a aba atual, o total de pendências e o botão que abre a lista.
const menu = (abre) => { $('.app .sidebar').classList.toggle('aberto', abre); $('#menu-abrir').setAttribute('aria-expanded', String(abre)); };
$('#menu-abrir').addEventListener('click', () => menu(!$('.app .sidebar').classList.contains('aberto')));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.app .sidebar').classList.contains('aberto')) { menu(false); $('#menu-abrir').focus(); } });
document.addEventListener('click', (e) => { if (!e.target.closest('.sidebar')) menu(false); });
const ABAS = $$('[data-tab]').map((b) => b.dataset.tab);
function tab(name, { historico = true } = {}) {
  // Cada aba entra no histórico: o «voltar» do navegador anda dentro do painel em vez de sair dele.
  if (historico && location.hash !== `#${name}`) history.pushState(null, '', `${location.pathname}${location.search}#${name}`);
  $('#volta-inicio').hidden = name === 'inicio';
  $$('[data-tab]').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false'));
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
  if (name === 'inicio') loadInicio();
  if (name === 'res') loadResultados();
  if (name === 'rel') loadRelatorio();
  if (name === 'est') loadEstrategicos();
  if (name === 'li') loadLinkedin();
  if (name === 'links') loadLinks();
  $('#menu-aba').textContent = $(`[data-tab=${name}]`).firstChild.textContent.trim();
  menu(false);
  if (name === 'contas') loadContas();
  if (name === 'chat') loadChat().catch(() => { $('#contatos').innerHTML = '<p class="muted">Não foi possível carregar.</p>'; });
  if (name === 'sis') loadBoletim().catch(() => { $('#boletim-resumo').textContent = 'Não foi possível carregar.'; });
  if (name === 'robo') loadRobo().catch(() => { $('#robo-execucoes').innerHTML = '<p class="muted">Não foi possível carregar.</p>'; });
}
const mostra = () => window.scrollTo(0, 0);
$$('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab(b.dataset.tab); mostra(); }));
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ir]');
  if (!b || !papel) return; // sem entrar, o logo só recarrega a página do painel
  e.preventDefault();
  $('#d-detalhe')?.close(); $('#d-editar').close();
  tab(b.dataset.ir); mostra();
});
const abaDoEndereco = () => { const n = location.hash.slice(1); return ABAS.includes(n) && (n !== 'contas' || gestor()) ? n : 'inicio'; };
window.addEventListener('popstate', () => { if (papel) { $('#d-detalhe')?.close(); $('#d-editar').close(); tab(abaDoEndereco(), { historico: false }); } });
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

// O que a lista oficial da DNIT diz do RUC (atualizada uma vez por mês, só empresas).
const ESTADO_RUC = { ACTIVO: 'ativo', 'SUSPENSION TEMPORAL': 'suspenso temporariamente', CANCELADO: 'cancelado', 'CANCELADO DEFINITIVO': 'cancelado em definitivo', BLOQUEADO: 'bloqueado' };
function tagDnit(d) {
  if (!d) return '';
  if (!d.nombre) return '<span class="tag tag-warn">RUC fora da lista de empresas da DNIT (pode ser de pessoa física ou novo)</span>';
  const ativo = d.estado === 'ACTIVO';
  return `<span class="tag ${ativo && d.parecido ? 'tag-ok' : ativo ? 'tag-warn' : 'tag-orange'}">DNIT: ${esc(d.nombre)}, ${esc(ESTADO_RUC[d.estado] || d.estado)}${d.parecido ? '' : '. Nome diferente do cadastro'}</span>`;
}

const when = (d) => (d === 'infinity' ? 'em definitivo' : `até ${new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`);
const punish = () => `<span data-so="gestor" style="display:flex;flex-wrap:wrap;gap:10px;flex:1 1 100%">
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
  await adminSetJob(jobId, !why && card.dataset.nota ? { status } : { status, admin_note: why });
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
        ${j.admin_note ? `<span style="font-size:14px">Motivo: ${esc(motivoRobo(j.admin_note) || j.admin_note)}</span>` : ''}
        ${j.reports.length ? `<span class="muted" style="font-size:13px">Denúncias: ${j.reports.length}. Motivo mais citado: ${esc(top || '')}</span>` : ''}
        <details style="font-size:13px"><summary style="cursor:pointer">Ver o texto da vaga</summary><p style="white-space:pre-line">${esc(j.description)}</p></details>
        ${j.company_id && c.status !== 'approved' ? '<span class="muted" style="font-size:13px">A conta desta empresa não está aprovada: a vaga volta para “Aprovações”, e não direto para o site.</span>' : ''}
      </span>
      ${susp ? `<label class="check" data-so="gestor" style="flex:1 1 100%;font-size:14px"><input type="checkbox" data-lift-too ${forever ? 'checked disabled' : c.suspended_job_id === j.id ? 'checked' : ''}> Encerrar também a suspensão da empresa${forever ? ' (obrigatório: com suspensão definitiva a vaga não aparece)' : ''}</label>` : ''}
      <button type="button" class="btn btn-dark btn-sm" data-restore>Restaurar vaga</button></div>`;
  }).join('') : '<p class="muted">Nenhuma vaga recusada ou retirada.</p>';
}
// Restaurar pede dois toques.
async function restore(button, card) {
  if (!button.dataset.sure) { button.dataset.sure = '1'; button.textContent = 'Toque de novo para restaurar'; return false; }
  button.disabled = true;
  const job = taken.find((j) => j.id === card.dataset.t);
  const lift = gestor() && !!card.querySelector('[data-lift-too]')?.checked;
  await adminRestoreJob(job, { lift });
  toast(lift ? 'Vaga restaurada e suspensão encerrada' : 'Vaga restaurada');
  return true;
}

document.addEventListener('change', (e) => {
  if (!e.target.matches('[data-days]')) return;
  const b = e.target.closest('[data-j],[data-r]').querySelector('[data-sure]');
  if (b) { b.textContent = b.dataset.label; delete b.dataset.sure; }
});

document.addEventListener('click', async (e) => {
  const card = e.target.closest('[data-c],[data-auto],[data-j],[data-r],[data-a],[data-s],[data-t]'); if (!card) return;
  const b = e.target;
  try {
    if (b.matches('[data-approve]')) { await adminSetCompany(card.dataset.c, { status: 'approved', ruc_checked: card.querySelector('[data-ruc]').checked }); toast('Empresa aprovada. As vagas sem pendência saíram junto, e ela recebe um e-mail'); }
    else if (b.matches('[data-auto-ok]')) { await adminAutoCompany(card.dataset.auto, true); toast('Empresa conferida: as vagas dela saem direto'); }
    else if (b.matches('[data-auto-voltar]')) {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toque de novo para voltar'; return; }
      await adminAutoCompany(card.dataset.auto, false); toast('A empresa voltou para a fila de aprovação');
    }
    else if (b.matches('[data-reject]')) { const why = card.querySelector('[data-why-conta]').value.trim(); await adminSetCompany(card.dataset.c, { status: 'rejected', ...(why ? { suspension_reason: why } : {}) }); toast('Empresa recusada. Ela recebe um e-mail'); }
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
  // Só um número de contato: vira o WhatsApp da vaga (a pessoa escreve a própria mensagem).
  const wa = !isMail && !/^https?:/i.test(d.apply.trim()) ? waNumber(d.apply) : null;
  if (!isMail && !wa && !/^https?:\/\//i.test(d.apply.trim())) { $('#m-daily').innerHTML = '<div class="alert alert-err">Candidatura: use um link (https://...), um e-mail ou um número de WhatsApp.</div>'; return; }
  try {
    await adminAddDaily({ title: d.title, source_company: d.source_company || null, area: d.area, city: city.name, department: city.dept === py.CAPITAL ? null : city.dept, modality: d.modality, documents: d.documents, ...pay.values, source_name: d.source_name, source_url: d.source_url, apply_url: isMail || wa ? null : d.apply, apply_email: isMail ? d.apply : null, apply_whatsapp: wa, description: d.description, wants_portuguese: !!d.wants_portuguese, expires_at: new Date(Date.now() + (+d.days || 20) * 86400000).toISOString() });
    e.target.reset(); $('#m-daily').innerHTML = '<div class="alert alert-ok">Vaga publicada. Ela aparece no site agora e ganha página no Google em até 30 minutos.</div>';
  } catch (err) { $('#m-daily').innerHTML = `<div class="alert alert-err">Não foi possível publicar: ${esc(err.message || '')}</div>`; }
});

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

// O link do e-mail de senha nova chega com ?nueva=1. Com o código do celular ativo, a senha só muda depois do código.
const q = new URLSearchParams(location.search), chegada = location.hash;
const novaSenha = q.has('nueva') || /type=recovery/.test(chegada);

if (!(await session())) {
  $('#sair').hidden = true;
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  $('#login').hidden = false;
  const captcha = mountCaptcha($('#captcha'));
  const f = $('#f-login');
  const erro = (msg) => { $('#m-login').innerHTML = `<div class="alert alert-err">${msg}</div>`; };
  const ok = (msg) => { $('#m-login').innerHTML = `<div class="alert alert-ok">${msg}</div>`; };
  const FALHOU = 'A verificação de segurança falhou. Recarregue a página ou tente no Chrome ou no Edge.';
  const semCaptcha = () => {
    if (!captcha.missing()) return false;
    const falhou = captcha.failed();
    erro(falhou ? FALHOU : 'Aguarde a verificação de segurança e tente de novo.');
    if (falhou) captcha.reset();
    return true;
  };
  if (q.get('conta') === 'outra') erro('Esta conta não é da equipe do site.');
  else if (novaSenha || /error_code=/.test(chegada)) erro('O link venceu ou já foi usado. Digite o seu e-mail e toque em “Esqueci a senha” para receber outro.');
  let convite = false;
  $('#b-convite').addEventListener('click', () => {
    convite = !convite;
    $('#t-convite').hidden = !convite;
    $('#b-login').textContent = convite ? 'Criar meu acesso' : 'Entrar';
    $('#b-convite').textContent = convite ? 'Voltar para Entrar' : 'Primeiro acesso (recebi convite)';
    f.querySelector('h1').textContent = convite ? 'Primeiro acesso' : 'Entrar no painel';
    f.password.autocomplete = convite ? 'new-password' : 'current-password';
    $('#m-login').innerHTML = '';
  });
  $('#b-esqueci').addEventListener('click', async () => {
    const email = f.email.value.trim();
    if (!f.email.checkValidity() || !email) { erro('Digite o seu e-mail no campo acima e toque de novo em “Esqueci a senha”.'); f.email.focus(); return; }
    if (semCaptcha()) return;
    try { await resetPassword(email, captcha.token(), 'admin/'); ok('Se o e-mail tiver conta, chega um link para escolher uma senha nova. Olhe também o spam.'); }
    catch (err) { erro(/captcha/i.test(String(err?.message)) ? FALHOU : 'Não foi possível enviar agora. Tente de novo em alguns minutos.'); }
    captcha.reset();
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (semCaptcha()) return;
    if (convite) {
      if (f.password.value.length < 8) { erro('Use uma senha com 8 caracteres ou mais.'); return; }
      if (await vazada(f.password.value)) { erro('Essa senha já apareceu em vazamentos de outros sites e é fácil de adivinhar. Escolha outra.'); return; }
      try {
        const r = await staffSignUp(f.email.value.trim(), f.password.value, captcha.token());
        if (r.needsConfirm) { ok('Pronto. Abra o e-mail que enviamos e toque no link de confirmação. Depois entre aqui com o e-mail e a senha.'); captcha.reset(); }
        else location.reload();
      } catch (err) {
        captcha.reset();
        const m = String(err?.message || '');
        erro(err?.code === 'email_taken' || /registered|already/i.test(m) ? 'Este e-mail já tem conta. Use “Entrar” ou “Esqueci a senha”.' : /captcha/i.test(m) ? FALHOU : /password/i.test(m) ? 'Senha fraca. Use 8 caracteres ou mais, com letras e números.' : 'Não foi possível criar o acesso. Tente de novo.');
      }
      return;
    }
    try { await signIn(f.email.value, f.password.value, captcha.token()); mantenerSesion(f.mantener.checked); location.reload(); }
    catch (err) { captcha.reset(); erro(/captcha/i.test(String(err?.message)) ? FALHOU : 'E-mail ou senha incorretos.'); }
  });
} else if ((await mfaState()).askCode) {
  $('#contenido').closest('.app').classList.add('com-sessao');
  showMfa();
} else if (novaSenha) {
  $('#contenido').closest('.app').classList.add('com-sessao');
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  $('#nova-senha').hidden = false;
  $('#f-nova').addEventListener('submit', async (e) => {
    e.preventDefault();
    const senha = e.target.password.value, btn = e.target.querySelector('button');
    const erro = (msg) => { btn.disabled = false; $('#m-nova').innerHTML = `<div class="alert alert-err">${msg}</div>`; };
    if (senha.length < 8 || !/[A-Za-zÀ-ÿ]/.test(senha) || !/[0-9]/.test(senha)) { erro('Use 8 caracteres ou mais, com letras e números.'); return; }
    btn.disabled = true;
    if (await vazada(senha)) { erro('Essa senha já apareceu em vazamentos de outros sites e é fácil de adivinhar. Escolha outra.'); return; }
    try { await updatePassword(senha); location.replace('./'); }
    catch (err) { erro(err?.code === 'same_password' ? 'Essa já é a sua senha atual. Escolha outra ou volte ao início do painel.' : 'Não foi possível salvar. Peça outro link em “Esqueci a senha” e tente de novo.'); }
  });
} else if (!(papel = (await claimInvite().catch(() => null), await myRole()))) {
  $('#contenido').closest('.app').classList.add('com-sessao');
  $$('[data-panel]').forEach((p) => { p.hidden = true; });
  let daEquipe; try { daEquipe = await staffMembership(); } catch { daEquipe = undefined; }
  if (daEquipe) {
    // Da equipe, mas sem o código do celular: é obrigatório antes de usar o painel.
    try {
      novoFator = await mfaEnroll();
      showMfa();
      $('#mfa-novo').insertAdjacentHTML('afterbegin', '<div class="alert alert-warn"><strong>O código do celular é obrigatório para a equipe.</strong> Ative agora para entrar no painel.</div>');
      const sair = $('#mfa-voltar').cloneNode(true); // sem o «Voltar» antigo: aqui o botão sai da conta
      sair.textContent = 'Sair';
      $('#mfa-voltar').replaceWith(sair);
      sair.addEventListener('click', async () => { sair.disabled = true; await signOut(); location.reload(); });
    } catch (err) { $('#contenido').insertAdjacentHTML('afterbegin', `<div class="alert alert-err">Não foi possível iniciar a ativação do código: ${esc(err.message || 'erro')}. Recarregue a página.</div>`); }
  } else if (daEquipe === undefined) {
    $('#contenido').insertAdjacentHTML('afterbegin', '<div class="alert alert-err">Não foi possível conferir a sua conta agora. Recarregue a página.</div>');
  } else {
    await signOut(); location.replace('./?conta=outra'); // conta de empresa: sai daqui, sem ser levada ao painel dela
  }
} else {
  $('#contenido').closest('.app').classList.remove('sem-acesso');
  document.body.dataset.papel = papel;
  $('#papel').hidden = false;
  $('#papel').textContent = `Você entrou como ${PAPEL[papel] || papel}`;
  $$('[data-tab][data-so=gestor]').forEach((b) => { b.hidden = !gestor(); });
  const { hasFactor } = await mfaState();
  $('#mfa-aviso').hidden = hasFactor;
  $('#mfa-estado').textContent = hasFactor ? 'Ativo: além da senha, o painel pede o código do celular.' : 'Desativado: só a senha protege o painel.';
  $('#mfa-botao').hidden = hasFactor;
  carregarAvisos();
  tab(abaDoEndereco(), { historico: false });
  await loadAll();
}

// ---------- Avisos por e-mail (cada pessoa liga ou desliga os seus) ----------
async function carregarAvisos() {
  const caixa = $('#avisos-email'), estado = $('#avisos-estado');
  const mostra = (on) => { caixa.checked = on; estado.textContent = on ? 'Ligado: você recebe os avisos.' : 'Desligado: você não recebe os avisos.'; };
  try { mostra((await myEmailNotices()) !== false); caixa.disabled = false; }
  catch { estado.textContent = 'Não foi possível ler a sua preferência. Recarregue a página.'; return; }
  caixa.addEventListener('change', async () => {
    caixa.disabled = true;
    try { mostra(await setMyEmailNotices(caixa.checked)); }
    catch { caixa.checked = !caixa.checked; estado.textContent = 'Não foi possível salvar. Tente de novo.'; }
    caixa.disabled = false;
  });
}

// ---------- Contas e equipe (superadmin e administrador) ----------
let contas = [], meuEmail = '', captchaContas = null;
const dataBR = (d) => (d ? new Date(d).toLocaleDateString('pt-BR') : 'nunca');
const ST_EMPRESA = { pending: 'empresa aguardando aprovação', approved: 'empresa aprovada', rejected: 'empresa recusada', blocked: 'empresa bloqueada' };
// Mesmas regras da base (can_manage_account): ninguém mexe na própria conta, só o superadmin mexe em contas da equipe.
const podeMexer = (a) => a.email !== meuEmail && (papel === 'superadmin' || (papel === 'admin' && !a.staff_role));

async function loadContas() {
  if (!gestor()) return;
  captchaContas ||= mountCaptcha($('#captcha-contas'));
  meuEmail ||= (await session())?.user?.email || '';
  $('#f-equipe').hidden = papel !== 'superadmin';
  const [lista, equipe] = await Promise.all([adminAccounts().catch((e) => { throw e; }), staffList().catch(() => [])]);
  contas = lista;
  $('#equipe').innerHTML = equipe.length ? equipe.map((p) => `<div class="row" data-staff="${esc(p.user_id || '')}" data-email="${esc(p.email)}" style="gap:10px;padding:10px 12px;border:1px solid var(--line, #E5E7EB);border-radius:12px">
      <span style="flex:1 1 240px;display:flex;flex-direction:column;gap:2px"><strong>${esc(p.email)}</strong><span class="muted" style="font-size:13px">${p.pending ? 'Convite: ainda não criou o acesso' : `Último acesso: ${dataBR(p.last_sign_in_at)}. Código do celular: ${p.has_2fa ? 'ativo' : 'não ativado'}`}</span></span>
      <span class="tag ${p.role === 'superadmin' ? 'tag-violet' : p.role === 'admin' ? 'tag-ok' : ''}">${esc(PAPEL[p.role] || p.role)}</span>
      ${papel === 'superadmin' && p.email !== meuEmail ? '<button type="button" class="btn btn-line btn-sm" data-tirar>Tirar da equipe</button>' : ''}</div>`).join('') : '<p class="muted">Ninguém na equipe ainda.</p>';
  renderContas();
}
function renderContas() {
  const q = ($('#busca-conta').value || '').trim().toLowerCase();
  const rows = contas.filter((a) => !q || `${a.email} ${a.company_name || ''}`.toLowerCase().includes(q));
  $('#contas-lista').innerHTML = rows.length ? rows.map((a) => {
    const pode = podeMexer(a);
    const eu = a.email === meuEmail;
    const tags = [
      a.staff_role ? `<span class="tag tag-violet">${esc(PAPEL[a.staff_role] || a.staff_role)}</span>` : '',
      a.company_name ? `<span class="tag ${a.company_status === 'approved' ? 'tag-ok' : 'tag-warn'}">${esc(a.company_name)}: ${esc(ST_EMPRESA[a.company_status] || a.company_status || '')}</span>` : (a.staff_role ? '' : '<span class="tag">Sem empresa</span>'),
      a.confirmed ? '' : '<span class="tag tag-warn">E-mail não confirmado</span>',
      a.has_2fa ? '<span class="tag">Código do celular ativo</span>' : '',
      a.blocked ? '<span class="tag" style="background:#FEE2E2;color:#9A3412">Bloqueada</span>' : '',
      eu ? '<span class="tag">Você</span>' : '',
    ].filter(Boolean).join('');
    const botoes = [
      a.has_2fa && (pode || (eu && papel === 'superadmin')) ? '<button type="button" class="btn btn-line btn-sm" data-acao="2fa">Tirar código do celular</button>' : '',
      pode && !a.confirmed ? '<button type="button" class="btn btn-line btn-sm" data-acao="confirmar">Confirmar e-mail</button>' : '',
      pode && a.confirmed && !a.blocked ? '<button type="button" class="btn btn-line btn-sm" data-acao="senha">Enviar link de nova senha</button>' : '',
      pode ? `<button type="button" class="btn btn-line btn-sm" data-acao="${a.blocked ? 'desbloquear' : 'bloquear'}">${a.blocked ? 'Desbloquear' : 'Bloquear acesso'}</button>` : '',
      pode && papel === 'superadmin' && !a.staff_role ? '<button type="button" class="btn btn-danger btn-sm" data-acao="apagar">Apagar conta</button>' : '',
    ].filter(Boolean).join('');
    return `<div class="card row" data-acc="${esc(a.user_id)}" style="gap:10px">
      <span style="flex:1 1 300px;display:flex;flex-direction:column;gap:5px"><strong style="font-size:16px;word-break:break-all">${esc(a.email)}</strong>
      <span class="tags">${tags}</span>
      <span class="muted" style="font-size:13px">Criada em ${dataBR(a.created_at)}. Último acesso: ${dataBR(a.last_sign_in_at)}.</span></span>
      ${botoes ? `<span class="row" style="gap:8px">${botoes}</span>` : ''}</div>`;
  }).join('') : '<p class="muted">Nenhuma conta encontrada.</p>';
}
$('#busca-conta').addEventListener('input', renderContas);

// Ações que não dá para desfazer sozinho pedem dois toques.
const DOIS_TOQUES = { '2fa': 'Toque de novo: a pessoa terá que ativar o código outra vez', bloquear: 'Toque de novo para bloquear', apagar: 'Toque de novo: apaga a conta, a empresa e as vagas dela' };
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-acao]'); if (!b) return;
  const card = b.closest('[data-acc]'); const a = contas.find((x) => x.user_id === card.dataset.acc); if (!a) return;
  const acao = b.dataset.acao;
  if (DOIS_TOQUES[acao] && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = DOIS_TOQUES[acao]; return; }
  b.disabled = true;
  try {
    if (acao === '2fa') { await adminReset2fa(a.user_id); toast(a.staff_role ? 'Código removido. No próximo acesso o painel pede para ativar um código novo.' : 'Código do celular removido. No próximo login a pessoa entra só com a senha.'); }
    else if (acao === 'confirmar') { await adminConfirmEmail(a.user_id); toast('E-mail confirmado'); }
    else if (acao === 'senha') {
      if (captchaContas.missing()) { b.disabled = false; toast(captchaContas.failed() ? 'A verificação de segurança falhou. Recarregue a página.' : 'Aguarde a verificação de segurança e toque de novo.'); return; }
      await adminSendReset(a.email, captchaContas.token(), !!a.staff_role); captchaContas.reset();
      toast('Link enviado para ' + a.email + '. Ele vale por 1 hora.');
    }
    else if (acao === 'bloquear' || acao === 'desbloquear') { await adminBlock(a.user_id, acao === 'bloquear'); toast(acao === 'bloquear' ? 'Conta bloqueada: não consegue mais entrar' : 'Conta desbloqueada'); }
    else if (acao === 'apagar') { await adminDeleteAccount(a.user_id); toast('Conta apagada'); }
    await loadContas();
  } catch (err) { b.disabled = false; captchaContas?.reset(); toast('Não foi possível: ' + (err.message || 'erro')); }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-tirar]'); if (!b) return;
  const row = b.closest('[data-email]');
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toque de novo para tirar'; return; }
  b.disabled = true;
  try { await staffRemove(row.dataset.staff || null, row.dataset.email); toast('Pessoa tirada da equipe'); await loadContas(); }
  catch (err) { b.disabled = false; toast('Não foi possível: ' + (err.message || 'erro')); }
});
$('#f-equipe').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = e.target.email.value.trim(), role = e.target.role.value;
  try {
    const r = await staffSet(email, role);
    $('#m-equipe').innerHTML = `<div class="alert alert-ok">${r === 'convite' ? `Convite criado. Peça para ${esc(email)} abrir esta página (sebuscapy.github.io/admin/), tocar em “Primeiro acesso” e usar este e-mail. No primeiro acesso ela ativa o código do celular, obrigatório para a equipe.` : `${esc(email)} agora é ${esc(PAPEL[role])}. Se ainda não usa o código do celular, o painel vai pedir a ativação no próximo acesso.`}</div>`;
    e.target.reset(); await loadContas();
  } catch (err) { $('#m-equipe').innerHTML = `<div class="alert alert-err">Não foi possível: ${esc(err.message || 'erro')}</div>`; }
});

async function loadAll() {
  loadChat().catch(() => {});
  loadRetiros().catch(() => { $('#pedidos-retirada').innerHTML = '<p class="muted">Não foi possível carregar os pedidos.</p>'; });
  loadTaken().catch(() => { $('#retiradas').innerHTML = '<p class="muted">Não foi possível carregar as vagas.</p>'; });
  loadVagas().catch(() => { $('#vagas').innerHTML = '<p class="muted">Não foi possível carregar as vagas.</p>'; });
  const [contas, retidas, den, recursos, suspensas, autos] = await Promise.all([adminCompanies('pending'), adminJobs('review'), adminReports(), adminAppeals(), adminSuspended(), adminAutoCompanies()]);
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
      <label class="f" data-so="gestor" style="flex:1 1 100%;font-size:13px">Sua resposta (a empresa vê)<input class="input" data-answer maxlength="1000" placeholder="Opcional"></label>
      <span class="row" style="gap:8px"><button class="btn btn-dark btn-sm" data-so="gestor" data-accept>Aceitar e desfazer</button><button class="btn btn-danger btn-sm" data-so="gestor" data-deny>Negar</button>
      <a class="btn btn-wa btn-sm" href="https://wa.me/${String(c.whatsapp || '').replace(/[^0-9]/g, '')}" target="_blank" rel="noopener">Chamar no WhatsApp</a></span></div>`;
  }).join('') : '<p class="muted">Nenhum recurso esperando resposta.</p>';
  $('#suspensas').innerHTML = suspensas.length ? suspensas.map((c) => `<div class="card row" data-s="${c.id}">
      <span style="flex:1 1 320px;display:flex;flex-direction:column;gap:4px"><strong style="font-size:16px">${esc(c.name)}</strong><span style="font-size:14px">Sem publicar ${when(c.suspended_until)}</span>${c.suspension_reason ? `<span class="muted" style="font-size:13px">${esc(c.suspension_reason)}</span>` : ''}</span>
      <button class="btn btn-line btn-sm" data-so="gestor" data-lift>Encerrar suspensão</button></div>`).join('') : '<p class="muted">Nenhuma empresa suspensa.</p>';
  $('#b-aprov').textContent = contas.length + autos.length + retidas.length;
  const dnit = await adminDnit([...contas, ...autos].map((c) => c.id)).catch(() => ({}));
  $('#sec-autos').hidden = !autos.length;
  $('#autos').innerHTML = autos.map((c) => `<div class="card row" data-auto="${c.id}" style="border-left:5px solid #0C8599"><span style="flex:1 1 320px;display:flex;flex-direction:column;gap:5px">
      <strong style="font-size:16px">${esc(c.name)}</strong>
      <span style="font-size:14px">RUC ${esc(c.ruc)}, ${esc(c.city)}, ${esc(c.contact_email)}, WhatsApp ${esc(c.whatsapp)}, <a href="${esc(safeHref(c.website))}" target="_blank" rel="noopener noreferrer">${esc(c.website)}</a></span>
      <span class="muted" style="font-size:13px">Recrutador(a): ${esc(c.recruiter_name)}${c.industry ? `, ${esc(c.industry)}` : ''}. Aprovada sozinha em ${new Date(c.approved_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
      <span class="tags"><span class="tag tag-ok">E-mail confirmado no domínio do site</span>${tagDnit(dnit[c.id])}</span></span>
      <span class="row" style="gap:8px"><a class="btn btn-line btn-sm" href="https://www.dnit.gov.py" target="_blank" rel="noopener">Consultar RUC (DNIT)</a>
      <a class="btn btn-wa btn-sm" href="https://wa.me/${String(c.whatsapp).replace(/[^0-9]/g, '')}" target="_blank" rel="noopener">Chamar no WhatsApp</a>
      <button class="btn btn-dark btn-sm" data-so="gestor" data-auto-ok>Está tudo certo</button><button class="btn btn-danger btn-sm" data-so="gestor" data-auto-voltar>Voltar para análise</button></span></div>`).join('');
  $('#b-den').textContent = den.length;
  const mesmoRuc = await adminByRuc(contas.map((c) => c.ruc)).catch(() => []);
  $('#contas').innerHTML = contas.length ? contas.map((c) => {
    const corp = sameDomain(c.website, c.contact_email);
    const outras = mesmoRuc.filter((x) => x.ruc === c.ruc && x.id !== c.id);
    const wa = String(c.whatsapp).replace(/[^0-9]/g, '');
    const espera = retidas.filter((j) => j.company_id === c.id);
    const saem = espera.filter((j) => (!j.review_reason || (j.review_reason === 'first' && !j.apply_url)) && !j.flags?.length).length;
    return `<div class="card row" data-c="${c.id}"><span style="flex:1 1 320px;display:flex;flex-direction:column;gap:5px">
      <strong style="font-size:16px">${esc(c.name)}</strong>
      <span style="font-size:14px">RUC ${esc(c.ruc)}, ${esc(c.city)}, ${esc(c.contact_email)}, WhatsApp ${esc(c.whatsapp)}${c.website ? `, <a href="${esc(safeHref(c.website))}" target="_blank" rel="noopener">${esc(c.website)}</a>` : ''}</span>
      <span class="muted" style="font-size:13px">Recrutador(a): ${esc(c.recruiter_name)}${c.industry ? `, ${esc(c.industry)}` : ''}</span>
      ${espera.length ? `<span style="font-size:14px"><strong>Vagas esperando: ${espera.length}.</strong> ${saem === espera.length ? 'Saem junto com a aprovação.' : saem ? `${saem} ${saem === 1 ? 'sai' : 'saem'} junto com a aprovação; o resto continua em revisão.` : 'Continuam em revisão depois da aprovação.'} Confira abaixo, em «Vagas retidas».</span>` : ''}
      <span class="tags"><span class="tag ${corp ? 'tag-ok' : 'tag-warn'}">${corp ? 'Domínio igual ao site' : 'E-mail não corporativo'}</span>${tagDnit(dnit[c.id])}${outras.length ? `<span class="tag tag-orange">Mesmo RUC em outra conta: ${esc(outras.map((x) => `${x.name} (${CONTA[x.status] || x.status})`).join(', '))}</span>` : ''}${isSuspended(c) ? `<span class="tag tag-orange">RUC com suspensão ativa (${esc(when(c.suspended_until))})</span>` : ''}<label class="check" data-so="gestor" style="font-size:13px"><input type="checkbox" data-ruc ${c.ruc_checked ? 'checked' : ''}> RUC conferido</label></span>
      <label class="f" data-so="gestor" style="font-size:13px;max-width:420px">Motivo, se recusar (a empresa vê)<input class="input" data-why-conta maxlength="500" placeholder="Opcional"></label></span>
      <span class="row" style="gap:8px"><a class="btn btn-line btn-sm" href="https://www.dnit.gov.py" target="_blank" rel="noopener">Consultar RUC (DNIT)</a>
      <a class="btn btn-wa btn-sm" href="https://wa.me/${wa}?text=${encodeURIComponent(`Olá ${c.recruiter_name}! Aqui é do Se Busca PY. Recebemos o cadastro da empresa ${c.name} e queremos confirmar os dados para aprovar a conta.`)}" target="_blank" rel="noopener">Chamar no WhatsApp</a>
      <button class="btn btn-dark btn-sm" data-so="gestor" data-approve>Aprovar</button><button class="btn btn-danger btn-sm" data-so="gestor" data-reject>Recusar</button></span></div>`;
  }).join('') : '<p class="muted">Nenhuma conta esperando aprovação.</p>';
  $('#retidas').innerHTML = retidas.length ? retidas.map((j) => `<div class="card row" style="border-left:5px solid #F76707" data-j="${j.id}" ${motivoRobo(j.admin_note) ? 'data-nota="1" ' : ''}data-company="${j.company_id || ''}">
      <span style="flex:1 1 360px;display:flex;flex-direction:column;gap:6px"><strong style="font-size:16px">${esc(j.title)}, <span class="muted" style="font-weight:500">${esc(j.companies?.name || j.source_company || '')}, ${esc(j.city)}</span></strong>
      <span data-motivo style="font-size:14px;line-height:1.5;background:#FFF4E6;color:#9A3412;border-radius:8px;padding:8px 12px"><strong>Por que foi retida:</strong> ${esc(motivosRetida(j).join('. '))}.</span>
      <span style="font-size:14px;line-height:1.55;white-space:pre-line">${highlight(j.description, j.flags)}</span>
      ${j.requirements ? `<span style="font-size:14px;line-height:1.55;white-space:pre-line"><strong>Requisitos:</strong> ${highlight(j.requirements, j.flags)}</span>` : ''}
      <span style="font-size:13px;word-break:break-all">Candidatura: ${[j.apply_url ? `<a href="${esc(safeHref(j.apply_url))}" target="_blank" rel="noopener noreferrer">${esc(j.apply_url)}</a>` : '', esc(j.apply_email || ''), j.apply_whatsapp ? `WhatsApp +${esc(j.apply_whatsapp)}` : ''].filter(Boolean).join(' · ')}</span>
      ${j.source === 'daily' && /^https?:/i.test(j.source_url || '') ? `<span style="font-size:13px"><a href="${esc(safeHref(j.source_url))}" target="_blank" rel="noopener noreferrer">Abrir o anúncio original</a></span>` : ''}</span>
      ${punish()}<span class="row" style="gap:8px"><button class="btn btn-dark btn-sm" data-publish>Publicar mesmo assim</button><button class="btn btn-danger btn-sm" data-refuse>Recusar</button></span></div>`).join('') : '<p class="muted">Nenhuma vaga retida.</p>';
  $('#denuncias').innerHTML = den.length ? den.map((r) => `<div class="card row" data-r="${r.job_id}">
      <span style="flex:0 0 auto;background:${r.total > 1 ? '#9A3412' : '#FFEDD5'};color:${r.total > 1 ? '#fff' : '#9A3412'};font-family:var(--display);font-weight:800;font-size:20px;border-radius:12px;width:52px;height:52px;display:flex;align-items:center;justify-content:center">${r.total}</span>
      <span style="flex:1 1 320px;display:flex;flex-direction:column;gap:4px"><strong style="font-size:16px"><a href="../vacancia/${encodeURIComponent(r.slug)}/" target="_blank" rel="noopener">${esc(r.title)}</a>, <span class="muted" style="font-weight:500">${esc(r.company || '')}</span></strong>
      <span style="font-size:14px">Motivo mais citado: ${esc(REASONS[r.top_reason] || '')}</span><span class="muted" style="font-size:13px">Primeira: ${new Date(r.first_at).toLocaleString('pt-BR')}, última: ${new Date(r.last_at).toLocaleString('pt-BR')}</span></span>
      ${punish()}<span class="row" style="gap:8px"><button class="btn btn-sm" style="background:#9A3412;color:#fff" data-remove>Retirar vaga</button><button class="btn btn-line btn-sm" data-archive>Arquivar denúncia</button></span></div>`).join('') : '<p class="muted">Nenhuma denúncia aberta.</p>';
}


// ---------- Pedidos de retirada e lista «não publicar» ----------
const VERIFICACAO = { correo: ['E-mail do mesmo domínio do e-mail da vaga', 'tag-ok'], sitio: ['E-mail do mesmo domínio do link de candidatura', 'tag-ok'], nombre: ['Domínio do e-mail com o nome da empresa', 'tag-ok'], sin_prueba: ['E-mail não comprovado: confira antes de retirar', 'tag-warn'], empresa: ['Vaga de empresa cadastrada', 'tag-violet'] };
const ESTADO_PEDIDO = { removed: ['Retirada', 'tag-ok'], review: ['Esperando você confirmar', 'tag-orange'], restored: ['Desfeito: vaga devolvida', 'tag-violet'], archived: ['Arquivado sem retirar', ''] };
const TIPO_BLOQUEIO = { company: 'Empresa', email: 'E-mail', domain: 'Domínio' };
async function loadRetiros() {
  const [pedidos, bloqueios] = await Promise.all([adminTakedowns(), adminBlocks()]);
  $('#b-pedret').textContent = pedidos.filter((p) => p.status === 'review').length;
  const raiz = document.documentElement.dataset.root || '/';
  $('#pedidos-retirada').innerHTML = pedidos.length ? pedidos.map((p) => {
    const [rotulo, cls] = ESTADO_PEDIDO[p.status] || [p.status, ''];
    return `<div class="card row" data-ped="${p.id}" style="border-left:5px solid ${p.status === 'review' ? '#F76707' : '#CBD5E1'}">
      <span style="flex:1 1 100%;display:flex;flex-direction:column;gap:5px">
        <strong style="font-size:16px">${esc(p.job_title || 'Vaga apagada')}${p.job_company ? ` · ${esc(p.job_company)}` : ''}</strong>
        <span class="tags" style="align-self:flex-start"><span class="tag ${cls}">${esc(rotulo)}</span>${VERIFICACAO[p.verificacao] ? `<span class="tag ${VERIFICACAO[p.verificacao][1]}">${esc(VERIFICACAO[p.verificacao][0])}</span>` : ''}</span>
        <span style="font-size:14px">Pedido por <strong>${esc(p.contact_email)}</strong>${p.company_name ? `, da empresa «${esc(p.company_name)}»` : ''}</span>
        ${p.reason ? `<span style="font-size:14px;white-space:pre-line">Motivo: ${esc(p.reason)}</span>` : ''}
        ${p.blocks?.length ? `<span class="muted" style="font-size:13px">Bloqueado: ${p.blocks.map(esc).join(', ')}</span>` : ''}
        <span class="muted" style="font-size:13px">${new Date(p.created_at).toLocaleString('pt-BR')}${p.slug ? ` · <a href="${raiz}vacancia/${esc(p.slug)}/" target="_blank" rel="noopener">ver a página da vaga</a>` : ''}</span></span>
      <span class="row" style="gap:8px">
        ${p.status === 'review' ? '<button type="button" class="btn btn-danger btn-sm" data-so="gestor" data-ret-tirar>Retirar a vaga</button><button type="button" class="btn btn-line btn-sm" data-so="gestor" data-ret-arquivar>Arquivar sem retirar</button>' : ''}
        ${p.status === 'removed' ? '<button type="button" class="btn btn-line btn-sm" data-so="gestor" data-ret-desfazer>Desfazer (pedido falso ou engano)</button>' : ''}
        <a class="btn btn-line btn-sm" href="mailto:${esc(p.contact_email)}">Responder por e-mail</a></span></div>`;
  }).join('') : '<p class="muted">Nenhum pedido de retirada até agora.</p>';
  $('#bloqueios').innerHTML = bloqueios.length ? bloqueios.map((b) => `<div class="card row" data-bl="${b.id}" style="padding:10px 14px">
      <span style="flex:1 1 300px;font-size:14px"><strong>${esc(TIPO_BLOQUEIO[b.kind] || b.kind)}:</strong> ${esc(b.value)}${b.note ? ` <span class="muted">· ${esc(b.note)}</span>` : ''}${b.takedown_id ? ' <span class="muted">· veio de um pedido de retirada</span>' : ''}</span>
      <button type="button" class="btn btn-line btn-sm" data-so="gestor" data-bl-tirar>Tirar da lista</button></div>`).join('') : '<p class="muted">A lista está vazia.</p>';
}
$('#pedidos-retirada')?.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const id = +b.closest('[data-ped]').dataset.ped;
  b.disabled = true;
  try {
    if (b.hasAttribute('data-ret-desfazer')) { if (!confirm('Devolver a vaga ao site e tirar os bloqueios deste pedido?')) { b.disabled = false; return; } await adminTakedownRestore(id); toast('Retirada desfeita'); }
    else if (b.hasAttribute('data-ret-tirar')) { await adminTakedownClose(id, true); toast('Vaga retirada'); }
    else if (b.hasAttribute('data-ret-arquivar')) { await adminTakedownClose(id, false); toast('Pedido arquivado'); }
    await loadRetiros();
  } catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});
$('#bloqueios')?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-bl-tirar]'); if (!b) return;
  b.disabled = true;
  try { await adminBlockDelete(+b.closest('[data-bl]').dataset.bl); toast('Tirado da lista'); await loadRetiros(); }
  catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});
$('#form-bloqueio')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget, btn = f.querySelector('button'); btn.disabled = true;
  try { await adminBlockAdd(f.kind.value, f.value.value.trim(), f.note.value.trim()); f.reset(); toast('Adicionado à lista'); await loadRetiros(); }
  catch { toast('Valor não aceito. Nomes genéricos como «Confidencial» não podem ser bloqueados.'); }
  btn.disabled = false;
});

// ---------- Robô de vagas ----------
const TIPO_REGRA = { area_titulo: 'Área por cargo', area: 'Área por palavra', cidade: 'Cidade', titulo: 'Cargo corrigido', ignorar_titulo: 'Ignorar cargo', ignorar_empresa: 'Ignorar empresa', fonte: 'Fonte nova', fonte_off: 'Fonte desligada', licao: 'Lição' };
const ORIGEM = { auto: 'aprendeu sozinho', claude: 'ensinada pelo Claude', gemini: 'ensinada pelo Gemini', equipe: 'da equipe' };
function soma(r, k) { return Object.values(r || {}).reduce((s, v) => s + (Number(v?.[k]) || 0), 0); }
function frases(l) { return l.filter(([n]) => n).map(([n, um, varios]) => `${n} ${n === 1 ? um : varios}`).join(', '); }
function doProfessor(p) { return p && (frases([[p.vagas_revisadas, 'vaga revisada', 'vagas revisadas'], [p.corrigidas, 'correção', 'correções'], [p.retidas, 'retida para você ver', 'retidas para você ver'], [p.textos_lidos, 'texto lido', 'textos lidos'], [p.textos_corrigidos, 'texto corrigido', 'textos corrigidos'], [p.chat_revisado, 'resposta do chat revisada', 'respostas do chat revisadas'], [p.respostas_novas, 'resposta nova', 'respostas novas'], [p.perguntas_para_equipe, 'pergunta para você', 'perguntas para você']]) || 'nada novo para revisar'); }
var vigia = null;   // «var» y funciones: la pestaña puede abrirse antes de que termine de cargar el archivo
// Situação da busca pedida no painel: atualiza sozinha enquanto a aba do robô estiver aberta.
function mostraBusca(s) {
  const r = s.execucao?.resumo || {}, hora = (x) => new Date(x).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), n = soma(r, 'cargadas');
  const vagas = n === 1 ? '1 vaga nova entrou' : `${n} vagas novas entraram`;
  const textos = {
    livre: 'Procura em todas as fontes do robô e nos sites das empresas. Leva de 10 a 40 minutos. O LinkedIn fica de fora: para ele, peça NOVAS VAGAS ao Claude.',
    na_fila: 'Pedido enviado. A busca começa em um ou dois minutos.',
    buscando: Object.keys(r).length ? `${vagas}. Agora a IA está escrevendo as descrições.` : `Buscando desde as ${s.execucao ? hora(s.execucao.inicio) : ''}. Pode fechar esta página: a busca continua.`,
    pronta: s.execucao?.fim ? `Pronto às ${hora(s.execucao.fim)}: ${n ? vagas : 'nenhuma vaga nova desta vez'}.${soma(r, 'a_revision') ? ' Parte delas espera a sua revisão.' : ''}` : '',
    nao_comecou: 'A busca pedida não começou. Tente de novo.',
  };
  $('#robo-busca-estado').textContent = textos[s.estado] || '';
  const ocupado = ['na_fila', 'buscando'].includes(s.estado), b = $('#b-buscar');
  b.disabled = ocupado; b.textContent = ocupado ? 'Buscando…' : 'Buscar vagas agora';
  clearTimeout(vigia);
  if (ocupado) vigia = setTimeout(async () => {
    if (document.querySelector('[data-panel="robo"]').hidden) return;
    try { const x = await adminRoboEstado(); mostraBusca(x); if (x.estado === 'pronta') await loadRobo(); } catch { /* tenta ao abrir a aba de novo */ }
  }, 20000);
}
$('#b-buscar')?.addEventListener('click', async (e) => {
  e.currentTarget.disabled = true;
  try { mostraBusca(await adminRoboBuscar()); toast('Busca pedida'); }
  catch (err) { await adminRoboEstado().then(mostraBusca).catch(() => { $('#b-buscar').disabled = false; }); $('#robo-busca-estado').textContent = err.message || 'Não foi possível pedir a busca. Tente de novo.'; }
});
async function loadRobo() {
  adminRoboEstado().then(mostraBusca).catch(() => { $('#robo-busca-estado').textContent = 'Não foi possível ler a situação da busca.'; });
  const d = await adminRobo();
  $('#robo-resumo').innerHTML = `<div class="card">Nos últimos 7 dias o robô carregou <strong>${d.cargadas_7d}</strong> vagas e recebeu <strong>${d.corregidas_7d}</strong> correções. Memória: <strong>${d.regras.filter((r) => r.ativo).length}</strong> regras ativas.</div>`;
  $('#robo-execucoes').innerHTML = d.execucoes.length ? d.execucoes.map((e) => {
    const fontes = Object.entries(e.resumo || {}).filter(([f, v]) => v && typeof v === 'object' && !['textos', 'professor', 'professor_ensaio', 'sitios_revistos', 'muestras', 'sitios'].includes(f) && (!/^(emp|sitio)-/.test(f) || v.cargadas || v.cargaria)).map(([f, v]) => `${esc(f)}: ${v.cargadas || v.cargaria || 0} ${e.modo === 'ensaio' ? 'carregaria' : 'carregadas'} de ${v.leidas || 0} lidas`).join(' · ');
    return `<div class="card" style="padding:10px 14px;font-size:14px"><strong>${new Date(e.inicio).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</strong>${e.modo === 'ensaio' ? ' (ensaio)' : ''} · ${fontes || 'sem vagas novas'}${e.resumo?.professor ? `<br><strong>Gemini:</strong> ${esc(doProfessor(e.resumo.professor))}` : ''}${e.pendentes ? ` · <span class="muted">${e.pendentes} coisas que não entendeu</span>` : ''}${e.erros?.length ? `<br><span style="color:#B42318">${e.erros.map(esc).join('<br>')}</span>` : ''}</div>`;
  }).join('') : '<p class="muted">O robô ainda não rodou.</p>';
  $('#robo-regras').innerHTML = d.regras.length ? d.regras.map((r) => `<div class="card row" data-regra="${r.id}" style="padding:8px 14px;font-size:14px;${r.ativo ? '' : 'opacity:.55'}">
      <span style="flex:1 1 320px"><strong>${esc(TIPO_REGRA[r.tipo] || r.tipo)}:</strong> ${esc(r.padrao)}${r.valor ? ` → ${esc(r.valor.length > 120 ? r.valor.slice(0, 120) + '…' : r.valor)}` : ''} <span class="muted">· ${esc(ORIGEM[r.origem] || r.origem)}${r.usos ? ` · usada ${r.usos}×` : ''}${r.nota ? ` · ${esc(r.nota)}` : ''}</span></span>
      <button type="button" class="btn btn-line btn-sm" data-so="gestor" data-regra-ativa="${r.ativo ? '0' : '1'}">${r.ativo ? 'Desligar' : 'Religar'}</button></div>`).join('') : '<p class="muted">Sem regras ainda.</p>';
}
$('#robo-regras')?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-regra-ativa]'); if (!b) return;
  b.disabled = true;
  try { await adminRoboRegra(+b.closest('[data-regra]').dataset.regra, b.dataset.regraAtiva === '1'); await loadRobo(); }
  catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});

// ---------- Chat e contatos ----------
const IA_REV = { pendente: 'aguardando revisão', correta: 'revisada: correta', corrigida: 'corrigida', descartada: 'descartada' };
async function loadChatIA() {
  const d = await adminChatIA();
  $('#ia-estado').innerHTML = `<span style="flex:1 1 300px">A IA está <strong>${d.ativo ? 'ligada' : 'desligada'}</strong> · ${d.hoje} de ${d.limite_dia} perguntas nas últimas 24 horas</span><button type="button" class="btn btn-line btn-sm" data-ia-ativar="${d.ativo ? '0' : '1'}">${d.ativo ? 'Desligar a IA' : 'Ligar a IA'}</button>`;
  $('#ia-respostas').innerHTML = d.respostas.length ? d.respostas.map((x) => `<div class="card row" data-ia="${esc(x.id)}" style="padding:10px 14px;font-size:14px;border-left:5px solid ${x.util === false ? '#F76707' : x.revisao === 'pendente' ? '#F59F00' : '#CBD5E1'}">
      <span style="flex:1 1 100%;display:flex;flex-direction:column;gap:4px"><strong>«${esc(x.pergunta)}»</strong><span>${esc(x.resposta || '')}</span>${x.correcao ? `<span><strong>Correção:</strong> ${esc(x.correcao)}</span>` : ''}
      <span class="muted">${x.estado === 'mostrada' ? 'mostrada ao visitante' : `barrada antes de aparecer (${esc(x.motivo || '')})`}${x.util === true ? ' · o visitante disse que ajudou' : x.util === false ? ' · o visitante disse que não ajudou' : ''} · ${IA_REV[x.revisao]}${x.revisado_por ? ` (${{ claude: 'Claude', gemini: 'Gemini' }[x.revisado_por] || 'equipe'})` : ''}</span></span>
      <span class="row" style="gap:8px">${x.revisao === 'pendente' && x.estado === 'mostrada' ? '<button type="button" class="btn btn-line btn-sm" data-ia-rev="correta">Está correta</button>' : ''}<button type="button" class="btn btn-line btn-sm" data-ia-corrigir>Corrigir</button>${x.revisao === 'pendente' ? '<button type="button" class="btn btn-line btn-sm" data-ia-rev="descartada">Descartar</button>' : ''}</span>
      <form data-ia-form hidden style="flex:1 1 100%;display:flex;flex-direction:column;gap:8px"><label class="f">Resposta certa<textarea class="input" name="texto" rows="3" required minlength="5" maxlength="1000">${esc(x.correcao || x.resposta || '')}</textarea></label><button class="btn btn-dark btn-sm" style="align-self:flex-start">Salvar correção</button></form></div>`).join('') : '<p class="muted">Nenhuma resposta da IA ainda.</p>';
}
$('#ia-estado')?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ia-ativar]'); if (!b) return;
  b.disabled = true;
  try { await adminChatIAAtivar(b.dataset.iaAtivar === '1'); await loadChatIA(); } catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});
$('#ia-respostas')?.addEventListener('click', async (e) => {
  const card = e.target.closest('[data-ia]'); if (!card) return;
  if (e.target.closest('[data-ia-corrigir]')) { const f = card.querySelector('[data-ia-form]'); f.hidden = !f.hidden; if (!f.hidden) f.texto.focus(); return; }
  const b = e.target.closest('[data-ia-rev]'); if (!b) return;
  b.disabled = true;
  try { await adminChatIARevisar(card.dataset.ia, b.dataset.iaRev); await loadChatIA(); } catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});
$('#ia-respostas')?.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-ia-form]'); if (!f) return;
  e.preventDefault();
  const b = f.querySelector('button'); b.disabled = true;
  try { await adminChatIARevisar(f.closest('[data-ia]').dataset.ia, 'corrigida', f.texto.value.trim()); await loadChatIA(); toast('Correção salva: a IA já passa a usá-la.'); } catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});
async function loadChat() {
  loadChatIA().catch(() => { $('#ia-respostas').innerHTML = '<p class="muted">Não foi possível carregar.</p>'; });
  const d = await adminContatos();
  const novos = d.mensagens.filter((m) => m.status === 'novo').length;
  $('#b-chat').textContent = novos + d.duvidas.filter((x) => x.consulta && !x.orientacao).length;
  $('#contatos').innerHTML = d.mensagens.length ? d.mensagens.map((m) => `<div class="card row" data-ct="${m.id}" style="border-left:5px solid ${m.status === 'novo' ? '#F76707' : '#CBD5E1'}">
      <span style="flex:1 1 100%;display:flex;flex-direction:column;gap:4px"><strong>${esc(m.nome)}</strong><span style="font-size:14px">${esc(m.email)} · ${m.lang === 'pt' ? 'português' : 'espanhol'} · ${new Date(m.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${m.pagina ? ` · página ${esc(m.pagina)}` : ''}</span>
      <span style="font-size:14px;white-space:pre-line">${esc(m.mensagem)}</span></span>
      <span class="row" style="gap:8px"><a class="btn btn-dark btn-sm" href="mailto:${esc(m.email)}?subject=${encodeURIComponent('Se Busca PY')}">Responder por e-mail</a>
      ${m.status === 'novo' ? '<button type="button" class="btn btn-line btn-sm" data-ct-st="respondido">Marcar como respondida</button>' : ''}<button type="button" class="btn btn-line btn-sm" data-ct-st="arquivado">Arquivar</button></span></div>`).join('') : '<p class="muted">Nenhuma mensagem.</p>';
  // Primeiro as que esperam uma orientação da equipe; as outras o Gemini avalia depois de cada busca.
  const espera = (x) => x.consulta && !x.orientacao;
  $('#duvidas').innerHTML = d.duvidas.length ? [...d.duvidas].sort((a, b) => !!espera(b) - !!espera(a)).map((x) => `<div class="card row" data-dv="${x.id}" style="padding:10px 14px;font-size:14px${espera(x) ? ';border-left:5px solid #F76707' : ''}"><span style="flex:1 1 300px">«${esc(x.pergunta)}» <span class="muted">· ${x.lang === 'pt' ? 'pt' : 'es'} · ${new Date(x.criado_em).toLocaleDateString('pt-BR')}${x.orientacao ? ' · orientação recebida: a resposta entra na próxima rotina' : x.consulta ? '' : ' · será avaliada na próxima rotina'}</span></span><button type="button" class="btn btn-line btn-sm" data-dv-ok>${espera(x) ? 'Ignorar' : 'Resolvida'}</button>
      ${espera(x) ? `<form data-dv-form style="flex:1 1 100%;display:flex;flex-direction:column;gap:8px"><label class="f"><strong>Preciso da sua resposta: ${esc(x.consulta)}</strong><textarea class="input" name="texto" rows="2" required minlength="2" maxlength="1000" placeholder="Escreva com suas palavras; a resposta é redigida em espanhol e português."></textarea></label><button class="btn btn-dark btn-sm" style="align-self:flex-start">Enviar orientação</button></form>` : ''}</div>`).join('') : '<p class="muted">Nenhuma pergunta pendente.</p>';
  $('#faq-lista').innerHTML = d.faq.map((f) => `<div class="card" style="padding:8px 14px;font-size:14px;${f.ativo ? '' : 'opacity:.55'}"><strong>${esc(f.pergunta_es)}</strong> <span class="muted">· ${ORIGEM[f.origem] || 'da equipe'}${f.usos ? ` · usada ${f.usos}×` : ''}</span></div>`).join('');
}
$('#contatos')?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ct-st]'); if (!b) return;
  b.disabled = true;
  try { await adminContatoStatus(+b.closest('[data-ct]').dataset.ct, b.dataset.ctSt); await loadChat(); } catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});
$('#duvidas')?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-dv-ok]'); if (!b) return;
  b.disabled = true;
  try { await adminDuvidaResolvida(+b.closest('[data-dv]').dataset.dv); await loadChat(); } catch { b.disabled = false; }
});

$('#duvidas')?.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-dv-form]'); if (!f) return;
  e.preventDefault();
  const b = f.querySelector('button'); b.disabled = true;
  try { await adminDuvidaOrientar(+f.closest('[data-dv]').dataset.dv, f.texto.value.trim()); await loadChat(); toast('Orientação enviada.'); } catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});

// ---------- boletim de vagas por e-mail ----------
async function loadBoletim() {
  const b = await adminNewsletter();
  const ult = (b.edicoes || [])[0];
  const quando = (d) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const alerta = b.ativos >= 120 ? `<div class="alert alert-warn" style="margin-top:8px">A lista está chegando perto do limite da conta grátis de e-mail (150 por envio). Acima disso, parte dos inscritos recebe no envio seguinte; para crescer será preciso outro jeito de enviar.</div>` : '';
  $('#boletim-resumo').innerHTML = `<span><strong>${b.ativos}</strong> recebendo · ${b.pendentes} esperando confirmar · ${b.novos_7d} novos em 7 dias</span>`
    + (ult ? `<br><span class="muted">Último envio: ${quando(ult.turno)}, ${ult.vagas} vagas novas, ${ult.enviados} e-mails${ult.falhas ? `, ${ult.falhas} falhas` : ''}${ult.fim ? '' : ' (incompleto)'}</span>` : '<br><span class="muted">Nenhum envio ainda.</span>') + alerta;
}
