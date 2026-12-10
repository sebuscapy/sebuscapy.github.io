import { boot } from './app.js';
import { session, isAdmin, myCompany, myJobs, saveJob, setMyJobStatus, answerHire, exportData, deleteAccount, signOut, flagWords } from './api.js';
import { AREAS } from './job-view.js';
import { cityCombobox, loadCities } from './cities.js';
import { t, applyI18n } from './i18n.js';
import { $, esc, toast, daysUntil, daysSince } from './lib.js';

boot({ page: 'empresas' });
if (!(await session())) location.replace('ingresar.html?expirada=1');
const py = await loadCities();
let company = null, jobs = [];
const STATUS = { published: ['Publicada', 'tag-ok'], review: ['En revisión', 'tag-warn'], rejected: ['Rechazada', 'tag-orange'], removed: ['Retirada', 'tag-orange'], expired: ['Vencida', ''], closed: ['Cerrada', ''] };

$('#area').innerHTML = AREAS.map((a) => `<option value="${esc(a)}">${esc(t(a))}</option>`).join('');
cityCombobox($('#ciudad'), { root: '../' });

async function load() {
  company = await myCompany();
  if (!company && await isAdmin()) { location.replace('../admin/'); return; }
  if (!company) { $('#estado').innerHTML = `<div class="alert alert-warn">${esc(t('Tu cuenta no tiene empresa asociada. Escribinos para revisarlo.'))}</div>`; return; }
  $('#empresa-nombre').textContent = company.name;
  const S = {
    pending: ['alert-warn', t('Estamos revisando tu empresa. Te vamos a escribir por WhatsApp para confirmar los datos. Ya podés cargar vacancias: salen apenas aprobemos la cuenta.')],
    approved: ['alert-ok', t('Tu empresa está verificada: tus vacancias salen al instante. Publicá todas las que tengas.')],
    rejected: ['alert-err', t('No pudimos verificar tu empresa. Escribinos si creés que es un error.')],
    blocked: ['alert-err', t('Tu cuenta está bloqueada por no cumplir las reglas de publicación.')],
  }[company.status];
  $('#estado').innerHTML = `<div class="alert ${S[0]}">${esc(S[1])}</div>`;
  $('#nota-publicar').textContent = company.status === 'approved' ? t('Sale al instante. Solo pasan por revisión las que mencionan cobros o trabajo en el exterior.') : t('Queda en revisión hasta que aprobemos tu empresa.');
  jobs = await myJobs();
  const pub = jobs.filter((j) => j.status === 'published').length;
  const rev = jobs.filter((j) => j.status === 'review').length;
  const clicks = jobs.reduce((a, j) => a + (j.clicks || 0), 0);
  $('#stats').innerHTML = [[t('Publicadas'), pub], [t('En revisión'), rev], [t('Clics en «Postularme»'), clicks]].map(([l, v]) => `<div class="stat"><span>${esc(l)}</span><b>${v}</b></div>`).join('');
  $('#tabla').innerHTML = jobs.length ? jobs.map((j) => {
    const [lab, cls] = STATUS[j.status] || [j.status, ''];
    const exp = j.status === 'published' ? `${t('en')} ${Math.max(daysUntil(j.expires_at), 0)} ${t('días')}` : new Date(j.expires_at).toLocaleDateString();
    return `<tr><td><strong>${esc(j.title)}</strong><div class="muted" style="font-size:13px">${esc(j.city)}${j.confidential ? `, ${esc(t('confidencial'))}` : ''}</div></td>
      <td><span class="tag ${cls}">${esc(t(lab))}</span>${j.flags?.length && j.status === 'review' ? `<div class="muted" style="font-size:12px;margin-top:4px">${esc(t('Menciona'))}: ${esc(j.flags.join(', '))}</div>` : ''}</td>
      <td>${j.clicks || 0}</td><td>${esc(exp)}</td>
      <td style="white-space:nowrap">${j.status === 'published' ? `<a href="../vacancia/${encodeURIComponent(j.slug)}/" class="btn btn-line btn-sm">${esc(t('Ver'))}</a> <button class="btn btn-line btn-sm" data-close="${j.id}">${esc(t('Cerrar'))}</button>` : ''}${['expired', 'closed'].includes(j.status) ? `<button class="btn btn-line btn-sm" data-renew="${j.id}">${esc(t('Renovar 30 días'))}</button>` : ''}</td></tr>`;
  }).join('') : `<tr><td colspan="5" class="muted">${esc(t('Todavía no publicaste vacancias.'))}</td></tr>`;
  const ask = jobs.filter((j) => ['expired', 'closed'].includes(j.status) && !j.hire && daysSince(j.expires_at) <= 30);
  $('#preguntas').innerHTML = ask.map((j) => `<section class="band grain" style="border-radius:14px;padding:20px 22px;display:flex;flex-wrap:wrap;gap:14px 24px;align-items:center;position:relative" data-q="${j.id}">
      <span style="flex:1 1 320px"><strong style="font-family:var(--display);font-size:19px;display:block">«${esc(j.title)}» ${esc(t(j.status === 'closed' ? 'fue cerrada' : 'venció'))}</strong><span style="font-size:14px;color:#C5CDE2">${esc(t('¿Contrataste a alguien que llegó por Se Busca PY? Tu respuesta es anónima en las estadísticas.'))}</span></span>
      <span class="row" style="gap:8px"><button class="btn btn-bright btn-sm" data-hire="si">${esc(t('Sí, contraté'))}</button><button class="btn btn-sm" style="color:#fff;border:1.5px solid rgba(255,255,255,.4)" data-hire="no">${esc(t('No'))}</button><button class="btn btn-sm" style="color:#fff;border:1.5px solid rgba(255,255,255,.4)" data-hire="aun">${esc(t('Todavía no sé'))}</button></span></section>`).join('');
}

document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-close]'); const r = e.target.closest('[data-renew]'); const h = e.target.closest('[data-hire]');
  try {
    if (c) { await setMyJobStatus(c.dataset.close, 'closed'); toast(t('Vacancia cerrada')); load(); }
    if (r) { await setMyJobStatus(r.dataset.renew, 'renew', 30); toast(t('Vacancia renovada')); load(); }
    if (h) { const box = h.closest('[data-q]'); await answerHire(box.dataset.q, h.dataset.hire); box.innerHTML = `<strong>${esc(t('¡Gracias por responder! Nos ayuda a mejorar el sitio.'))}</strong>`; }
  } catch { toast(t('No se pudo guardar. Probá de nuevo.')); }
});

const form = $('#form-vacancia');
const checkFlags = () => {
  const hits = flagWords(`${form.title.value} ${form.description.value} ${form.requirements.value}`);
  $('#aviso').innerHTML = hits.length ? `<div class="alert alert-warn"><span><strong style="display:block;color:#9A3412">${esc(t('Esta vacancia va a pasar por revisión manual'))}</strong>${esc(t('El texto menciona'))} ${hits.map((w) => `«${esc(w)}»`).join(', ')}. ${esc(t('Si la vacancia cobra algo a los candidatos, no se publica y la cuenta se bloquea. Si es un error, explicalo en la descripción.'))}</span></div>` : '';
};
form.addEventListener('input', checkFlags);
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(form));
  const city = py.ALL.find((x) => x.name === d.city.trim());
  const errs = [];
  if (!form.checkValidity()) errs.push(t('Completá los campos marcados.'));
  if (!city) errs.push(t('Elegí la ciudad de la lista.'));
  if (!d.apply_url && !d.apply_email) errs.push(t('Indicá un link o un correo para postularse.'));
  if (errs.length) { $('#msg').innerHTML = `<div class="alert alert-err">${errs.map(esc).join('<br>')}</div>`; form.querySelector(':invalid')?.focus(); return; }
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    const row = await saveJob({
      title: d.title.trim(), area: d.area, city: city.name, department: city.dept === py.CAPITAL ? null : city.dept, modality: d.modality,
      salary: d.salary.trim() || null, documents: d.documents, description: d.description.trim(), requirements: d.requirements.trim() || null,
      apply_url: d.apply_url.trim() || null, apply_email: d.apply_email.trim() || null,
      wants_portuguese: !!d.wants_portuguese, confidential: !!d.confidential,
      expires_at: new Date(Date.now() + (+d.days) * 86400000).toISOString(),
    });
    form.reset(); $('#aviso').innerHTML = '';
    $('#msg').innerHTML = `<div class="alert alert-ok">${esc(row.status === 'published' ? t('¡Publicada! Ya aparece en el sitio.') : t('Recibida. La revisamos y te avisamos.'))}</div>`;
    load();
  } catch (err) {
    $('#msg').innerHTML = `<div class="alert alert-err">${esc(t('No se pudo guardar la vacancia. Revisá los datos y probá de nuevo.'))}</div>`;
  } finally { btn.disabled = false; }
});

$('#salir').addEventListener('click', async () => { await signOut(); location.href = '../'; });
$('#descargar').addEventListener('click', async () => {
  const data = await exportData();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'mis-datos-sebuscapy.json'; a.click();
});
$('#eliminar').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('Tocá de nuevo para eliminar la cuenta y todas tus vacancias'); return; }
  await deleteAccount(); location.href = '../';
});
await load();
applyI18n();
