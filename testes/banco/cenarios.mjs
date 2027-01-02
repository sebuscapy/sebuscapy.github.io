// Simulação de pessoas reais usando o Se Busca PY, numa base de teste montada com as mesmas regras da produção
// (testes/banco/montar.sh). Cada ação roda com o mesmo papel e as mesmas credenciais que o site usa
// (anon / authenticated + JWT, com ou sem o código do celular). Nada aqui toca a base real.
// Uso: testes/banco/montar.sh && node testes/banco/cenarios.mjs
import pg from 'pg';
const c = new pg.Client({ database: 'teste', user: 'postgres' }); // PGHOST, PGPORT e PGPASSWORD vêm do ambiente
await c.connect();

const res = [];
let secao = '';
const ok = (nome, cond, detalhe = '') => res.push({ secao, nome, ok: !!cond, detalhe });
const titulo = (t) => { secao = t; };

// Executa como uma pessoa: visitante (anon) ou conta logada (authenticated) com ou sem o código do celular (aal2).
async function como(p, sql, params = []) {
  await c.query('begin');
  try {
    if (p) {
      const claims = p.anon ? { role: 'anon' } : { sub: p.id, role: 'authenticated', aal: p.aal || 'aal1', email: p.email };
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await c.query(`set local role ${p.anon ? 'anon' : 'authenticated'}`);
    }
    const r = await c.query(sql, params);
    await c.query('commit');
    return { rows: r.rows, count: r.rowCount };
  } catch (e) {
    await c.query('rollback');
    return { erro: e.message };
  }
}
const sys = (sql, params) => como(null, sql, params);         // tarefas internas / conferência
const um = async (p, sql, params) => (await como(p, sql, params)).rows?.[0];

// Cadastro como o site faz (signUp com os dados da empresa) + confirmação do e-mail.
async function cadastrar(email, empresa, ruc, confirmar = true) {
  const meta = empresa ? { company_name: empresa, ruc, city: 'Ciudad del Este', website: '', industry: 'Comercio', recruiter_name: 'Ana Pérez', whatsapp: '+595 981 123456', consent_version: '2026-12-10' } : {};
  const r = await sys(`insert into auth.users (email, raw_user_meta_data, email_confirmed_at, confirmation_sent_at) values ($1, $2, ${confirmar ? 'now()' : 'null'}, now()) returning id`, [email, meta]);
  if (r.erro) return { erro: r.erro };
  return { id: r.rows[0].id, email };
}
const vaga = (extra = {}) => ({ title: 'Vendedor de mostrador', area: 'Ventas', city: 'Ciudad del Este', modality: 'presencial', description: 'Atención al público en el local, manejo de caja y reposición de productos.', apply_email: 'rrhh@empresa-teste.com.py', ...extra });
async function publicar(p, compId, extra) {
  const v = vaga(extra);
  const cols = Object.keys(v);
  return como(p, `insert into jobs (company_id, ${cols.join(',')}) values ($1, ${cols.map((_, i) => '$' + (i + 2)).join(',')}) returning id, status, review_reason, flags, published_at, salary, expires_at, slug`, [compId, ...Object.values(v)]);
}
const anon = { anon: true };

// ---------------------------------------------------------------- pessoas
const dono = await cadastrar('dono@sebusca.test', null);       // superadmin
await sys(`insert into admins (user_id, role) values ($1, 'superadmin')`, [dono.id]);
await sys(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [dono.id]);
const SUPER = { ...dono, aal: 'aal2' };
const SUPER_SEM_CODIGO = { ...dono, aal: 'aal1' };

titulo('1. Cadastro de empresas');
const a = await cadastrar('rrhh@alfa.test', 'Alfa Comercial S.A.', '80012345-6');
const compA = await um({ ...a }, 'select * from companies where owner = auth.uid()');
ok('Cadastro cria a empresa automaticamente', compA?.name === 'Alfa Comercial S.A.');
ok('Empresa nova fica «aguardando aprovação»', compA?.status === 'pending');
ok('O e-mail de contato é o do login (não dá para inventar outro)', compA?.contact_email === 'rrhh@alfa.test');
const b = await cadastrar('selecao@beta.test', 'Beta Logística', '80098765-1');
const compB = await um(b, 'select * from companies where owner = auth.uid()');
ok('Segunda empresa cadastrada', compB?.status === 'pending');
const semRuc = await cadastrar('ruim@gama.test', 'Gama', 'abc');
ok('RUC inválido é recusado no cadastro', !!semRuc.erro);
const duas = await como(a, `insert into companies (owner, name, ruc, city, recruiter_name, contact_email, whatsapp) values (auth.uid(), 'Alfa 2', '80011111-1', 'Luque', 'Ana', 'x@alfa.test', '+595981000000')`);
ok('Uma conta não consegue criar uma segunda empresa', !!duas.erro);

titulo('2. Empresa aguardando aprovação');
let r = await publicar(a, compA.id);
ok('Pode cadastrar vaga, mas ela fica em revisão', r.rows?.[0]?.status === 'review', r.erro);
const vagaPendente = r.rows?.[0]?.id;
r = await como(a, `update companies set status = 'approved', ruc_checked = true where id = $1`, [compA.id]);
const depois = await um(a, 'select status, ruc_checked from companies where id = $1', [compA.id]);
ok('Não consegue se aprovar sozinha', depois?.status === 'pending' && depois?.ruc_checked === false);
r = await como(a, `update jobs set status = 'published' where id = $1`, [vagaPendente]);
ok('Não consegue forçar a vaga para «publicada»', (await um(a, 'select status from jobs where id = $1', [vagaPendente]))?.status === 'review');
ok('Vaga de empresa não aprovada não aparece no site', (await como(anon, 'select count(*)::int n from public_jobs')).rows?.[0]?.n === 0);

titulo('3. Aprovação pela equipe');
r = await como(SUPER, `update companies set status = 'approved', ruc_checked = true where id = $1 returning status, approved_at`, [compA.id]);
ok('Superadmin aprova a empresa', r.rows?.[0]?.status === 'approved' && r.rows?.[0]?.approved_at, r.erro);
r = { rows: [await um(SUPER, 'select status, published_at from jobs where id = $1', [vagaPendente])] };
ok('A vaga que só esperava a aprovação sai junto', r.rows[0]?.status === 'published' && !!r.rows[0].published_at, r.erro);
ok('A vaga aparece no site para os candidatos', (await como(anon, 'select count(*)::int n from public_jobs')).rows?.[0]?.n === 1);
r = await como(SUPER, `update companies set status = 'approved' where id = $1`, [compB.id]);

titulo('4. Empresa aprovada publicando vagas');
r = await publicar(a, compA.id, { title: 'Cajero/a', description: 'Atención en caja en el turno tarde, con experiencia en cobros y arqueo.' });
ok('Vaga normal (sem link externo) sai publicada na hora', r.rows?.[0]?.status === 'published' && r.rows?.[0]?.published_at, r.erro);
const vagaCaixa = r.rows?.[0]?.id;
ok('Endereço da vaga (slug) gerado pelo sistema', /^cajero-a-ciudad-del-este-/.test(r.rows?.[0]?.slug || ''));
r = await publicar(a, compA.id, { title: 'Promotor', description: 'Para ingresar tenés que pagar el curso de capacitación antes de la entrevista.' });
ok('Vaga que pede pagamento do candidato fica retida', r.rows?.[0]?.status === 'review' && r.rows?.[0]?.flags?.length > 0, JSON.stringify(r.rows?.[0]?.flags));
r = await publicar(a, compA.id, { title: 'Repositor', description: 'Reposición de góndolas. Requisito: depositá 50.000 Gs. para el uniforme.' });
ok('Pedido de depósito disfarçado («depositá») é detectado', r.rows?.[0]?.status === 'review', JSON.stringify(r.rows?.[0]?.flags));
r = await publicar(a, compA.id, { title: 'Vendedor externo', description: 'Venta en la calle con comisión. Pago por p.i.x o transferencia.' });
ok('«p.i.x» com pontos também é detectado', (r.rows?.[0]?.flags || []).includes('pix'), JSON.stringify(r.rows?.[0]?.flags));
r = await publicar(a, compA.id, { title: 'Diseñador gráfico', description: 'Diseño de piezas para redes, manejo de pixel art y Photoshop avanzado.' });
ok('Palavras normais («pixel») não geram alarme falso', r.rows?.[0]?.status === 'published', JSON.stringify(r.rows?.[0]?.flags));
const d = await cadastrar('rh@delta.test', 'Delta Servicios', '80033333-3');
const compD = await um(d, 'select * from companies where owner = auth.uid()');
await como(SUPER, `update companies set status = 'approved' where id = $1`, [compD.id]);
r = await publicar(d, compD.id, { title: 'Analista de datos', apply_email: null, apply_url: 'https://delta.test/vagas/1' });
ok('Primeiras vagas com link externo passam por revisão', r.rows?.[0]?.status === 'review' && r.rows?.[0]?.review_reason === 'link', JSON.stringify(r.rows?.[0] || r.erro));
r = await publicar(a, compA.id, { title: 'Analista de datos', apply_email: null, apply_url: 'https://alfa.test/vagas/1' });
ok('Empresa com 3 vagas já publicadas publica link externo direto', r.rows?.[0]?.status === 'published', JSON.stringify(r.rows?.[0] || r.erro));
r = await publicar(a, compA.id, { apply_email: null, apply_url: 'javascript:alert(1)' });
ok('Link perigoso (javascript:) é recusado', !!r.erro);
r = await publicar(a, compA.id, { city: 'Cidade Inventada' });
ok('Cidade fora da lista do Paraguai é recusada', !!r.erro);
r = await publicar(a, compA.id, { area: 'Área inventada' });
ok('Área fora da lista é recusada', !!r.erro);
r = await publicar(a, compA.id, { description: 'curta' });
ok('Descrição curta demais é recusada', !!r.erro);
r = await publicar(a, compA.id, { apply_email: null });
ok('Vaga sem e-mail, link nem WhatsApp para se candidatar é recusada', !!r.erro);
r = await publicar(a, compA.id, { expires_at: new Date(Date.now() + 400 * 86400000).toISOString() });
const dias = r.rows?.[0] ? Math.round((new Date(r.rows[0].expires_at) - Date.now()) / 86400000) : null;
ok('Prazo maior que 60 dias é cortado para 60', dias === 60, `dias=${dias}`);
r = await publicar(a, compA.id, { salary_currency: 'PYG', salary_min: 3000000, salary_max: 4000000 });
ok('Salário é montado pelo sistema a partir dos números', /3\.000\.000/.test(r.rows?.[0]?.salary || ''), r.rows?.[0]?.salary);
r = await publicar(a, compA.id, { salary: 'Gs. 99.999.999 + carro + casa' });
ok('Texto livre no salário é ignorado (evita promessa falsa)', r.rows?.[0]?.salary == null, r.rows?.[0]?.salary);
const antesLote = (await um(SUPER, 'select count(*)::int n from jobs where company_id = $1', [compD.id])).n;
r = await como(d, `insert into jobs (company_id, title, area, city, description, apply_email) select $1, 'Lote ' || g, 'Ventas', 'Luque', 'Descripción limpia de la vacancia de prueba.', 'rh@delta.test' from generate_series(1, 45) g returning status`, [compD.id]);
ok('Empresa aprovada publica mais de 30 vagas no mesmo dia', r.rows?.length === 45 && r.rows.every((x) => x.status === 'published'), r.erro);
await sys(`delete from jobs where company_id = $1 and title like 'Lote %'`, [compD.id]);
ok('O lote de teste foi desfeito', (await um(SUPER, 'select count(*)::int n from jobs where company_id = $1', [compD.id])).n === antesLote);
const pend = await cadastrar('rh@pendente.test', 'Pendente S.A.', '80077777-1');
const compPend = await um(pend, 'select * from companies where owner = auth.uid()');
r = await como(pend, `insert into jobs (company_id, title, area, city, description, apply_email) select $1, 'Lote ' || g, 'Ventas', 'Luque', 'Descripción limpia de la vacancia de prueba.', 'rh@pendente.test' from generate_series(1, 31) g`, [compPend.id]);
ok('Empresa ainda não aprovada continua com teto de 30 por dia', /Límite diario/.test(r.erro || ''), r.erro);
await sys(`delete from auth.users where id = $1`, [pend.id]);
r = await publicar(a, compB.id);
ok('Empresa A não consegue publicar em nome da empresa B', !!r.erro);
r = await publicar(a, compA.id, { source: 'daily', source_company: 'Coca-Cola', source_name: 'LinkedIn' });
const forjada = await um(SUPER, 'select source, source_company from jobs where id = $1', [r.rows?.[0]?.id]);
ok('Empresa não consegue fingir que a vaga é de outra fonte', forjada?.source === 'company' && forjada?.source_company == null);

r = await publicar(a, compA.id, { title: 'Repartidor/a', description: 'Reparto de pedidos en moto por la zona céntrica, de lunes a sábado.', apply_email: null, apply_whatsapp: '595981556654' });
ok('Vaga só com WhatsApp é aceita e publicada', r.rows?.[0]?.status === 'published', JSON.stringify(r.rows?.[0] || r.erro));
const vagaWa = r.rows?.[0]?.id;
r = await publicar(a, compA.id, { apply_email: null, apply_whatsapp: '0981 556 654' });
ok('Número de WhatsApp fora do padrão (sem código do país) é recusado', !!r.erro);
r = await como(anon, 'select apply_whatsapp from public_jobs where id = $1', [vagaWa]);
ok('Candidato vê o WhatsApp da vaga', r.rows?.[0]?.apply_whatsapp === '595981556654', JSON.stringify(r.rows || r.erro));
r = await como(a, `update jobs set apply_whatsapp = '595999999999' where id = $1 returning status, review_reason`, [vagaWa]);
ok('Trocar o WhatsApp de uma vaga publicada manda para revisão', r.rows?.[0]?.status === 'review' && r.rows?.[0]?.review_reason === 'edit', JSON.stringify(r.rows?.[0] || r.erro));

titulo('5. Editar, fechar, renovar');
r = await como(a, `update jobs set description = 'Nueva descripción del puesto con más detalles sobre el horario y el salario.' where id = $1 returning status, review_reason`, [vagaCaixa]);
ok('Editar vaga publicada manda de volta para revisão', r.rows?.[0]?.status === 'review' && r.rows?.[0]?.review_reason === 'edit', r.erro);
await como(SUPER, `update jobs set status = 'published' where id = $1`, [vagaCaixa]);
r = await como(a, `update jobs set status = 'closed', apply_email = 'golpe@fraude.test' where id = $1 returning status, review_reason`, [vagaCaixa]);
ok('Fechar a vaga funciona', r.rows?.[0]?.status === 'closed', r.erro);
r = await como(a, `update jobs set status = 'review', expires_at = now() + interval '30 days' where id = $1 returning status, review_reason`, [vagaCaixa]);
ok('Truque «fechar, trocar o texto e renovar» não escapa da revisão', r.rows?.[0]?.status === 'review', JSON.stringify(r.rows?.[0] || r.erro));
r = await como(a, `update jobs set slug = 'outro-endereco', published_at = now() - interval '300 days', created_at = '2020-01-01' where id = $1 returning slug, created_at`, [vagaCaixa]);
ok('Endereço e datas da vaga não podem ser alterados pela empresa', r.rows?.[0] && r.rows[0].slug !== 'outro-endereco' && new Date(r.rows[0].created_at).getFullYear() > 2020);
r = await como(a, `update jobs set company_id = $2 where id = $1 returning company_id`, [vagaCaixa, compB.id]);
ok('Não dá para «doar» a vaga para outra empresa', r.rows?.[0]?.company_id === compA.id);

titulo('6. Uma empresa tentando mexer na outra');
const vagaB = (await publicar(b, compB.id, { title: 'Chofer', description: 'Chofer de reparto con licencia categoría B y conocimiento de la zona.' })).rows?.[0]?.id;
ok('Empresa B publica a vaga dela', !!vagaB);
r = await como(a, 'select * from jobs where id = $1', [vagaB]);
ok('A não vê os dados internos das vagas de B', r.rows?.length === 0);
r = await como(a, `update jobs set title = 'Hackeado' where id = $1`, [vagaB]);
ok('A não consegue editar a vaga de B', r.count === 0 || !!r.erro);
r = await como(a, 'select delete_my_job($1)', [vagaB]);
ok('A não consegue apagar a vaga de B', !!r.erro);
r = await como(a, 'select * from companies where id = $1', [compB.id]);
ok('A não vê o cadastro de B (WhatsApp, RUC, e-mail)', r.rows?.length === 0);
r = await como(a, `update companies set whatsapp = '+595 999 999999' where id = $1`, [compB.id]);
ok('A não consegue alterar o cadastro de B', r.count === 0 || !!r.erro);
r = await como(a, 'select job_stats($1)', [vagaB]);
ok('A não vê as estatísticas das vagas de B', !!r.erro);
r = await como(a, 'select send_appeal($1, $2)', [vagaB, 'Quiero apelar la decisión sobre esta vacancia porque es injusta.']);
ok('A não consegue apelar no lugar de B', !!r.erro);
r = await como(a, 'select export_my_data() d');
ok('«Baixar meus dados» só traz os dados da própria empresa', JSON.stringify(r.rows?.[0]?.d || {}).includes('Alfa') && !JSON.stringify(r.rows?.[0]?.d || {}).includes('Beta'));

titulo('7. Visitantes (candidatos) e robôs');
r = await como(anon, 'select title, company_name, apply_email from public_jobs');
ok('Visitante vê as vagas publicadas', r.rows?.length >= 3, `vê ${r.rows?.length}`);
ok('Visitante não vê vagas em revisão (com golpe retido)', !r.rows?.some((x) => /Promotor|Repositor/.test(x.title)));
for (const t of ['companies', 'jobs', 'admins', 'reports', 'appeals', 'events', 'staff_invites', 'hire_answers', 'ruc_blocks']) {
  r = await como(anon, `select * from ${t} limit 1`);
  ok(`Visitante não lê a tabela interna «${t}»`, !!r.erro || r.rows.length === 0);
}
r = await como(anon, `insert into jobs (title, area, city, description, apply_email, source, status) values ('Golpe', 'Ventas', 'Asunción', 'Texto qualquer para tentar publicar sem conta.', 'a@b.co', 'daily', 'published')`);
ok('Visitante não publica vaga', !!r.erro);
r = await como(anon, `insert into admins (user_id, role) values ($1, 'superadmin')`, [a.id]);
ok('Visitante não vira administrador', !!r.erro);
for (const f of ['admin_accounts()', 'admin_stats(90)', 'staff_list()', "staff_set('x@y.com','superadmin')", 'my_role()', 'claim_staff_invite()']) {
  r = await como(anon, `select ${f}`);
  ok(`Visitante não executa ${f.split('(')[0]}`, !!r.erro);
}
r = await como(anon, `insert into reports (job_id, reason, details) values ($1, 0, 'Me pidieron dinero')`, [vagaB]);
ok('Visitante consegue denunciar uma vaga', !r.erro, r.erro);
let aceitas = 0;
for (let i = 0; i < 25; i++) { const x = await como(anon, 'insert into reports (job_id, reason) values ($1, 1)', [vagaB]); if (!x.erro && x.count === 1) aceitas++; }
ok('Robô de denúncias: no máximo 20 por vaga por dia', aceitas === 19, `aceitas=${aceitas} (+1 anterior)`);
const outra = await como(anon, 'insert into reports (job_id, reason) values ($1, 2)', [vagaCaixa]);
ok('Ataque de denúncias numa vaga não bloqueia denúncia em outra vaga', !outra.erro && outra.count === 1);
r = await como(anon, `insert into reports (job_id, reason, status) values ($1, 0, 'archived')`, [vagaCaixa]);
ok('Visitante não consegue registrar denúncia já arquivada', !!r.erro);
r = await como(anon, `insert into events (kind, job_id, page, source) values ('job_view', $1, '/vacancia/x/', 'google')`, [vagaB]);
ok('Visita é registrada (estatística sem identificar)', !r.erro, r.erro);

titulo('8. Equipe: superadmin, administrador e analista');
r = await como(SUPER_SEM_CODIGO, 'select my_role() papel, is_admin() equipe');
ok('Superadmin sem o código do celular não tem poder nenhum', r.rows?.[0]?.papel == null && r.rows?.[0]?.equipe === false);
r = await como(SUPER_SEM_CODIGO, 'select my_staff_membership() m');
ok('…mas o painel sabe que deve pedir o código', r.rows?.[0]?.m === 'superadmin');
r = await como(SUPER, "select staff_set('analista@sebusca.test', 'analista') r");
ok('Superadmin convida um analista (ainda sem conta)', r.rows?.[0]?.r === 'convite', r.erro);
r = await como(SUPER, "select staff_set('admin@sebusca.test', 'admin') r");
ok('Superadmin convida um administrador', r.rows?.[0]?.r === 'convite', r.erro);
const intruso = await cadastrar('analista@sebusca.test', null, null, false);
r = await como(intruso, 'select claim_staff_invite() r');
ok('Quem cria conta com o e-mail do convite SEM confirmar o e-mail não ganha o papel', r.rows?.[0]?.r == null);
await sys('update auth.users set email_confirmed_at = now() where id = $1', [intruso.id]);
const analista = { ...intruso };
r = await como(analista, 'select claim_staff_invite() r');
ok('Com o e-mail confirmado, o convite vira papel de analista', r.rows?.[0]?.r === 'analista', r.erro);
r = await como(analista, 'select my_role() r');
ok('Analista sem o código do celular ainda não tem poder', r.rows?.[0]?.r == null);
await sys(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [analista.id]);
const ANALISTA = { ...analista, aal: 'aal2' };
ok('Analista com o código: papel ativo', (await um(ANALISTA, 'select my_role() r'))?.r === 'analista');
const adm = await cadastrar('admin@sebusca.test', null);
await como(adm, 'select claim_staff_invite()');
await sys(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [adm.id]);
const ADMIN = { ...adm, aal: 'aal2' };
ok('Administrador com o código: papel ativo', (await um(ADMIN, 'select my_role() r'))?.r === 'admin');

// analista
const vagaGolpe = (await publicar(b, compB.id, { title: 'Promotora', description: 'Hay que pagar la inscripción de Gs. 100.000 antes de empezar a trabajar.' })).rows?.[0]?.id;
r = await como(ANALISTA, `update jobs set status = 'rejected', admin_note = 'Cobra do candidato' where id = $1 returning status`, [vagaGolpe]);
ok('Analista recusa vaga com golpe', r.rows?.[0]?.status === 'rejected', r.erro);
r = await como(ANALISTA, 'select * from admin_reports()');
ok('Analista vê as denúncias', r.rows?.length >= 1, r.erro);
r = await como(ANALISTA, `update reports set status = 'archived' where job_id = $1`, [vagaCaixa]);
ok('Analista arquiva denúncia', r.count >= 1, r.erro);
r = await como(ANALISTA, `update companies set status = 'approved' where id = $1`, [compB.id]);
const bDepois = await um(SUPER, 'select status from companies where id = $1', [compB.id]);
ok('Analista não aprova/altera empresas', (r.count === 0 || !!r.erro));
r = await como(ANALISTA, 'select admin_suspend($1, 7, $2, null)', [compB.id, 'teste']);
ok('Analista não suspende empresas', !!r.erro);
r = await como(ANALISTA, 'select * from admin_accounts()');
ok('Analista não vê a lista de contas', !!r.erro);
r = await como(ANALISTA, "select staff_set('x@y.test', 'superadmin')");
ok('Analista não mexe na equipe', !!r.erro);
r = await como(ANALISTA, `insert into companies (owner, name, ruc, city, recruiter_name, contact_email, whatsapp, status) values (auth.uid(), 'Empresa do Analista', '80055555-5', 'Luque', 'Ana', 'x@x.test', '+595981000000', 'approved') returning status`);
ok('Analista não cria empresa já aprovada para si', !!r.erro || r.rows?.[0]?.status === 'pending', JSON.stringify(r.rows?.[0] || r.erro));

// administrador
r = await como(ADMIN, 'select admin_suspend($1, 7, $2, $3)', [compB.id, 'Vaga cobrando dos candidatos', vagaGolpe]);
ok('Administrador suspende a empresa B por 7 dias', !r.erro, r.erro);
r = await como(ADMIN, 'select count(*)::int n from admin_accounts()');
ok('Administrador vê todas as contas', r.rows?.[0]?.n >= 5, r.erro);
r = await como(ADMIN, 'select admin_reset_2fa($1)', [SUPER.id]);
ok('Administrador NÃO tira o código do celular do superadmin', !!r.erro);
r = await como(ADMIN, 'select admin_delete_account($1)', [a.id]);
ok('Administrador não apaga contas (só o superadmin)', !!r.erro);
r = await como(ADMIN, "select staff_set('y@y.test', 'admin')");
ok('Administrador não mexe na equipe', !!r.erro);
r = await como(ADMIN, 'select admin_block_account($1, true)', [ANALISTA.id]);
ok('Administrador não bloqueia gente da equipe', !!r.erro);

titulo('8b. Empresa comum tentando usar funções da equipe (mesmo com código do celular)');
for (const aal of ['aal1', 'aal2']) {
  const E = { ...a, aal };
  for (const [nome, sql, p] of [
    ['virar superadmin', "select staff_set('rrhh@alfa.test','superadmin')", []],
    ['ver a equipe', 'select * from staff_list()', []],
    ['ver todas as contas', 'select * from admin_accounts()', []],
    ['suspender outra empresa', 'select admin_suspend($1, 30, null, null)', [compD.id]],
    ['apagar a conta de outra empresa', 'select admin_delete_account($1)', [d.id]],
    ['tirar o código do celular de outra conta', 'select admin_reset_2fa($1)', [d.id]],
    ['bloquear outra conta', 'select admin_block_account($1, true)', [d.id]],
    ['ver estatísticas do site', 'select admin_stats(90)', []],
    ['ver denúncias', 'select * from admin_reports()', []],
  ]) {
    const x = await como(E, sql, p);
    ok(`[${aal}] empresa não consegue ${nome}`, !!x.erro);
  }
}

titulo('9. Empresa suspensa e apelação');
r = await publicar(b, compB.id);
ok('Empresa suspensa não publica vaga nova', !!r.erro);
r = await como(b, `update jobs set title = 'Chofer de reparto' where id = $1`, [vagaB]);
ok('Empresa suspensa não edita vaga', !!r.erro);
r = await como(b, `update jobs set status = 'closed' where id = $1 returning status`, [vagaB]);
ok('…mas pode fechar a vaga', r.rows?.[0]?.status === 'closed', r.erro);
r = await como(b, `update companies set suspended_until = null where id = $1`, [compB.id]);
ok('Empresa suspensa não tira a própria suspensão', (await um(SUPER, 'select suspended_until from companies where id = $1', [compB.id]))?.suspended_until != null);
r = await como(b, 'select send_appeal(null, $1)', ['Somos una empresa seria, fue un error del redactor. Corregimos el texto.']);
ok('Empresa suspensa envia apelação', !r.erro, r.erro);
r = await como(b, 'select send_appeal(null, $1)', ['Segunda apelación repetida para insistir con lo mismo de antes.']);
ok('Não dá para mandar apelação repetida enquanto a primeira está aberta', !!r.erro);
const ap = await um(ADMIN, `select id from appeals where company_id = $1 and status = 'open'`, [compB.id]);
r = await como(ANALISTA, 'select admin_answer_appeal($1, true, null)', [ap?.id]);
ok('Analista não responde apelação', !!r.erro);
r = await como(ADMIN, 'select admin_answer_appeal($1, true, $2)', [ap?.id, 'Aceptado. Cuidado con el texto.']);
ok('Administrador aceita a apelação', !r.erro, r.erro);
ok('Aceitar a apelação encerra a suspensão', (await um(SUPER, 'select suspended_until from companies where id = $1', [compB.id]))?.suspended_until == null);

titulo('10. Excluir vaga');
const vagaLimpa = (await publicar(a, compA.id, { title: 'Ayudante de depósito', description: 'Carga y descarga de mercadería, orden del depósito y control de stock.' })).rows?.[0]?.id;
r = await como(a, 'select delete_my_job($1) r', [vagaLimpa]);
ok('Empresa apaga vaga própria sem denúncia', r.rows?.[0]?.r === 'ok', r.erro);
ok('A vaga apagada sumiu de verdade', (await um(SUPER, 'select count(*)::int n from jobs where id = $1', [vagaLimpa]))?.n === 0);
r = await como(a, 'select delete_my_job($1) r', [vagaCaixa]);
ok('Vaga com denúncia não pode ser apagada (preserva a prova)', r.rows?.[0]?.r === 'denunciada', JSON.stringify(r.rows?.[0] || r.erro));
const vagaRecusada = (await publicar(a, compA.id, { title: 'Promotora de eventos', description: 'Se abona una seña de Gs. 50.000 para reservar el puesto de trabajo.' })).rows?.[0]?.id;
await como(ANALISTA, `update jobs set status = 'removed', admin_note = 'Cobra seña' where id = $1`, [vagaRecusada]);
r = await como(a, 'select delete_my_job($1) r', [vagaRecusada]);
ok('Vaga retirada pela moderação não pode ser apagada (preserva a prova)', r.rows?.[0]?.r === 'moderada', JSON.stringify(r.rows?.[0] || r.erro));
ok('Aceitar a apelação devolve a vaga que tinha causado a suspensão', ['published', 'review'].includes((await um(SUPER, 'select status from jobs where id = $1', [vagaGolpe]))?.status));
r = await como(a, 'delete from jobs where id = $1', [vagaCaixa]);
ok('Apagar direto, fora do botão, não funciona', !!r.erro || r.count === 0);

titulo('11. Mudanças no cadastro da empresa');
r = await como(a, `update companies set website = 'https://site-falso.test' where id = $1 returning status`, [compA.id]);
ok('Trocar o site volta a empresa para aprovação', r.rows?.[0]?.status === 'pending', JSON.stringify(r.rows?.[0] || r.erro));
ok('…e as vagas dela saem do site até nova aprovação', (await como(anon, `select count(*)::int n from public_jobs where company_name = 'Alfa Comercial S.A.'`)).rows?.[0]?.n === 0);
await como(SUPER, `update companies set status = 'approved' where id = $1`, [compA.id]);
r = await como(a, `update companies set contact_email = 'outro@x.test', owner = $2 where id = $1 returning contact_email, owner`, [compA.id, b.id]);
ok('Empresa não troca o e-mail de contato nem o dono', r.rows?.[0]?.contact_email === 'rrhh@alfa.test' && r.rows?.[0]?.owner === a.id);
r = await como(a, `update companies set website = 'javascript:alert(1)' where id = $1`, [compA.id]);
ok('Site com link perigoso é recusado', !!r.erro);

titulo('12. Contas: recuperação, bloqueio e exclusão');
r = await como(ADMIN, 'select admin_reset_2fa($1)', [b.id]);
await sys(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [b.id]);
r = await como(ADMIN, 'select admin_reset_2fa($1)', [b.id]);
ok('Administrador tira o código do celular de uma empresa que perdeu o aparelho', !r.erro && (await sys('select count(*)::int n from auth.mfa_factors where user_id = $1', [b.id])).rows?.[0]?.n === 0, r.erro);
r = await como(ADMIN, 'select admin_block_account($1, true)', [b.id]);
ok('Administrador bloqueia uma conta', !r.erro && (await sys('select banned_until from auth.users where id = $1', [b.id])).rows?.[0]?.banned_until != null, r.erro);
await como(ADMIN, 'select admin_block_account($1, false)', [b.id]);
r = await como(SUPER, 'select admin_delete_account($1)', [ANALISTA.id]);
ok('Superadmin não apaga conta da equipe sem antes tirar da equipe', !!r.erro);
r = await como(SUPER, 'select staff_remove($1, null)', [SUPER.id]);
ok('O último superadmin não pode se tirar da equipe', !!r.erro);
r = await como(SUPER, "select staff_set('dono@sebusca.test', 'analista')");
ok('O último superadmin não pode se rebaixar', !!r.erro);
r = await como(SUPER, 'select staff_remove($1, null)', [ANALISTA.id]);
ok('Superadmin tira o analista da equipe', !r.erro && (await um(ANALISTA, 'select my_role() r'))?.r == null, r.erro);

titulo('13. Empresa que apaga a conta para fugir da suspensão');
await como(ADMIN, 'select admin_suspend($1, 30, $2, null)', [compB.id, 'Reincidente']);
r = await como(b, 'select delete_my_account()');
ok('Empresa suspensa consegue apagar a própria conta', !r.erro, r.erro);
const volta = await cadastrar('nova@beta.test', 'Beta Nova', '80098765-1');
const compVolta = volta.erro ? null : await um(SUPER, 'select status, suspended_until from companies where owner = $1', [volta.id]);
ok('Ao voltar com o mesmo RUC, a suspensão continua valendo', !!volta.erro || compVolta?.suspended_until != null, JSON.stringify(compVolta || volta.erro));

titulo('13b. Pergunta «contratou alguém?» e estatísticas');
r = await como(a, `insert into hire_answers (job_id, answer) values ($1, 'si') on conflict (job_id) do update set answer = excluded.answer returning answer`, [vagaPendente]);
ok('Empresa responde se contratou pela vaga dela', r.rows?.[0]?.answer === 'si', r.erro);
r = await como(a, `insert into hire_answers (job_id, answer) values ($1, 'no')`, [vagaB]);
ok('Empresa não responde pela vaga de outra', !!r.erro || r.count === 0);
await como(anon, `insert into events (kind, job_id) values ('job_view', $1)`, [vagaPendente]);
r = await como(a, 'select * from job_totals()');
ok('Empresa vê leituras só das próprias vagas', r.rows?.length >= 1 && r.rows.every((x) => x.job_id !== vagaB), r.erro);

titulo('13c. Aprovação automática por e-mail corporativo');
// RUCs com dígito verificador certo. Cadastro sem confirmar e, depois, o clique no link do e-mail.
function dvRuc(r) { let t = 0; [...r].reverse().forEach((c, i) => { t += Number(c) * (i + 2); }); const x = t % 11; return x > 1 ? 11 - x : 0; }
async function cadastrarCorp(email, ruc, website, { quem = null, nome = 'Corporativa S.A.' } = {}) {
  const meta = { company_name: nome, ruc, city: 'Asunción', website, industry: '', recruiter_name: 'Ana Pérez', whatsapp: '+595 981 123456', consent_version: '2026-12-10' };
  const u = await sys(`insert into auth.users (email, raw_user_meta_data, email_confirmed_at, confirmation_sent_at) values ($1, $2, null, now()) returning id`, [email, meta]);
  const p = { id: u.rows[0].id, email };
  p.antes = (await sys('select status from companies where owner = $1', [p.id])).rows[0].status;
  const cf = quem ? await como(quem, 'select admin_confirm_email($1)', [p.id]) : await sys('update auth.users set email_confirmed_at = now() where id = $1 returning email_confirmed_at', [p.id]);
  p.erro = cf.erro;
  p.emp = (await sys('select * from companies where owner = $1', [p.id])).rows[0];
  return p;
}
// Lista da DNIT de mentira: todas as empresas destes testes, ativas e com o mesmo nome.
const DNIT = (ruc, nombre, estado = 'ACTIVO') => sys(`insert into dnit.ruc values ($1, $2, $3) on conflict (ruc) do update set nombre = excluded.nombre, estado = excluded.estado`, [ruc, nombre, estado]);
ok('Sem a lista da DNIT carregada, ninguém é aprovado sozinho', (await cadastrarCorp('rrhh@sinlista.com.py', '80011111-'+dvRuc('80011111'), 'https://sinlista.com.py')).emp?.status === 'pending');
for (const r8 of ['80002201', '80013744', '80022234', '80016096', '80086846', '80003128', '80126207', '80060527', '80020100', '80012345']) await DNIT(`${r8}-${dvRuc(r8)}`, 'CORPORATIVA SOCIEDAD ANONIMA');
await sys(`insert into dnit.carga (lista_de, filas) values ('2026-12-01', 10) on conflict (id) do nothing`);
// RUC novo, ativo na lista: cada teste falha só pelo motivo que quer provar.
let nr = 80030000; const novoRuc = () => { nr += 1; return `${nr}-${dvRuc(String(nr))}`; };
const rucAtivo = async () => { const ruc = novoRuc(); await DNIT(ruc, 'CORPORATIVA SOCIEDAD ANONIMA'); return ruc; };
const aprovada = (p) => p.emp?.status === 'approved' && p.emp.approved_auto && p.emp.auto_hold;
const naFila = (p) => !p.erro && p.emp?.status === 'pending' && !p.emp.approved_auto && !p.emp.auto_hold;
const k1 = await cadastrarCorp('rrhh@corpuno.com.py', '80002201-7', 'https://www.corpuno.com.py/contacto');
ok('Antes de confirmar o e-mail, a conta fica na fila', k1.antes === 'pending');
ok('E-mail do mesmo domínio do site, confirmado: aprovada sozinha', aprovada(k1) && k1.emp.approved_at, JSON.stringify(k1.emp));
ok('Gmail não é aprovado sozinho', naFila(await cadastrarCorp('corpdos@gmail.com', '80013744-2', 'https://gmail.com')));
ok('E-mail de provedor de internet não é aprovado sozinho', naFila(await cadastrarCorp('x@tigo.com.py', await rucAtivo(), 'https://tigo.com.py')));
ok('Domínio diferente do site não é aprovado sozinho', naFila(await cadastrarCorp('rrhh@otracosa.com.py', '80022234-2', 'https://corptres.com.py')));
ok('Sem site informado, vai para a fila', naFila(await cadastrarCorp('rrhh@sinsitio.com.py', '80016096-7', '')));
ok('E-mail de universidade vai para a fila', naFila(await cadastrarCorp('alumno@uni.edu.py', '80086846-3', 'https://uni.edu.py')));
ok('RUC com dígito errado vai para a fila', naFila(await cadastrarCorp('rrhh@corpcuatro.com.py', '80003128-7', 'https://corpcuatro.com.py')));
ok('RUC que já está em outra conta vai para a fila', naFila(await cadastrarCorp('rrhh@corpcinco.com.py', '80002201-7', 'https://corpcinco.com.py')));
ok('Confirmação feita à mão pela equipe não aprova sozinha', naFila(await cadastrarCorp('rrhh@corpseis.com.py', '80126207-0', 'https://corpseis.com.py', { quem: SUPER })));
await sys(`insert into ruc_blocks (ruc, suspended_until, reason) values ('80060527-6', now() + interval '30 days', 'teste')`);
const kS = await cadastrarCorp('rrhh@corpsiete.com.py', '80060527-6', 'https://corpsiete.com.py');
ok('RUC suspenso vai para a fila e o e-mail confirma igual', kS.emp.status === 'pending' && !kS.erro);

// Reforço da DNIT
const comDnit = async (dom, nome, oficial, estado) => { const ruc = novoRuc(); if (oficial) await DNIT(ruc, oficial, estado); return cadastrarCorp(`rrhh@${dom}`, ruc, `https://${dom}`, { nome }); };
const kD = await comDnit('chaco.com.py', 'Chaco Motores', 'CHACO MOTORES SOCIEDAD ANONIMA EMISORA (CHACO S.A.E.)');
ok('RUC ativo e nome que corresponde: aprovada e com o RUC conferido', aprovada(kD) && kD.emp.ruc_checked === true, JSON.stringify(kD.emp));
ok('RUC que não está na lista vai para a fila', naFila(await comDnit('nolista.com.py', 'No Lista S.A.', null)));
ok('RUC suspenso na DNIT vai para a fila', naFila(await comDnit('suspensa.com.py', 'Suspensa S.A.', 'SUSPENSA SA', 'SUSPENSION TEMPORAL')));
ok('RUC cancelado vai para a fila', naFila(await comDnit('cancelada.com.py', 'Cancelada S.A.', 'CANCELADA SA', 'CANCELADO')));
ok('Nome diferente do oficial vai para a fila', naFila(await comDnit('stock.com.py', 'Stock Supermercados', 'RETAIL S.A.')));
const par = async (x, y) => (await sys('select nombre_parecido($1, $2) v', [x, y])).rows[0].v;
for (const [x, y, v] of [
  ['Grupo Chacomer', 'CHACOMER SOCIEDAD ANONIMA EMISORA (CHACOMER S.A.E.)', true], ['Itaú', 'BANCO ITAU PARAGUAY S.A', true], ['A.D.M. Paraguay', 'ADM PARAGUAY S.R.L.', true],
  ['Corp Uno', 'CORPUNO S.A.', true], ['Téllez y Asociados', 'TELLEZ & ASOCIADOS S.R.L.', true], ['Toyotoshi', 'TOYOTOSHI SA', true],
  ['Itaú Nova', 'NOVA S.A.', false], ['Banco Nova', 'NOVA S.A.', false], ['Servicios', 'LIMPIA SERVICIOS S.R.L.', false], ['Paraguay S.A.', 'RETAIL PARAGUAY S.A.', false],
  ['S.A.', 'RETAIL S.A.', false], ['', 'RETAIL S.A.', false], ['Comercial San', 'COMERCIAL SAN JOSE S.A.', false],
]) ok(`Nome «${x}» e «${y}»: ${v ? 'corresponde' : 'não corresponde'}`, (await par(x, y)) === v);
r = await como(SUPER, 'select * from admin_dnit($1)', [[kD.emp.id, compA.id]]);
ok('O painel mostra o que a DNIT diz', r.rows?.length === 2 && r.rows.find((x) => x.company_id === kD.emp.id)?.estado === 'ACTIVO' && r.rows.find((x) => x.company_id === compA.id)?.nombre === null, r.erro);
ok('Empresa não consulta a DNIT pelo painel', !!(await como(kD, 'select * from admin_dnit($1)', [[kD.emp.id]])).erro);
ok('Visitante não lê a lista', !!(await como(anon, 'select count(*) from dnit.ruc')).erro && !!(await como(kD, 'select count(*) from dnit.ruc')).erro);

r = await publicar(k1, k1.emp.id, { title: 'Primera A' });
const pA = r.rows?.[0];
ok('A primeira vaga espera a conferência', pA?.status === 'review' && pA?.review_reason === 'first', r.erro || JSON.stringify(pA));
const pB = (await publicar(k1, k1.emp.id, { title: 'Primera B' })).rows?.[0];
const pLink = (await publicar(k1, k1.emp.id, { title: 'Primera link', apply_email: null, apply_url: 'https://corpuno.com.py/vaga' })).rows?.[0];
const pRisco = (await publicar(k1, k1.emp.id, { title: 'Primera riesgo', description: 'Para entrar hay que pagar un curso con costo de Gs. 150.000 por adelantado.' })).rows?.[0];
ok('Enquanto isso, as outras também esperam', [pB, pLink, pRisco].every((x) => x?.status === 'review' && x?.review_reason === 'first'));
await como(k1, `update companies set auto_hold = false, approved_auto = false where id = $1`, [k1.emp.id]);
ok('A empresa não consegue tirar a trava', (await um(SUPER, 'select auto_hold and approved_auto v from companies where id = $1', [k1.emp.id]))?.v === true);
await como(k1, `update jobs set review_reason = null, status = 'published', description = 'Otra descripción del puesto, con horario y tareas bien detalladas.' where id = $1`, [pB.id]);
ok('…nem publicar editando a vaga', (await um(SUPER, 'select status, review_reason from jobs where id = $1', [pB.id]))?.review_reason === 'first');
r = await como(k1, 'select admin_auto_company($1, true)', [k1.emp.id]);
ok('…nem usar o botão da equipe', !!r.erro);
r = await como(k1, 'select liberar_auto($1)', [k1.emp.id]);
ok('…nem a função interna', !!r.erro);
const an2 = await cadastrar('analista2@sebusca.test', null);
await sys(`insert into admins (user_id, role) values ($1, 'analista')`, [an2.id]);
await sys(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [an2.id]);
const AN2 = { ...an2, aal: 'aal2' };
r = await como(AN2, 'select admin_auto_company($1, false)', [k1.emp.id]);
ok('O analista não mexe na aprovação da empresa', !!r.erro);
r = await como(AN2, `update jobs set status = 'published' where id = $1 returning status`, [pA.id]);
ok('O analista publica a primeira vaga', r.rows?.[0]?.status === 'published', r.erro);
const st = async (id) => um(SUPER, 'select status, review_reason from jobs where id = $1', [id]);
ok('As que só esperavam isso saem junto', (await st(pB.id))?.status === 'published' && (await st(pB.id))?.review_reason == null);
ok('A que tem link externo continua em revisão', (await st(pLink.id))?.status === 'review' && (await st(pLink.id))?.review_reason === 'link');
ok('A que tem palavra de risco continua em revisão', (await st(pRisco.id))?.status === 'review');
ok('A próxima vaga sai direto', (await publicar(k1, k1.emp.id, { title: 'Siguiente' })).rows?.[0]?.status === 'published');
r = await como(k1, `update companies set website = 'https://otro.com.py' where id = $1 returning status, approved_auto`, [k1.emp.id]);
ok('Trocar o site tira a aprovação automática e volta para a fila', r.rows?.[0]?.status === 'pending' && r.rows[0].approved_auto === false, r.erro);

const k2 = await cadastrarCorp('rrhh@corpocho.com.py', '80020100-0', 'https://corpocho.com.py');
const k2v = (await publicar(k2, k2.emp.id)).rows?.[0];
r = await como(SUPER, 'select admin_auto_company($1, true)', [k2.emp.id]);
ok('«Está tudo certo» libera as vagas da empresa', (await st(k2v.id))?.status === 'published', r.erro);
const k3 = await cadastrarCorp('rrhh@corpnueve.com.py', '80003128-8', 'https://corpnueve.com.py');
r = await como(SUPER, 'select admin_auto_company($1, false)', [k3.emp.id]);
ok('«Voltar para análise» devolve a empresa para a fila', (await um(SUPER, 'select status from companies where id = $1', [k3.emp.id]))?.status === 'pending', r.erro);
await como(SUPER, `update companies set status = 'rejected' where id = $1`, [k3.emp.id]);
ok('Domínio de empresa já recusada não é aprovado sozinho', naFila(await cadastrarCorp('otro@corpnueve.com.py', await rucAtivo(), 'https://corpnueve.com.py')));

titulo('14. Rotinas automáticas');
await sys(`update jobs set expires_at = now() - interval '1 hour' where id = $1`, [vagaPendente]);
r = await sys('select expire_jobs()');
ok('Vaga vencida sai do ar sozinha', (await um(SUPER, 'select status from jobs where id = $1', [vagaPendente]))?.status === 'expired', r.erro);
r = await como(anon, 'select public_counts() c');
ok('Contagem pública de vagas funciona', r.rows?.[0]?.c?.total >= 1, r.erro);
const cAntes = r.rows?.[0]?.c;
await sys(`insert into jobs (source, status, source_name, source_url, source_company, title, area, city, modality, description, apply_url)
  values ('daily', 'published', 'Fuente', 'https://fuente.test/remota', 'Remota Contagem', 'Diseñador remoto de prueba', 'Otros', 'Asunción', 'remoto', 'Vacancia remota de prueba para la contagem.', 'https://fuente.test/remota')`);
r = await como(anon, 'select public_counts() c');
const cDepois = r.rows?.[0]?.c;
ok('Vaga remota de outra fonte entra no total, mas não na cidade', cDepois?.total === cAntes?.total + 1 && (cDepois?.cities?.['Asunción'] || 0) === (cAntes?.cities?.['Asunción'] || 0), r.erro);
ok('Contagem traz documentos e português', typeof cDepois?.portuguese === 'number' && !!cDepois?.docs, r.erro);

titulo('15. Avisos por e-mail para a equipe');
const zera = () => sys(`update agendador.avisos_estado set avisadas = '{}', preparadas = null, enviado_em = null, lembrete_em = null, disparado_em = null`);
const motivo = async () => (await sys('select agendador.avisos_motivo() m')).rows?.[0]?.m ?? null;
const conteudo = async (teste = false) => (await sys('select agendador.avisos_conteudo($1) c', [teste])).rows?.[0]?.c;
await zera();
await cadastrar('rrhh@aviso.test', 'Delta Avisos S.A.', '80055555-5');
ok('Empresa nova aguardando aprovação gera aviso', (await motivo()) === 'novo');
const antes = (await sys(`select count(*)::int n from net.chamadas where url like '%avisos.yml%'`)).rows[0].n;
r = await sys('select agendador.avisos_verificar() m');
const depoisCh = (await sys(`select count(*)::int n from net.chamadas where url like '%avisos.yml%'`)).rows[0].n;
ok('A base pede o envio ao GitHub', r.rows?.[0]?.m === 'novo' && depoisCh === antes + 1, r.erro);
r = await sys('select agendador.avisos_verificar() m');
ok('Não pede de novo enquanto o envio está em andamento', r.rows?.[0]?.m == null && (await sys(`select count(*)::int n from net.chamadas where url like '%avisos.yml%'`)).rows[0].n === depoisCh);
let cont = await conteudo();
ok('O e-mail conta empresas, vagas, denúncias e recursos', cont?.motivo === 'novo' && cont.empresas >= 1 && ['vagas', 'denuncias', 'recursos'].every((k) => Number.isInteger(cont[k])), JSON.stringify(cont));
ok('Recebem as pessoas da equipe', cont?.destinatarios?.includes('dono@sebusca.test') && cont.destinatarios.includes(ADMIN.email), JSON.stringify(cont?.destinatarios));
ok('Quem saiu da equipe não recebe', !cont?.destinatarios?.includes(ANALISTA.email));
ok('Empresas não recebem', !cont?.destinatarios?.some((d) => d.endsWith('@alfa.test') || d.endsWith('@aviso.test')));
await sys('select agendador.avisos_registrar()');
const hora = Number((await sys(`select extract(hour from now() at time zone 'America/Asuncion')::int h`)).rows[0].h);
ok('Depois de enviado, não repete o mesmo aviso', (await motivo()) == null);
await cadastrar('rrhh@aviso2.test', 'Épsilon Avisos', '80066666-6');
ok('Pendência nova dentro de 1 hora espera (no máximo um e-mail por hora)', (await motivo()) == null);
await sys(`update agendador.avisos_estado set enviado_em = now() - interval '2 hours'`);
ok('Passada 1 hora, a pendência nova gera aviso', (await motivo()) === 'novo');
await conteudo(); await sys('select agendador.avisos_registrar()');
await sys(`update agendador.avisos_estado set enviado_em = now() - interval '5 hours', lembrete_em = (now() at time zone 'America/Asuncion')::date - 1`);
ok('Lembrete da manhã quando ainda há pendências (a partir das 8h)', (await motivo()) === (hora >= 8 ? 'lembrete' : null), `hora ${hora}`);
const est1 = (await sys('select avisadas, enviado_em from agendador.avisos_estado')).rows[0];
cont = await conteudo(true);
const est2 = (await sys('select avisadas, enviado_em from agendador.avisos_estado')).rows[0];
ok('E-mail de teste sai mesmo sem motivo e não mexe no controle', cont?.motivo === 'teste' && JSON.stringify(est1) === JSON.stringify(est2));
r = await como(SUPER, 'select set_my_email_notices(false) v');
ok('Pessoa da equipe desliga os próprios avisos', r.rows?.[0]?.v === false && !(await conteudo(true))?.destinatarios?.includes('dono@sebusca.test'), r.erro);
r = await como(SUPER, 'select my_email_notices() v');
ok('O painel mostra se os avisos estão ligados', r.rows?.[0]?.v === false, r.erro);
await como(SUPER, 'select set_my_email_notices(true)');
r = await como(a, 'select set_my_email_notices(true)');
ok('Empresa não consegue se colocar na lista de avisos', !!r.erro);
r = await como(SUPER_SEM_CODIGO, 'select set_my_email_notices(false)');
ok('Sem o código do celular, a equipe não mexe nos avisos', !!r.erro);
r = await como(a, 'select agendador.avisos_conteudo(true)');
ok('Empresa não lê a lista de destinatários', !!r.erro);
r = await como(anon, 'select agendador.avisos_verificar()');
ok('Visitante não dispara avisos', !!r.erro);
r = await sys(`select agendador.disparar('qualquer.yml')`);
ok('A base só dispara tarefas conhecidas do GitHub', !!r.erro);
titulo('16. E-mails para as empresas');
const fila = async (emp) => (await sys(`select tipo, estado, intentos from agendador.correos_empresa where ($1::uuid is null or company_id = $1) order by id`, [emp])).rows;
const limpa = () => sys('delete from agendador.correos_empresa');
const passa = () => sys(`update agendador.correos_empresa set creado_en = creado_en - interval '3 minutes', tomado_en = tomado_en - interval '21 minutes'`);
const correos = async () => (await sys('select agendador.empresas_correos() c')).rows?.[0]?.c;
await limpa(); await sys('update agendador.avisos_estado set empresas_disparado_em = null');
const e1 = await cadastrar('rrhh@correo1.test', 'Correo Uno S.A.', '80077001-1');
const e1c = (await sys('select * from companies where owner = $1', [e1.id])).rows[0];
const v1 = (await publicar(e1, e1c.id, { title: 'Espera uno', apply_url: 'https://correo1.test/vaga' })).rows[0];
ok('Cadastro e vaga nova não geram e-mail', (await fila(e1c.id)).length === 0);
await como(SUPER, `update companies set status = 'approved' where id = $1`, [e1c.id]);
ok('Conta aprovada entra na fila de e-mails', (await fila(e1c.id)).map((x) => x.tipo).join() === 'cuenta_aprobada');
ok('Espera 2 minutos para juntar as decisões', (await correos())?.length === 0);
const ch0 = (await sys(`select count(*)::int n from net.chamadas where url like '%avisos-empresas.yml%'`)).rows[0].n;
await passa(); await sys('select agendador.empresas_verificar()'); await sys('select agendador.empresas_verificar()');
ok('A base pede o envio uma vez só', (await sys(`select count(*)::int n from net.chamadas where url like '%avisos-empresas.yml%'`)).rows[0].n === ch0 + 1);
let ce = await correos();
ok('O e-mail vai para a conta da empresa, com a vaga ainda em revisão', ce?.length === 1 && ce[0].correos.join() === 'rrhh@correo1.test' && ce[0].eventos[0].tipo === 'cuenta_aprobada' && ce[0].eventos[0].en_revision === 1, JSON.stringify(ce));
ok('Enquanto envia, não pega de novo', (await correos())?.length === 0);
await sys('select agendador.empresas_registrar($1, false)', [ce[0].ids]); await passa();
ce = await correos();
ok('Envio que falhou é tentado de novo', ce?.length === 1 && (await fila(e1c.id))[0].intentos === 2);
await sys('select agendador.empresas_registrar($1, true)', [ce[0].ids]); await passa();
ok('Depois de enviado, não repete', (await correos())?.length === 0 && (await fila(e1c.id))[0].estado === 'enviado');

await limpa();
await como(SUPER, `update jobs set status = 'published' where id = $1`, [v1.id]);
const v2 = (await publicar(e1, e1c.id, { title: 'Direta' })).rows[0];
ok('Vaga retida e publicada pela equipe gera e-mail; a que sai direto, não', v2.status === 'published' && (await fila(e1c.id)).map((x) => x.tipo).join() === 'vacante_publicada');
const v3 = (await publicar(e1, e1c.id, { title: 'Con riesgo', description: 'Para entrar hay que pagar un curso con costo de Gs. 150.000 por adelantado.' })).rows[0];
await como(e1, `update jobs set description = 'Atención al público en el local, manejo de caja y reposición de productos.' where id = $1`, [v3.id]);
await como(e1, `update jobs set status = 'closed' where id = $1`, [v2.id]);
ok('O que a própria empresa faz não gera e-mail', (await fila(e1c.id)).length === 1);
await como(SUPER, `update jobs set status = 'removed', admin_note = 'Cobraba un curso' where id = $1`, [v1.id]);
await como(SUPER, 'select admin_suspend($1, 7, $2, $3)', [e1c.id, 'Cobraba un curso', v1.id]);
await passa(); ce = await correos();
const tipos = ce?.[0]?.eventos.map((x) => x.tipo).sort().join();
ok('Retirada e suspensão vão num e-mail só, com o motivo e o prazo', ce?.length === 1 && tipos === 'cuenta_suspendida,vacante_retirada' && ce[0].eventos.every((x) => x.motivo === 'Cobraba un curso') && /^\d\d\/\d\d\/\d{4}$/.test(ce[0].eventos.find((x) => x.hasta)?.hasta || ''), JSON.stringify(ce));
ok('O «publicada» que deixou de valer é descartado', (await fila(e1c.id)).find((x) => x.tipo === 'vacante_publicada')?.estado === 'omitido');
await limpa(); await como(SUPER, 'select admin_lift_suspension($1)', [e1c.id]);
await como(SUPER, 'select admin_suspend($1, null, null, null)', [e1c.id]); await passa(); ce = await correos();
ok('Suspensão definitiva vai sem prazo', ce?.[0]?.eventos[0]?.definitiva === true && !ce[0].eventos[0].hasta, JSON.stringify(ce));

await limpa();
const e4 = await cadastrar('rrhh@correo4.test', 'Correo Cuatro S.A.', '80077004-1');
const e4c = (await sys('select * from companies where owner = $1', [e4.id])).rows[0];
const est = async (t) => (await sys('select status, review_reason from jobs where company_id = $1 and title = $2', [e4c.id, t])).rows[0];
await publicar(e4, e4c.id, { title: 'Limpia uno' }); await publicar(e4, e4c.id, { title: 'Limpia dos' });
await publicar(e4, e4c.id, { title: 'Con link', apply_url: 'https://correo4.test/vaga' });
await publicar(e4, e4c.id, { title: 'Con cobro', description: 'Para entrar hay que pagar un curso con costo de Gs. 150.000 por adelantado.' });
await publicar(e4, e4c.id, { title: 'Vencida' }); await sys(`update jobs set expires_at = now() - interval '1 day' where company_id = $1 and title = 'Vencida'`, [e4c.id]);
ok('Antes da aprovação, todas esperam', (await sys(`select count(*)::int n from jobs where company_id = $1 and status = 'review'`, [e4c.id])).rows[0].n === 5);
r = await como(e4, `update companies set status = 'approved' where id = $1`, [e4c.id]);
ok('A empresa não libera as próprias vagas', (await est('Limpia uno')).status === 'review');
await como(SUPER, `update companies set status = 'approved' where id = $1`, [e4c.id]);
ok('Ao aprovar a conta, saem as vagas sem pendência', (await est('Limpia uno')).status === 'published' && (await est('Limpia dos')).status === 'published');
ok('A de link externo e a de palavra de risco continuam em revisão', (await est('Con link')).review_reason === 'link' && (await est('Con link')).status === 'review' && (await est('Con cobro')).status === 'review');
ok('Vaga vencida não volta', (await est('Vencida')).status !== 'published');
await passa(); ce = await correos();
const t4 = ce?.[0]?.eventos.map((x) => x.tipo) || [];
ok('Um e-mail só: conta aprovada e vagas publicadas', ce?.length === 1 && t4[0] === 'cuenta_aprobada' && t4.filter((x) => x === 'vacante_publicada').length === 2 && ce[0].eventos[0].en_revision === 3, JSON.stringify(ce));
const k5 = await cadastrarCorp('rrhh@corpvuelve.com.py', await rucAtivo(), 'https://corpvuelve.com.py');
const k5v = (await publicar(k5, k5.emp.id, { title: 'Vuelve' })).rows?.[0];
await como(SUPER, 'select admin_auto_company($1, false)', [k5.emp.id]);
ok('Empresa que voltou para análise: a vaga segue retida', (await st(k5v.id)).status === 'review');
await como(SUPER, `update companies set status = 'approved' where id = $1`, [k5.emp.id]);
ok('…e sai quando você aprova a conta', (await st(k5v.id)).status === 'published');
const e5 = await cadastrar('rrhh@correo5.test', 'Correo Cinco S.A.', '80077005-1');
const e5c = (await sys('select * from companies where owner = $1', [e5.id])).rows[0];
const e5v = (await publicar(e5, e5c.id, { title: 'Suspendida' })).rows[0];
await como(SUPER, 'select admin_suspend($1, 7, null, null)', [e5c.id]);
await como(SUPER, `update companies set status = 'approved' where id = $1`, [e5c.id]);
ok('Conta aprovada mas suspensa não libera vagas', (await st(e5v.id)).status === 'review');

await limpa();
const e2 = await cadastrar('rrhh@correo2.test', 'Correo Dos S.A.', '80077002-1');
const e2c = (await sys('select * from companies where owner = $1', [e2.id])).rows[0];
await como(SUPER, `update companies set status = 'rejected', suspension_reason = 'El RUC no existe' where id = $1`, [e2c.id]);
await passa(); ce = await correos();
ok('Conta recusada vai com o motivo', ce?.[0]?.eventos[0]?.tipo === 'cuenta_rechazada' && ce[0].eventos[0].motivo === 'El RUC no existe', JSON.stringify(ce));
await limpa();
const e3 = await cadastrar('rrhh@correo3.test', 'Correo Tres S.A.', '80077003-1', false);
const e3c = (await sys('select * from companies where owner = $1', [e3.id])).rows[0];
await como(SUPER, `update companies set status = 'approved' where id = $1`, [e3c.id]); await passa();
ok('Não manda para e-mail que nunca foi confirmado', (await correos())?.length === 0 && (await fila(e3c.id))[0].estado === 'omitido');
await limpa(); const kc = await cadastrarCorp('rrhh@corpcorreo.com.py', await rucAtivo(), 'https://corpcorreo.com.py'); await passa(); ce = await correos();
ok('Aprovada sozinha também recebe, avisando da primeira vaga', ce?.[0]?.eventos[0]?.tipo === 'cuenta_aprobada' && ce[0].eventos[0].primera === true, JSON.stringify(ce));
await sys(`insert into agendador.correos_empresa (tipo) values ('prueba')`); await passa();
ce = await correos();
ok('E-mail de teste vai só para a equipe', ce?.some((x) => x.eventos[0].tipo === 'prueba' && x.correos.includes('dono@sebusca.test') && !x.correos.some((d) => /correo\d/.test(d))), JSON.stringify(ce));
ok('Empresa e visitante não leem nem disparam a fila', !!(await como(e1, 'select * from agendador.correos_empresa')).erro && !!(await como(e1, 'select agendador.empresas_correos()')).erro && !!(await como(anon, 'select agendador.empresas_verificar()')).erro);
await limpa();

titulo('17. Avisos: aprovação automática');
// Só uma empresa aprovada sozinha esperando conferência: um aviso, sem lembrete todo dia.
await sys(`update companies set status = 'rejected' where status = 'pending'`);
await sys(`update jobs set status = 'closed' where status = 'review'`);
await sys(`update reports set status = 'archived' where status = 'open'`);
await sys(`delete from appeals where status = 'open'`);
await sys(`update companies set auto_hold = false where auto_hold`);
await zera();
const k9 = await cadastrarCorp('rrhh@corpaviso.com.py', '80012345-0', 'https://corpaviso.com.py');
ok('Aprovação automática gera aviso para a equipe', aprovada(k9) && (await motivo()) === 'novo', JSON.stringify(k9.emp));
cont = await conteudo();
ok('O e-mail conta as aprovadas sozinhas', cont?.auto === 1 && cont.empresas === 0, JSON.stringify(cont));
await sys('select agendador.avisos_registrar()');
await sys(`update agendador.avisos_estado set enviado_em = now() - interval '5 hours', lembrete_em = null`);
ok('Sem lembrete diário só por causa dela', (await motivo()) == null);
await sys(`update admins set email_notices = false`);
await zera();
ok('Sem ninguém para receber, não dispara nada', (await motivo()) == null);
await sys(`update admins set email_notices = true`);

titulo('18. Retiro a pedido do responsável e lista «não publicar»');
const rt_diaria = async (extra = {}) => {
  const v = { title: 'Analista de compras', area: 'Compras', city: 'Asunción', description: 'Vacancia da busca diária para testar o retiro a pedido.', source: 'daily', status: 'published', source_name: 'LinkedIn', published_at: new Date().toISOString(), ...extra };
  const cols = Object.keys(v);
  const q = await sys(`insert into jobs (slug, ${cols.join(',')}) values ('r-' || substr(md5(random()::text), 1, 10), ${cols.map((_, i) => '$' + (i + 1)).join(',')}) returning id`, Object.values(v));
  return q.rows?.[0]?.id ?? null;
};
const rt_statusDe = async (id) => (await um(null, 'select status from jobs where id = $1', [id]))?.status;
const rt_v1 = await rt_diaria({ source_company: 'Distribuidora Ñandutí S.A.', apply_email: 'seleccion@nanduti-dist.com.py', apply_url: null });
r = await um(anon, `select request_takedown($1, 'nao-e-email', null, null) x`, [rt_v1]);
ok('Pedido com e-mail inválido é recusado', r == null);
r = await um(anon, `select request_takedown($1, 'Laura@Nanduti-Dist.com.py', 'Distribuidora Nandutí SA', 'Prefiero publicarla solo en mi red') x`, [rt_v1]);
ok('Visitante pede o retiro sem conta e a vaga sai na hora', r?.x === 'removed' && (await rt_statusDe(rt_v1)) === 'removed', JSON.stringify(r));
const rt_bl = (await sys('select kind, value from publish_blocks order by kind, value')).rows || [];
ok('Empresa entra na lista «não publicar» (sem acento e sem S.A.)', rt_bl.some((b) => b.kind === 'company' && b.value === 'distribuidora nanduti'), JSON.stringify(rt_bl));
ok('Domínio corporativo e e-mail do pedido entram na lista', rt_bl.some((b) => b.kind === 'domain' && b.value === 'nanduti-dist.com.py') && rt_bl.some((b) => b.kind === 'email' && b.value === 'laura@nanduti-dist.com.py'));
r = await sys(`insert into jobs (slug, title, area, city, description, source, status, source_company, apply_url) values ('r-volta', 'Vendedor', 'Ventas', 'Luque', 'A busca diária tenta trazer a mesma empresa de novo.', 'daily', 'published', 'DISTRIBUIDORA ÑANDUTÍ', 'https://forms.gle/abc') returning id`);
ok('A busca diária não consegue publicar outra vaga da mesma empresa', r.count === 0, JSON.stringify(r));
r = await sys(`insert into jobs (slug, title, area, city, description, source, status, source_company, apply_email) values ('r-volta2', 'Vendedor', 'Ventas', 'Luque', 'Mesma consultora com outro nome de empresa.', 'daily', 'published', 'Outra Empresa', 'rrhh@nanduti-dist.com.py') returning id`);
ok('Nem com outro nome, se o e-mail é do domínio bloqueado', r.count === 0);
r = await sys(`update jobs set status = 'published' where id = $1`, [rt_v1]);
ok('Republicar à mão uma vaga bloqueada dá erro', !!r.erro);
const rt_v2 = await rt_diaria({ source_company: 'Empresa confidencial', apply_email: 'cv.vacancias@gmail.com' });
r = await um(anon, `select request_takedown($1, 'reclutadora@gmail.com', null, null) x`, [rt_v2]);
ok('Pedido de Gmail não tira a vaga sozinho: vai para a equipe', r?.x === 'pending' && (await rt_statusDe(rt_v2)) === 'published', JSON.stringify(r));
r = await um(anon, `select request_takedown($1, 'reclutadora@gmail.com', null, null) x`, [rt_v2]);
ok('Pedido repetido não se duplica', r?.x === 'pending' && (await um(null, 'select count(*)::int n from takedowns where job_id = $1', [rt_v2]))?.n === 1);
const rt_t2 = (await um(null, 'select id from takedowns where job_id = $1', [rt_v2]))?.id;
r = await como(ADMIN, 'select admin_takedown_close($1, true)', [rt_t2]);
const rt_bl2 = (await sys('select kind, value from publish_blocks')).rows || [];
ok('Equipe confirma: a vaga sai, e nome genérico e Gmail não viram bloqueio de todo mundo', !r.erro && (await rt_statusDe(rt_v2)) === 'removed' && !rt_bl2.some((b) => b.value === 'empresa confidencial' || b.value === 'gmail.com' || b.value === 'reclutadora@gmail.com'), JSON.stringify(rt_bl2));
const rt_v4 = await rt_diaria({ source_company: 'Hidrovias do Brasil S.A.', apply_url: 'https://www.linkedin.com/jobs/view/123/' });
r = await um(anon, `select request_takedown($1, 'rh@hidroviasdobrasil.com.py', null, null) x`, [rt_v4]);
ok('Correio com o nome da empresa no domínio tira na hora', r?.x === 'removed' && (await rt_statusDe(rt_v4)) === 'removed', JSON.stringify(r));
const rt_v5 = await rt_diaria({ source_company: 'Banco Basa', apply_url: 'https://www.linkedin.com/jobs/view/456/' });
r = await um(anon, `select request_takedown($1, 'x@bancoxyz.com', null, null) x`, [rt_v5]);
ok('Domínio que só lembra a empresa («banco…») não tira sozinho', r?.x === 'pending' && (await rt_statusDe(rt_v5)) === 'published', JSON.stringify(r));
const rt_v6 = await rt_diaria({ source_company: 'Acme', apply_url: 'https://empleos.acme-py.com/vaga/1' });
r = await um(anon, `select request_takedown($1, 'talento@acme-py.com', null, null) x`, [rt_v6]);
ok('Correio do mesmo domínio do link de postulação tira na hora', r?.x === 'removed', JSON.stringify(r));
const rt_v7 = await rt_diaria({ source_company: 'Otra SA', apply_url: 'https://otra.gupy.io/vaga/1' });
r = await um(anon, `select request_takedown($1, 'alguem@gupy.io', null, null) x`, [rt_v7]);
ok('Plataforma de seleção (gupy.io) não comprova ser a empresa', r?.x === 'pending', JSON.stringify(r));
const rt_pend = (await sys(`select tipo from agendador.avisos_pendencias() where tipo = 'retiro'`)).rows || [];
ok('Pedidos por confirmar entram no aviso por e-mail da equipe', rt_pend.length >= 2, JSON.stringify(rt_pend));
const rt_v3 = await rt_diaria({ source_company: 'Constructora Sol del Este', apply_email: 'otra@gmail.com' });
ok('Outra empresa confidencial com Gmail continua entrando', !!rt_v3 && (await rt_statusDe(rt_v3)) === 'published');
const rt_vEmp = (await sys(`insert into jobs (slug, company_id, title, area, city, description, apply_email, status, published_at) values ('r-emp', $1, 'Cajero', 'Ventas', 'Asunción', 'Vaga publicada por empresa cadastrada.', 'rrhh@alfa.test', 'published', now()) returning id`, [compA.id])).rows?.[0]?.id;
r = await um(anon, `select request_takedown($1, 'alguem@qualquer.com', null, null) x`, [rt_vEmp]);
ok('Vaga de empresa cadastrada não sai sozinha: vai para a equipe', r?.x === 'review' && (await rt_statusDe(rt_vEmp)) === 'published', JSON.stringify(r));
r = await como(anon, 'select * from takedowns');
ok('Visitante não lê os pedidos nem a lista', !!r.erro && !!(await como(anon, 'select * from publish_blocks')).erro);
r = await como({ ...a, aal: 'aal1' }, 'select * from admin_takedowns()');
ok('Empresa comum não vê o painel de retiros', !!r.erro);
const rt_lista = (await como(ADMIN, 'select * from admin_takedowns()')).rows || [];
ok('Equipe vê os pedidos, com os que esperam confirmação primeiro', rt_lista.length >= 3 && rt_lista[0].status === 'review' && rt_lista.some((x) => x.verificacao === 'sin_prueba') && rt_lista.some((x) => x.verificacao === 'nombre'), JSON.stringify(rt_lista.map((x) => x.status + '/' + x.verificacao)));
r = await como(ADMIN, 'select admin_takedown_restore($1)', [(rt_lista.find((x) => x.job_id === rt_v1) || {}).id]);
ok('Administrador desfaz o retiro: a vaga volta e os bloqueios saem', !r.erro && (await rt_statusDe(rt_v1)) === 'published' && !((await sys(`select 1 from publish_blocks where value = 'distribuidora nanduti'`)).count), r.erro);
r = await como(ADMIN, 'select admin_takedown_close($1, true)', [(rt_lista.find((x) => x.job_id === rt_vEmp) || {}).id]);
ok('Administrador retira a vaga da empresa depois de conferir', !r.erro && (await rt_statusDe(rt_vEmp)) === 'removed', r.erro);
r = await como(ADMIN, `select admin_block_add('company', 'Grupo Teste S.R.L.', 'pediu por WhatsApp')`);
ok('Administrador bloqueia uma empresa à mão', !r.erro && !!(await sys(`select 1 from publish_blocks where kind = 'company' and value = 'grupo teste'`)).count, r.erro);
r = await como(ADMIN, `select admin_block_add('company', 'Confidencial', null)`);
ok('Não aceita bloquear nome genérico', !!r.erro);
await sys('delete from takedowns');
for (let i = 0; i < 16; i++) await rt_diaria({ source_company: `Empresa ${i} Freno`, apply_email: `x${i}@freno${i}.com.py` });
const rt_ids = (await sys(`select id from jobs where source_company like '%Freno' order by created_at`)).rows.map((x) => x.id);
let rt_recusado = false;
for (const id of rt_ids) { const q = await como(anon, `select request_takedown($1, 'spam@abuso.com', null, null)`, [id]); if (q.erro) rt_recusado = true; }
ok('Freio: o mesmo e-mail não derruba vagas em massa', rt_recusado && (await sys(`select count(*)::int n from jobs where source_company like '%Freno' and status = 'published'`)).rows[0].n >= 1);
r = await sys(`insert into jobs (slug, title, area, city, description, source, status, source_name, source_url, apply_url) values ('r-jobs', 'Vendedor', 'Ventas', 'Luque', 'Vaga vinda do Jobs Paraguay, que o dono pediu para não publicar.', 'daily', 'published', 'Jobs Paraguay', 'https://www.jobs.com.py/es/empleos?vacante=x', 'https://www.jobs.com.py/es/empleos?vacante=x#cv') returning id`);
ok('Vagas do Jobs Paraguay (jobs.com.py) não entram mais', r.count === 0, JSON.stringify(r));
await sys(`delete from takedowns`); await sys(`delete from publish_blocks where takedown_id is not null or note is null`);

titulo('19. Robô de vagas: memória e aprendizado');
const rb = (await sys(`insert into jobs (slug, title, area, city, description, source, status, source_name, source_url, source_company, apply_url, ingest, ingest_meta) values ('rb-1', 'Content Editor', 'Otros', 'Asunción', 'Vaga carregada pelo robô para testar o aprendizado.', 'daily', 'published', 'Busco Trabajo Paraguay', 'https://exemplo.test/1', 'Nestlé', 'https://exemplo.test/1/ir', 'robo', '{"fonte":"buscotrabajo","titulo":"Content Editor","cidade":"Gran Asunción PY"}') returning id`)).rows[0].id;
await sys(`update jobs set area = 'Ventas' where id = $1`, [rb]);
r = await um(null, `select valor, origem from robo_regras where tipo = 'area_titulo' and padrao = 'content editor'`);
ok('Correção de área vira regra que o robô usa', r?.valor === 'Ventas' && r.origem === 'auto', JSON.stringify(r));
await sys(`update jobs set city = 'Luque' where id = $1`, [rb]);
r = await um(null, `select valor from robo_regras where tipo = 'cidade' and padrao = 'gran asuncion py'`);
ok('Correção de cidade aprende o texto original da fonte', r?.valor === 'Luque', JSON.stringify(r));
await sys(`update jobs set status = 'removed', admin_note = 'robô: vaga do exterior' where id = $1`, [rb]);
r = await um(null, `select depois from robo_correcoes where job_id = $1 and campo = 'retirada'`, [rb]);
ok('Retirada pela equipe fica registrada com o motivo', r?.depois === 'robô: vaga do exterior');
const nc = (await um(null, 'select count(*)::int n from robo_correcoes'))?.n;
const vc = (await sys(`insert into jobs (slug, title, area, city, description, source, status, source_name, source_company, apply_url) values ('rb-2', 'Vendedor', 'Ventas', 'Luque', 'Vaga da busca do Claude, que não é do robô.', 'daily', 'published', 'Teste', 'Empresa X', 'https://exemplo.test/2') returning id`)).rows[0].id;
await sys(`update jobs set area = 'Otros' where id = $1`, [vc]);
ok('Vagas que não são do robô não geram correções', (await um(null, 'select count(*)::int n from robo_correcoes'))?.n === nc);
ok('Visitante não lê a lista de sites das empresas', !!(await como(anon, 'select * from empresas_sitios')).erro);
ok('Visitante não lê a memória do robô', !!(await como(anon, 'select * from robo_regras')).erro);
r = await como(ADMIN, 'select admin_robo() x');
ok('Equipe vê as corridas e as regras do robô', !r.erro && Array.isArray(r.rows?.[0]?.x?.regras), r.erro);
ok('Empresa comum não vê o painel do robô', !!(await como({ ...a, aal: 'aal1' }, 'select admin_robo()')).erro);

// O professor (Gemini) corrige com a mesma memória, sem passar por cima do que uma pessoa ou o Claude ensinou.
const vp = async (slug, titulo) => (await sys(`insert into jobs (slug, title, area, city, description, source, status, source_name, source_company, apply_url, ingest, ingest_meta) values ($1, $2, 'Otros', 'Asunción', 'Vaga carregada pelo robô para o professor revisar.', 'daily', 'published', 'Teste', 'Empresa Z', 'https://exemplo.test/' || $1, 'robo', jsonb_build_object('titulo', $2::text, 'cidade', 'sucursal 9')) returning id`, [slug, titulo])).rows[0].id;
const gemini = async (sql, p) => { await c.query('begin'); try { await c.query(`select set_config('robo.professor', 'gemini', true)`); await c.query(sql, p); await c.query('commit'); } catch (e) { await c.query('rollback'); return e.message; } };
const p1 = await vp('pr-1', 'Gestor de Flota'), p2 = await vp('pr-2', 'Content Editor'), p3 = await vp('pr-3', 'Gestor de Flota');
await gemini(`update jobs set area = 'Compras y logística' where id = $1`, [p1]);
r = await um(null, `select valor, origem from robo_regras where tipo = 'area_titulo' and padrao = 'gestor de flota'`);
ok('Correção do Gemini vira regra com o nome dele', r?.valor === 'Compras y logística' && r.origem === 'gemini', JSON.stringify(r));
await sys(`update robo_regras set origem = 'equipe' where tipo = 'area_titulo' and padrao = 'content editor'`);
await gemini(`update jobs set area = 'Tecnología' where id = $1`, [p2]);
r = await um(null, `select valor, origem from robo_regras where tipo = 'area_titulo' and padrao = 'content editor'`);
ok('O Gemini não muda uma regra da equipe', r?.valor === 'Ventas' && r.origem === 'equipe', JSON.stringify(r));
await sys(`update jobs set area = 'Administración' where id = $1`, [p3]);
r = await um(null, `select valor, origem from robo_regras where tipo = 'area_titulo' and padrao = 'gestor de flota'`);
ok('A correção de uma pessoa vale mais que a do Gemini', r?.valor === 'Administración' && r.origem === 'auto', JSON.stringify(r));
await gemini(`update jobs set city = 'Luque' where id = $1`, [p1]);
ok('O Gemini corrige a cidade sem criar regra geral', !(await sys(`select 1 from robo_regras where tipo = 'cidade' and padrao = 'sucursal 9'`)).count);
ok('O Gemini consegue reter uma vaga com o motivo', !(await gemini(`update jobs set status = 'review', admin_note = 'robô: o Gemini reteve, parece cobrar dinheiro do candidato' where id = $1`, [p1])));

ok('Visitante e empresa não veem nem conectam os canais', !!(await como(anon, 'select admin_canais()')).erro && !!(await como({ ...a, aal: 'aal1' }, 'select admin_canais()')).erro && !!(await como({ ...a, aal: 'aal1' }, `select admin_canal_conectar('595981000000')`)).erro && !!(await como({ ...a, aal: 'aal1' }, 'select * from canal_posts')).erro && !!(await como(SUPER, 'select * from agendador.canal_sessao')).erro);
ok('Número sem código do país não passa', !!(await como(SUPER, `select admin_canal_conectar('0981 000')`)).erro);
r = await como(SUPER, `select admin_canal_conectar('+595 981 000 000')`);
ok('Equipe pede a conexão do WhatsApp', !r.erro && (await como(SUPER, 'select admin_canais() x')).rows[0].x.whatsapp.estado === 'pedido', r.erro);
await sys(`select agendador.canal_sortear('2027-02-01'); `); await sys(`select agendador.canal_sortear('2027-02-01')`);
r = await um(null, `select count(*) filter (where tipo = 'avulsa')::int a, count(*) filter (where tipo = 'avulsa' and whatsapp)::int w, count(*) filter (where tipo = 'resumo' and whatsapp)::int z, count(*) filter (where tipo = 'resumo')::int b, count(*) filter (where tipo = 'frase' and whatsapp)::int f, min((em at time zone 'UTC' - interval '3 hours')::time) >= '06:00' and max((em at time zone 'UTC' - interval '3 hours')::time) <= '21:45' c,
  (select min(d) from (select em - lag(em) over (order by em) d from agendador.canal_agenda where dia = '2027-02-01') x) >= interval '20 minutes' d from agendador.canal_agenda where dia = '2027-02-01'`);
ok('Cada dia tem 1 post por hora, 12 vagas avulsas (6 no WhatsApp), 3 resumos e a mensagem do dia, entre 6h e 22h', r.a === 12 && r.f === 1 && r.b === 3 && r.w === 6 && r.z === 3 && r.c && r.d, JSON.stringify(r));
ok('Token do Instagram fora do alcance de todos', !!(await como(SUPER, 'select * from agendador.instagram')).erro && !!(await como(SUPER, 'select * from instagram_posts')).erro && (await como(SUPER, 'select admin_canais() x')).rows[0].x.instagram.ligado === false);
ok('Ninguém de fora mexe na agenda dos canais', !!(await como(SUPER, 'select agendador.canal_tick()')).erro && !!(await como(anon, 'select * from agendador.canal_agenda')).erro);
ok('Não pede duas vezes seguidas', !!(await como(SUPER, `select admin_canal_conectar('+595 981 000 000')`)).erro);

// Pedidos ao robô
const deFora = { ...a, aal: 'aal1' };
ok('Visitante e empresa não pedem nada ao robô nem veem os pedidos', !!(await como(anon, `select admin_pedido_criar('5 posts nos canais', true)`)).erro && !!(await como(deFora, `select admin_pedido_criar('5 posts nos canais', true)`)).erro && !!(await como(deFora, 'select admin_pedidos()')).erro && !!(await como(SUPER, 'select * from pedidos_robo')).erro && !!(await como(SUPER, 'select agendador.pedidos_tick()')).erro);
r = await como(SUPER, `select admin_pedido_criar('  5 posts nos canais ', true) x`); const ped = r.rows?.[0]?.x;
ok('Equipe cria um pedido', !!ped && (await um(null, 'select texto, estado from pedidos_robo where id = $1', [ped])).estado === 'novo', r.erro);
ok('Não publica antes de estar pronto', !!(await como(SUPER, `select admin_pedido_acao($1, 'publicar')`, [ped])).erro);
await sys(`update pedidos_robo set estado = 'aguarda' where id = $1`, [ped]);
await sys(`insert into pedidos_itens (pedido_id, ordem, rede, titulo, minutos) values ($1, 1, 'telegram', 'A', 0), ($1, 2, 'telegram', 'B', 10), ($1, 3, 'telegram', 'C', 20)`, [ped]);
await como(SUPER, `select admin_pedido_acao($1, 'tirar', 2)`, [ped]);
r = await como(SUPER, `select admin_pedido_acao($1, 'publicar')`, [ped]);
let pi = (await sys(`select ordem, estado, round(extract(epoch from em - now()) / 60)::int m from pedidos_itens where pedido_id = $1 order by ordem`, [ped])).rows;
ok('Ao aprovar, cada post ganha a sua hora e o retirado fica de fora', !r.erro && pi[0].m === 0 && pi[1].estado === 'cancelado' && pi[2].m === 20 && (await como(SUPER, 'select admin_pedidos() x')).rows[0].x[0].itens.length === 2, JSON.stringify([r.erro, pi]));
await sys(`update pedidos_itens set estado = 'enviando' where pedido_id = $1 and ordem = 1`, [ped]); await sys(`update pedidos_robo set mudou_em = now() - interval '1 hour' where id = $1`, [ped]); await sys(`update pedidos_itens set estado = 'pronto' where pedido_id = $1 and ordem = 3`, [ped]);
r = await sys('select agendador.pedidos_tick()');
ok('Envio cortado não se repete sozinho: fica como falha e o pedido fecha', !r.erro && (await um(null, 'select estado from pedidos_itens where pedido_id = $1 and ordem = 1', [ped])).estado === 'falhou' && (await um(null, 'select estado from pedidos_robo where id = $1', [ped])).estado === 'pronto', r.erro);
ok('A equipe pode repetir o que falhou', !(await como(SUPER, `select admin_pedido_acao($1, 'repetir')`, [ped])).erro && (await um(null, 'select estado from pedidos_itens where pedido_id = $1 and ordem = 1', [ped])).estado === 'espera');
await como(SUPER, `select admin_pedido_acao($1, 'cancelar')`, [ped]);
ok('Parar o que falta não desfaz o que já saiu', (await um(null, 'select estado from pedidos_robo where id = $1', [ped])).estado === 'pronto' && (await um(null, 'select estado from pedidos_itens where pedido_id = $1 and ordem = 1', [ped])).estado === 'cancelado');

await sys(`update robo_execucoes set fim = now() where fim is null`);
ok('Visitante não pede busca de vagas', !!(await como(anon, 'select admin_robo_buscar()')).erro);
ok('Empresa comum não pede busca de vagas', !!(await como({ ...a, aal: 'aal1' }, 'select admin_robo_buscar()')).erro && !!(await como({ ...a, aal: 'aal1' }, 'select admin_robo_estado()')).erro);
r = await como(SUPER, 'select admin_robo_buscar() x');
ok('Equipe pede uma busca no painel', !r.erro && r.rows[0].x.estado === 'na_fila', r.erro);
r = await como(SUPER, 'select admin_robo_buscar() x');
ok('Não aceita dois pedidos ao mesmo tempo', /em andamento/.test(r.erro || ''), r.erro);
const ex = (await sys(`insert into robo_execucoes (modo) values ('real') returning id`)).rows[0].id;
ok('Painel mostra que está buscando', (await como(SUPER, 'select admin_robo_estado() x')).rows[0].x.estado === 'buscando');
{
  const ep = 'https://web.push.apple.com/abc', ativa = (quem, e = ep) => como(quem, 'select admin_push_ativar($1, $2, $3) x', [e, 'B'.repeat(87), 'a'.repeat(22)]);
  ok('Visitante e empresa não ativam avisos do painel', !!(await ativa(anon)).erro && !!(await ativa({ ...a, aal: 'aal1' })).erro && !!(await como(anon, 'select admin_push_teste($1)', [ep])).erro);
  ok('Equipe ativa avisos; endereço estranho é recusado', (await ativa(SUPER)).rows?.[0]?.x === 'ok' && !(await ativa(SUPER)).erro && !!(await ativa(SUPER, 'https://malo.example/x')).erro && (await um(null, 'select count(*)::int n from push_equipe')).n === 1);
  ok('Teste do aviso: um por minuto', (await como(SUPER, 'select admin_push_teste($1) x', [ep])).rows?.[0]?.x === 'ok' && (await como(SUPER, 'select admin_push_teste($1) x', [ep])).rows?.[0]?.x === 'espera');
  ok('Ninguém lê a lista de aparelhos da equipe', !!(await como(anon, 'select * from push_equipe')).erro && !!(await como(SUPER, 'select * from push_equipe')).erro);
  ok('Desativar tira o aparelho', (await como(SUPER, 'select admin_push_ativo($1) x', [ep])).rows?.[0]?.x === true && !(await como(SUPER, 'select admin_push_sair($1)', [ep])).erro && (await um(null, 'select count(*)::int n from push_equipe')).n === 0);
}
await sys(`update robo_execucoes set andamento = jsonb_build_object('fase', 'lendo', 'agora', 'Agrotec', 'em', now()), erros = '{"emp-x: HTTP 403"}' where id = $1`, [ex]);
r = (await como(SUPER, 'select admin_robo_estado() x')).rows[0].x;
ok('Painel acompanha a busca ao vivo e os erros', r.estado === 'buscando' && r.ultima.andamento.agora === 'Agrotec' && r.ultima.erros.length === 1, JSON.stringify(r));
await sys(`update robo_execucoes set andamento = jsonb_build_object('fase', 'lendo', 'em', now() - interval '21 minutes') where id = $1`, [ex]);
ok('Busca que parou no meio não fica como «buscando»', (await como(SUPER, 'select admin_robo_estado() x')).rows[0].x.estado === 'parou');
await sys(`update robo_execucoes set fim = now(), resumo = '{"buscotrabajo":{"cargadas":3}}' where id = $1`, [ex]);
r = (await como(SUPER, 'select admin_robo_estado() x')).rows[0].x;
ok('Painel mostra o resultado da busca', r.estado === 'pronta' && r.execucao.resumo.buscotrabajo.cargadas === 3, JSON.stringify(r));
ok('Espera 20 minutos entre uma busca e outra', /20 minutos/.test((await como(SUPER, 'select admin_robo_buscar()')).erro || ''));
await sys(`update robo_pedidos set pedido_em = now() - interval '30 minutes'`);
ok('Depois disso aceita outro pedido', !(await como(SUPER, 'select admin_robo_buscar()')).erro);

titulo('20. Assistente do site (chat) e contato');
r = await como(anon, 'select chave, resposta_es from chat_faq order by ordem');
ok('Visitante lê as respostas do assistente', !r.erro && r.rows.length >= 10, r.erro);
await sys(`update chat_faq set ativo = false where chave = 'portugues'`);
r = await como(anon, `select 1 from chat_faq where chave = 'portugues'`);
ok('Resposta desligada não aparece para o visitante', !r.erro && r.count === 0);
await sys(`update chat_faq set ativo = true where chave = 'portugues'`);
ok('Visitante não altera as respostas', !!(await como(anon, `update chat_faq set resposta_es = 'x' where chave = 'gratis'`)).erro || (await um(null, `select resposta_es from chat_faq where chave = 'gratis'`))?.resposta_es !== 'x');
r = await como(anon, `select chat_registrar_duvida('¿Cuánto cuesta el pasaje?', 'es', '/')`);
ok('Pergunta sem resposta fica anotada para aprender', !r.erro && (await um(null, 'select count(*)::int n from chat_duvidas'))?.n === 1, r.erro);
ok('Visitante não lê as dúvidas anotadas', !!(await como(anon, 'select * from chat_duvidas')).erro);
r = await como(anon, `select contact_send('Ana', 'ana@exemplo.com.py', 'Quiero publicar vacancias de mi empresa.', '/', 'es')`);
ok('Visitante manda mensagem pelo formulário do chat', !r.erro, r.erro);
r = await como(anon, `select contact_send('Ana', 'nao-e-email', 'Mensagem qualquer aqui.', '/', 'es')`);
ok('E-mail inválido é recusado', !!r.erro);
ok('Visitante não lê as mensagens', !!(await como(anon, 'select * from contact_messages')).erro);
for (let i = 0; i < 6; i++) await como(anon, `select contact_send('Bot', 'spam@abuso.com', 'Mensagem repetida número ${i}.', '/', 'es')`);
ok('Freio: o mesmo e-mail não manda dezenas de mensagens', (await um(null, `select count(*)::int n from contact_messages where email = 'spam@abuso.com'`))?.n === 5);
r = await como(ADMIN, 'select admin_contatos() x');
ok('Mensagem de contato nova entra no aviso por e-mail da equipe', !!(await sys(`select 1 from agendador.avisos_pendencias() where tipo = 'contato'`)).count);
ok('Equipe vê mensagens, dúvidas e respostas', !r.erro && r.rows[0].x.mensagens.length >= 1 && r.rows[0].x.duvidas.length === 1, r.erro);
await sys(`update chat_duvidas set consulta = 'Qual é a resposta certa?'`);
ok('Dúvida com consulta entra no aviso por e-mail da equipe', !!(await sys(`select 1 from agendador.avisos_pendencias() where tipo = 'duvida'`)).count);
ok('Visitante não orienta respostas', !!(await como(anon, `select admin_duvida_orientar((select 1), 'texto')`)).erro);
ok('Empresa comum não orienta respostas', !!(await como({ ...a, aal: 'aal1' }, `select admin_duvida_orientar(1, 'texto')`)).erro);
r = await como(ADMIN, `select admin_duvida_orientar(${(await um(null, 'select max(id) id from chat_duvidas')).id}, 'Explicar que o site não vende passagens.')`);
ok('Equipe orienta a resposta e a pendência sai do aviso', !r.erro && !(await sys(`select 1 from agendador.avisos_pendencias() where tipo = 'duvida'`)).count && !!(await um(null, 'select orientacao from chat_duvidas where orientacao is not null')), r.erro);
ok('Empresa comum não vê as mensagens', !!(await como({ ...a, aal: 'aal1' }, 'select admin_contatos()')).erro);

titulo('20b. Chat com IA generativa');
r = await sys(`select chat_ia_iniciar('¿Cuántos días de vacaciones tengo?', 'es', '/', 'h1') x`);
const iaId = r.rows?.[0]?.x?.id;
ok('Servidor reserva a pergunta e recebe o conhecimento', r.rows?.[0]?.x?.estado === 'ok' && r.rows[0].x.faq.length >= 10 && r.rows[0].x.fontes.length >= 10, r.erro);
ok('Visitante não chama a reserva nem grava respostas', !!(await como(anon, `select chat_ia_iniciar('x y z', 'es', '/', null)`)).erro && !!(await como(anon, `select chat_ia_concluir('${iaId}', 'mostrada', 'mentira', '{}', '')`)).erro);
ok('Visitante não lê as respostas guardadas', !!(await como(anon, 'select * from chat_ia_respostas')).erro && !!(await como(anon, 'select * from chat_ia_config')).erro);
await sys(`select chat_ia_concluir('${iaId}', 'mostrada', 'Tenés 12 días hábiles.', '{sitio:guia-derechos}', 'aprobada')`);
r = await como(anon, `select chat_ia_util('${iaId}', false)`);
await como(anon, `select chat_ia_util('${iaId}', true)`);
ok('Visitante vota uma vez só', !r.erro && (await um(null, `select util from chat_ia_respostas where id = '${iaId}'`)).util === false, r.erro);
r = await sys(`select chat_ia_iniciar('otra pregunta', 'es', '/', 'h2') x`);
ok('Resposta não revisada não vira conhecimento', r.rows[0].x.revisadas.length === 0);
ok('Empresa comum não revisa nem vê', !!(await como({ ...a, aal: 'aal1' }, `select admin_chat_ia_revisar('${iaId}', 'correta')`)).erro && !!(await como({ ...a, aal: 'aal1' }, 'select admin_chat_ia()')).erro);
r = await como(ADMIN, `select admin_chat_ia_revisar('${iaId}', 'corrigida', 'Son 12 días hábiles hasta los 5 años.')`);
const ia3 = await sys(`select chat_ia_iniciar('tercera pregunta', 'es', '/', 'h3') x`);
ok('Correção da equipe é usada na pergunta seguinte', !r.erro && ia3.rows[0].x.revisadas.some((x) => x.texto.startsWith('Son 12')), r.erro);
ok('Limite por minuto segura o gasto', (await sys(`select chat_ia_iniciar('cuarta pregunta', 'es', '/', 'h4') x`)).rows[0].x.estado === 'limite');
await como(ADMIN, 'select admin_chat_ia_ativar(false)');
ok('Equipe desliga a IA no painel', (await sys(`select chat_ia_iniciar('quinta', 'es', '/', 'h5') x`)).rows[0].x.estado === 'desligada');
await como(ADMIN, 'select admin_chat_ia_ativar(true)');

// 21. Endurecimento (auditoria 30/12/2026): o visitante nem executa funções de administração.
titulo('21. Endurecimento de permissões');
for (const f of ['admin_takedowns()', 'admin_blocks()', 'admin_robo()', 'admin_contatos()', 'is_superadmin()', 'is_manager()']) {
  r = await como(anon, `select ${f}`);
  ok(`Visitante não executa ${f}`, !!r.erro && /permission denied/.test(r.erro), r.erro);
}
ok('Visitante não executa auxiliares internas', /permission denied/.test((await como(anon, `select robo_norm('x')`)).erro || ''));
ok('Equipe continua usando a administração', !(await como(ADMIN, 'select admin_robo()')).erro);
ok('Busca pública continua funcionando', !(await como(anon, 'select count(*) from public_jobs')).erro);

titulo('22. Boletim de vagas por e-mail');
r = await como(anon, `select newsletter_inscrever('nao-email', '{}', '{}', 'es') x`);
ok('E-mail inválido é recusado', !!r.erro);
r = await um(anon, `select newsletter_inscrever('Leitor@Exemplo.com.py', array['Asunción','Cidade Inventada','Remoto'], array['Ventas','Área falsa'], 'es') x`);
const nl_1 = await um(null, `select * from newsletter_inscritos where email = 'leitor@exemplo.com.py'`);
ok('Visitante se inscreve: fica pendente até confirmar', r?.x === 'ok' && nl_1?.status === 'pendente');
ok('Só cidades e áreas válidas ficam gravadas', JSON.stringify(nl_1?.cidades) === JSON.stringify(['Asunción', 'Remoto']) && JSON.stringify(nl_1?.areas) === JSON.stringify(['Ventas']), JSON.stringify(nl_1));
const chamadas = async () => (await um(null, `select count(*)::int n from net.chamadas where url like '%newsletter.yml%'`)).n;
ok('A confirmação sai na hora, sem esperar a verificação', (await chamadas()) === 1, `n=${await chamadas()}`);
await um(anon, `select newsletter_inscrever('outra@exemplo.com.py', '{}', '{}', 'es') x`);
ok('Segunda inscrição no mesmo minuto não repete a chamada', (await chamadas()) === 1);
await sys(`update agendador.newsletter_estado set disparado_em = now() - interval '1 minute'`); await sys('select agendador.newsletter_verificar()');
ok('Um minuto depois, a verificação recolhe quem ficou esperando', (await chamadas()) === 2);
await sys(`update newsletter_inscritos set criado_em = now() - interval '11 minutes' where email = 'outra@exemplo.com.py'`);
await sys(`update agendador.newsletter_estado set disparado_em = now() - interval '2 minutes'`); await sys('select agendador.newsletter_verificar()');
ok('Se o envio está falhando, não insiste a cada minuto', (await chamadas()) === 2);
await sys(`delete from newsletter_inscritos where email = 'outra@exemplo.com.py'`);
ok('Confirmação pendente faz a base chamar o GitHub', (await um(null, 'select agendador.newsletter_motivo() m'))?.m === 'confirmacao');
ok('Visitante não lê a lista de inscritos', !!(await como(anon, 'select * from newsletter_inscritos')).erro);
ok('Empresa comum também não', !!(await como({ ...a, aal: 'aal1' }, 'select * from newsletter_inscritos')).erro);
r = await um(anon, `select newsletter_confirmar($1) x`, [nl_1.token]);
ok('Link do e-mail confirma a inscrição', r?.x === 'ok' && (await um(null, `select status from newsletter_inscritos where id = $1`, [nl_1.id]))?.status === 'ativo');
r = await um(anon, `select newsletter_inscrever('leitor@exemplo.com.py', array['Luque'], '{}', 'pt') x`);
ok('Outra pessoa não muda a inscrição de quem já confirmou', r?.x === 'ok' && JSON.stringify((await um(null, `select cidades from newsletter_inscritos where id = $1`, [nl_1.id]))?.cidades) === JSON.stringify(['Asunción', 'Remoto']));
r = await um(anon, `select newsletter_confirmar('00000000-0000-0000-0000-000000000000') x`);
ok('Token falso não confirma nada', r?.x === 'not_found');
r = await um(anon, `select newsletter_atualizar($1, array['Luque'], array['Salud'], 'pt') x`, [nl_1.token]);
ok('Com o link do e-mail a pessoa muda cidades e áreas', r?.x === 'ok' && (await um(null, `select areas from newsletter_inscritos where id = $1`, [nl_1.id]))?.areas?.[0] === 'Salud');
ok('Turno das 06:00 e 18:00 (hora do Paraguai)', (await um(null, `select to_char(agendador.newsletter_turno('2026-12-30 08:30:00-03') at time zone 'America/Asuncion', 'HH24:MI') h`))?.h === '06:00'
  && (await um(null, `select to_char(agendador.newsletter_turno('2026-12-30 05:59:00-03') at time zone 'America/Asuncion', 'DD HH24:MI') h`))?.h === '29 18:00');
r = await como(ADMIN, 'select admin_newsletter() x');
ok('Equipe vê quantos recebem, sem a lista de e-mails', !r.erro && r.rows[0].x.ativos === 1 && !JSON.stringify(r.rows[0].x).includes('@'), r.erro);
ok('Visitante não vê os números do boletim', !!(await como(anon, 'select admin_newsletter()')).erro);
// Alertas por busca
await um(anon, `select newsletter_inscrever('leitor@exemplo.com.py', array['Luque'], '{}', 'es', '  Chofer <b>%  ') x`);
let nl_2 = await um(null, `select * from newsletter_inscritos where email = 'leitor@exemplo.com.py' and status = 'pendente'`);
ok('Segunda alerta do mesmo e-mail fica pendente, com a palavra limpa', nl_2?.palavra === 'Chofer b', nl_2?.palavra);
ok('Só uma alerta por confirmar em cada e-mail', (await um(null, `select count(*)::int n from newsletter_inscritos where email = 'leitor@exemplo.com.py'`))?.n === 2);
await um(anon, `select newsletter_confirmar($1) x`, [nl_2.token]);
ok('Painel conta pessoas, não alertas', (await como(ADMIN, 'select admin_newsletter() x')).rows?.[0].x.ativos === 1);
await um(anon, `select newsletter_inscrever('leitor@exemplo.com.py', array['Luque'], '{}', 'es', 'chofer b') x`);
ok('Alerta repetida não se duplica', (await um(null, `select count(*)::int n from newsletter_inscritos where email = 'leitor@exemplo.com.py'`))?.n === 2);
for (const w of ['uno', 'dos']) { await um(anon, `select newsletter_inscrever('leitor@exemplo.com.py', '{}', '{}', 'es', $1) x`, [w]); await sys(`update newsletter_inscritos set status = 'ativo' where email = 'leitor@exemplo.com.py'`); }
ok('No máximo 3 alertas por e-mail', (await um(null, `select count(*)::int n from newsletter_inscritos where email = 'leitor@exemplo.com.py'`))?.n === 3);
ok('O site antigo muda os filtros sem apagar a palavra', (await um(anon, `select newsletter_atualizar($1, array['Luque'], '{}', 'es') x`, [nl_2.token]))?.x === 'ok' && (await um(anon, `select newsletter_preferencias($1) x`, [nl_2.token]))?.x.palavra === 'Chofer b');
ok('Cancelar uma alerta mantém as outras', (await um(anon, `select newsletter_sair($1) x`, [nl_2.token]))?.x === 'quedan' && (await um(null, `select count(*)::int n from newsletter_inscritos where email = 'leitor@exemplo.com.py'`))?.n === 2);
r = await um(anon, `select newsletter_sair($1, true) x`, [nl_1.token]);
ok('Descadastro com um clique apaga o e-mail', r?.x === 'ok' && (await um(null, `select count(*)::int n from newsletter_inscritos where email = 'leitor@exemplo.com.py'`))?.n === 0);
for (let i = 0; i < 62; i++) await como(anon, `select newsletter_inscrever('massa${i}@spam.com', '{}', '{}', 'es')`);
ok('Freio: inscrições em massa param depois de 60 por hora', (await um(null, `select count(*)::int n from newsletter_inscritos where email like 'massa%'`))?.n === 60);
for (const { command } of (await sys(`select command from cron.job where command like '%agendador.disparar(%'`)).rows)
  ok(`Tarefa do pg_cron aceita: ${command}`, !(await sys(command)).erro);
ok('O agendador pode chamar newsletter.yml', !(await sys(`select agendador.disparar('newsletter.yml')`)).erro);
ok('A base verifica o boletim a cada minuto', !!(await sys(`select 1 from cron.job where jobname = 'newsletter' and schedule = '* * * * *'`)).count);
await sys(`delete from newsletter_inscritos`);

titulo('Página inicial automática e vagas encerradas');
await sys(`insert into jobs (source, status, source_name, source_company, title, area, city, modality, description, apply_url, expires_at) select 'daily', 'published', 'Teste', case when i <= 3 then 'Loja Portada' when i = 4 then 'Empresa confidencial' else 'Firma ' || i end, 'Vendedor portada ' || i, 'Ventas', 'Luque', 'presencial', 'Texto de prueba suficientemente largo para la vacancia número ' || i, 'https://ejemplo.com.py/p' || i, now() + interval '10 days' from generate_series(1, 9) i`);
const portada = async () => (await um(anon, 'select public_portada() p'))?.p;
let po = await portada();
ok('Visitante recebe a página inicial', !!po && po.vitrina.length > 0, JSON.stringify(po)?.slice(0, 200));
ok('Vitrine traz uma vaga por empresa', po.vitrina.filter((x) => x.company_name === 'Loja Portada').length === 1);
ok('Empresas: nunca as confidenciais', po.empresas.some((e) => e.nombre === 'Loja Portada' && e.n === 3) && !po.empresas.some((e) => /confidencial/i.test(e.nombre)));
ok('Sem interesse suficiente, não há «mais procuradas»', Array.isArray(po.buscadas) && !po.buscadas.some((x) => /portada/.test(x.title)));
ok('Novidades do dia contam as de agora', po.nuevas.dia >= 9 && Object.values(po.horas).reduce((a, b) => a + b, 0) >= 9);
await sys(`insert into events (kind, job_id) select 'apply', id from jobs where title ~ '^Vendedor portada [5-9]$'`);
po = await portada();
ok('Com cliques, aparecem as mais procuradas', po.buscadas.length >= 4 && po.atajos.areas.includes('Ventas') && po.atajos.ciudades.includes('Luque'));
ok('Não revela quantos acessos cada vaga teve', !/semana"|puntos|"mes"/.test(JSON.stringify(po.buscadas)));
await sys(`update jobs set status = 'expired' where title = 'Vendedor portada 5'`); await sys(`update jobs set status = 'removed' where title = 'Vendedor portada 6'`);
const cerr = async (n) => (await um(anon, `select public_vacancia_cerrada($1) v`, [(await um(null, `select slug from jobs where title = $1`, [n])).slug]))?.v;
ok('Vaga vencida: área, cidade e cargo', (await cerr('Vendedor portada 5'))?.title === 'Vendedor portada 5');
ok('Vaga retirada: nunca o cargo', (await cerr('Vendedor portada 6'))?.area === 'Ventas' && (await cerr('Vendedor portada 6')).title === null);
ok('Vaga aberta: nada', (await cerr('Vendedor portada 7')) == null);
// ---------------------------------------------------------------- relatório do painel
titulo('Relatório do painel');
{
  const rel = async (p, d) => (await um(p, 'select admin_relatorio($1) r', [d]))?.r;
  ok('Visitante não abre o relatório', !!(await como(anon, 'select admin_relatorio(7)')).erro);
  ok('Empresa não abre o relatório', !!(await como(a, 'select admin_relatorio(7)')).erro);
  ok('Equipe sem o código do celular não abre o relatório', !!(await como(SUPER_SEM_CODIGO, 'select admin_relatorio(7)')).erro);
  await sys('alter table events disable trigger user');
  await sys('delete from events');
  const j = (await sys(`insert into jobs (source, source_name, source_url, title, area, city, modality, description, documents, status, expires_at, apply_url, published_at)
    values ('daily', 'Fuente X', 'https://x.test/1', 'Diseñador remoto de prueba', 'Ventas', 'Asunción', 'remoto', 'Descripción suficientemente larga para la prueba del informe.', 'no_especifica', 'published', now() + interval '9 days', 'https://x.test/1', now()) returning id`));
  const id = j.rows?.[0]?.id;
  await sys(`insert into events (kind, job_id, page, source, created_at) values
    ('view', null, '/', 'linkedin', now()), ('view', null, '/', 'google', now()), ('job_view', $1, null, null, now()), ('job_view', $1, null, null, now()), ('apply', $1, null, null, now()),
    ('apply', null, '/enviar-curriculum.html#acme', null, now()), ('view', null, '/', 'linkedin', now() - interval '8 days'), ('view', null, '/', 'linkedin', now() - interval '20 days')`, [id]);
  const r = await rel(SUPER, 7);
  ok('Conta visitas, leituras e cliques só do período', r?.total.visitas === 2 && r.total.leituras === 2 && r.total.cliques === 2, JSON.stringify(r?.total || j.erro));
  ok('Compara com o período anterior', r?.anterior?.visitas === 1);
  ok('Série tem um ponto por dia e soma o total', r?.serie.length === 7 && r.serie.reduce((s, x) => s + x.visitas, 0) === 2);
  ok('Vaga remota de outro site conta como «Remoto», não como Asunción', r?.cidades.some((x) => x.nome === 'Remoto' && x.cliques === 1) && !r.cidades.some((x) => x.nome === 'Asunción' && x.cliques > 0));
  ok('Cliques em enviar currículo aparecem por empresa', r?.curriculos[0]?.empresa === 'acme');
  const t = await rel(SUPER, 0);
  ok('Desde o início: todas as visitas e sem comparação', t?.total.visitas === 4 && t.dias === 21 && t.anterior === null, `${t?.total.visitas} ${t?.dias}`);
  await sys('delete from jobs where id = $1', [id]);
  await sys('delete from events'); await sys('alter table events enable trigger user');
}

// ---------------------------------------------------------------- melhorias do painel
titulo('Currículo: aprendizado sem dados pessoais');
{
  const J = async (p, sql, a = []) => { const r = await como(p, `select ${sql} r`, a); return r.erro ? { erro: r.erro } : r.rows[0].r; };
  for (let i = 0; i < 6; i++) await como(anon, "select cv_votar('ventas', 'caja', 'sirve')");
  for (let i = 0; i < 20; i++) await como(anon, "select cv_votar('ventas', 'chofer', $1)", [i < 6 ? 'oficio' : 'lejos']);
  await como(anon, "select cv_votar('ana@correo.com', 'caja', 'sirve')"); await como(anon, "select cv_votar('ventas', 'caja', 'otra cosa')");
  for (const f of ['  Gomero ', 'gomero', 'ana@correo.com', '0981 123 456', 'ab', '']) await como(anon, 'select cv_ensenar($1)', [f]);
  const a1 = await J(anon, 'cv_aprendido()');
  ok('Votos viram afinidade e peso da distância', a1.afinidad?.['ventas>caja'] === 6 && a1.afinidad?.['ventas>chofer'] === -6 && a1.factores?.lejos === 1.6 && a1.factores?.nivel === 1, JSON.stringify(a1));
  const ps = (await c.query('select frase, n, estado from cv_palabras')).rows;
  ok('Guarda só nomes de trabalho, sem e-mail nem telefone', ps.length === 1 && ps[0].frase === 'gomero' && ps[0].n === 2 && ps[0].estado === 'nueva' && !a1.palabras.gomero, JSON.stringify(ps));
  await c.query("update cv_palabras set estado = 'aprendida', oficio = 'mecanica' where frase = 'gomero'");
  ok('O que foi aprendido vale para todos', (await J(anon, 'cv_aprendido()')).palabras?.gomero === 'mecanica');
  for (const t of ['cv_votos', 'cv_palabras', 'cv_fichas', 'cv_oficios']) ok(`Visitante não lê ${t}`, !!(await como(anon, `select * from ${t}`)).erro);
}

titulo('Cookies: medição com permissão');
{
  const H = (n) => `((now() at time zone 'America/Asuncion')::date - ${n})`;
  const visita = (pri, ant, x = {}) => como(anon, `select visita_registrar(${pri == null ? 'null' : H(pri)}, ${ant == null ? 'null' : H(ant)}, $1, $2, $3, $4, $5)`, [x.idioma || 'es', x.pais === undefined ? 'PY' : x.pais, x.aparato || 'celular', x.fuente || 'google', x.perfil || 'persona']);
  for (const a of [[null, null], [null, null], [1, 1], [40, 9]]) ok(`Visita aceita ${a}`, !(await visita(...a)).erro);
  await visita(null, null, { pais: 'x; drop', fuente: 'www.estranho.com', idioma: 'pt' });
  for (const a of [[3, 5], [0, 0], [null, 2], [2, null], [-3, -3], [300, 250]]) await visita(...a);
  await visita(null, null, { idioma: 'xx' }); await visita(null, null, { aparato: 'ana@correo.com' }); await visita(null, null, { perfil: 'Ana' });
  const v = (await c.query('select * from visitantes_dia')).rows, soma = (f) => v.filter(f).reduce((s, x) => s + x.n, 0);
  ok('Soma quem aceitou e descarta datas impossíveis', soma(() => true) === 5 && v.length === 4, JSON.stringify(v));
  ok('Texto estranho não é guardado', soma((x) => x.pais === '' && x.fuente === 'directo') === 1);
  const semana = (await c.query(`select sum(n)::int n from visitantes_dia where dia between ${H(6)} and ${H(0)} and (anterior is null or anterior < ${H(6)})`)).rows[0].n;
  ok('Pessoas distintas na semana saem das datas, sem identificador', semana === 4, semana);
  const P = (...a) => como(anon, 'select pagina_medir($1, $2, $3, $4, $5, $6, $7, $8)', a);
  await P('/vacancias.html', 'es', 'celular', 30, true, 'b', 'm', null); await P('/vacancias.html', 'es', 'celular', 999999, false, 'r', 'r', 'r');
  await P('/pagina?correo=ana@correo.com', 'es', 'celular', 5, true, null, null, null); await P('/', 'es', 'computadora', 5, false, null, null, null);
  const g = (await c.query('select * from paginas_dia')).rows;
  ok('Página: tempo com teto e velocidade só na primeira vez', g.length === 1 && g[0].n === 1 && Number(g[0].segundos) === 1830 && g[0].lcp_b === 1 && g[0].lcp_r === 0 && g[0].inp_m === 1 && g[0].cls_r === 0, JSON.stringify(g));
  // Cidade aproximada: endereços de documentação (RFC 5737), nunca reais.
  await sys(`insert into geo.red (desde, hasta, pais, depto, ciudad) values ('192.0.2.0', '192.0.2.127', 'PY', 'Alto Paraná', 'Ciudad del Este'), ('192.0.2.128', '192.0.2.159', 'PY', 'Itapúa', 'Encarnación'), ('198.51.100.0', '198.51.100.255', 'BR', 'Paraná', 'Foz do Iguaçu'), ('2001:db8::', '2001:db8::ffff', 'PY', 'Central', 'Luque'), ('203.0.113.0', '203.0.113.9', 'PY', 'Caaguazú', '')`);
  const antesCid = soma(() => true);
  const desde = async (h, ciudad = true, pais = 'PY') => {
    await c.query('begin'); await c.query("select set_config('request.headers', $1, true)", [typeof h === 'string' ? h : JSON.stringify(h)]); await c.query('set local role anon');
    await c.query("select visita_registrar(null, null, 'es', $1, 'celular', 'google', 'persona', $2)", [pais, ciudad]); await c.query('commit');
  };
  for (const ip of ['192.0.2.1', '192.0.2.9', '192.0.2.127']) await desde({ 'cf-connecting-ip': ip, 'x-forwarded-for': '198.51.100.1' });
  await desde({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' }); await desde({ 'cf-connecting-ip': '2001:db8::5' }); await desde({ 'cf-connecting-ip': '203.0.113.5' });
  await desde({ 'cf-connecting-ip': '192.0.2.200' }); await desde({ 'cf-connecting-ip': '203.0.113.99' }, true, 'US');
  const cidN = (await c.query('select pais, depto, ciudad, n from visitas_ciudad order by 1, 2, 3')).rows, qc = (ci, pa = 'PY', de) => cidN.filter((x) => x.ciudad === ci && x.pais === pa && (de === undefined || x.depto === de)).reduce((s, x) => s + x.n, 0);
  ok('Cidade pela conexão, sem confiar no cabeçalho que o visitante pode inventar', qc('Ciudad del Este') === 3 && qc('Foz do Iguaçu', 'BR') === 1 && qc('Luque') === 1, JSON.stringify(cidN));
  ok('Conexão fora da lista fica sem cidade; sem cidade exata, só o departamento', qc('', 'PY', '') === 1 && qc('', 'US', '') === 1 && qc('', 'PY', 'Caaguazú') === 1);
  await desde({ 'cf-connecting-ip': '192.0.2.1' }, false); await desde({ 'cf-connecting-ip': 'x; drop' }); await desde('não é json'); await desde({});
  const totCid = (await c.query('select sum(n)::int n from visitas_ciudad')).rows[0].n, totVis = (await c.query('select sum(n)::int n from visitantes_dia')).rows[0].n;
  ok('Sem o aviso novo ou com endereço estranho, conta a visita e não a cidade', totVis === antesCid + 12 && totCid === 9, `${totVis - antesCid} ${totCid}`);
  ok('Nenhuma tabela pública guarda o endereço', !(await c.query(`select 1 from information_schema.columns where table_schema = 'public' and (data_type = 'inet' or column_name ~ '(^|_)ip($|_)')`)).rows.length);
  const ac = (await como(SUPER, 'select admin_ciudades() r')).rows[0].r;
  ok('Painel: cidades com 3 visitas ou mais; as outras vão juntas', ac.ciudades.length === 1 && ac.ciudades[0].n === 3 && ac.pocas === 2 && ac.sin_ciudad === 1 && ac.eua === 1 && ac.total === 8, JSON.stringify(ac));
  ok('Painel: fora do período não conta', (await como(SUPER, "select admin_ciudades('2026-01-01', '2026-01-31') r")).rows[0].r.total === 0);
  ok('Só a equipe lê as cidades', !!(await como(anon, 'select admin_ciudades()')).erro && !!(await como(a, 'select admin_ciudades()')).erro && !!(await como(anon, 'select * from geo.red')).erro && !!(await como(a, 'select * from geo.red')).erro);
  for (const t of ['visitantes_dia', 'paginas_dia', 'visitas_ciudad']) ok(`Visitante e empresa não leem nem escrevem ${t}`, !!(await como(anon, `select * from ${t}`)).erro && !!(await como(a, `select * from ${t}`)).erro && !!(await como(anon, `insert into ${t} (dia) values (current_date)`)).erro);
  ok('O chat explica os cookies', (await c.query("select texto from chat_ia_fontes where chave = 'privacidad'")).rows[0].texto.includes('Elegir cookies') && (await c.query("select texto from chat_ia_fontes where chave = 'privacidad'")).rows[0].texto.includes('ciudad aproximada'));
}

titulo('Relatórios: períodos, fotos, limiares e textos');
{
  const med = (p, a, b) => como(p, `select admin_relatorio_medidas(${a}, ${b}) r`), HJ = "(now() at time zone 'America/Asuncion')::date", D = (n) => `${HJ} - ${n}`;
  for (const f of [`admin_relatorio_medidas(${HJ}, ${HJ})`, "admin_relatorio_texto('riscos', '{}')", `relatorio_movimento(${HJ}, ${HJ})`, 'relatorio_situacao()', "agendador.relatorio_fotografar('semanal')"]) ok(`Visitante e empresa não usam ${f.split('(')[0]}`, !!(await como(anon, `select ${f}`)).erro && !!(await como(a, `select ${f}`)).erro);
  ok('Ninguém lê as fotos direto', !!(await como(anon, 'select * from relatorio_snapshots')).erro && !!(await como(SUPER, 'select * from relatorio_snapshots')).erro);
  await c.query('begin');
  await c.query('alter table events disable trigger user'); await c.query('delete from events'); await c.query('delete from buscas'); await c.query('delete from medicoes');
  const quando = async (sql, x = []) => { await c.query('alter table jobs disable trigger user'); await c.query(sql, x); await c.query('alter table jobs enable trigger user'); };   // a data de publicação é posta pela base
  const jb = async (fonte, dia, area) => { const id = (await c.query(`insert into jobs (source, source_name, source_url, title, area, city, modality, description, documents, status, expires_at, apply_url, ingest) values ('daily', $1, 'https://x.test/1', 'Vaga de teste do histórico', $2, 'Luque', 'presencial', 'Descripción suficientemente larga para la prueba de los informes.', 'no_especifica', 'published', now() + interval '5 days', 'https://x.test/1', 'robo') returning id`, [fonte, area])).rows[0].id; await quando('update jobs set published_at = now() - make_interval(days => $2) where id = $1', [id, dia]); return id; };
  await quando("update jobs set published_at = published_at - interval '200 days' where published_at is not null");
  await jb('Velha', 30, 'Ventas'); const j1 = await jb('Velha', 9, 'Ventas'), j2 = await jb('Velha', 2, 'Ventas'); await jb('Nova', 2, 'Ventas'); await jb('Nova', 1, 'Ventas');
  const ev = (k, job, dia, pais, n) => c.query(`insert into events (kind, page, source, job_id, country, created_at) select $1::event_kind, '/', 'directo', $2, $3, now() - make_interval(days => $4) from generate_series(1, $5)`, [k, job, pais, dia, n]);
  await ev('view', null, 20, 'PY', 1); await ev('view', null, 2, 'PY', 6); await ev('view', null, 2, 'US', 50); await ev('view', null, 9, 'PY', 3);
  await ev('job_view', j2, 2, 'PY', 4); await ev('job_view', j2, 2, 'US', 9); await ev('apply', j2, 2, 'PY', 1); await ev('job_view', j1, 9, 'PY', 2);
  const le = async (a1, b1) => (await c.query(`select relatorio_movimento(${a1}, ${b1}, ${D(13)}) r`)).rows[0].r, m1 = await le(D(6), HJ), m0 = await le(D(13), D(7));
  ok('Movimento separa os períodos e deixa os EUA fora', m1.visitas === 6 && m0.visitas === 3 && m1.leituras === 4 && m1.cliques === 1 && m0.leituras === 2, JSON.stringify([m1.visitas, m0.visitas, m1.leituras]));
  ok('Fonte nova não conta como mercado aquecido', m1.vagas === 3 && m1.vagas_comparaveis === 1 && m0.vagas_comparaveis === 1 && m1.areas.find((x) => x.nome === 'Ventas').comparaveis === 1, JSON.stringify(m1.areas));
  ok('Cada vaga traz só o seu movimento', m1.por_vaga.length === 1 && m1.por_vaga[0].v === 4 && m1.por_vaga[0].c === 1);
  await c.query("select agendador.relatorio_fotografar('semanal')"); await c.query("select agendador.relatorio_fotografar('semanal')"); await c.query("select agendador.relatorio_fotografar('mensal')");
  const ft = (await c.query('select tipo, de::text, ate::text, dados, extract(isodow from ate)::int d from relatorio_snapshots')).rows, sem = ft.find((x) => x.tipo === 'semanal'), idade = (await c.query(`select ${HJ} - (date_trunc('week', ${HJ})::date - 1) n`)).rows[0].n;
  ok('Foto semanal: domingo, uma só, e nunca atrasada mais de 3 dias', idade > 3 ? !sem : ft.filter((x) => x.tipo === 'semanal').length === 1 && sem.d === 7 && sem.dados.situacao.vagas_no_ar >= 0 && !sem.dados.movimento.por_vaga, JSON.stringify([idade, ft.map((x) => [x.tipo, x.ate])]));
  await c.query('rollback');
  await sys("insert into relatorio_snapshots (tipo, de, ate, dados) values ('semanal', '2026-06-01', '2026-06-07', '{\"situacao\": {\"vagas_no_ar\": 5}, \"movimento\": {\"visitas\": 9}}')");
  const mm = (await med(SUPER, HJ, HJ)).rows[0].r;
  ok('A equipe lê período, anterior, fotos e textos', mm.atual.situacao.vagas_no_ar >= 0 && mm.fotos.length === 1 && mm.fotos[0].vagas_no_ar === 5 && 'movimento' in mm.anterior, JSON.stringify(Object.keys(mm)));
  const velho = (await med(SUPER, "'2026-06-08'", "'2026-06-14'")).rows[0].r;
  ok('Passado sem foto fica sem situação; com foto perto, o anterior aparece', velho.atual.situacao === null && velho.anterior.situacao.vagas_no_ar === 5 && velho.anterior.movimento === null);
  ok('Período trocado é recusado', !!(await med(SUPER, HJ, D(3))).erro);
  ok('Limiares e textos: guarda, recusa chave estranha e volta ao modelo', !(await como(SUPER, `select admin_relatorio_texto('limiares', '{"conversao": {"acao": 12}}')`)).erro && (await med(SUPER, HJ, HJ)).rows[0].r.textos.limiares.dados.conversao.acao === 12 && !!(await como(SUPER, `select admin_relatorio_texto('outra', '{}')`)).erro && !!(await como(SUPER, `select admin_relatorio_texto('riscos', '[]')`)).erro && !(await como(SUPER, `select admin_relatorio_texto('limiares', null)`)).erro && !(await med(SUPER, HJ, HJ)).rows[0].r.textos.limiares);
}

titulo('Painel: buscas, alertas, metas, lote e resumo');
{
  const J = async (p, sql, a = []) => { const r = await como(p, `select ${sql} r`, a); return r.erro ? { erro: r.erro } : r.rows[0].r; };
  const busca = (t, c, n) => como(anon, 'select registrar_busca($1, $2, $3)', [t, c, n]);
  await busca('  Chofer   CAMIÓN ', 'Encarnación', 0); await busca('chofer camión', 'Encarnación', 0); await busca('ventas', '', 12);
  await busca('ana@correo.com', '', 0); await busca('0981 123 456', '', 0); await busca('', '', 0);
  const b = await J(SUPER, 'admin_buscas(7)');
  ok('Buscas sem resultado somam por texto e cidade', b.sem_resultado?.length === 1 && b.sem_resultado[0].n === 2 && b.sem_resultado[0].termo === 'chofer camión', JSON.stringify(b));
  ok('Não guarda busca com e-mail, telefone ou vazia', b.total === 3);
  await como(anon, "select registrar_busca('cajero', '', 3, 'pt')"); await como(anon, "select registrar_busca('cajero', '', 3, 'es')"); await como(anon, "select registrar_busca('cajero', '', 3, 'xx')");
  ok('Soma o idioma da busca, sem aceitar outro valor', JSON.stringify((await sys("select n, n_es, n_pt from buscas where termo = 'cajero'")).rows) === '[{"n":3,"n_es":1,"n_pt":1}]'); await sys("delete from buscas where termo = 'cajero'");
  ok('Visitante não lê as buscas', !!(await como(anon, 'select * from buscas')).erro && !!(await J(anon, 'admin_buscas(7)')).erro);
  for (const f of ['admin_painel()', 'admin_linkedin()', 'admin_buscas(7)', "admin_vagas_lote('{}', 'retirar', 1)", "admin_meta_salvar('cliques', 5)"]) ok(`Empresa não usa ${f.split('(')[0]}`, !!(await J(a, f)).erro);

  await como(SUPER, "select admin_meta_salvar('cliques', 100)");
  ok('Meta salva aparece no painel', (await J(SUPER, 'admin_painel()')).metas?.cliques === 100);
  await como(SUPER, "select admin_meta_salvar('cliques', 0)");
  ok('Meta zero apaga', (await J(SUPER, 'admin_painel()')).metas?.cliques === undefined);

  // alertas
  await sys('delete from robo_execucoes');
  await sys("insert into robo_execucoes (modo, inicio, fim) values ('real', now() - interval '30 hours', now() - interval '29 hours')");
  ok('Alerta: robô parado', /não roda há 30 horas/.test(((await J(SUPER, 'admin_painel()')).alertas || []).join()));
  ok('O alerta entra na fila de e-mail', (await sys("select 1 from agendador.avisos_pendencias() where tipo = 'robo'")).count === 1);
  await sys("insert into robo_execucoes (modo, inicio, fim) values ('real', now(), now())");
  const nova = async (extra = '') => (await sys(`insert into jobs (source, source_name, source_url, title, area, city, modality, description, documents, status, expires_at, apply_url, ingest ${extra ? ', admin_note' : ''})
    values ('daily', 'Fuente X', 'https://x.test/1', 'Vendedor de prueba', 'Ventas', 'Luque', 'presencial', 'Descripción suficientemente larga para la prueba del panel.', 'no_especifica', 'published', now() + interval '2 days', 'https://x.test/1', 'robo' ${extra ? ", '" + extra + "'" : ''}) returning id, slug`)).rows[0];
  const v1 = await nova(), v2 = await nova(), v3 = await nova('conferencia: la página ya no existe');
  ok('Sem alerta quando o robô roda e carrega', !((await J(SUPER, 'admin_painel()')).alertas || []).some((x) => /robô/.test(x)));
  await sys('alter table events disable trigger user'); await sys('delete from events');
  await sys("insert into events (kind, page, source, created_at) select 'view', '/', 'directo', now() - make_interval(days => 4 + g % 14) from generate_series(1, 280) g");
  ok('Alerta: queda de visitas', (await sys("select 1 from agendador.alertas() where tipo = 'visitas'")).count === 1);
  await sys("insert into events (kind, page, source, created_at) select 'view', '/', 'directo', now() - make_interval(days => 1 + g % 3) from generate_series(1, 60) g");
  ok('Visitas normais não geram alerta', (await sys("select 1 from agendador.alertas() where tipo = 'visitas'")).count === 0);

  // LinkedIn
  await sys('delete from events');
  await sys("insert into events (kind, page, source, job_id) values ('view', $1, 'linkedin', null), ('view', $1, 'google', null), ('view', '/', 'linkedin', null), ('apply', null, 'linkedin', $2), ('apply', null, 'google', $2)", [`/vacancia/${v1.slug}/`, v1.id]);
  const li = await J(SUPER, 'admin_linkedin()');
  ok('LinkedIn: visitas e cliques por vaga, só dessa origem', li.visitas === 2 && li.vagas?.[v1.slug]?.visitas === 1 && li.vagas[v1.slug].cliques === 1, JSON.stringify(li));
  await sys('delete from events'); await sys('alter table events enable trigger user');

  // lote
  await sys("update jobs set status = 'expired' where id = $1", [v3.id]);
  const r = await J(SUPER, 'admin_vagas_lote($1, $2, $3)', [[v1.id, v2.id, v3.id], 'renovar', 30]);
  ok('Renovar várias: muda duas e deixa a que a fonte fechou', r.mudaram === 2 && r.iguais === 1, JSON.stringify(r));
  ok('Prazo renovado conta a partir de hoje', (await sys("select 1 from jobs where id = $1 and expires_at between now() + interval '29 days' and now() + interval '31 days'", [v1.id])).count === 1);
  ok('Retirar várias', (await J(SUPER, 'admin_vagas_lote($1, $2)', [[v1.id, v2.id], 'retirar'])).mudaram === 2 && (await sys("select 1 from jobs where id = any($1) and status = 'removed'", [[v1.id, v2.id]])).count === 2);
  ok('Renovar não devolve vaga retirada', (await J(SUPER, 'admin_vagas_lote($1, $2, 10)', [[v1.id], 'renovar'])).mudaram === 0);

  // resumo da semana
  const s = (await sys('select agendador.resumo_semana() r')).rows?.[0].r;
  ok('Resumo da semana tem os números e quem recebe', s?.numeros.length === 5 && s.destinatarios.length >= 1, JSON.stringify(s));
  const reg = async (x) => (await sys(`select agendador.resumo_semana_registrar(${x}) r`)).rows[0].r;
  ok('O resumo só sai uma vez por semana', (await reg(true)) === true && (await reg(true)) === false && (await reg(false)) === true && (await reg(true)) === true);
  ok('O agendador aceita o resumo da semana', !(await sys("select agendador.disparar('resumo-semana.yml')")).erro);
  await sys('delete from jobs where id = any($1)', [[v1.id, v2.id, v3.id]]); await sys('delete from buscas');
}

// ---------------------------------------------------------------- motivo das vagas retidas
titulo('Motivo das vagas retidas');
{
  const poe = (status, nota, desc = 'Atención al público y manejo de caja.') => sys(`insert into jobs (source, source_name, source_url, title, area, city, modality, description, status, expires_at, apply_url, admin_note)
    values ('daily', 'Fonte', 'https://f.py/' || gen_random_uuid(), 'Cajero', 'Ventas', 'Luque', 'presencial', $3, $1, now() + interval '9 days', 'https://f.py/x', $2) returning id, status, flags`, [status, nota, desc]);
  ok('Reter sem motivo é recusado', /sem motivo/.test((await poe('review', null)).erro || '') && /sem motivo/.test((await poe('review', 'claude: ')).erro || ''));
  const a = await poe('review', 'claude: o anúncio pede a compra de um kit');
  ok('Reter com motivo funciona', a.rows?.[0]?.status === 'review', a.erro);
  const b = await poe('review', null, 'Curso con costo de inscripción que se paga antes.');
  ok('Palavra de risco já explica a retenção', b.rows?.[0]?.status === 'review' && b.rows[0].flags.length > 0, b.erro);
  const d = (await poe('published', null)).rows?.[0]?.id;
  ok('Tirar do ar para revisão também pede motivo', /sem motivo/.test((await sys(`update jobs set status = 'review' where id = $1`, [d])).erro || '') && !(await sys(`update jobs set status = 'review', admin_note = 'robô: el trabajo puede no pagarse' where id = $1`, [d])).erro);
  ok('A equipe publica a vaga retida normalmente', !(await como(SUPER, `update jobs set status = 'published' where id = $1`, [d])).erro);
  await sys('delete from jobs where id = any($1)', [[a.rows?.[0]?.id, b.rows?.[0]?.id, d].filter(Boolean)]);
}

// ---------------------------------------------------------------- jornada, perguntas, denúncias e avisos no celular
titulo('Jornada, perguntas e avisos no celular');
{
  const em = await cadastrar('rh@jornada.test', 'Jornada S.A.', '80044444-4'), comp = await um(em, 'select * from companies where owner = auth.uid()');
  await como(SUPER, `update companies set status = 'approved', auto_hold = false where id = $1`, [comp.id]);
  const v = (await publicar(em, comp.id, { jornada: 'medio', preguntas: ['¿Tenés movilidad propia?'] })).rows?.[0];
  const pub = await um(anon, 'select jornada, preguntas from public_jobs where id = $1', [v?.id]);
  ok('Jornada e perguntas aparecem no site', v?.status === 'published' && pub?.jornada === 'medio' && pub.preguntas?.length === 1, JSON.stringify(pub));
  ok('Jornada inventada, 4 perguntas ou pergunta longa são recusadas', !!(await publicar(em, comp.id, { jornada: 'x' })).erro && !!(await publicar(em, comp.id, { preguntas: ['¿Uno uno?', '¿Dos dos?', '¿Tres?', '¿Cuatro?'] })).erro && !!(await publicar(em, comp.id, { preguntas: ['a'.repeat(151)] })).erro);
  ok('Pergunta que fala em pagamento retém a vaga', (await publicar(em, comp.id, { preguntas: ['¿Podés pagar el curso de capacitación?'] })).rows?.[0]?.status === 'review');
  await como(em, `update jobs set preguntas = array['¿Otra pregunta nueva?'] where id = $1`, [v.id]);
  ok('Mudar perguntas de vaga publicada passa por revisão', (await um(em, 'select status, review_reason r from jobs where id = $1', [v.id]))?.r === 'edit');
  const robo = async (t, desc) => (await sys(`insert into jobs (source, source_name, source_url, title, area, city, modality, description, status, expires_at, apply_url) values ('daily', 'Fonte', 'https://f.py/' || gen_random_uuid(), $1, 'Ventas', 'Luque', 'presencial', $2, 'published', now() + interval '9 days', 'https://f.py/x') returning id, jornada`, [t, desc])).rows?.[0];
  const r1 = await robo('Cajero', 'El puesto es de medio tiempo en el local.'), r2 = await robo('Cajero 2', 'Jornada a tiempo parcial o completo según acuerdo.'), r3 = await robo('Cajero 3', 'Trabajo de tiempo completo en el local.');
  ok('A jornada sai do texto do anúncio; na dúvida fica vazia', r1?.jornada === 'medio' && r2?.jornada === null && r3?.jornada === 'completo', JSON.stringify([r1, r2, r3]));
  ok('Denúncia «já fechou» e «dados errados» entram; motivo 7 não', !(await como(anon, 'insert into reports (job_id, reason) values ($1, 5)', [r1.id])).erro && !(await como(anon, 'insert into reports (job_id, reason) values ($1, 6)', [r1.id])).erro && !!(await como(anon, 'insert into reports (job_id, reason) values ($1, 7)', [r1.id])).erro);
  const ep = 'https://fcm.googleapis.com/fcm/send/abc', p256 = 'B'.repeat(87), au = 'a'.repeat(22);
  const ins = (e, pal = '') => como(anon, `select push_inscrever($1, $2, $3, array['Luque', 'Inventada'], array['Ventas'], $4, 'pt') x`, [e, p256, au, pal]);
  ok('Ativar avisos e repetir não duplica', (await ins(ep)).rows?.[0]?.x === 'ok' && (await ins(ep, 'cajero')).rows?.[0]?.x === 'ok' && (await um(null, 'select count(*)::int n, min(palavra) p, min(cidades::text) c from push_inscritos'))?.n === 1);
  ok('Endereço fora dos serviços dos navegadores é recusado', !!(await ins('https://malo.example/x')).erro && !!(await ins('https://fcm.googleapis.com.malo.py/x')).erro && !!(await ins('http://localhost/x')).erro);
  ok('Visitante não lê inscrições nem a chave privada', !!(await como(anon, 'select * from push_inscritos')).erro && !!(await como(anon, 'select * from agendador.push_chaves')).erro && !(await como(anon, 'select push_chave()')).erro);
  ok('Sem vaga nova não chama o envio', (await um(null, 'select agendador.push_verificar() x'))?.x === null);
  await sys(`update push_inscritos set visto_ate = now() - interval '1 day'`);
  ok('Com vaga nova chama o envio', (await um(null, 'select agendador.push_verificar() x'))?.x === 'push');
  ok('Desativar apaga a inscrição', (await como(anon, 'select push_sair($1) x', [ep])).rows?.[0]?.x === 'ok' && (await um(null, 'select count(*)::int n from push_inscritos'))?.n === 0);
  await sys('delete from jobs where id = any($1)', [[r1.id, r2.id, r3.id]]); await sys('delete from auth.users where id = $1', [em.id]);
}

// ---------------------------------------------------------------- um nome por empresa e por fonte
titulo('Nomes de empresa e de fonte');
{
  const nova = async (emp, fonte, extra = '') => (await sys(`insert into jobs (source, source_name, source_company, source_url, title, area, city, modality, description, status, expires_at, apply_url) values ('daily', $1, $2, 'https://f.py/' || gen_random_uuid(), 'Auditor', 'Administración', 'Luque', 'presencial', 'Descripción del puesto de auditoría.', 'published', now() + interval '9 days', 'https://f.py/x') returning id, source_company e, source_name f`, [fonte, emp])).rows?.[0];
  const a = await nova(' ey ', 'mercadolaboral.com.py'), b = await nova('Empresa Cualquiera', 'LinkedIn'), d = await nova(null, 'LinkedIn');
  ok('Nome conhecido entra com a forma oficial', a?.e === 'EY Paraguay' && a?.f === 'MercadoLaboral.com.py', JSON.stringify(a));
  ok('Nome desconhecido ou vazio fica como veio', b?.e === 'Empresa Cualquiera' && b?.f === 'LinkedIn' && d?.e === null, JSON.stringify([b, d]));
  ok('Visitante e empresa não leem nem mudam a lista de nomes', !!(await como(anon, 'select * from agendador.nombres_oficiales')).erro && !!(await como(anon, `select agendador.nombre_oficial('empresa', 'ey')`)).erro);
  await sys('delete from jobs where id = any($1)', [[a.id, b.id, d.id]]);
}

// ---------------------------------------------------------------- ações do painel que ainda não tinham teste
titulo('Painel: países, lista «no publicar», regras do robô, chat e contatos');
{
  const erroSem = async (sql, p) => !!(await como(anon, sql, p)).erro && !!(await como({ id: '00000000-0000-4000-8000-00000000abcd', email: 'x@x.test' }, sql, p)).erro;
  ok('Países: a equipe vê, os outros não', !(await como(SUPER, 'select * from site_countries()')).erro && !!(await como(anon, 'select * from site_countries()')).erro);
  const bl = await como(SUPER, `select admin_block_add('company', 'Empresa Bloqueada de Prueba', 'prueba')`), b = await um(null, `select id from publish_blocks where note = 'prueba' or value ilike '%bloqueada de prueba%' limit 1`);
  ok('Tirar da lista «no publicar»: só a equipe', !bl.erro && !!b && await erroSem('select admin_block_delete($1)', [b?.id]) && !(await como(SUPER, 'select admin_block_delete($1)', [b?.id])).erro && !(await um(null, 'select 1 from publish_blocks where id = $1', [b?.id])), bl.erro);
  const rg = (await sys(`insert into robo_regras (tipo, padrao, valor, origem, nota) values ('licao', 'prueba del panel', 'x', 'equipe', 'x') returning id`)).rows?.[0];
  ok('Desligar regra do robô: só a equipe', !!rg && await erroSem('select admin_robo_regra($1, false)', [rg?.id]) && !(await como(SUPER, 'select admin_robo_regra($1, false)', [rg?.id])).erro && (await um(null, 'select ativo from robo_regras where id = $1', [rg?.id]))?.ativo === false);
  await sys('delete from robo_regras where id = $1', [rg?.id]);
  await como(anon, `select contact_send('Ana', 'ana@panel.test', 'Mensaje de prueba del panel', '/', 'es')`);
  const ct = await um(null, `select id, status from contact_messages where email = 'ana@panel.test'`);
  ok('Contato do chat chega novo e a equipe marca como respondido', ct?.status === 'novo' && await erroSem(`select admin_contato_status($1, 'respondido')`, [ct?.id]) && !(await como(SUPER, `select admin_contato_status($1, 'respondido')`, [ct?.id])).erro && (await um(null, 'select status from contact_messages where id = $1', [ct?.id]))?.status === 'respondido');
  ok('Situação inventada do contato é recusada', !!(await como(SUPER, `select admin_contato_status($1, 'otra')`, [ct?.id])).erro || (await um(null, 'select status from contact_messages where id = $1', [ct?.id]))?.status === 'respondido');
  await como(anon, `select chat_registrar_duvida('¿Pregunta sin respuesta del panel?', 'es', '/')`);
  const dv = await um(null, `select id from chat_duvidas where pergunta ilike '%sin respuesta del panel%'`);
  ok('Dúvida do chat: a equipe marca como resolvida', !!dv && await erroSem('select admin_duvida_resolvida($1)', [dv?.id]) && !(await como(SUPER, 'select admin_duvida_resolvida($1)', [dv?.id])).erro && (await um(null, 'select resolvida from chat_duvidas where id = $1', [dv?.id]))?.resolvida === true);
  const fq = await um(null, 'select chave, usos from chat_faq limit 1');
  ok('Resposta usada no chat soma um', !fq || (!(await como(anon, 'select chat_usou($1)', [fq.chave])).erro && (await um(null, 'select usos from chat_faq where chave = $1', [fq.chave])).usos === fq.usos + 1));
  // Os números do painel têm de sair iguais aos da base.
  const r = (await um(SUPER, 'select admin_relatorio(90) x'))?.x, p = (await um(SUPER, 'select admin_painel() x'))?.x;
  const n = await um(null, `select (select count(*)::int from public_jobs) no_ar, (select count(*)::int from events where kind = 'view' and created_at > now() - interval '90 days') visitas, (select count(*)::int from companies where status = 'approved') empresas`);
  ok('Vagas no ar: painel e site com o mesmo número', r?.agora?.no_ar === n.no_ar, JSON.stringify([r?.agora, n]));
  ok('Empresas aprovadas: painel igual à base', p?.atual?.empresas === n.empresas, JSON.stringify([p?.atual, n]));
  ok('Soma por dia igual ao total', ['visitas', 'leituras', 'cliques'].every((k) => r.serie.reduce((s, d) => s + d[k], 0) === r.total[k]), JSON.stringify(r?.total));
  await sys(`delete from contact_messages where email = 'ana@panel.test'`); await sys('delete from chat_duvidas where id = $1', [dv?.id]);
}

titulo('Relatórios estratégicos');
{
  const est = async (d = 90) => (await um(SUPER, 'select admin_estrategico($1) x', [d]))?.x;
  for (const f of ['admin_estrategico(30)', "admin_relatorio_premissas('{}')", "admin_relatorio_caso('entrevista', null, 'x', false)", 'admin_relatorio_caso_apagar(1)']) {
    ok(`Visitante não usa ${f.split('(')[0]}`, !!(await como(anon, `select ${f}`)).erro);
    ok(`Empresa não usa ${f.split('(')[0]}`, !!(await como(a, `select ${f}`)).erro);
    ok(`Sem o código do celular não usa ${f.split('(')[0]}`, !!(await como(SUPER_SEM_CODIGO, `select ${f}`)).erro);
  }
  for (const t of ['medicoes', 'disponibilidade', 'relatorio_textos', 'relatorio_casos']) ok(`Tabela ${t} fechada para quem não é da equipe`, !!(await como(anon, `select * from ${t}`)).erro && !!(await como(a, `select * from ${t}`)).erro);
  const e0 = await como(SUPER, 'select admin_estrategico(90) x'), r0 = e0.rows?.[0]?.x;
  ok('Monta os dados', !!r0?.vagas && Array.isArray(r0.meses) && r0.meses.length >= 1, e0.erro);
  const hj = (await um(null, "select to_char(now() at time zone 'America/Asuncion', 'YYYY-MM-DD') d")).d, janela = (de, ate) => como(SUPER, 'select admin_estrategico(0, $1, $2) x', [de, ate]);
  const todo = (await janela(null, null)).rows?.[0]?.x, velho = (await janela('2020-01-01', '2020-01-31')).rows?.[0]?.x, soHoje = (await janela(hj, hj)).rows?.[0]?.x;
  ok('Datas escolhidas limitam o período', velho?.dias === 31 && velho.total.visitas === 0 && velho.total.leituras === 0 && soHoje?.dias === 1 && soHoje.total.leituras <= todo.total.leituras, JSON.stringify(velho?.total));
  ok('Data inicial depois da final é recusada', /inválido/.test((await janela('2020-02-01', '2020-01-01')).erro || ''));
  const j = await um(null, `select id, slug from jobs where status = 'published' and expires_at > now() limit 1`);
  await sys(`insert into events (kind, job_id, page, country) select 'job_view', $1, '/x', p from unnest(array['US','US','PY']) p`, [j.id]);
  const r1 = await est(), v = r1.vagas.find((x) => x.slug === j.slug);
  ok('Leitura dos EUA fica separada', r1.total.leituras === r0.total.leituras + 1 && r1.total.leituras_eua === r0.total.leituras_eua + 2 && v.eua >= 2, JSON.stringify([r0.total, r1.total]));
  ok('Vagas no ar iguais às do site', r1.vagas.filter((x) => x.no_ar).length === (await um(null, 'select count(*)::int n from public_jobs')).n);
  ok('Nada de pessoa nos dados', !/@[a-z0-9-]+\.(test|com)/i.test(JSON.stringify(r1)));
  await como(SUPER, `select admin_relatorio_premissas('{"preco": 1}')`);
  await como(SUPER, `select admin_relatorio_caso('nps_candidato', 9, 'Encontré trabajo', true)`);
  ok('Nota fora de 0 a 10 é recusada', !!(await como(SUPER, `select admin_relatorio_caso('nps_candidato', 11, '', false)`)).erro);
  ok('Contratação não leva nota', !!(await como(SUPER, `select admin_relatorio_caso('contratacao', 5, '', false)`)).erro);
  const r2 = await est();
  ok('Premissas e casos aparecem', r2.textos.premissas?.preco === 1 && r2.casos.length === 1 && r2.casos[0].nota === 9);
  await como(SUPER, 'select admin_relatorio_caso_apagar($1)', [r2.casos[0].id]);
  ok('Caso apagado some', (await est()).casos.length === 0);
  // Site no ar: cada passada anota a resposta da anterior.
  await sys('select agendador.disponibilidade()');
  const ped = async () => (await um(null, 'select pedido from agendador.disponibilidade_pedido')).pedido;
  await sys('insert into net._http_response (id, status_code) values ($1, 200)', [await ped()]); await sys('select agendador.disponibilidade()');
  await sys('insert into net._http_response (id, status_code, timed_out) values ($1, null, true)', [await ped()]); await sys('select agendador.disponibilidade()');
  await sys('select agendador.disponibilidade()'); // sem resposta ainda: não conta
  const da = await um(null, 'select checagens, no_ar from disponibilidade');
  ok('Conta as checagens e as quedas', da?.checagens === 2 && da?.no_ar === 1, JSON.stringify(da));
  // Medição dos cookies, combinada com a migração 20270102000001: aqui com números conhecidos.
  await sys(`create table if not exists visitantes_dia (dia date, anterior date, primera date, idioma text, pais text, aparato text, fuente text, perfil text, n int)`);
  await sys(`create table if not exists paginas_dia (dia date, pagina text, idioma text, aparato text, n int, segundos bigint, lcp_b int, lcp_m int, lcp_r int, inp_b int, inp_m int, inp_r int, cls_b int, cls_m int, cls_r int)`);
  await sys('alter table visitantes_dia owner to owner'); await sys('alter table paginas_dia owner to owner');
  await sys('delete from visitantes_dia'); await sys('delete from paginas_dia');
  const H = `(now() at time zone 'America/Asuncion')::date`;
  const ins = await sys(`insert into visitantes_dia (dia, anterior, primera, idioma, pais, aparato, fuente, perfil, n) values
    (${H} - 10, null, ${H} - 10, 'es', 'PY', 'celular', 'linkedin', 'persona', 10),
    (${H} - 2, ${H} - 10, ${H} - 10, 'es', 'PY', 'celular', 'directo', 'persona', 4),
    (${H} - 1, ${H} - 2, ${H} - 10, 'pt', 'BR', 'computadora', 'directo', 'persona', 3),
    (${H} - 1, null, ${H} - 1, 'es', 'PY', 'celular', 'google', 'persona', 2)`);
  const eau = await como(SUPER, 'select admin_estrategico(90) x'), au = eau.rows?.[0]?.x?.audiencia; if (eau.erro) console.log(eau.erro);
  ok('DAU, WAU e MAU sem contar a mesma pessoa duas vezes', !ins.erro && au?.dau === 5 && au?.wau === 6 && au?.mau === 12 && au?.unicos === 12, JSON.stringify([ins.erro, au]));
  const r7 = au?.retorno?.find((x) => x.dias === 7 && x.perfil === 'persona');
  ok('Volta após 7 dias sobre quem já teve 7 dias', r7?.base === 10 && r7?.voltaram === 4, JSON.stringify(r7));
  ok('Novos e recorrentes', au?.novos === 12 && au?.recorrentes === 0);
  const au7 = (await est(7)).audiencia;
  ok('Recorrentes num período curto', au7?.novos === 2 && au7?.recorrentes === 4, JSON.stringify(au7));
}

// ---------------------------------------------------------------- resultado
const falhas = res.filter((x) => !x.ok);
let atual = '';
for (const x of res) {
  if (x.secao !== atual) { atual = x.secao; console.log('\n' + atual); }
  console.log(`  ${x.ok ? 'OK   ' : 'FALHA'} ${x.nome}${!x.ok && x.detalhe ? '  [' + x.detalhe + ']' : ''}`);
}
console.log(`\nTotal: ${res.length} testes, ${res.length - falhas.length} OK, ${falhas.length} falhas`);
await c.end();
process.exit(falhas.length ? 1 : 0);
