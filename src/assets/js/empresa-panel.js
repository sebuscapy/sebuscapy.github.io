import './noframe.js';
import { boot } from './app.js';
import { session, staffMembership, myCompany, myJobs, saveJob, setMyJobStatus, answerHire, deleteMyJob, exportData, deleteAccount, signOut, flagWords, myAppeals, sendAppeal, jobStats } from './api.js';
import { AREAS, companyUrl, waNumber } from './job-view.js';
import { cityCombobox, loadCities } from './cities.js';
import { openStats } from './stats.js';
import { t, lang, applyI18n } from './i18n.js';
import { $, esc, toast, daysUntil, daysSince, isSuspended } from './lib.js';
import { bindSalary, readSalary, fillSalary } from './salary.js';
import { MODELOS } from './modelos.js';

boot({ page: 'empresas' });
// «Salir» funciona aunque el resto de la página no haya terminado de cargar.
$('#salir').addEventListener('click', async (e) => {
  e.currentTarget.disabled = true;
  await signOut();
  location.href = '../';
});
if (!(await session())) location.replace('ingresar.html?expirada=1');
const py = await loadCities();
let company = null, jobs = [], appeals = [];
const STATUS = { published: ['Publicada', 'tag-ok'], review: ['En revisión', 'tag-warn'], rejected: ['Rechazada', 'tag-orange'], removed: ['Retirada', 'tag-orange'], expired: ['Vencida', ''], closed: ['Cerrada', ''] };

$('#area').innerHTML = AREAS.map((a) => `<option value="${esc(a)}">${esc(t(a))}</option>`).join('');
cityCombobox($('#ciudad'), { root: '../' });

const fmtDate = (d) => new Date(d).toLocaleString(lang() === 'pt' ? 'pt-BR' : 'es-PY', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const small = (html, extra = '') => `<div class="muted" style="font-size:12px;margin-top:4px;max-width:260px;${extra}">${html}</div>`;

// Estado de la apelación de una vacancia (jobId) o de la cuenta (null), o el botón para apelar.
function appealState(jobId) {
  const last = appeals.find((a) => (jobId ? a.job_id === jobId : !a.job_id && (a.ref || null) === (company.suspended_at || null)));
  const answer = last?.response ? `<div style="margin-top:4px">${esc(t('Respuesta'))}: ${esc(last.response)}</div>` : '';
  if (last?.status === 'open') return `<div style="margin-top:6px"><span class="tag tag-warn">${esc(t('Apelación en revisión'))}</span></div>`;
  if (last?.status === 'denied') return `<div style="margin-top:6px"><span class="tag tag-orange">${esc(t('Apelación rechazada'))}</span>${answer}</div>`;
  return `<div style="margin-top:6px"><button type="button" class="btn btn-line btn-sm" data-appeal="${jobId || ''}">${esc(t('Apelar esta decisión'))}</button></div>`;
}

async function load() {
  company = await myCompany();
  // Una cuenta del equipo no usa esta entrada: se cierra la sesión, sin llevarla al otro panel.
  if (!company && await staffMembership()) { await signOut(); location.replace('ingresar.html?cuenta=otra'); return; }
  if (!company) { $('#estado').innerHTML = `<div class="alert alert-warn">${esc(t('Tu cuenta no tiene empresa asociada. Escribinos para revisarlo.'))}</div>`; return; }
  $('#empresa-nombre').textContent = company.name;
  [jobs, appeals] = await Promise.all([myJobs(), myAppeals()]);
  const suspended = isSuspended(company);
  const S = {
    pending: ['alert-warn', t('Estamos revisando tu empresa. Te vamos a escribir por WhatsApp o por correo para confirmar los datos. Ya podés cargar vacancias: salen apenas aprobemos la cuenta, salvo las que tienen link externo o mencionan cobros o trabajo en el exterior, que revisamos una por una.')],
    approved: ['alert-ok', company.auto_hold ? t('Tu empresa está aprobada. Revisamos tu primera vacancia antes de publicarla; después, todas salen al instante.') : t('Tu empresa está verificada: tus vacancias salen al instante. Publicá todas las que tengas.')],
    rejected: ['alert-err', t('No pudimos verificar tu empresa.')],
    blocked: ['alert-err', t('Tu cuenta está bloqueada por no cumplir las reglas de publicación.')],
  }[company.status];
  const until = company.suspended_until === 'infinity'
    ? t('Tu empresa no puede publicar vacancias, de forma definitiva.')
    : `${t('Tu empresa no puede publicar vacancias hasta el')} ${suspended ? fmtDate(company.suspended_until) : ''}`.replace(/\.?$/, '.');
  const why = company.suspension_reason ? `<div style="margin-top:4px">${esc(t('Motivo'))}: ${esc(company.suspension_reason)}</div>` : '';
  const punished = suspended || ['rejected', 'blocked'].includes(company.status);
  const won = appeals.find((x) => x.status === 'accepted' && daysSince(x.answered_at) <= 7);
  $('#estado').innerHTML = (won ? `<div class="alert alert-ok" style="margin-bottom:12px"><span><strong>${esc(t('Tu apelación fue aceptada.'))}</strong>${won.response ? `<div>${esc(won.response)}</div>` : ''}</span></div>` : '')
    + (punished
      ? `<div class="alert alert-err"><span><strong>${esc(suspended ? until : S[1])}</strong>${why}${appealState(null)}</span></div>`
      : `<div class="alert ${S[0]}">${esc(S[1])}</div>`);
  $('#form-vacancia').hidden = suspended;
  $('#suspendida').hidden = !suspended;
  $('#ir-nueva').hidden = suspended;
  $('#nota-publicar').textContent = company.auto_hold ? t('Tu empresa está aprobada. Revisamos tu primera vacancia antes de publicarla; después, todas salen al instante.') : company.status === 'approved' ? t('Sale al instante. Pasan por revisión las que mencionan cobros o trabajo en el exterior, las primeras con link externo y los cambios en vacancias ya publicadas.') : t('Queda en revisión hasta que aprobemos tu empresa.');
  const pub = jobs.filter((j) => j.status === 'published').length;
  const rev = jobs.filter((j) => j.status === 'review').length;
  const clicks = jobs.reduce((a, j) => a + (j.clicks || 0), 0);
  const views = jobs.reduce((a, j) => a + (j.views || 0), 0);
  $('#stats').innerHTML = [[t('Publicadas'), pub], [t('En revisión'), rev], [t('Lecturas'), views], [t('Clics en «Postularme»'), clicks]].map(([l, v]) => `<div class="stat"><span>${esc(l)}</span><b>${v}</b></div>`).join('');
  renderTabla();
  // Página pública con las vacancias abiertas: existe cuando hay al menos una publicada que no es confidencial.
  const pagina = $('#mi-pagina');
  pagina.hidden = !(company.status === 'approved' && jobs.some((j) => j.status === 'published' && !j.confidential));
  pagina.href = companyUrl(company.name, '../');
  pagina.title = t('Las vacancias nuevas aparecen en la página en hasta 30 minutos.');
  const ask = jobs.filter((j) => ['expired', 'closed'].includes(j.status) && !j.hire && daysSince(j.expires_at) <= 30);
  $('#preguntas').innerHTML = ask.map((j) => `<section class="band grain" style="border-radius:14px;padding:20px 22px;display:flex;flex-wrap:wrap;gap:14px 24px;align-items:center;position:relative" data-q="${j.id}">
      <span style="flex:1 1 320px"><strong style="font-family:var(--display);font-size:19px;display:block">«${esc(j.title)}» <span>${esc(t(j.status === 'closed' ? 'fue cerrada' : 'venció'))}</span></strong><span style="font-size:14px;color:#C5CDE2">${esc(t('¿Contrataste a alguien que llegó por Se Busca PY? Tu respuesta es anónima en las estadísticas.'))}</span></span>
      <span class="row" style="gap:8px"><button class="btn btn-bright btn-sm" data-hire="si">${esc(t('Sí, contraté'))}</button><button class="btn btn-sm" style="background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.4)" data-hire="no">${esc(t('No'))}</button><button class="btn btn-sm" style="background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.4)" data-hire="aun">${esc(t('Todavía no sé'))}</button></span></section>`).join('');
}

// Filtros y búsqueda de la tabla «Mis vacancias».
const FILTROS = [
  ['todas', 'Todas', () => true],
  ['published', 'Publicadas', (j) => j.status === 'published'],
  ['review', 'En revisión', (j) => j.status === 'review'],
  ['fin', 'Vencidas y cerradas', (j) => ['expired', 'closed'].includes(j.status)],
  ['mod', 'Rechazadas y retiradas', (j) => ['rejected', 'removed'].includes(j.status)],
];
let filtro = 'todas';
const fmtDay = (d) => (d ? new Date(d).toLocaleDateString(lang() === 'pt' ? 'pt-BR' : 'es-PY', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const sinAcentos = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function renderTabla() {
  const suspended = isSuspended(company);
  const visibles = FILTROS.filter(([id, , f]) => id === 'todas' || id === filtro || jobs.some(f));
  if (!visibles.some(([id]) => id === filtro)) filtro = 'todas';
  $('#filtros').innerHTML = visibles.map(([id, label, f]) => `<button type="button" data-filtro="${id}" aria-pressed="${id === filtro}">${esc(t(label))} (${jobs.filter(f).length})</button>`).join('');
  const q = sinAcentos($('#buscar').value.trim());
  const pasa = FILTROS.find(([id]) => id === filtro)[2];
  const rows = jobs.filter((j) => pasa(j) && (!q || sinAcentos(j.title).includes(q)));
  $('#tabla').innerHTML = rows.length ? rows.map((j) => {
    const [lab, cls] = STATUS[j.status] || [j.status, ''];
    const exp = j.status === 'published' ? `${t('en')} ${Math.max(daysUntil(j.expires_at), 0)} ${t('días')}` : fmtDay(j.expires_at);
    return `<tr><td><strong>${esc(j.title)}</strong><div class="muted" style="font-size:13px">${esc(j.city)}${j.confidential ? `, ${esc(t('confidencial'))}` : ''}</div><button type="button" class="btn btn-line btn-sm" style="margin-top:6px" data-stats="${j.id}">${esc(t('Estadísticas'))}</button></td>
      <td><span class="tag ${cls}">${esc(t(lab))}</span>${j.review_reason && j.status === 'review' ? small(esc(t(j.review_reason === 'edit' ? 'Estamos revisando los cambios' : j.review_reason === 'first' ? 'Estamos revisando tu primera vacancia' : 'Estamos revisando el link externo'))) : ''}${j.flags?.length && j.status === 'review' ? `<div class="muted" style="font-size:12px;margin-top:4px">${esc(t('Menciona'))}: ${esc(j.flags.join(', '))}</div>` : ''}${['rejected', 'removed'].includes(j.status) ? punishedJob(j) : ''}</td>
      <td style="white-space:nowrap">${esc(fmtDay(j.published_at || j.created_at))}</td><td>${j.views || 0}</td><td>${j.clicks || 0}</td><td>${esc(exp)}</td>
      <td style="white-space:nowrap">${['published', 'review'].includes(j.status) && !suspended ? `<button class="btn btn-line btn-sm" data-edit="${j.id}">${esc(t('Editar'))}</button> ` : ''}${j.status === 'published' ? `<a href="../vacancia/${encodeURIComponent(j.slug)}/" class="btn btn-line btn-sm">${esc(t('Ver'))}</a> <button class="btn btn-line btn-sm" data-close="${j.id}">${esc(t('Cerrar'))}</button>` : ''}${['expired', 'closed'].includes(j.status) && !isSuspended(company) ? `<button class="btn btn-line btn-sm" data-renew="${j.id}">${esc(t('Renovar 30 días'))}</button>` : ''}${['rejected', 'removed'].includes(j.status) ? '' : ` <button class="btn btn-danger btn-sm" data-delete="${j.id}">${esc(t('Eliminar'))}</button>`}</td></tr>`;
  }).join('') : `<tr><td colspan="7" class="muted">${esc(t(jobs.length ? 'Ninguna vacancia con ese filtro.' : 'Todavía no publicaste vacancias.'))}</td></tr>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-filtro]'); if (!b) return;
  filtro = b.dataset.filtro; renderTabla();
});
$('#buscar').addEventListener('input', () => renderTabla());
document.addEventListener('langchange', () => { if (company) renderTabla(); });

function punishedJob(j) {
  const why = j.admin_note ? small(`${esc(t('Motivo'))}: ${esc(j.admin_note)}`) : '';
  if (isSuspended(company) && company.suspended_job_id === j.id) return why + small(esc(t('Se apela junto con la suspensión, arriba.')));
  const hint = isSuspended(company) || ['rejected', 'blocked'].includes(company.status) ? '' : small(esc(t('Podés corregirla y publicarla de nuevo como vacancia nueva. Si fue un error, podés apelar.')));
  return why + hint + small(appealState(j.id));
}

const dialog = $('#d-apelar');
$('#f-apelar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = e.target.message.value.trim();
  if (message.length < 20) { $('#m-apelar').innerHTML = `<div class="alert alert-err">${esc(t('Escribí al menos 20 caracteres.'))}</div>`; return; }
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    await sendAppeal(dialog.dataset.job || null, message);
    dialog.close(); toast(t('Apelación enviada')); load();
  } catch { $('#m-apelar').innerHTML = `<div class="alert alert-err">${esc(t('No se pudo guardar. Probá de nuevo.'))}</div>`; }
  finally { btn.disabled = false; }
});
$('#f-apelar').addEventListener('input', () => { $('#m-apelar').innerHTML = ''; });
$('#cancelar-apelar').addEventListener('click', () => dialog.close());

document.addEventListener('click', async (e) => {
  const ap = e.target.closest('[data-appeal]');
  if (ap) {
    dialog.dataset.job = ap.dataset.appeal;
    $('#t-apelar').textContent = ap.dataset.appeal ? jobs.find((j) => j.id === ap.dataset.appeal)?.title || '' : company.name;
    $('#f-apelar').reset(); $('#m-apelar').innerHTML = '';
    dialog.showModal();
    return;
  }
  const ed = e.target.closest('[data-edit]');
  if (ed) { startEdit(jobs.find((j) => j.id === ed.dataset.edit)); return; }
  const st = e.target.closest('[data-stats]');
  if (st) { openStats({ title: jobs.find((j) => j.id === st.dataset.stats)?.title || '', load: () => jobStats(st.dataset.stats), lang: lang() }); return; }
  const c = e.target.closest('[data-close]'); const r = e.target.closest('[data-renew]'); const h = e.target.closest('[data-hire]');
  const del = e.target.closest('[data-delete]');
  if (del) {
    // Dos toques: borrar no se deshace.
    if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = t('Tocá de nuevo para eliminar para siempre'); return; }
    del.disabled = true;
    try {
      const r = await deleteMyJob(del.dataset.delete);
      if (r === 'ok') { if (del.dataset.delete === editing) stopEdit(); toast(t('Vacancia eliminada')); load(); return; }
      toast(t(r === 'denunciada' ? 'Esta vacancia recibió denuncias y no se puede eliminar. Podés cerrarla: sale del sitio igual.' : r === 'recurso' ? 'Esta vacancia tiene una apelación abierta. Esperá la respuesta antes de eliminarla.' : 'Esta vacancia fue retirada por la moderación y queda guardada.'));
      load();
    } catch { del.disabled = false; toast(t('No se pudo eliminar. Probá de nuevo.')); }
    return;
  }
  try {
    if (c) { if (c.dataset.close === editing) stopEdit(); await setMyJobStatus(c.dataset.close, 'closed'); toast(t('Vacancia cerrada')); load(); }
    if (r) { await setMyJobStatus(r.dataset.renew, 'renew', 30); toast(t('Vacancia renovada')); load(); }
    if (h) { const box = h.closest('[data-q]'); await answerHire(box.dataset.q, h.dataset.hire); box.innerHTML = `<strong>${esc(t('¡Gracias por responder! Nos ayuda a mejorar el sitio.'))}</strong>`; }
  } catch { toast(t('No se pudo guardar. Probá de nuevo.')); }
});

const form = $('#form-vacancia');
// «linkedin.com/jobs/…» sin https:// también vale.
form.apply_url.addEventListener('change', () => {
  const v = form.apply_url.value.trim();
  form.apply_url.value = v && !/^https?:\/\//i.test(v) ? `https://${v}` : v;
});
const camposPregunta = () => [...form.querySelectorAll('[name=pregunta]')];
const checkFlags = () => {
  const hits = flagWords(`${form.title.value} ${form.description.value} ${form.requirements.value} ${form.city.value} ${form.apply_url.value} ${camposPregunta().map((i) => i.value).join(' ')}`);
  $('#aviso').innerHTML = hits.length ? `<div class="alert alert-warn"><span><strong style="display:block;color:#9A3412">${esc(t('Esta vacancia va a pasar por revisión manual'))}</strong>${esc(t('El texto menciona'))} ${hits.map((w) => `«${esc(w)}»`).join(', ')}. ${esc(t('Si la vacancia cobra algo a los candidatos, no se publica y tu empresa puede quedar suspendida. Si es un error, explicalo en la descripción.'))}</span></div>` : '';
};
form.addEventListener('input', checkFlags);
// Modelos de aviso: completan el formulario sin tocar la ciudad ni los contactos.
const modelo = $('#modelo');
modelo.insertAdjacentHTML('beforeend', AREAS.map((a) => { const l = MODELOS.filter((m) => m.area === a); return l.length ? `<optgroup label="${esc(t(a))}">${l.map((m) => `<option value="${MODELOS.indexOf(m)}">${esc(m.title)}</option>`).join('')}</optgroup>` : ''; }).join(''));
let puesto = null;   // lo último que escribió un modelo: si la empresa lo cambió, se pregunta antes de pisarlo
const escrito = () => [form.title, form.description, form.requirements, ...camposPregunta()].map((i) => i.value).join('\n');
modelo.addEventListener('change', () => {
  const m = MODELOS[modelo.value]; if (!m) return;
  const ahora = escrito();
  if (ahora.trim() && ahora !== puesto && !confirm(t('El modelo reemplaza el cargo, la descripción, los requisitos y las preguntas que escribiste. ¿Seguir?'))) { modelo.value = ''; return; }
  form.title.value = m.title; form.area.value = m.area; form.jornada.value = m.jornada || 'completo';
  form.description.value = m.description; form.requirements.value = m.requirements.join('\n');
  camposPregunta().forEach((i, n) => { i.value = m.preguntas[n] || ''; });
  puesto = escrito(); checkFlags();
});
const showSalary = bindSalary(form, t);
document.addEventListener('langchange', showSalary);

// Editar una vacancia usa el mismo formulario. La base de datos vuelve a revisar el texto.
let editing = null;
function formMode(edit) {
  form.querySelectorAll('.al-crear').forEach((el) => { el.hidden = edit; });
  form.querySelectorAll('.al-editar').forEach((el) => { el.hidden = !edit; });
  form.days.querySelector('option[value=""]')?.remove();
  if (edit) form.days.insertAdjacentHTML('afterbegin', `<option value="">${esc(t('Mantener la fecha actual'))}</option>`);
  form.days.selectedIndex = 0;
}
function startEdit(j) {
  if (!j) return;
  form.reset();
  editing = j.id;
  for (const k of ['title', 'area', 'city', 'modality', 'jornada', 'documents', 'apply_email', 'apply_url', 'description', 'requirements']) {
    if (j[k] != null) form.elements[k].value = j[k];
  }
  form.apply_whatsapp.value = j.apply_whatsapp ? `+${j.apply_whatsapp}` : '';
  form.wants_portuguese.checked = !!j.wants_portuguese;
  form.confidential.checked = !!j.confidential;
  camposPregunta().forEach((i, n) => { i.value = j.preguntas?.[n] || ''; });
  fillSalary(form, j);
  showSalary();
  formMode(true);
  $('#msg').innerHTML = '';
  checkFlags();
  form.scrollIntoView({ behavior: 'smooth' });
  form.title.focus({ preventScroll: true });
}
function stopEdit() {
  editing = null;
  form.reset();
  formMode(false);
  $('#aviso').innerHTML = ''; $('#msg').innerHTML = '';
}
$('#cancelar-edicion').addEventListener('click', stopEdit);
$('#ir-nueva').addEventListener('click', () => { if (editing) stopEdit(); });
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(form));
  const city = py.ALL.find((x) => x.name === d.city.trim());
  const errs = [];
  if (!form.checkValidity()) errs.push(t('Completá los campos marcados.'));
  if (!city) errs.push(t('Elegí la ciudad de la lista.'));
  const wa = d.apply_whatsapp.trim() ? waNumber(d.apply_whatsapp) : null;
  if (d.apply_whatsapp.trim() && !wa) errs.push(t('El número de WhatsApp no es válido. Ejemplo: 0981 123 456.'));
  if (!d.apply_url && !d.apply_email && !d.apply_whatsapp.trim()) errs.push(t('Indicá un correo, un link o un WhatsApp para postularse.'));
  const preg = camposPregunta().map((i) => i.value.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (preg.some((x) => x.length < 5)) errs.push(t('Cada pregunta necesita al menos 5 letras.'));
  const pay = readSalary(form);
  if (pay.error) errs.push(t(pay.error));
  if (errs.length) { $('#msg').innerHTML = `<div class="alert alert-err">${errs.map(esc).join('<br>')}</div>`; form.querySelector(':invalid')?.focus(); return; }
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    const row = await saveJob({
      ...(editing ? { id: editing } : {}),
      title: d.title.trim(), area: d.area, city: city.name, department: city.dept === py.CAPITAL ? null : city.dept, modality: d.modality, jornada: d.jornada || null, preguntas: preg.length ? preg : null,
      ...pay.values, documents: d.documents, description: d.description.trim(), requirements: d.requirements.trim() || null,
      apply_url: d.apply_url.trim() || null, apply_email: d.apply_email.trim() || null, apply_whatsapp: wa,
      wants_portuguese: !!d.wants_portuguese, confidential: !!d.confidential,
      ...(d.days ? { expires_at: new Date(Date.now() + (+d.days) * 86400000).toISOString() } : {}),
    });
    const edited = !!editing;
    stopEdit();
    const done = edited
      ? (row.status === 'published' ? t('Cambios guardados. La página de la vacancia se actualiza en hasta 30 minutos.') : t('Cambios guardados. La vacancia queda en revisión antes de aparecer en el sitio.'))
      : (row.status === 'published' ? t('¡Publicada! Ya aparece en el sitio.')
        : row.review_reason === 'first' ? t('Recibida. Revisamos la primera vacancia de tu empresa antes de publicarla y te avisamos por correo; las siguientes salen al instante.') : row.review_reason === 'link' ? t('Recibida. Las primeras vacancias con link externo se revisan antes de salir. Te avisamos por correo.') : t('Recibida. La revisamos y te avisamos por correo.'));
    $('#msg').innerHTML = `<div class="alert alert-ok">${esc(done)}</div>`;
    load();
  } catch (err) {
    $('#msg').innerHTML = `<div class="alert alert-err">${esc(t(/límite diario/i.test(String(err?.message)) ? 'Mientras revisamos tu empresa podés cargar hasta 30 vacancias por día. Con la cuenta aprobada, no hay límite.' : 'No se pudo guardar la vacancia. Revisá los datos y probá de nuevo.'))}</div>`;
  } finally { btn.disabled = false; }
});

$('#descargar').addEventListener('click', async () => {
  let data;
  try { data = await exportData(); } catch { toast(t('No se pudo descargar. Probá de nuevo.')); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'mis-datos-sebuscapy.json'; a.click();
});
$('#eliminar').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('Tocá de nuevo para eliminar la cuenta y todas tus vacancias'); return; }
  b.disabled = true;
  try { await deleteAccount(); location.href = '../'; }
  catch { b.disabled = false; toast(t('No se pudo eliminar. Probá de nuevo.')); }
});
try { await load(); }
catch { $('#estado').innerHTML = `<div class="alert alert-err">${esc(t('No pudimos cargar tus vacancias. Recargá la página.'))}</div>`; }
applyI18n();
