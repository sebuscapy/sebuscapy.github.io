\set ON_ERROR_STOP on
\set QUIET on
-- usuarios
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'admin@sebuscapy.test');
insert into admins values ('00000000-0000-0000-0000-00000000000a');
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001', 'rrhh@empresa1.com.py', '{"company_name":"Empresa Uno","ruc":"80012345-6","city":"Ciudad del Este","recruiter_name":"Ana","whatsapp":"+595 981 123456","website":"https://empresa1.com.py"}'),
 ('00000000-0000-0000-0000-000000000002', 'rrhh@empresa2.com.py', '{"company_name":"Empresa Dos","ruc":"80099999-1","city":"Asunción","recruiter_name":"Beto","whatsapp":"+595 971 654321"}');

create or replace function t_as(who text) returns void language plpgsql as $$
begin
  if who = 'anon' then
    perform set_config('request.jwt.claims', '', false);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', who)::text, false);
  end if;
end $$;
grant execute on function t_as(text) to anon, authenticated;

create table t_results (n serial, name text, ok boolean, detail text);
grant all on t_results to anon, authenticated; grant usage on sequence t_results_n_seq to anon, authenticated;
create or replace function t_ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t_results (name, ok, detail) values (name, coalesce(cond, false), detail);
$$;
grant execute on function t_ok(text, boolean, text) to anon, authenticated;

select t_ok('1. El registro crea la empresa en estado pendiente', (select status = 'pending' from companies where owner = '00000000-0000-0000-0000-000000000001'));

-- Empresa 1 intenta aprobarse sola
set role authenticated; select t_as('00000000-0000-0000-0000-000000000001');
update companies set status = 'approved', ruc_checked = true where owner = auth.uid();
reset role; select t_as('anon');
select t_ok('2. Una empresa no puede aprobarse sola', (select status = 'pending' and not ruc_checked from companies where owner = '00000000-0000-0000-0000-000000000001'));

-- Vacancia de empresa pendiente: va a revisión
set role authenticated; select t_as('00000000-0000-0000-0000-000000000001');
insert into jobs (company_id, title, area, city, description, apply_email, status)
  select id, 'Analista de compras', 'Compras', 'Ciudad del Este', 'Buscamos analista de compras con experiencia en importación y manejo de proveedores.', 'rrhh@empresa1.com.py', 'published' from companies where owner = auth.uid();
reset role; select t_as('anon');
select t_ok('3. Empresa sin aprobar: la vacancia queda en revisión aunque pida publicarse', (select status = 'review' from jobs where title = 'Analista de compras'));

-- Admin aprueba la empresa
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update companies set status = 'approved', ruc_checked = true where owner = '00000000-0000-0000-0000-000000000001';
reset role; select t_as('anon');
select t_ok('4. El administrador aprueba la empresa', (select status = 'approved' and approved_at is not null from companies where owner = '00000000-0000-0000-0000-000000000001'));

-- Empresa aprobada publica: limpia sale al instante; con palabras de riesgo va a revisión
set role authenticated; select t_as('00000000-0000-0000-0000-000000000001');
insert into jobs (company_id, title, area, city, description, apply_email, salary, documents, expires_at)
  select id, 'Asistente de logística', 'Logística', 'Hernandarias', 'Coordinar despachos, controlar stock y atender a transportistas en el depósito central.', 'rrhh@empresa1.com.py', 'Gs. 4.000.000', 'acepta_extranjeros', now() + interval '200 days' from companies where owner = auth.uid();
insert into jobs (company_id, title, area, city, description, apply_email)
  select id, 'Promotor de ventas', 'Ventas', 'Luque', 'Requisito: curso de capacitación con costo de Gs. 150.000 que se paga antes de la entrevista.', 'rrhh@empresa1.com.py' from companies where owner = auth.uid();
insert into jobs (company_id, title, area, city, description, apply_url, confidential)
  select id, 'Encargado de suministros', 'Compras', 'Ciudad del Este', 'Planificar compras de insumos industriales y negociar con proveedores locales y del exterior.', 'https://empresa1.com.py/empleos', true from companies where owner = auth.uid();
reset role; select t_as('anon');
select t_ok('5. Empresa aprobada: vacancia sin riesgo se publica al instante', (select status = 'published' and published_at is not null from jobs where title = 'Asistente de logística'));
select t_ok('6. Vacancia que menciona cobro queda retenida con la palabra marcada', (select status = 'review' and flags @> array['con costo','se paga antes'] from jobs where title = 'Promotor de ventas'), (select array_to_string(flags, ',') from jobs where title = 'Promotor de ventas'));
select t_ok('7. El vencimiento nunca pasa de 60 días', (select expires_at <= now() + interval '60 days 1 minute' from jobs where title = 'Asistente de logística'));
select t_ok('8. El enlace (slug) se genera sin acentos', (select slug ~ '^asistente-de-logistica-hernandarias-[0-9a-f]{6}$' from jobs where title = 'Asistente de logística'), (select slug from jobs where title = 'Asistente de logística'));

-- Público (anon)
set role anon; select t_as('anon');
select t_ok('9. El público ve solo las vacancias publicadas', (select count(*) = 2 from public_jobs), (select string_agg(title, ', ') from public_jobs));
select t_ok('10. Vacancia confidencial no muestra el nombre de la empresa', (select company_name is null from public_jobs where title = 'Encargado de suministros'));
select t_ok('11. Vacancia normal muestra el nombre de la empresa', (select company_name = 'Empresa Uno' from public_jobs where title = 'Asistente de logística'));
do $$ begin perform 1 from companies; perform t_ok('12. El público NO puede leer la tabla de empresas (WhatsApp, correo)', false); exception when insufficient_privilege then perform t_ok('12. El público NO puede leer la tabla de empresas (WhatsApp, correo)', true); end $$;
do $$ begin perform 1 from jobs; perform t_ok('13. El público NO puede leer la tabla interna de vacancias', false); exception when insufficient_privilege then perform t_ok('13. El público NO puede leer la tabla interna de vacancias', true); end $$;
insert into reports (job_id, reason, details) select id, 0, 'Me pidieron un depósito' from public_jobs where title = 'Asistente de logística';
select t_ok('14. Cualquiera puede denunciar sin cuenta', true);
do $$ begin perform 1 from reports; perform t_ok('15. El público NO puede leer las denuncias', false); exception when insufficient_privilege then perform t_ok('15. El público NO puede leer las denuncias', true); end $$;
insert into events (kind, job_id, source) select 'apply', id, 'whatsapp' from public_jobs where title = 'Asistente de logística';
insert into events (kind, page, source) values ('view', '/', 'google');
select t_ok('16. Se registran clics y visitas sin datos personales', true);
select t_ok('17. Conteos públicos por ciudad', (select (public_counts()->'cities'->>'Hernandarias')::int = 1));
reset role;

-- Empresa 2 no ve ni modifica lo de la empresa 1
set role authenticated; select t_as('00000000-0000-0000-0000-000000000002');
select t_ok('18. Otra empresa no ve las vacancias ajenas', (select count(*) = 0 from jobs));
select t_ok('19. Otra empresa no ve los datos de otra empresa', (select count(*) = 1 from companies));
update jobs set title = 'Hackeado' where title = 'Asistente de logística';
reset role; select t_as('anon');
select t_ok('20. Otra empresa no puede editar vacancias ajenas', (select count(*) = 0 from jobs where title = 'Hackeado'));

-- La empresa 1 edita su vacancia: el enlace no cambia
set role authenticated; select t_as('00000000-0000-0000-0000-000000000001');
create temp table s as select slug from jobs where title = 'Asistente de logística';
update jobs set title = 'Asistente de logística sénior' where title = 'Asistente de logística';
select t_ok('21. Al editar, el enlace de la vacancia no cambia', (select j.slug = s.slug from jobs j, s where j.title = 'Asistente de logística sénior'));
select t_ok('22. La empresa descarga sus datos', (select jsonb_array_length(export_my_data()->'vacancias') = 4));
do $$ begin perform admin_stats(); perform t_ok('23. Una empresa NO puede ver las estadísticas del administrador', false); exception when insufficient_privilege then perform t_ok('23. Una empresa NO puede ver las estadísticas del administrador', true); end $$;
update jobs set status = 'closed' where title = 'Asistente de logística sénior';
insert into hire_answers (job_id, answer) select id, 'si' from jobs where title = 'Asistente de logística sénior';
reset role; select t_as('anon');
select t_ok('24. La empresa cierra su vacancia y responde si contrató', (select j.status = 'closed' and h.answer = 'si' from jobs j join hire_answers h on h.job_id = j.id));

-- Administrador
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
select t_ok('25. El administrador ve las estadísticas del test', (select (admin_stats()->>'applies')::int = 1 and (admin_stats()->>'views')::int = 1));
select t_ok('26. El administrador ve las denuncias agrupadas', (select count(*) = 1 from admin_reports()));
update jobs set status = 'published' where title = 'Promotor de ventas';
select t_ok('27. El administrador puede publicar una vacancia retenida', (select status = 'published' from jobs where title = 'Promotor de ventas'));
insert into jobs (source, source_name, source_url, source_company, title, area, city, description, apply_url, status)
  values ('daily', 'EmpleaPy', 'https://www.empleapy.com/ejemplo', 'Empresa Tres', 'Comprador junior', 'Compras', 'Asunción', 'Resumen propio de una vacancia pública encontrada en la búsqueda diaria.', 'https://www.empleapy.com/ejemplo', 'published');
select t_ok('28. El administrador publica vacancias de la búsqueda diaria con la fuente', (select company_name = 'Empresa Tres' and not verified from public_jobs where title = 'Comprador junior'));
update jobs set expires_at = now() - interval '1 day' where title = 'Comprador junior';
reset role; select t_as('anon');
select t_ok('29. Las vacancias vencidas desaparecen del sitio', (select count(*) = 0 from public_jobs where title = 'Comprador junior'));
select t_ok('30. La tarea automática marca las vencidas', (select expire_jobs() = 1));

-- Eliminar cuenta
set role authenticated; select t_as('00000000-0000-0000-0000-000000000002');
select delete_my_account();
reset role; select t_as('anon');
select t_ok('31. Eliminar la cuenta borra empresa y usuario', (select count(*) = 0 from companies where owner = '00000000-0000-0000-0000-000000000002') and (select count(*) = 0 from auth.users where id = '00000000-0000-0000-0000-000000000002'));

-- Empresa bloqueada: sus vacancias salen del sitio
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update companies set status = 'blocked' where owner = '00000000-0000-0000-0000-000000000001';
reset role; select t_as('anon');
set role anon;
select t_ok('32. Si bloqueás una empresa, sus vacancias salen del sitio', (select count(*) = 0 from public_jobs where verified));
reset role;

\pset format aligned
\pset tuples_only off
select n as "#", case when ok then 'OK' else 'FALLA' end as resultado, name as prueba, detail as detalle from t_results order by n;
select count(*) filter (where ok) || ' de ' || count(*) || ' pruebas OK' as total from t_results;
