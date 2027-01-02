// Acceso a datos: Supabase en producción, datos de ejemplo en modo demostración.
import { CONFIG, DEMO } from './config.js';
import { borrarSesion, LLAVE_SESION } from './cookies.js';
import { DEMO_JOBS } from './demo-data.js';
import { norm } from './lib.js';
import { conPalabra, palabras } from './busca.js';
import { soloRemota } from './job-view.js';
import { browserCountry } from './timezones.js';
import { salaryText } from './salary.js';

// Se guarda la promesa (no el cliente): dos llamadas simultáneas reciben el mismo cliente, nunca dos.
let _sbP = null;
export function sb() {
  if (DEMO) return Promise.resolve(null);
  return (_sbP ??= import('./vendor/supabase-js.js') /* la arma scripts/build.mjs */
    .then(({ createClient }) => createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: LLAVE_SESION } })));
}
const must = ({ data, error }) => { if (error) throw error; return data; };

// ---------- público ----------
export async function listJobs(f = {}) {
  const limit = f.limit ?? 20, offset = f.offset ?? 0;
  if (DEMO) {
    const rows = conPalabra(DEMO_JOBS.filter((j) => {
      if (f.cities?.length && !(f.cities.includes(j.city) && !soloRemota(j)) && !(f.cities.includes('Remoto') && j.modality === 'remoto')) return false;
      if (f.areas?.length && !f.areas.includes(j.area)) return false;
      if (f.modality?.length && !f.modality.includes(j.modality)) return false;
      if (f.docs?.length && !f.docs.includes(j.documents)) return false;
      if (f.jornada?.length && !f.jornada.includes(j.jornada)) return false;
      if (f.pt && !j.wants_portuguese) return false;
      if (f.dias && Date.now() - new Date(j.published_at) > f.dias * 864e5) return false;
      if (f.empresa && j.company_name !== f.empresa) return false;
      return true;
    }), f.q);
    return { rows: rows.slice(offset, offset + limit), total: rows.length };
  }
  const c = await sb();
  // La misma regla que conPalabra() (busca.js): primero la frase; si no está en ninguna vacancia, todas las palabras.
  const frase = (f.q || '').replace(/[%*,()_\\"]/g, ' ').trim().replace(/\s+/g, ' '), ws = f.q ? palabras(f.q) : [];
  if (f.q && !ws.length) return { rows: [], total: 0 };
  if (/ /.test(frase)) { const r = await pedir(c, f, [frase], offset, limit); if (r.total) return r; }
  return pedir(c, f, ws, offset, limit);
}
async function pedir(c, f, terminos, offset, limit) {
  // Desempate pelo id: vagas publicadas no mesmo instante (lotes da busca diária) não podem repetir nem sumir ao tocar «Ver más».
  let q = c.from('public_jobs').select('*', { count: 'exact' }).order('published_at', { ascending: false }).order('id', { ascending: true }).range(offset, offset + limit - 1);
  // Con o sin tilde da lo mismo («tecnico» encuentra «técnico»): en palabras largas cada vocal, y la n o ñ entre vocales, vale por cualquier letra.
  for (const x of terminos) {
    const t = x.split(' ').map((w) => (w.length < 5 ? w : w.replace(/(?<=[aeiouáéíóú])[nñ](?=[aeiouáéíóú])|[aeiouáéíóúü]/gi, '_'))).join(' ');
    q = q.or(`title.ilike.%${t}%,area.ilike.%${t}%,description.ilike.%${t}%,company_name.ilike.%${t}%,and(city.ilike.%${t}%,modality.neq.remoto)`);
  }
  if (f.cities?.length) {
    const cs = f.cities.filter((x) => x !== 'Remoto');
    const parts = [];
    // Las remotas de otros sitios no cuentan como vacancias de la ciudad (ver soloRemota en job-view.js).
    const en = `city.in.(${cs.map((x) => `"${x.replace(/"/g, '')}"`).join(',')})`;
    if (cs.length) parts.push(`and(${en},modality.neq.remoto)`, `and(${en},source.eq.company)`);
    if (f.cities.includes('Remoto')) parts.push('modality.eq.remoto');
    q = q.or(parts.join(','));
  }
  if (f.areas?.length) q = q.in('area', f.areas);
  if (f.modality?.length) q = q.in('modality', f.modality);
  if (f.docs?.length) q = q.in('documents', f.docs);
  if (f.jornada?.length) q = q.in('jornada', f.jornada);
  if (f.pt) q = q.eq('wants_portuguese', true);
  if (f.dias) q = q.gte('published_at', new Date(Date.now() - f.dias * 864e5).toISOString());
  if (f.empresa) q = q.ilike('company_name', f.empresa.replace(/[%_\\]/g, '\\$&'));
  const { data, error, count } = await q;
  if (error) throw error;
  return { rows: data, total: count ?? data.length };
}

// Las guardadas que siguen publicadas (de a 60, para que la dirección del pedido no sea demasiado larga).
export async function jobsBySlugs(slugs) {
  if (DEMO) return DEMO_JOBS.filter((j) => slugs.includes(j.slug));
  const c = await sb(), partes = [];
  for (let i = 0; i < slugs.length; i += 60) partes.push(slugs.slice(i, i + 60));
  return (await Promise.all(partes.map(async (p) => must(await c.from('public_jobs').select('slug,title,city,department,modality,source,verified,confidential,company_name,expires_at').in('slug', p))))).flat();
}

export async function getJob(slug) {
  if (DEMO) return DEMO_JOBS.find((j) => j.slug === slug || j.id === slug) || null;
  const c = await sb();
  const { data, error } = await c.from('public_jobs').select('*').eq('slug', slug).maybeSingle();
  if (error) throw error;
  return data;
}

// Vacancias abiertas de una empresa verificada (no incluye las confidenciales ni las de la búsqueda diaria).
export async function companyJobs(name) {
  if (DEMO) return DEMO_JOBS.filter((j) => j.verified && !j.confidential && j.company_name === name);
  const c = await sb();
  return must(await c.from('public_jobs').select('*').eq('company_name', name).eq('verified', true).eq('confidential', false).order('published_at', { ascending: false }));
}
export async function counts() {
  if (DEMO) {
    const cities = {}, areas = {}, docs = {};
    DEMO_JOBS.forEach((j) => { if (!soloRemota(j)) cities[j.city] = (cities[j.city] || 0) + 1; docs[j.documents] = (docs[j.documents] || 0) + 1; areas[j.area] = (areas[j.area] || 0) + 1; });
    return { total: DEMO_JOBS.length, cities, areas, docs, portuguese: DEMO_JOBS.filter((j) => j.wants_portuguese).length };
  }
  const c = await sb();
  return must(await c.rpc('public_counts'));
}

// Lo que cambia solo en la portada: vitrina, novedades, empresas, más buscadas, áreas y atajos.
export async function portada() {
  if (DEMO) {
    const n = (k) => Object.entries(DEMO_JOBS.reduce((m, j) => { if (j[k]) m[j[k]] = (m[j[k]] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
    const areas = n('area').filter(([a]) => a !== 'Otros');
    return { vitrina: DEMO_JOBS, nuevas: { dia: DEMO_JOBS.length, semana: DEMO_JOBS.length, empresas: 3, ciudades: 4 }, horas: DEMO_JOBS.reduce((m, j) => { const h = Math.floor(new Date(j.published_at) / 36e5); m[h] = (m[h] || 0) + 1; return m; }, {}), empresas: n('company_name').map(([nombre, c]) => ({ nombre, n: c })), buscadas: DEMO_JOBS.slice(0, 5),
      areas: areas.slice(0, 6).map(([area, c]) => ({ area, n: c })), atajos: { areas: areas.slice(0, 3).map(([a]) => a), ciudades: n('city').slice(0, 2).map(([c]) => c) }, remotas: 2, portugues: 2 };
  }
  const c = await sb();
  return must(await c.rpc('public_portada'));
}
// Área, ciudad y modalidad de una vacancia que ya no está abierta, para ofrecer parecidas.
export async function vacanciaCerrada(slug) {
  if (DEMO) return { area: 'Ventas', city: 'Luque', modality: 'presencial', source: 'daily', title: /retirada/.test(slug) ? null : 'Cajero/a' };
  const c = await sb();
  return must(await c.rpc('public_vacancia_cerrada', { p_slug: slug }));
}

export async function report(jobId, reason, details) {
  if (DEMO) return true;
  const c = await sb();
  must(await c.from('reports').insert({ job_id: jobId, reason, details: details || null }));
  return true;
}

// Pedido de retiro de quien publicó la vacancia original. Devuelve 'removed', 'review' o 'not_found'.
export async function requestTakedown(jobId, email, company, reason) {
  if (DEMO) return 'removed';
  const c = await sb();
  return must(await c.rpc('request_takedown', { p_job: jobId, p_email: email, p_company: company || null, p_reason: reason || null }));
}

export async function track(kind, { jobId = null, page = null, source = null } = {}) {
  if (DEMO || navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)) return;
  try {
    const c = await sb();
    await c.from('events').insert({ kind, job_id: jobId, page: page ? page.slice(0, 200) : null, source, country: browserCountry() });
  } catch { /* las estadísticas nunca rompen la página */ }
}

// ---------- avisos en el celular ----------
// Lo que el robô aprendió para «Armá tu currículum», y las respuestas que la persona elige dar (oficios, nunca el currículum).
export async function cvAprendido() { if (DEMO) return null; const c = await sb(); return must(await c.rpc('cv_aprendido')); }
export async function cvVotar(perfil, vaga, motivo) { if (DEMO) return; const c = await sb(); must(await c.rpc('cv_votar', { p_perfil: perfil, p_vaga: vaga, p_motivo: motivo })); }
export async function cvEnsenar(frase) { if (DEMO) return; const c = await sb(); must(await c.rpc('cv_ensenar', { p_frase: frase })); }
export async function pushChave() { if (DEMO) return null; const c = await sb(); return must(await c.rpc('push_chave')); }
export async function pushInscrever(s, f) {
  if (DEMO) return 'ok';
  const c = await sb(), k = s.toJSON();
  return must(await c.rpc('push_inscrever', { p_endpoint: k.endpoint, p_p256dh: k.keys.p256dh, p_auth: k.keys.auth, p_cidades: f.cidades, p_areas: f.areas, p_palavra: f.palavra, p_lang: f.lang }));
}
export async function pushSair(endpoint) { if (DEMO) return 'ok'; const c = await sb(); return must(await c.rpc('push_sair', { p_endpoint: endpoint })); }

// ---------- cuentas de empresa ----------
export async function session() {
  if (DEMO) return demoState().session;
  const c = await sb();
  const { data } = await c.auth.getSession();
  return data.session;
}
export async function signUp(f, captchaToken) {
  if (DEMO) { demoState().pendingEmail = f.email; return { needsConfirm: true }; }
  const c = await sb();
  const { data, error } = await c.auth.signUp({
    email: f.email, password: f.password,
    options: {
      emailRedirectTo: new URL('empresa/panel.html', document.baseURI).href,
      captchaToken: captchaToken || undefined,
      data: { company_name: f.company_name, ruc: f.ruc, city: f.city, website: f.website, industry: f.industry, recruiter_name: f.recruiter_name, whatsapp: f.whatsapp, consent_version: '2026-12-10' },
    },
  });
  if (error) throw error;
  // Correo ya registrado: Supabase no avisa (para no revelar cuentas) y devuelve un usuario sin identidades.
  if (!data.session && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw Object.assign(new Error('User already registered'), { code: 'email_taken' }); // empresa-registro.js muestra el aviso
  }
  return { needsConfirm: !data.session };
}
// Primer acceso de alguien invitado al equipo (sin empresa).
export async function staffSignUp(email, password, captchaToken) {
  if (DEMO) return { needsConfirm: true };
  const c = await sb();
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: new URL('admin/', document.baseURI).href, captchaToken: captchaToken || undefined } });
  if (error) throw error;
  if (!data.session && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw Object.assign(new Error('Este e-mail já tem conta. Use “Entrar” ou “Esqueci a senha”.'), { code: 'email_taken' });
  }
  return { needsConfirm: !data.session };
}
export async function signIn(email, password, captchaToken) {
  if (DEMO) { demoState().session = { user: { email } }; return true; }
  const c = await sb();
  must(await c.auth.signInWithPassword({ email, password, options: { captchaToken: captchaToken || undefined } }));
  return true;
}
// El enlace del correo vuelve a la entrada que corresponde: la de empresas o, para el equipo, la del panel.
export async function resetPassword(email, captchaToken, pagina = 'empresa/ingresar.html') {
  if (DEMO) return true;
  const c = await sb();
  must(await c.auth.resetPasswordForEmail(email, { redirectTo: new URL(`${pagina}?nueva=1`, document.baseURI).href, captchaToken: captchaToken || undefined }));
  return true;
}
export async function updatePassword(password) {
  if (DEMO) return true;
  const c = await sb();
  must(await c.auth.updateUser({ password }));
  return true;
}
export async function signOut() {
  if (DEMO) { demoState().session = null; return; }
  // Nunca deja la persona trabada: si Supabase no responde en 3 s, borra la sesión de este navegador igual.
  try {
    const c = await Promise.race([sb(), new Promise((r) => setTimeout(r, 3000))]);
    if (c) await Promise.race([c.auth.signOut({ scope: 'local' }), new Promise((r) => setTimeout(r, 3000))]);
  } catch { /* se borra abajo */ }
  borrarSesion();
}

export async function myCompany() {
  if (DEMO) return demoState().company;
  const c = await sb();
  // Filtra por dueño: alguien del equipo ve todas las empresas y maybeSingle fallaría.
  const { data } = await c.auth.getSession();
  const uid = data.session?.user?.id;
  if (!uid) return null;
  return must(await c.from('companies').select('*').eq('owner', uid).maybeSingle());
}
export async function myJobs() {
  if (DEMO) return demoState().jobs;
  const c = await sb();
  const rows = must(await c.from('jobs').select('*, hire_answers(answer)').order('created_at', { ascending: false }));
  const totals = await jobTotals();
  return rows.map((j) => ({ ...j, views: totals[j.id]?.views || 0, clicks: totals[j.id]?.applies || 0, hire: (Array.isArray(j.hire_answers) ? j.hire_answers[0]?.answer : j.hire_answers?.answer) || null }));
}
export async function jobTotals() {
  if (DEMO) return Object.fromEntries(demoState().jobs.map((j) => [j.id, { views: j.views || 0, applies: j.clicks || 0 }]));
  const c = await sb();
  return Object.fromEntries((must(await c.rpc('job_totals')) || []).map((r) => [r.job_id, r]));
}
export async function jobStats(id) {
  if (DEMO) return demoStats();
  const c = await sb();
  return must(await c.rpc('job_stats', { p_job: id }));
}
export async function saveJob(job) {
  if (DEMO) {
    const st = demoState(); const flags = flagWords(`${job.title} ${job.description} ${job.requirements || ''}`);
    job = { ...job, salary: salaryText(job.salary_currency, job.salary_min, job.salary_max, job.salary_commission) };
    const old = job.id && st.jobs.find((x) => x.id === job.id);
    if (old) return Object.assign(old, job, { flags, status: flags.length ? 'review' : 'published' });
    const row = { id: 'n' + Date.now(), slug: 'nueva', ...job, flags, status: flags.length ? 'review' : 'published', clicks: 0, created_at: new Date().toISOString() };
    st.jobs.unshift(row); return row;
  }
  const c = await sb();
  const comp = await myCompany();
  if (job.id) return must(await c.from('jobs').update(job).eq('id', job.id).select().single());
  return must(await c.from('jobs').insert({ ...job, company_id: comp.id }).select().single());
}
export async function setMyJobStatus(id, status, extraDays) {
  if (DEMO) { const j = demoState().jobs.find((x) => x.id === id); if (j) { j.status = status; } return; }
  const c = await sb();
  const patch = status === 'renew' ? { expires_at: new Date(Date.now() + (extraDays || 30) * 86400000).toISOString(), status: 'review' } : { status };
  must(await c.from('jobs').update(patch).eq('id', id));
}
export async function answerHire(jobId, answer) {
  if (DEMO) { const j = demoState().jobs.find((x) => x.id === jobId); if (j) j.hire = answer; return; }
  const c = await sb();
  must(await c.from('hire_answers').upsert({ job_id: jobId, answer }));
}
// Borra de verdad una vacancia propia. Devuelve 'ok' o el motivo por el que no se puede ('denunciada', 'recurso', 'moderada').
export async function deleteMyJob(id) {
  if (DEMO) { const st = demoState(); st.jobs = st.jobs.filter((x) => x.id !== id); return 'ok'; }
  const c = await sb();
  return must(await c.rpc('delete_my_job', { p_job: id }));
}
export async function myAppeals() {
  if (DEMO) return demoState().myAppeals;
  const c = await sb();
  return must(await c.from('appeals').select('*').order('created_at', { ascending: false }));
}
export async function sendAppeal(jobId, message) {
  if (DEMO) { const st = demoState(); st.myAppeals.unshift({ id: Date.now(), job_id: jobId, ref: jobId ? null : st.company.suspended_at || null, message, status: 'open', created_at: new Date().toISOString() }); return; }
  const c = await sb();
  must(await c.rpc('send_appeal', { p_job: jobId, p_message: message }));
}
export async function exportData() {
  if (DEMO) return { empresa: demoState().company, vacancias: demoState().jobs };
  const c = await sb();
  return must(await c.rpc('export_my_data'));
}
export async function deleteAccount() {
  if (DEMO) { demoState().session = null; return; }
  const c = await sb();
  must(await c.rpc('delete_my_account'));
  await c.auth.signOut();
}

// ---------- segundo factor (código del celular) ----------
export async function mfaState() {
  if (DEMO) return { askCode: false, hasFactor: true };
  const c = await sb();
  const { currentLevel, nextLevel } = must(await c.auth.mfa.getAuthenticatorAssuranceLevel());
  return { askCode: nextLevel === 'aal2' && currentLevel !== 'aal2', hasFactor: nextLevel === 'aal2' };
}
export async function mfaEnroll() {
  const c = await sb();
  // Un intento anterior sin terminar impide crear otro: se borra.
  const { all } = must(await c.auth.mfa.listFactors());
  for (const f of all.filter((x) => x.status !== 'verified')) must(await c.auth.mfa.unenroll({ factorId: f.id }));
  const data = must(await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Celular ${new Date().toISOString().slice(0, 16)}` }));
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}
export async function mfaVerify(code, factorId) {
  const c = await sb();
  const id = factorId || must(await c.auth.mfa.listFactors()).totp[0]?.id;
  must(await c.auth.mfa.challengeAndVerify({ factorId: id, code }));
}

// ---------- administración ----------
export async function isAdmin() {
  if (DEMO) return true;
  const c = await sb();
  const { data } = await c.rpc('is_admin');
  return !!data;
}
// Papel na equipe: 'superadmin', 'admin', 'analista' ou null. Antes da migração de papéis, quem é admin vale como superadmin.
export async function myRole() {
  if (DEMO) return new URLSearchParams(location.search).get('papel') || 'superadmin';
  const c = await sb();
  const { data, error } = await c.rpc('my_role');
  if (!error) return data || null;
  return (await isAdmin()) ? 'superadmin' : null;
}
// A conta é da equipe? Vale também antes do código do celular (o papel só vale depois do código).
// Se a consulta falhar, dá erro: «não sei» nunca pode virar «não é da equipe».
export async function staffMembership() {
  if (DEMO) return null;
  const c = await sb();
  return must(await c.rpc('my_staff_membership')) || null;
}
// Avisos por e-mail da própria pessoa da equipe (painel > Sistema).
export async function myEmailNotices() {
  if (DEMO) return demoState().avisos ?? true;
  const c = await sb();
  return must(await c.rpc('my_email_notices'));
}
export async function setMyEmailNotices(on) {
  if (DEMO) return (demoState().avisos = !!on);
  const c = await sb();
  return must(await c.rpc('set_my_email_notices', { p_on: !!on }));
}
export async function claimInvite() {
  if (DEMO) return null;
  const c = await sb();
  const { data } = await c.rpc('claim_staff_invite');
  return data || null;
}
export async function adminAccounts() {
  if (DEMO) return demoAccounts();
  const c = await sb();
  return must(await c.rpc('admin_accounts')) || [];
}
const demoAcc = (id, patch) => { const a = demoAccounts().find((x) => x.user_id === id); if (a) Object.assign(a, patch); };
export async function adminReset2fa(userId) {
  if (DEMO) return demoAcc(userId, { has_2fa: false });
  const c = await sb(); must(await c.rpc('admin_reset_2fa', { p_user: userId }));
}
export async function adminConfirmEmail(userId) {
  if (DEMO) return demoAcc(userId, { confirmed: true });
  const c = await sb(); must(await c.rpc('admin_confirm_email', { p_user: userId }));
}
export async function adminBlock(userId, block) {
  if (DEMO) return demoAcc(userId, { blocked: block });
  const c = await sb(); must(await c.rpc('admin_block_account', { p_user: userId, p_block: block }));
}
export async function adminDeleteAccount(userId) {
  if (DEMO) { const st = demoState(); st.accounts = demoAccounts().filter((x) => x.user_id !== userId); return; }
  const c = await sb(); must(await c.rpc('admin_delete_account', { p_user: userId }));
}
export async function staffList() {
  if (DEMO) return demoState().staff ||= [{ user_id: 'u1', email: 'dono@ejemplo.com', role: 'superadmin', has_2fa: true, last_sign_in_at: new Date().toISOString(), pending: false }, { user_id: null, email: 'analista@ejemplo.com', role: 'analista', has_2fa: false, last_sign_in_at: null, pending: true }];
  const c = await sb();
  return must(await c.rpc('staff_list')) || [];
}
export async function staffSet(email, role) {
  if (DEMO) { const l = await staffList(); const x = l.find((s) => s.email === email.toLowerCase()); if (x) x.role = role; else l.push({ user_id: null, email: email.toLowerCase(), role, pending: true }); return x ? 'ok' : 'convite'; }
  const c = await sb();
  return must(await c.rpc('staff_set', { p_email: email, p_role: role }));
}
export async function staffRemove(userId, email) {
  if (DEMO) { const st = demoState(); st.staff = (await staffList()).filter((s) => (userId ? s.user_id !== userId : s.email !== email)); return; }
  const c = await sb();
  must(await c.rpc('staff_remove', { p_user: userId || null, p_email: email || null }));
}
// Link para a pessoa escolher outra senha (o e-mail sai do Supabase, como no «Olvidé mi contraseña»).
export const adminSendReset = (email, captchaToken, equipe) => resetPassword(email, captchaToken, equipe ? 'admin/' : undefined);
export async function adminCompanies(status = 'pending') {
  if (DEMO) return demoState().pendingCompanies;
  const c = await sb();
  return must(await c.from('companies').select('*').eq('status', status).order('created_at'));
}
// Empresas que el sistema aprobó por su correo corporativo y el equipo todavía no miró.
export async function adminAutoCompanies() {
  if (DEMO) return demoState().autoCompanies;
  const c = await sb();
  return must(await c.from('companies').select('*').eq('status', 'approved').eq('auto_hold', true).order('approved_at'));
}
export async function adminAutoCompany(id, ok) {
  if (DEMO) { const st = demoState(); st.autoCompanies = st.autoCompanies.filter((x) => x.id !== id); return; }
  const c = await sb();
  must(await c.rpc('admin_auto_company', { p_company: id, p_ok: ok }));
}
// Lo que dice la lista oficial de la DNIT sobre cada empresa (por id).
export async function adminDnit(ids) {
  if (DEMO) return { p1: { nombre: null, lista_de: '2026-12-01' }, a1: { nombre: 'EMPRESA DE EJEMPLO E SOCIEDAD ANONIMA', estado: 'ACTIVO', parecido: true, lista_de: '2026-12-01' } };
  if (!ids.length) return {};
  const c = await sb();
  return Object.fromEntries(must(await c.rpc('admin_dnit', { p_companies: ids })).map((x) => [x.company_id, x]));
}
export async function adminByRuc(rucs) {
  if (DEMO || !rucs.length) return [];
  const c = await sb();
  return must(await c.from('companies').select('id, ruc, name, status').in('ruc', rucs));
}
export async function adminSetCompany(id, patch) {
  if (DEMO) { const st = demoState(); st.pendingCompanies = st.pendingCompanies.filter((x) => x.id !== id); return; }
  const c = await sb();
  must(await c.from('companies').update(patch).eq('id', id));
}
export async function adminJobs(status = 'review') {
  if (DEMO) return demoState().held;
  const c = await sb();
  return must(await c.from('jobs').select('*, companies(name, status)').eq('status', status).order('created_at'));
}
export async function adminSetJob(id, patch) {
  if (DEMO) { const st = demoState(); st.held = st.held.filter((x) => x.id !== id); return; }
  const c = await sb();
  must(await c.from('jobs').update(patch).eq('id', id));
}
export async function adminAddDaily(job) {
  if (DEMO) return true;
  const c = await sb();
  must(await c.from('jobs').insert({ ...job, source: 'daily', status: 'published' }));
  return true;
}
export async function adminReports() {
  if (DEMO) return demoState().reports;
  const c = await sb();
  return must(await c.rpc('admin_reports'));
}
export async function adminArchiveReports(jobId) {
  if (DEMO) { const st = demoState(); st.reports = st.reports.filter((r) => r.job_id !== jobId); return; }
  const c = await sb();
  must(await c.from('reports').update({ status: 'archived' }).eq('job_id', jobId).eq('status', 'open'));
}
export async function adminSuspendCompanyOfJob(jobId, days, reason) {
  if (DEMO) return true;
  const c = await sb();
  const job = must(await c.from('jobs').select('company_id').eq('id', jobId).single());
  if (!job.company_id) return false; // vacancia de la búsqueda diaria: no hay empresa que suspender
  must(await c.rpc('admin_suspend', { p_company: job.company_id, p_days: days, p_reason: reason, p_job: jobId }));
  return true;
}
export async function adminSuspended() {
  if (DEMO) return demoState().suspended;
  const c = await sb();
  return must(await c.from('companies').select('id, name, suspended_until, suspension_reason').gt('suspended_until', new Date().toISOString()).order('suspended_until'));
}
export async function adminLiftSuspension(companyId) {
  if (DEMO) { const st = demoState(); st.suspended = st.suspended.filter((x) => x.id !== companyId); return; }
  const c = await sb();
  must(await c.rpc('admin_lift_suspension', { p_company: companyId }));
}
export async function adminAppeals() {
  if (DEMO) return demoState().appeals;
  const c = await sb();
  return must(await c.from('appeals').select('*, companies(name, status, whatsapp, recruiter_name, suspended_until, suspension_reason), jobs(title, city, description, status, admin_note)').eq('status', 'open').order('created_at'));
}
export async function adminAnswerAppeal(id, accept, response) {
  if (DEMO) { const st = demoState(); st.appeals = st.appeals.filter((x) => String(x.id) !== String(id)); return; }
  const c = await sb();
  must(await c.rpc('admin_answer_appeal', { p_id: Number(id), p_accept: accept, p_response: response }));
}
// Vacancias que el administrador rechazó o retiró, con lo necesario para decidir si vuelven.
export async function adminTakenDown() {
  if (DEMO) return demoTaken();
  const c = await sb();
  const jobs = must(await c.from('jobs').select('id, company_id, title, city, description, status, admin_note, updated_at, source_company, companies(name, status, suspended_until, suspended_job_id, suspension_reason)').in('status', ['rejected', 'removed']).order('updated_at', { ascending: false }));
  if (!jobs.length) return [];
  const ids = jobs.map((j) => j.id), reports = [];   // de a 100, para que la dirección del pedido no sea demasiado larga
  for (let i = 0; i < ids.length; i += 100) reports.push(...must(await c.from('reports').select('job_id, reason').in('job_id', ids.slice(i, i + 100))));
  return jobs.map((j) => ({ ...j, reports: reports.filter((r) => r.job_id === j.id).map((r) => r.reason) }));
}
// Devuelve la vacancia. Si hay una apelación abierta, se responde como aceptada para que no quede pendiente.
export async function adminRestoreJob(job, { lift }) {
  if (DEMO) { demoState().taken = demoTaken().filter((x) => x.id !== job.id); return; }
  const c = await sb();
  const open = must(await c.from('appeals').select('id, job_id').eq('status', 'open').eq('company_id', job.company_id || '00000000-0000-0000-0000-000000000000'));
  const own = open.find((a) => a.job_id === job.id);
  // Solo vuelve al sitio si la empresa está aprobada; si no, regresa a la fila de revisión.
  const status = !job.company_id || job.companies?.status === 'approved' ? 'published' : 'review';
  if (own) await adminAnswerAppeal(own.id, true, null);
  const week = Date.now() + 7 * 86400000;
  const expires = must(await c.from('jobs').select('expires_at').eq('id', job.id).single()).expires_at;
  must(await c.from('jobs').update({ status, admin_note: null, expires_at: new Date(Math.max(week, new Date(expires).getTime())).toISOString() }).eq('id', job.id));
  if (lift) {
    // Aceitar o recurso da conta também devolve a vaga que causou a suspensão: só vale se for esta.
    const account = [null, undefined, job.id].includes(job.companies?.suspended_job_id) && open.find((a) => !a.job_id);
    if (account) await adminAnswerAppeal(account.id, true, null); else await adminLiftSuspension(job.company_id);
  }
  await adminArchiveReports(job.id);
}
export async function adminAllJobs() {
  if (DEMO) return demoVagas();
  const c = await sb();
  // A API devolve no máximo 1.000 linhas por pedido.
  const rows = [];
  for (let de = 0; ; de += 1000) {
    const parte = must(await c.from('jobs').select('id, slug, title, area, city, status, source, source_name, source_company, modality, salary, wants_portuguese, confidential, expires_at, admin_note, review_reason, flags, companies(name, status, suspended_until)').order('created_at', { ascending: false }).order('id').range(de, de + 999));
    rows.push(...parte);
    if (parte.length < 1000) return rows;
  }
}
let _demoVagas = null;
const demoVagas = () => (_demoVagas ||= [...demoState().jobs.map((j) => ({ ...j, source: 'company', expires_at: j.expires_at || new Date(Date.now() + 20 * 86400000).toISOString(), companies: { name: demoState().company.name } })),
  ...DEMO_JOBS.slice(0, 8).map((j, i) => ({ ...j, status: 'published', source: 'daily', source_name: i % 2 ? 'LinkedIn' : 'Fuente de ejemplo', source_company: '[Empresa de ejemplo]', expires_at: new Date(Date.now() + (i < 2 ? 2 : 12) * 86400000).toISOString() }))]);
export async function adminJob(id) {
  if (DEMO) return { documents: 'no_especifica', modality: 'presencial', description: 'Texto de ejemplo para la vacancia.', ...demoVagas().find((j) => j.id === id) };
  const c = await sb();
  return must(await c.from('jobs').select('*').eq('id', id).single());
}
export async function adminSaveJob(id, patch) {
  if (DEMO) { Object.assign(demoVagas().find((j) => j.id === id), patch); return; }
  const c = await sb();
  must(await c.from('jobs').update(patch).eq('id', id).select('id').single());
}
// Renovar ou retirar várias vagas. Devolve { mudaram, iguais }.
export async function adminVagasLote(ids, acao, dias) {
  if (DEMO) { const l = demoVagas().filter((j) => ids.includes(j.id)); l.forEach((j) => Object.assign(j, acao === 'retirar' ? { status: 'removed' } : { status: 'published', expires_at: new Date(Date.now() + dias * 86400000).toISOString() })); return { mudaram: l.length, iguais: ids.length - l.length }; }
  const c = await sb();
  return must(await c.rpc('admin_vagas_lote', { p_ids: ids, p_acao: acao, p_dias: dias }));
}
// Início do painel: alertas, metas e conferência dos links.
const DEMO_METAS = { cliques: 40, empresas: 15 };
export async function adminPainel() {
  if (DEMO) return { alertas: ['O robô de vagas não roda há 26 horas.'], metas: { ...DEMO_METAS }, atual: { cliques: 21, visitas: 106, empresas: 1, boletim: 3 },
    links: { ultima: new Date().toISOString().slice(0, 16), abertas: 5, nao_lidas: 2, quebrados: [{ id: 'd3', title: 'Encargado/a de suministros', slug: 'x', fonte: 'Fuente de ejemplo', url: 'https://ejemplo.com.py/aviso', motivo: 'HTTP 503' }], fechadas: [{ id: 'z', title: 'Cajero/a', fonte: 'Fuente de ejemplo', url: 'https://ejemplo.com.py/aviso2', motivo: 'la página ya no existe', quando: new Date().toISOString() }] } };
  const c = await sb();
  return must(await c.rpc('admin_painel'));
}
export async function adminMetaSalvar(chave, valor) {
  if (DEMO) { if (valor) DEMO_METAS[chave] = valor; else delete DEMO_METAS[chave]; return; }
  const c = await sb();
  must(await c.rpc('admin_meta_salvar', { p_chave: chave, p_valor: valor }));
}
export async function adminBuscas(dias) {
  if (DEMO) return { desde: '2027-01-01', total: 9, vazias: 4, sem_resultado: [{ termo: 'chofer camión', cidade: 'Encarnación', n: 3 }, { termo: '', cidade: 'Pilar', n: 1 }], mais: [{ termo: 'ventas', cidade: '', n: 5, vazias: 0 }, { termo: 'chofer camión', cidade: 'Encarnación', n: 3, vazias: 3 }] };
  const c = await sb();
  return must(await c.rpc('admin_buscas', { p_dias: 0, p_de: de || null, p_ate: ate || null }));
}
export async function adminLinkedin() {
  if (DEMO) return { visitas: 30, vagas: Object.fromEntries(DEMO_JOBS.slice(0, 3).map((j, i) => [j.slug, { titulo: j.title, visitas: 9 - i * 3, cliques: 3 - i }])) };
  const c = await sb();
  return must(await c.rpc('admin_linkedin'));
}
let demoCanal = { estado: 'desligado' };
export async function adminCanais() {
  if (DEMO) { const w = { ...demoCanal }; if (w.estado === 'pedido') demoCanal = { estado: 'codigo', codigo: 'ABCD1234' }; return { whatsapp: w, agenda: [{ tipo: 'avulsa', em: new Date().toISOString() }], posts: [{ canal: 'telegram', em: new Date().toISOString(), n: 8, erro: null }] }; }
  const c = await sb();
  return must(await c.rpc('admin_canais'));
}
export async function adminCanalConectar(telefone) {
  if (DEMO) { demoCanal = { estado: 'pedido' }; return 'ok'; }
  const c = await sb(), { data, error } = await c.rpc('admin_canal_conectar', { p_telefone: telefone });
  if (error) throw new Error(error.code === 'P0001' ? error.message : '');
  return data;
}
// ---------- pedidos ao robô ----------
let demoPedidos = null;
const demoItem = (ordem, rede, destino, estado, minutos) => ({ ordem, rede, destino, titulo: DEMO_JOBS[ordem - 1].title, texto: `💼 ${DEMO_JOBS[ordem - 1].title}\n\n📍 ${DEMO_JOBS[ordem - 1].city}\n\nPostularte es gratis. Nunca pagues por conseguir un empleo.`, vagas: 1, imagem: new URL('assets/img/og-resumo.png', document.baseURI.replace(/admin\/.*$/, '')).href, foto: null, em: null, minutos, estado, erro: estado === 'falhou' ? 'Telegram: sem resposta' : null, feito_em: new Date().toISOString() });
export async function adminPedidos() {
  if (DEMO) {
    demoPedidos ||= [{ id: 2, texto: '2 posts extras nos canais e nos grupos', mostrar: true, estado: 'aguarda', resposta: 'Vou publicar 2 vagas que ainda não saíram, no Telegram e no WhatsApp, em canais e grupos.', criado_em: new Date().toISOString(), itens: [1, 2].flatMap((o) => ['telegram', 'whatsapp'].flatMap((r) => ['canal', 'grupo'].map((d) => demoItem(o, r, d, 'espera', (o - 1) * 10)))) },
      { id: 1, texto: '1 vaga de Luque no Telegram', mostrar: false, estado: 'pronto', resposta: 'Vou publicar 1 vaga no Telegram.', criado_em: new Date(Date.now() - 864e5).toISOString(), itens: [demoItem(3, 'telegram', 'canal', 'pronto', 0), demoItem(3, 'telegram', 'grupo', 'falhou', 0)] }];
    return demoPedidos;
  }
  const c = await sb(); return must(await c.rpc('admin_pedidos'));
}
const dePedido = ({ data, error }) => { if (error) throw new Error(error.code === 'P0001' ? error.message : ''); return data; };
export async function adminPedidoCriar(texto, mostrar) {
  if (DEMO) { demoPedidos.unshift({ id: demoPedidos.length + 1, texto, mostrar, estado: 'novo', resposta: null, criado_em: new Date().toISOString(), itens: [] }); return 1; }
  const c = await sb(); return dePedido(await c.rpc('admin_pedido_criar', { p_texto: texto, p_mostrar: mostrar }));
}
export async function adminPedidoAcao(id, acao, { ordem = null, texto = null } = {}) {
  if (DEMO) { const p = demoPedidos.find((x) => x.id === id); if (acao === 'tirar') p.itens = p.itens.filter((i) => i.ordem !== ordem); else p.estado = { publicar: 'aprovado', cancelar: 'cancelado', ajustar: 'novo', repetir: 'aprovado' }[acao]; return 'ok'; }
  const c = await sb(); return dePedido(await c.rpc('admin_pedido_acao', { p_id: id, p_acao: acao, p_ordem: ordem, p_texto: texto }));
}
// O registro dos posts sai do repositório e vai junto com o site (scripts/build.mjs).
export async function linkedinPosts() {
  if (DEMO) return [{ em: new Date().toISOString(), slugs: [DEMO_JOBS[0].slug] }, { em: new Date(Date.now() - 86400000).toISOString(), resumo: 'x', slugs: [DEMO_JOBS[1].slug, DEMO_JOBS[2].slug] }];
  const r = await fetch(new URL('admin/linkedin.json', document.baseURI.replace(/admin\/.*$/, '')));
  if (!r.ok) throw new Error(`linkedin.json: ${r.status}`);
  return r.json();
}
// Qué se busca en la lista de vacancias: solo el texto, la ciudad y si hubo resultados. Nada de la persona.
export async function registrarBusca(termo, cidade, total, idioma) {
  if (DEMO || navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)) return;
  try { const c = await sb(); await c.rpc('registrar_busca', { p_termo: termo, p_cidade: cidade, p_total: total, p_idioma: idioma }); } catch { /* nunca rompe la página */ }
}
export async function siteCountries() {
  if (DEMO) return demoStats().countries.map(({ country, views }) => ({ country, views }));
  const c = await sb();
  return must(await c.rpc('site_countries', { days: 90 }));
}
// Relatórios estratégicos do painel (supabase/migrations/20270102000101).
export async function adminEstrategico(de, ate) {   // sem datas: desde a primeira visita
  if (DEMO) { const d = structuredClone(globalThis.demoEstrategico || (await import('./demo-estrategico.js')).demoEstrategico(0, demoCasos, demoPremissas)); return de ? { ...d, desde: `${de}T03:00:00Z`, ate: `${ate}T23:59:59Z` } : d; }
  const c = await sb(), f = { p_de: de || null, p_ate: ate || null };
  const [r, ciudades] = await Promise.all([c.rpc('admin_estrategico', { p_dias: 0, ...f }), c.rpc('admin_ciudades', f)]);
  return { ...must(r), ciudades: ciudades.error ? null : ciudades.data };   // sin la parte de ciudades, los demás informes salen igual
}
// Camada de dados dos relatórios (reports/metrics): período pedido, período anterior, fotos, limiares e textos.
let demoTextos = {};
export async function adminMedidas(de, ate) {
  if (DEMO) return { ...structuredClone(globalThis.demoMedidas || (await import('./demo-estrategico.js')).demoMedidas(de, ate)), textos: structuredClone(demoTextos) };
  const c = await sb(); return must(await c.rpc('admin_relatorio_medidas', { p_de: de, p_ate: ate }));
}
export async function adminRelatorioTexto(chave, dados) {   // dados null: volta ao modelo em branco
  if (DEMO) { if (dados) demoTextos[chave] = { dados, em: new Date().toISOString() }; else delete demoTextos[chave]; return; }
  const c = await sb(); must(await c.rpc('admin_relatorio_texto', { p_chave: chave, p_dados: dados }));
}
const demoCasos = []; let demoPremissas = null;
export async function adminPremissas(dados) { if (DEMO) { demoPremissas = dados; return; } const c = await sb(); must(await c.rpc('admin_relatorio_premissas', { p_dados: dados })); }
export async function adminCaso(tipo, nota, relato, publicar) {
  if (DEMO) { demoCasos.unshift({ id: demoCasos.length + 1, tipo, nota, relato, publicar, quando: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' }) }); return; }
  const c = await sb(); must(await c.rpc('admin_relatorio_caso', { p_tipo: tipo, p_nota: nota, p_relato: relato, p_publicar: publicar }));
}
export async function adminCasoApagar(id) { if (DEMO) { demoCasos.splice(demoCasos.findIndex((x) => x.id === id), 1); return; } const c = await sb(); must(await c.rpc('admin_relatorio_caso_apagar', { p_id: id })); }
// Números do painel (início, resultados e relatório). dias = 0: desde a primeira visita.
export async function adminRelatorio(dias) {
  if (DEMO) return demoRelatorio(dias);
  const c = await sb();
  return must(await c.rpc('admin_relatorio', { p_dias: 0, p_de: de || null, p_ate: ate || null }));
}
function demoRelatorio(dias) {
  const n = dias || 24;
  const serie = Array.from({ length: n }, (_, i) => ({ dia: new Date(Date.now() - (n - 1 - i) * 86400000).toISOString().slice(0, 10), visitas: (i * 7) % 23 + 4, leituras: (i * 5) % 19 + 3, cliques: (i * 3) % 7, vagas: (i * 11) % 31 }));
  const s = (k) => serie.reduce((a, d) => a + d[k], 0);
  const vagas = DEMO_JOBS.slice(0, 8).map((j, i) => ({ id: j.id, title: j.title, cidade: soloRemota(j) ? 'Remoto' : j.city, area: j.area, fonte: i % 3 ? 'Fuente de ejemplo' : 'LinkedIn', status: i === 5 ? 'expired' : 'published', slug: j.slug || j.id, no_ar: i !== 5, leituras: 30 - i * 3, cliques: i === 2 || i === 6 ? 0 : 9 - i, envios: i === 1 ? 2 : 0 }));
  const por = (k) => Object.values(vagas.reduce((m, v) => { const g = (m[v[k]] ||= { nome: v[k], novas: 0, no_ar: 0, leituras: 0, cliques: 0, retiradas: 0 }); g.novas++; g.no_ar += +v.no_ar; g.leituras += v.leituras; g.cliques += v.cliques; return m; }, {})).sort((a, b) => b.cliques - a.cliques);
  const agora = new Date().toISOString(), v = s('visitas');
  const total = { visitas: v, leituras: s('leituras'), cliques: s('cliques'), envios: 2, vagas: s('vagas'), vagas_empresas: 1, retiradas: 1, denuncias: 1, empresas: 1 };
  return { dias: n, desde: new Date(Date.now() - (n - 1) * 86400000).toISOString(), ate: agora, primeira_visita: new Date(Date.now() - 23 * 86400000).toISOString(),
    agora: { no_ar: 7, vencem_3d: 2, boletim: 3 }, total, anterior: dias === 7 ? { visitas: 60, leituras: 70, cliques: 12, envios: 1, vagas: 80, denuncias: 0, empresas: 0 } : null, serie,
    horas: [{ hora: 9, n: Math.ceil(v / 2) }, { hora: 20, n: Math.floor(v / 2) }], origens: [{ origem: 'linkedin', n: Math.ceil(v * .6) }, { origem: 'directo', n: v - Math.ceil(v * .6) - 1 }, { origem: 'google', n: 1 }],
    paginas: [{ origem: 'linkedin', pagina: '/', n: Math.ceil(v * .6) }, { origem: 'directo', pagina: '/vacancias.html', n: v - Math.ceil(v * .6) - 1 }, { origem: 'google', pagina: '/guia.html', n: 1 }],
    cidades: por('cidade'), areas: por('area'), fontes: por('fonte'), vagas, curriculos: [{ empresa: 'empresa-de-ejemplo', n: 2 }],
    retiradas: [{ title: 'Auxiliar de depósito', cidade: 'Luque', fonte: 'Fuente de ejemplo', quando: agora }], denuncias: [{ motivo: 0, status: 'open', quando: agora, title: 'Vendedor/a técnico' }],
    empresas: [{ nome: '[Empresa de ejemplo]', cidade: 'Ciudad del Este', status: 'approved', quando: agora, vagas: 2, no_ar: 1 }], contratou: { si: 1 } };
}

// Mismas reglas que job_flag_words en la base de datos (supabase/migrations): aviso inmediato en el formulario.
// En cualquier parte del texto, sin importar acentos.
const FLAG_ANY = ['tiene un costo', 'costo de inscripción', 'se paga antes', 'se abona', 'abonar', 'pagar un curso', 'pagar el curso', 'pagar la capacitación', 'pagar el uniforme', 'pagar la inscripción',
  'depositar', 'depósito previo', 'depósito de garantía', 'inversión inicial', 'transferencia bancaria', 'curso obligatorio', 'kit de trabajo', 'kit de inicio', 'alojamiento incluido', 'pasaje incluido', 'pasajes incluidos', 'trabajo en el exterior', 'viaje inmediato',
  'pagas el curso', 'pagas la capacitación', 'pagas el uniforme', 'pagas la inscripción', 'tenés que pagar', 'hay que pagar', 'debes pagar', 'tigo money', 'giro tigo',
  'pagar um curso', 'pagar o curso', 'pagar pelo curso', 'pagar o treinamento', 'pagar o uniforme', 'pagar a inscrição', 'taxa de inscrição', 'taxa de cadastro', 'depósito antecipado', 'pagamento antecipado', 'investimento inicial', 'curso obrigatório', 'alojamento incluso', 'alojamento incluído', 'passagem inclusa', 'passagem incluída', 'trabalho no exterior', 'viagem imediata'];
// Solo como palabra entera («pixel», «contraseña» o «lengua de señas» no son cobros).
const FLAG_WHOLE = ['pix', 'con costo', 'seña', 'señar', 'por giro'];
// Órdenes en voseo: aquí el acento sí importa.
const FLAG_EXACT = ['depositá', 'depositás', 'pagá', 'pagás', 'abonás', 'señá'];
const ACCENTS = 'áéíóúüàèìòùâêîôûãõäëïöç', PLAIN = 'aeiouuaeiouaeiouaoaeioc';
const noAccents = (s) => s.replace(/[áéíóúüàèìòùâêîôûãõäëïöç]/g, (c) => PLAIN[ACCENTS.indexOf(c)]);
export function flagWords(text) {
  const joined = String(text || '').slice(0, 20000).normalize('NFC').toLowerCase()
    .replace(/[­​-‏⁠﻿]/g, '')
    .replace(/(?<![\p{L}\p{N}])p[._*·\s-]*i[._*·\s-]*x(?![\p{L}\p{N}])/gu, 'pix')
    .replace(/(?<![\p{L}\p{N}])([\p{L}\p{N}])[._*·-]+(?=[\p{L}\p{N}](?![\p{L}\p{N}]))/gu, '$1');
  const exact = ` ${joined.replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const loose = noAccents(exact);
  const hits = [
    ...FLAG_ANY.filter((w) => loose.includes(noAccents(w))),
    ...FLAG_WHOLE.filter((w) => loose.includes(` ${noAccents(w)} `)),
    ...FLAG_EXACT.filter((w) => exact.includes(` ${w} `)),
  ];
  return [...new Set(hits)].sort();
}

// ---------- estado del modo demostración ----------
function demoTaken() {
  const st = demoState();
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString();
  return (st.taken ||= [
    { id: 't1', company_id: 'c9', title: 'Promotor de ventas', city: 'Luque', status: 'removed', admin_note: 'La vacancia pedía pagar un curso', updated_at: day(1), description: 'Buscamos promotor de ventas para salón.', reports: [0, 0, 2], companies: { name: '[Empresa de ejemplo 2]', status: 'approved', suspended_until: 'infinity', suspended_job_id: 't1', suspension_reason: 'La vacancia pedía pagar un curso' } },
    { id: 't2', company_id: 'c8', title: 'Cajero de tienda', city: 'Asunción', status: 'rejected', admin_note: 'Salario incorrecto', updated_at: day(3), description: 'Atención en caja, turno tarde.', reports: [], companies: { name: '[Empresa de ejemplo 3]', status: 'approved', suspended_until: null, suspended_job_id: null } },
  ]);
}
function demoStats() {
  return { views: 214, applies: 38, shares: 11, since: new Date(Date.now() - 12 * 86400000).toISOString(),
    countries: [{ country: 'PY', views: 141, applies: 27 }, { country: 'BR', views: 52, applies: 9 }, { country: 'AR', views: 12, applies: 2 }, { country: 'ES', views: 5, applies: 0 }, { country: 'US', views: 3, applies: 0 }, { country: null, views: 1, applies: 0 }] };
}
function demoAccounts() {
  const st = demoState();
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString();
  return (st.accounts ||= [
    { user_id: 'u1', email: 'dono@ejemplo.com', created_at: day(30), last_sign_in_at: day(0), confirmed: true, has_2fa: true, blocked: false, staff_role: 'superadmin', company_id: null, company_name: null, company_status: null },
    { user_id: 'u2', email: 'rrhh@ejemplo.com.py', created_at: day(10), last_sign_in_at: day(2), confirmed: true, has_2fa: true, blocked: false, staff_role: null, company_id: 'c1', company_name: '[Empresa de ejemplo]', company_status: 'approved' },
    { user_id: 'u3', email: 'seleccion@ejemplo.com.py', created_at: day(1), last_sign_in_at: null, confirmed: false, has_2fa: false, blocked: false, staff_role: null, company_id: 'p1', company_name: '[Empresa de ejemplo B]', company_status: 'pending' },
  ]);
}
let _demo = null;
function demoState() {
  if (_demo) return _demo;
  _demo = {
    session: new URLSearchParams(location.search).has('demo') ? { user: { email: 'demo@ejemplo.com.py' } } : null,
    company: { id: 'c1', name: '[Empresa de ejemplo]', status: 'approved', ruc: '80000000-0', city: 'Ciudad del Este', contact_email: 'rrhh@ejemplo.com.py', whatsapp: '+595 981 000000', recruiter_name: 'Ana' },
    jobs: [
      { id: 'j1', slug: 'analista-de-compras-bilingue-ciudad-del-este-d2', title: 'Analista de compras bilingüe', city: 'Ciudad del Este', area: 'Compras y logística', modality: 'hibrido', documents: 'acepta_extranjeros', wants_portuguese: true, apply_email: 'rrhh@ejemplo.com.py', description: 'Compras nacionales e importaciones, negociación con proveedores.', status: 'published', confidential: false, views: 214, clicks: 38, expires_at: new Date(Date.now() + 12 * 86400000).toISOString(), created_at: new Date().toISOString() },
      { id: 'j2', slug: 'x', title: 'Auxiliar de depósito', city: 'Asunción', status: 'expired', confidential: false, clicks: 9, hire: null, expires_at: new Date(Date.now() - 3 * 86400000).toISOString(), created_at: new Date().toISOString() },
    ],
    myAppeals: [],
    suspended: [{ id: 's1', name: '[Empresa de ejemplo D]', suspended_until: new Date(Date.now() + 5 * 86400000).toISOString(), suspension_reason: 'Datos falsos en la vacancia' }],
    appeals: [{ id: 1, company_id: 's1', job_id: null, message: 'Los datos son verdaderos. Podemos enviar los documentos de la empresa.', status: 'open', created_at: new Date().toISOString(), companies: { name: '[Empresa de ejemplo D]', status: 'approved', whatsapp: '+595 981 222222', recruiter_name: 'Diana', suspended_until: new Date(Date.now() + 5 * 86400000).toISOString(), suspension_reason: 'Datos falsos en la vacancia' }, jobs: null }],
    pendingCompanies: [{ id: 'p1', name: '[Empresa de ejemplo B]', ruc: '80000001-0', city: 'Ciudad del Este', contact_email: 'seleccion@ejemplo.com.py', whatsapp: '+595 981 111111', recruiter_name: 'Carlos', website: null, ruc_checked: false, created_at: new Date().toISOString() }],
    autoCompanies: [{ id: 'a1', name: '[Empresa de ejemplo E]', ruc: '80000002-9', city: 'Asunción', contact_email: 'rrhh@empresa-ejemplo.com.py', whatsapp: '+595 981 333333', recruiter_name: 'Elena', website: 'https://www.empresa-ejemplo.com.py', status: 'approved', approved_auto: true, auto_hold: true, approved_at: new Date().toISOString() }],
    held: [{ id: 'h0', title: 'Marketing digital (remoto)', city: 'Asunción', description: 'La tarea, la experiencia y la forma de postulación están en el anuncio original.', flags: [], admin_note: 'robô: el anuncio dice que el trabajo puede no pagarse', source: 'daily', source_company: '[Empresa de ejemplo F]', source_url: 'https://ejemplo.com.py/aviso' },
      { id: 'h4', title: 'Asesor comercial', city: 'Luque', description: 'La tarea, la experiencia y la forma de postulación están en el anuncio original.', flags: [], admin_note: 'claude: o anúncio pede a compra de um kit para começar.', source: 'daily', source_company: '[Empresa de ejemplo G]', source_url: 'https://ejemplo.com.py/aviso2' },
      { id: 'h1', title: 'Promotor/a de ventas', city: 'Luque', description: 'Requisito: curso de capacitación con costo de Gs. 150.000 que se paga antes de la entrevista.', flags: ['con costo', 'se paga antes'], companies: { name: '[Empresa de ejemplo C]' }, source: 'company' },
      { id: 'h2', company_id: 'p1', title: 'Cajero/a', city: 'Luque', description: 'Atención en caja y reposición de productos, turno tarde.', flags: [], companies: { name: '[Empresa de ejemplo B]', status: 'pending' }, source: 'company' },
      { id: 'h3', company_id: 'p1', title: 'Chofer de reparto', city: 'Luque', description: 'Reparto en Gran Asunción, de lunes a sábado.', flags: [], review_reason: 'link', apply_url: 'https://ejemplo.com.py/empleo', companies: { name: '[Empresa de ejemplo B]', status: 'pending' }, source: 'company' }],
    reports: [{ job_id: 'd6', title: 'Vendedor/a técnico', company: '[Empresa de ejemplo]', slug: 'vendedor-a-tecnico-luque-d6', total: 2, top_reason: 0, first_at: new Date().toISOString(), last_at: new Date().toISOString() }],
  };
  return _demo;
}

// ---------- retiros a pedido y lista «no publicar» ----------
export async function adminTakedowns() {
  if (DEMO) return [];
  const c = await sb();
  return must(await c.rpc('admin_takedowns'));
}
export async function adminTakedownRestore(id) { const c = await sb(); must(await c.rpc('admin_takedown_restore', { p_id: id })); }
export async function adminTakedownClose(id, remove) { const c = await sb(); must(await c.rpc('admin_takedown_close', { p_id: id, p_remove: remove })); }
export async function adminBlocks() {
  if (DEMO) return [];
  const c = await sb();
  return must(await c.rpc('admin_blocks'));
}
export async function adminBlockAdd(kind, value, note) { const c = await sb(); must(await c.rpc('admin_block_add', { p_kind: kind, p_value: value, p_note: note || null })); }
export async function adminBlockDelete(id) { const c = await sb(); must(await c.rpc('admin_block_delete', { p_id: id })); }

// ---------- robô de vagas ----------
export async function adminRobo() { if (DEMO) { const u = demoEstado().ultima; return { execucoes: u?.fim ? [{ ...u, modo: 'real', pendentes: 0 }] : [], regras: [], cargadas_7d: 0, corregidas_7d: 0 }; } const c = await sb(); return must(await c.rpc('admin_robo')); }
// En la demostración, la búsqueda pedida avanza sola.
let demoBusca = null;
const demoSitios = [['buscotrabajo', 'Busco Trabajo Paraguay', 4], ['mipleo', 'Mipleo', 3], ['emp-chacomer', 'Chacomer', 0, 72], ['sitio-145', 'Agrotec', 2, 6], ['emp-prosegur', 'Prosegur Paraguay', 0, undefined, 'HTTP 403 en https://prosegur-paraguay.viterbit.site/'], ['sitio-96', 'Interfisa Banco', 1, 2], ['sitio-258', 'Roshka', 0, 3], ['sitio-206', 'Patria Seguros', 0, 3]];
function demoEstado() {
  const t = demoBusca ? (Date.now() - demoBusca) / 1000 : 0, k = Math.min(demoSitios.length, Math.max(0, Math.floor((t - 5) / 3))), leu = k === demoSitios.length, fim = t > 50;
  if (t && t < 5) return { estado: 'na_fila', ultima: null };
  const sitios = demoSitios.slice(0, demoBusca ? k : 8).map(([id, n, novas, lista, erro], i) => ({ id, n, novas, lista, erro: !!erro, pub: novas, h: new Date((demoBusca || Date.now() - 36e5) + i * 3000).toISOString() }));
  const acabou = !demoBusca || fim, publicou = acabou || t > 34;
  const ultima = { id: demoBusca || 1, inicio: new Date(demoBusca || Date.now() - 36e5).toISOString(), fim: acabou ? new Date(demoBusca ? demoBusca + 50000 : Date.now() - 24e5).toISOString() : null, resumo: {},
    andamento: { fase: acabou ? 'pronta' : publicou ? 'textos' : leu ? 'conferindo' : 'lendo', agora: demoSitios[k]?.[1], feitos: demoBusca ? k : 8, total: 8, sitios, ...(publicou ? { publicadas: 9, revisao: 1, publicado_em: new Date((demoBusca || Date.now() - 3e6) + 34000).toISOString(), textos: { feitos: Math.min(10, Math.floor((t - 34) / 1.6)), total: 10 } } : {}) },
    erros: sitios.filter((s) => s.erro).map((s) => `${s.id}: ${demoSitios.find((d) => d[0] === s.id)[4]}`) };
  return { estado: !demoBusca ? 'livre' : fim ? 'pronta' : 'buscando', ultima };
}
export async function adminRoboEstado() { if (DEMO) return demoEstado(); const c = await sb(); return must(await c.rpc('admin_robo_estado')); }
export async function adminRoboBuscar() { if (DEMO) { demoBusca = Date.now() - 1; return adminRoboEstado(); } const c = await sb(); const { data, error } = await c.rpc('admin_robo_buscar'); if (error) throw new Error(error.code === 'P0001' ? error.message : ''); return data; }
export async function adminPushAtivar(s) { const k = s.toJSON(), c = await sb(); return must(await c.rpc('admin_push_ativar', { p_endpoint: k.endpoint, p_p256dh: k.keys.p256dh, p_auth: k.keys.auth })); }
export async function adminPushAtivo(endpoint) { if (DEMO) return false; const c = await sb(); return must(await c.rpc('admin_push_ativo', { p_endpoint: endpoint })); }
export async function adminPushTeste(endpoint) { const c = await sb(); return must(await c.rpc('admin_push_teste', { p_endpoint: endpoint })); }
export async function adminPushSair(endpoint) { const c = await sb(); return must(await c.rpc('admin_push_sair', { p_endpoint: endpoint })); }
export async function adminRoboRegra(id, ativo) { const c = await sb(); must(await c.rpc('admin_robo_regra', { p_id: id, p_ativo: ativo })); }

// ---------- asistente (chat) y contacto ----------
const DEMO_FAQ = [{ chave: 'gratis', palavras: ['gratis', 'costo'], pergunta_es: '¿Es gratis?', pergunta_pt: 'É grátis?', resposta_es: 'Sí, es gratis.', resposta_pt: 'Sim, é grátis.', link: null, rapida: true, ordem: 1 }, { chave: 'contato', palavras: ['contacto', 'equipo'], pergunta_es: 'Quiero hablar con el equipo', pergunta_pt: 'Quero falar com a equipe', resposta_es: 'Dejame tu mensaje.', resposta_pt: 'Deixe sua mensagem.', link: null, rapida: true, ordem: 2 }];
export async function chatFaq() {
  if (DEMO) return DEMO_FAQ;
  const c = await sb();
  return must(await c.from('chat_faq').select('id, chave, palavras, pergunta_es, pergunta_pt, resposta_es, resposta_pt, link, rapida, ordem').order('ordem'));
}
export async function chatDuvida(pergunta, lang, pagina) { if (DEMO) return; try { const c = await sb(); await c.rpc('chat_registrar_duvida', { p_pergunta: pergunta, p_lang: lang, p_pagina: pagina }); } catch { /* nunca rompe el chat */ } }
// IA generativa del chat: la función del servidor devuelve solo respuestas ya controladas. Cualquier falla = null (siguen las respuestas fijas).
// Sin «aceite» (mayor de 18 y de acuerdo), la función contesta { estado: 'aceite' } y no manda nada a la IA.
export async function chatIA(pergunta, lang, pagina, aceite) {
  if (DEMO && !aceite) return { estado: 'aceite' };
  if (DEMO) return /vacaciones|férias/i.test(pergunta) ? { id: 'demo', resposta: 'Tenés 12 días hábiles de vacaciones pagadas hasta los 5 años de antigüedad.', link: '/guia.html' } : null;
  try {
    const c = await sb();
    const { data, error } = await c.functions.invoke('chat-ia', { body: { pergunta, lang, pagina, aceite, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone }, signal: AbortSignal.timeout(26000) });
    return !error && ['ok', 'aceite'].includes(data?.estado) ? data : null;
  } catch { return null; }
}
export async function chatIAUtil(id, util) { if (DEMO) return; try { const c = await sb(); await c.rpc('chat_ia_util', { p_id: id, p_util: util }); } catch { /* idem */ } }
export async function chatUsou(chave) { if (DEMO) return; try { const c = await sb(); await c.rpc('chat_usou', { p_chave: chave }); } catch { /* idem */ } }
export async function contactSend(f) {
  if (DEMO) return;
  const c = await sb();
  must(await c.rpc('contact_send', { p_nome: f.nome, p_email: f.email, p_mensagem: f.mensagem, p_pagina: f.pagina, p_lang: f.lang }));
}
const DEMO_DUVIDAS = [{ id: 1, pergunta: '¿Atienden los domingos?', lang: 'es', criado_em: new Date().toISOString(), consulta: 'A equipe responde mensagens aos domingos?', orientacao: null }, { id: 2, pergunta: '¿Hay vacancias para menores?', lang: 'es', criado_em: new Date().toISOString(), consulta: null, orientacao: null }];
export async function adminContatos() { if (DEMO) return { mensagens: [], duvidas: DEMO_DUVIDAS.map((d) => ({ ...d })), faq: [] }; const c = await sb(); return must(await c.rpc('admin_contatos')); }
export async function adminContatoStatus(id, status) { const c = await sb(); must(await c.rpc('admin_contato_status', { p_id: id, p_status: status })); }
const DEMO_IA = { ativo: true, limite_dia: 80, hoje: 2, respostas: [{ id: 'a', pergunta: '¿Cuántas vacaciones tengo?', lang: 'es', resposta: 'Tenés 12 días hábiles hasta los 5 años de antigüedad.', base: ['sitio:guia-derechos'], estado: 'mostrada', motivo: 'aprobada', util: true, revisao: 'pendente', criado_em: new Date().toISOString() }, { id: 'b', pergunta: '¿Pagan el colectivo?', lang: 'es', resposta: 'Sí, todas las empresas pagan 50 mil.', base: ['sitio:que-es'], estado: 'reprovada', motivo: 'control automático: número que no está en las fuentes: 50', util: null, revisao: 'pendente', criado_em: new Date().toISOString() }] };
export async function adminChatIA() { if (DEMO) return structuredClone(DEMO_IA); const c = await sb(); return must(await c.rpc('admin_chat_ia')); }
export async function adminChatIARevisar(id, revisao, correcao) { if (DEMO) { Object.assign(DEMO_IA.respostas.find((x) => x.id === id), { revisao, correcao }); return; } const c = await sb(); must(await c.rpc('admin_chat_ia_revisar', { p_id: id, p_revisao: revisao, p_correcao: correcao ?? null })); }
export async function adminChatIAAtivar(ativo) { if (DEMO) { DEMO_IA.ativo = ativo; return; } const c = await sb(); must(await c.rpc('admin_chat_ia_ativar', { p_ativo: ativo })); }
export async function adminDuvidaOrientar(id, texto) { if (DEMO) { DEMO_DUVIDAS.find((d) => d.id === id).orientacao = texto; return; } const c = await sb(); must(await c.rpc('admin_duvida_orientar', { p_id: id, p_texto: texto })); }
export async function adminDuvidaResolvida(id) { const c = await sb(); must(await c.rpc('admin_duvida_resolvida', { p_id: id })); }

// ---------- boletín de vacancias por correo ----------
export async function newsletterInscrever(email, cidades, areas, idioma, palavra = '') {
  if (DEMO) return 'ok';
  const c = await sb();
  return must(await c.rpc('newsletter_inscrever', { p_email: email, p_cidades: cidades, p_areas: areas, p_lang: idioma, p_palavra: palavra }));
}
export async function newsletterConfirmar(token) { if (DEMO) return 'ok'; const c = await sb(); return must(await c.rpc('newsletter_confirmar', { p_token: token })); }
export async function newsletterSair(token, todas = false) { if (DEMO) return 'ok'; const c = await sb(); return must(await c.rpc('newsletter_sair', { p_token: token, p_todas: todas })); }
export async function newsletterPreferencias(token) { if (DEMO) return { cidades: ['Asunción'], areas: [], palavra: '', lang: 'es', status: 'ativo' }; const c = await sb(); return must(await c.rpc('newsletter_preferencias', { p_token: token })); }
export async function newsletterAtualizar(token, cidades, areas, idioma, palavra = '') { if (DEMO) return 'ok'; const c = await sb(); return must(await c.rpc('newsletter_atualizar', { p_token: token, p_cidades: cidades, p_areas: areas, p_lang: idioma, p_palavra: palavra })); }
export async function adminNewsletter() { if (DEMO) return { ativos: 0, pendentes: 0, novos_7d: 0, edicoes: [] }; const c = await sb(); return must(await c.rpc('admin_newsletter')); }
