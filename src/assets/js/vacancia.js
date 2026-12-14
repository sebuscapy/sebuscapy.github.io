// Página de una vacancia: postular, compartir, copiar enlace y denunciar
import { boot, loggedIn } from './app.js';
import { getJob, report, track } from './api.js';
import { jobPageBody, expiresLabel, esc } from './job-view.js';
import { t, applyI18n } from './i18n.js';
import { toast, storage } from './lib.js';

const REASONS = ['Me pidieron dinero, un depósito o pagar un curso', 'La empresa no existe o el contacto no responde', 'La información es falsa o engañosa', 'Pide requisitos discriminatorios (edad, sexo, foto, «buena presencia»)', 'Otro motivo'];

// La vacancia se retiró, se cerró o venció: no se muestra el correo ni el link para postularse.
function showUnavailable() {
  document.title = `${t('Esta vacancia ya no está disponible')} | Se Busca PY`;
  document.getElementById('vacancia').innerHTML = `<div class="wrap section"><div class="empty"><strong>${esc(t('Esta vacancia ya no está disponible'))}</strong><span>${esc(t('Puede haber vencido o la empresa la cerró.'))}</span><a class="btn btn-dark" href="${document.documentElement.dataset.root || '/'}vacancias.html">${esc(t('Ver vacancias abiertas'))}</a></div></div>`;
}

const slugFromAddress = () => {
  const m = location.pathname.match(/vacancia\/([^/]+)\/?$/) || [null, new URLSearchParams(location.search).get('v')];
  return m[1] && decodeURIComponent(m[1]);
};

async function ensureRendered() {
  const slug = slugFromAddress();
  const shown = document.getElementById('postular');
  if (shown) {
    // La página ya generada puede estar atrasada: se confirma en la base.
    // Si la base no responde, la página se deja como está.
    if (slug) getJob(slug).then((job) => { if (!job) showUnavailable(); }).catch(() => {});
    return shown.dataset.job;
  }
  // Si la página aún no fue generada (vacancia recién publicada), la armamos en el navegador.
  const job = slug ? await getJob(slug).catch(() => null) : null;
  if (!job) { showUnavailable(); return null; }
  const box = document.getElementById('vacancia');
  document.title = `${job.title} en ${job.city} | Se Busca PY`;
  box.innerHTML = jobPageBody(job, document.documentElement.dataset.root || '/');
  applyI18n(box);
  return job.id;
}

// Cada persona cuenta una vez por día en este navegador (sin cookies ni identificadores).
// No cuentan quien tiene la sesión abierta (empresa o administrador) ni los robots de buscadores.
function countOnce(kind, jobId) {
  if (loggedIn() || /bot|crawl|spider|lighthouse/i.test(navigator.userAgent)) return;
  const key = `sbpy-${kind}-${jobId}`, today = new Date().toISOString().slice(0, 10);
  if (storage(key) === today) return;
  storage(key, today);
  track(kind, { jobId });
}

boot({ page: 'vacancias' });
const jobId = await ensureRendered();
if (jobId) {
  const url = location.origin + location.pathname;
  countOnce('job_view', jobId);
  document.querySelectorAll('[data-expires]').forEach((el) => { el.querySelector('.exp-label').textContent = expiresLabel(el.dataset.expires, t); });
  const dialog = document.getElementById('d-postular');
  document.getElementById('postular').addEventListener('click', (e) => {
    countOnce('apply', jobId);
    if (!dialog?.showModal) return;
    e.preventDefault();
    dialog.showModal();
  });
  dialog?.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.querySelectorAll('[data-apply-extra]').forEach((a) => a.addEventListener('click', () => countOnce('apply', jobId)));
  document.getElementById('copiar-correo')?.addEventListener('click', async (e) => {
    const button = e.currentTarget;
    try {
      await navigator.clipboard.writeText(document.getElementById('correo').textContent);
      button.textContent = t('Correo copiado');
    } catch { getSelection().selectAllChildren(document.getElementById('correo')); } // sin permiso: queda seleccionado
  });
  const title = document.querySelector('.job-hero h1').textContent;
  const wa = document.getElementById('compartir-wa');
  wa.href = `https://wa.me/?text=${encodeURIComponent(`${title}: ${url}?utm_source=whatsapp`)}`;
  wa.addEventListener('click', () => track('share_whatsapp', { jobId }));
  document.getElementById('copiar').addEventListener('click', async (e) => {
    const btn = e.currentTarget; // después del await, e.currentTarget ya es null
    try { await navigator.clipboard.writeText(url); } catch { /* sin permiso: igual mostramos el enlace */ }
    btn.textContent = t('Enlace copiado');
    toast(t('Enlace copiado'));
    track('copy_link', { jobId });
  });
  const box = document.getElementById('denuncia');
  document.getElementById('abrir-denuncia').addEventListener('click', () => {
    box.innerHTML = `<form class="report-form" id="form-denuncia"><strong style="font-size:15px">${esc(t('¿Qué pasó con esta vacancia?'))}</strong>
      ${REASONS.map((r, i) => `<label><input type="radio" name="motivo" value="${i}" ${i === 0 ? 'checked' : ''}>${esc(t(r))}</label>`).join('')}
      <textarea name="detalle" rows="3" maxlength="1000" aria-label="${esc(t('Contanos más (opcional)'))}" placeholder="${esc(t('Contanos más (opcional). No escribas datos de tu tarjeta ni contraseñas.'))}"></textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-orange btn-sm" type="submit">${esc(t('Enviar denuncia'))}</button><button class="btn btn-sm" type="button" id="cancelar-denuncia" style="background:transparent">${esc(t('Cancelar'))}</button></div>
      <span style="font-size:12px;color:#5B6478">${esc(t('La denuncia es anónima. No necesitás crear una cuenta.'))}</span></form>`;
    const f = document.getElementById('form-denuncia');
    f.querySelector('input').focus();
    document.getElementById('cancelar-denuncia').onclick = () => location.reload();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        await report(jobId, +f.motivo.value, f.detalle.value.trim());
        box.innerHTML = `<div class="status-ok" role="status"><strong style="display:block;font-size:15px">${esc(t('Denuncia enviada'))}</strong>${esc(t('La vamos a revisar. Si se confirma, retiramos la vacancia y podemos suspender a la empresa. Mientras tanto, no pagues nada.'))}</div>`;
      } catch {
        btn.disabled = false; toast(t('No se pudo enviar. Probá de nuevo.'));
      }
    });
  });
}
