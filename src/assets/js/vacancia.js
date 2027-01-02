// Página de una vacancia: postular, compartir, copiar enlace y denunciar
import { boot, loggedIn } from './app.js';
import { sesionEquipo } from './cookies.js';
import { getJob, listJobs, vacanciaCerrada, report, requestTakedown, track } from './api.js';
import { cityLabel, jobPageBody, expiresLabel, esc, titleWithPlace, parecidas, parecidasBody, soloRemota } from './job-view.js';
import { t, applyI18n } from './i18n.js';
import { toast, storage } from './lib.js';
import { mia, marcar, quitar } from './mis.js';

const REASONS = ['Me pidieron dinero, un depósito o pagar un curso', 'La empresa no existe o el contacto no responde', 'La información es falsa o engañosa', 'Pide requisitos discriminatorios (edad, sexo, foto, «buena presencia»)', 'Otro motivo', 'La vacancia ya cerró', 'Los datos están equivocados (ciudad, sueldo, contacto)'];
const ORDEN = [0, 5, 6, 1, 2, 3, 4];   // el número es lo que se guarda: no se cambia, solo el orden en pantalla

const ROOT = () => document.documentElement.dataset.root || '/';
// Candidatas: la misma área (o las remotas) y la misma ciudad. La elección la hace parecidas(), igual que al generar el sitio.
async function buscarParecidas(j, max) {
  const lugar = soloRemota(j) ? ['Remoto'] : [j.city];
  const r = await Promise.all([listJobs({ areas: [j.area], limit: 60 }), listJobs({ cities: lugar, areas: [j.area], limit: 30 }), listJobs({ cities: lugar, limit: 30 })]);
  return parecidas(j, [...new Map(r.flatMap((x) => x.rows).map((x) => [x.slug, x])).values()], max);
}
function ponerParecidas(box, lista, titulo) {
  if (!lista.length || document.getElementById('parecidas')) return;
  box.insertAdjacentHTML('beforeend', parecidasBody(lista, ROOT(), titulo));
  applyI18n(box);
}

// La vacancia se retiró, se cerró o venció: no se muestra el correo ni el link para postularse. Abajo van otras parecidas.
// El nombre del puesto solo llega si venció (public_vacancia_cerrada): de las retiradas a pedido no se dice nada.
function avisoCerrada(v) {
  const lugar = v && (soloRemota(v) ? 'Remoto' : v.city), q = new URLSearchParams({ alerta: 1 });
  if (v?.title) q.set('q', v.title.replace(/\/[ao]s?\b|\([^)]*\)/gi, '').trim().split(/\s+/)[0]);
  if (lugar) q.set('c', lugar);
  return `<div class="wrap section" style="padding-bottom:36px"><div class="empty cerrada">
    <span class="tag" data-i18n>Vacancia cerrada</span>
    <h1>${v?.title ? `${esc(v.title)}${lugar ? ` <small>${esc(lugar === 'Remoto' ? t('Remoto') : cityLabel(lugar, t))}</small>` : ''}` : `<span data-i18n>Esta vacancia ya no está disponible</span>`}</h1>
    <p data-i18n>${v?.title ? 'Estuvo abierta en Se Busca PY, pero la empresa la cerró o venció el plazo. Ya no se puede postular.' : 'Puede haber vencido o la empresa la cerró.'}</p>
    <div class="row" style="gap:10px">${v ? `<a class="btn btn-dark" href="${ROOT()}boletin.html?${esc(String(q))}" data-i18n>Avisarme si sale otra parecida</a>` : ''}<a class="btn ${v ? 'btn-line' : 'btn-dark'}" href="${ROOT()}vacancias.html" data-i18n>Ver vacancias abiertas</a></div>
  </div></div>`;
}
async function showUnavailable() {
  document.title = 'Esta vacancia ya no está disponible | Se Busca PY';   // applyI18n() lo traduce
  const box = document.getElementById('vacancia'), slug = slugFromAddress();
  const v = slug ? await Promise.race([vacanciaCerrada(slug).catch(() => null), new Promise((r) => setTimeout(r, 4000, null))]) : null;
  box.innerHTML = avisoCerrada(v) + (v ? '<p class="wrap muted" id="buscando" data-i18n>Buscando otras parecidas…</p>' : '');
  applyI18n(box);
  if (v) await buscarParecidas(v, 6).then((l) => ponerParecidas(box, l, 'Estas siguen abiertas y se parecen')).catch(() => {});
  document.getElementById('buscando')?.remove();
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
  document.title = `${titleWithPlace(job)} | Se Busca PY`;
  box.innerHTML = jobPageBody(job, document.documentElement.dataset.root || '/');
  applyI18n(box);
  buscarParecidas(job, 4).then((l) => ponerParecidas(box, l)).catch(() => {});
  return job.id;
}

// Cada persona cuenta una vez por día en este navegador (con una marca local, sin identificadores).
// No cuentan quien tiene la sesión abierta (empresa o administrador) ni los robots de buscadores.
function countOnce(kind, jobId) {
  if (loggedIn() || sesionEquipo() || /bot|crawl|spider|lighthouse/i.test(navigator.userAgent)) return;
  const key = `sbpy-${kind}-${jobId}`, today = new Date().toISOString().slice(0, 10);
  if (storage(key) === today) return;
  storage(key, today);
  let source = null; try { source = sessionStorage.getItem('sbpy-origen'); } catch { /* sin almacenamiento */ }
  track(kind, { jobId, source });
}

boot({ page: 'vacancias' });
const jobId = await ensureRendered();
if (jobId) {
  const url = location.origin + location.pathname;
  countOnce('job_view', jobId);
  const vence = () => document.querySelectorAll('[data-expires]').forEach((el) => { el.querySelector('.exp-label').textContent = expiresLabel(el.dataset.expires, t); });
  vence();
  document.addEventListener('langchange', vence);
  // Guardar o marcar como postulada: queda solo en este navegador.
  const barra = document.getElementById('mia'), slugMia = slugFromAddress();
  if (barra && slugMia) {
    const pintar = () => { const e = mia(slugMia)?.estado; barra.querySelectorAll('[data-mia]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mia === 'guardada' ? !!e : !!e && e !== 'guardada'))); const g = barra.querySelector('[data-mia=guardada] span'); g.dataset.es = e ? 'Guardada' : 'Guardar'; g.textContent = t(g.dataset.es); };
    barra.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-mia]'); if (!b) return;
      const puesta = b.getAttribute('aria-pressed') === 'true', d = { slug: slugMia, ...barra.dataset };
      const ok = !puesta ? marcar(d, b.dataset.mia) : b.dataset.mia === 'guardada' ? quitar(slugMia) : marcar(d, 'guardada');
      toast(t(!ok ? 'Este navegador no deja guardar.' : !mia(slugMia) ? 'Vacancia quitada' : 'Guardada en este navegador'));
      pintar();
    });
    pintar();
  }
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
  // Retiro a pedido de quien publicó la vacancia original (empresa, consultora o reclutador/a).
  const retiro = document.getElementById('retiro');
  document.getElementById('abrir-retiro')?.addEventListener('click', (ev) => {
    ev.currentTarget.hidden = true;
    const root = document.documentElement.dataset.root || '/';
    retiro.innerHTML = `<form class="report-form" id="form-retiro" style="margin-top:10px;border-color:#CBD5E1">
      <strong style="font-size:15px">${esc(t('Retirar esta vacancia de Se Busca PY'))}</strong>
      <span style="font-size:13px">${esc(t('Con el correo de la empresa (del mismo dominio que la vacancia o que el sitio de la empresa), la vacancia sale del sitio en el momento. Con otro correo, el equipo confirma el pedido antes de retirarla.'))}</span>
      <label class="f" style="flex-direction:column;align-items:stretch;gap:4px;font-weight:600">${esc(t('Su correo'))}<input class="input" name="email" type="email" required maxlength="200" autocomplete="email"></label>
      <label class="f" style="flex-direction:column;align-items:stretch;gap:4px;font-weight:600">${esc(t('Empresa o consultora (opcional)'))}<input class="input" name="empresa" maxlength="120" autocomplete="organization"></label>
      <textarea name="motivo" rows="2" maxlength="1000" aria-label="${esc(t('Motivo (opcional)'))}" placeholder="${esc(t('Motivo (opcional)'))}"></textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-dark btn-sm" type="submit">${esc(t('Retirar la vacancia'))}</button><button class="btn btn-sm" type="button" id="cancelar-retiro" style="background:transparent">${esc(t('Cancelar'))}</button></div>
      <span style="font-size:12px;color:#5B6478">${esc(t('Usamos su correo solo para registrar el pedido. No necesita crear una cuenta.'))}</span></form>`;
    const f = document.getElementById('form-retiro');
    f.email.focus();
    document.getElementById('cancelar-retiro').onclick = () => { retiro.innerHTML = ''; document.getElementById('abrir-retiro').hidden = false; };
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const r = await requestTakedown(jobId, f.email.value.trim(), f.empresa.value.trim(), f.motivo.value.trim());
        const publicar = `<a href="${root}empresa/registro.html" style="font-weight:700">${esc(t('Prefiero publicar yo mismo/a, con mis datos'))}</a>`;
        retiro.innerHTML = r === 'pending'
          ? `<div class="status-ok" role="status" style="margin-top:10px"><strong style="display:block;font-size:15px">${esc(t('Pedido recibido'))}</strong>${esc(t('No pudimos comprobar que el correo sea de la empresa de esta vacancia, así que el equipo confirma el pedido y la retira lo antes posible. Si quiere que salga en el momento, envíe el pedido desde el correo de la empresa.'))}</div>`
          : r === 'review'
          ? `<div class="status-ok" role="status" style="margin-top:10px"><strong style="display:block;font-size:15px">${esc(t('Pedido recibido'))}</strong>${esc(t('Esta vacancia fue publicada por una empresa registrada. El equipo confirma el pedido y la retira.'))}</div>`
          : `<div class="status-ok" role="status" style="margin-top:10px"><strong style="display:block;font-size:15px">${esc(t('Listo: la vacancia fue retirada'))}</strong>${esc(t('No vamos a volver a publicar vacancias de su empresa ni de su correo. Disculpe la molestia.'))}<br><br>${esc(t('Si en algún momento quiere difundir sus vacancias a su manera, puede publicarlas gratis y editarlas cuando quiera.'))} ${publicar}</div>`;
      } catch (err) {
        btn.disabled = false;
        toast(t(/Correo/.test(err?.message || '') ? 'Revisá el correo.' : /Demasiados/.test(err?.message || '') ? 'Demasiados pedidos. Probá de nuevo en una hora.' : 'No se pudo enviar. Probá de nuevo.'));
      }
    });
  });
  const box = document.getElementById('denuncia');
  document.getElementById('abrir-denuncia').addEventListener('click', () => {
    box.innerHTML = `<form class="report-form" id="form-denuncia"><strong style="font-size:15px">${esc(t('¿Qué pasó con esta vacancia?'))}</strong>
      ${ORDEN.map((i) => `<label><input type="radio" name="motivo" value="${i}" ${i === 0 ? 'checked' : ''}>${esc(t(REASONS[i]))}</label>`).join('')}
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
