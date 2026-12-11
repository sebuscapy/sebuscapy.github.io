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
  select id, 'Analista de compras', 'Compras y logística', 'Ciudad del Este', 'Buscamos analista de compras con experiencia en importación y manejo de proveedores.', 'rrhh@empresa1.com.py', 'published' from companies where owner = auth.uid();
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
  select id, 'Asistente de logística', 'Compras y logística', 'Hernandarias', 'Coordinar despachos, controlar stock y atender a transportistas en el depósito central.', 'rrhh@empresa1.com.py', 'Gs. 4.000.000', 'acepta_extranjeros', now() + interval '200 days' from companies where owner = auth.uid();
insert into jobs (company_id, title, area, city, description, apply_email)
  select id, 'Promotor de ventas', 'Ventas', 'Luque', 'Requisito: curso de capacitación con costo de Gs. 150.000 que se paga antes de la entrevista.', 'rrhh@empresa1.com.py' from companies where owner = auth.uid();
insert into jobs (company_id, title, area, city, description, apply_url, confidential)
  select id, 'Encargado de suministros', 'Compras y logística', 'Ciudad del Este', 'Planificar compras de insumos industriales y negociar con proveedores locales y del exterior.', 'https://empresa1.com.py/empleos', true from companies where owner = auth.uid();
reset role; select t_as('anon');
select t_ok('5. Empresa aprobada: vacancia sin riesgo se publica al instante', (select status = 'published' and published_at is not null from jobs where title = 'Asistente de logística'));
select t_ok('6. Vacancia que menciona cobro queda retenida con la palabra marcada', (select status = 'review' and flags @> array['con costo','se paga antes'] from jobs where title = 'Promotor de ventas'), (select array_to_string(flags, ',') from jobs where title = 'Promotor de ventas'));
select t_ok('7. El vencimiento nunca pasa de 60 días', (select expires_at <= now() + interval '60 days 1 minute' from jobs where title = 'Asistente de logística'));
select t_ok('8. El enlace (slug) se genera sin acentos', (select slug ~ '^asistente-de-logistica-hernandarias-[0-9a-f]{6}$' from jobs where title = 'Asistente de logística'), (select slug from jobs where title = 'Asistente de logística'));

select t_ok('9a. Empresa nueva: la vacancia con link externo pasa por revisión', (select status = 'review' and review_reason = 'link' from jobs where title = 'Encargado de suministros'));
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update jobs set status = 'published' where title = 'Encargado de suministros';
reset role; select t_as('anon');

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
  values ('daily', 'EmpleaPy', 'https://www.empleapy.com/ejemplo', 'Empresa Tres', 'Comprador junior', 'Compras y logística', 'Asunción', 'Resumen propio de una vacancia pública encontrada en la búsqueda diaria.', 'https://www.empleapy.com/ejemplo', 'published');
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

-- Moderación: retirar, corregir y volver a publicar
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000003', 'rrhh@empresa3.com.py', '{"company_name":"Empresa Tres SA","ruc":"80033333-3","city":"Luque","recruiter_name":"Cata","whatsapp":"+595 961 333333"}');
update companies set status = 'approved' where owner = '00000000-0000-0000-0000-000000000003';
set role authenticated; select t_as('00000000-0000-0000-0000-000000000003');
insert into jobs (company_id, title, area, city, description, apply_email)
  select id, 'Cajero de tienda', 'Ventas', 'Luque', 'Atender la caja y cerrar el movimiento diario de la tienda.', 'rrhh@empresa3.com.py' from companies where owner = auth.uid();
select t_as('00000000-0000-0000-0000-00000000000a');
update jobs set status = 'removed' where title = 'Cajero de tienda';
select t_as('00000000-0000-0000-0000-000000000003');
update jobs set status = 'closed' where title = 'Cajero de tienda';
update jobs set status = 'review', expires_at = now() + interval '30 days' where title = 'Cajero de tienda';
select t_ok('33. Una vacancia retirada no vuelve al cerrarla y renovarla', (select status = 'removed' from jobs where title = 'Cajero de tienda'));
insert into jobs (company_id, title, area, city, description, apply_email)
  select id, 'Cajero de tienda corregido', 'Ventas', 'Luque', 'Atender la caja y cerrar el movimiento diario de la tienda.', 'rrhh@empresa3.com.py' from companies where owner = auth.uid();
select t_ok('34. La empresa publica la versión corregida al instante', (select status = 'published' from jobs where title = 'Cajero de tienda corregido'));
select t_as('00000000-0000-0000-0000-00000000000a');
update jobs set status = 'rejected' where title = 'Cajero de tienda';
select t_as('00000000-0000-0000-0000-000000000003');
update jobs set status = 'closed' where title = 'Cajero de tienda';
select t_ok('35. Una vacancia rechazada tampoco cambia de estado', (select status = 'rejected' from jobs where title = 'Cajero de tienda'));
update companies set industry = 'Comercio' where owner = auth.uid();
select t_ok('36. Cambiar otros datos no quita la verificación', (select status = 'approved' from companies where owner = auth.uid()));
update companies set name = 'Banco Conocido SA' where owner = auth.uid();
select t_ok('37. Cambiar el nombre devuelve la empresa a revisión', (select status = 'pending' and not ruc_checked from companies where owner = auth.uid()));
reset role; select t_as('anon');
select t_ok('38. Mientras se revisa, sus vacancias no se ven', (select count(*) = 0 from public_jobs where title = 'Cajero de tienda corregido'));
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update companies set status = 'approved' where owner = '00000000-0000-0000-0000-000000000003';
select t_as('00000000-0000-0000-0000-000000000003');
update companies set ruc = '80044444-4' where owner = auth.uid();
select t_ok('39. Cambiar el RUC también pide revisión', (select status = 'pending' from companies where owner = auth.uid()));
reset role; select t_as('anon');
select t_ok('40. «pixel» y «con costos» no retienen la vacancia', job_flag_words('Diseñador de pixel art con experiencia con costos') = '{}');
select t_ok('41. «pix» y «con costo» siguen marcados', job_flag_words('Enviar un Pix. Curso con costo.') @> array['pix','con costo']);
select t_ok('42. Detecta cobros escritos en portugués', job_flag_words('Precisa pagar o curso e a taxa de inscrição') @> array['pagar o curso','taxa de inscrição']);

-- Suspensiones y apelaciones (empresa 3)
-- Devuelve true si la orden falla
create or replace function t_fails(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return true; end $$;
grant execute on function t_fails(text) to anon, authenticated;

set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update companies set status = 'approved' where owner = '00000000-0000-0000-0000-000000000003';
select t_as('00000000-0000-0000-0000-000000000003');
insert into jobs (company_id, title, area, city, description, apply_email)
  select id, 'Repositor de salón', 'Ventas', 'Luque', 'Reponer productos en las góndolas y controlar vencimientos.', 'rrhh@empresa3.com.py' from companies where owner = auth.uid();
update companies set suspended_until = now() + interval '1 day' where owner = auth.uid();
select t_ok('43. La empresa no puede tocar su propia suspensión', (select suspended_until is null from companies where owner = auth.uid()));
select t_ok('44. La empresa no puede llamar las funciones del administrador', t_fails('select admin_suspend((select id from companies where owner = auth.uid()), 3)') and t_fails('select admin_lift_suspension((select id from companies where owner = auth.uid()))') and t_fails('select admin_answer_appeal(1, true)'));
select t_ok('45. Sin castigo no hay nada que apelar', t_fails($q$select send_appeal(null, 'Quiero apelar sin tener ningún castigo.')$q$));

select t_as('00000000-0000-0000-0000-00000000000a');
select t_ok('46. Solo se aceptan los plazos 3, 7, 15, 30 o definitiva', t_fails($q$select admin_suspend((select id from companies where owner = '00000000-0000-0000-0000-000000000003'), 5)$q$));
update jobs set status = 'removed', admin_note = 'Datos falsos' where title = 'Repositor de salón';
select admin_suspend((select id from companies where owner = '00000000-0000-0000-0000-000000000003'), 7, 'Datos falsos', (select id from jobs where title = 'Repositor de salón'));
select t_ok('47. El administrador suspende por 7 días', (select suspended_until between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute' from companies where owner = '00000000-0000-0000-0000-000000000003'));

select t_as('00000000-0000-0000-0000-000000000003');
select t_ok('48. Suspendida: no puede publicar', t_fails($q$insert into jobs (company_id, title, area, city, description, apply_email) select id, 'Otra vacancia', 'Ventas', 'Luque', 'Atender la caja y cerrar el movimiento diario.', 'rrhh@empresa3.com.py' from companies where owner = auth.uid()$q$));
select t_ok('49. Suspendida: no puede editar lo publicado', t_fails($q$update jobs set title = 'Texto nuevo' where title = 'Cajero de tienda corregido'$q$));
select t_ok('50. La suspensión temporal no saca las demás vacancias', (select count(*) = 1 from public_jobs where title = 'Cajero de tienda corregido'));
update jobs set title = 'Cambiado al cerrar', status = 'closed' where title = 'Cajero de tienda corregido';
select t_ok('51. Suspendida: puede cerrar, sin cambiar el texto', (select status = 'closed' from jobs where title = 'Cajero de tienda corregido'));
update jobs set title = 'Texto cambiado', description = 'Texto cambiado mientras se apela la decisión.' where title = 'Repositor de salón';
select t_ok('52. Una vacancia retirada queda congelada', (select count(*) = 1 from jobs where title = 'Repositor de salón' and status = 'removed'));
select t_ok('53. Una apelación muy corta se rechaza', t_fails($q$select send_appeal(null, 'no')$q$));
select send_appeal(null, 'Los datos son verdaderos, puedo enviar los documentos.');
select t_ok('54. La empresa apela y ve su apelación', (select count(*) = 1 from appeals where status = 'open'));
select t_ok('55. No puede mandar dos apelaciones iguales', t_fails($q$select send_appeal(null, 'Insisto con la misma apelación otra vez.')$q$));
select t_ok('56. La empresa no puede escribir directo en las apelaciones', t_fails($q$update appeals set status = 'accepted'$q$) and t_fails('delete from appeals'));
select t_ok('57. La descarga de datos incluye las apelaciones', (select jsonb_array_length(export_my_data()->'apelaciones') = 1));

select t_as('00000000-0000-0000-0000-000000000001');
select t_ok('58. Otra empresa no ve la apelación', (select count(*) = 0 from appeals));
reset role; select t_as('anon'); set role anon;
select t_ok('59. El público no lee apelaciones ni puede apelar', t_fails('select * from appeals') and t_fails($q$select send_appeal(null, 'Mensaje de alguien sin cuenta en el sitio.')$q$));
reset role;

set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
select admin_answer_appeal((select id from appeals where status = 'open'), true, 'Tenés razón.');
select t_ok('60. Aceptar levanta la suspensión', (select suspended_until is null from companies where owner = '00000000-0000-0000-0000-000000000003'));
select t_ok('61. Aceptar devuelve la vacancia al sitio', (select count(*) = 1 from public_jobs where title = 'Repositor de salón'));

-- Definitiva
select admin_suspend((select id from companies where owner = '00000000-0000-0000-0000-000000000003'), null, 'Estafa');
select t_ok('62. Suspensión definitiva: salen todas sus vacancias', (select count(*) = 0 from public_jobs where title = 'Repositor de salón'));
select t_as('00000000-0000-0000-0000-000000000003');
select send_appeal(null, 'No es una estafa, pido que revisen de nuevo.');
select t_as('00000000-0000-0000-0000-00000000000a');
select admin_answer_appeal((select id from appeals where status = 'open'), false, 'Hay pruebas del cobro.');
select t_as('00000000-0000-0000-0000-000000000003');
select t_ok('63. Negada: no puede volver a apelar la misma suspensión', t_fails($q$select send_appeal(null, 'Vuelvo a pedir que lo revisen, por favor.')$q$));
select t_ok('64. La empresa ve la respuesta', (select count(*) = 1 from appeals where status = 'denied' and response = 'Hay pruebas del cobro.'));
select t_as('00000000-0000-0000-0000-00000000000a');
select admin_suspend((select id from companies where owner = '00000000-0000-0000-0000-000000000003'), 3);
select t_as('00000000-0000-0000-0000-000000000003');
select send_appeal(null, 'Esta es una suspensión nueva y quiero apelarla.');
select t_ok('65. Una suspensión nueva sí se puede apelar', (select count(*) = 1 from appeals where status = 'open'));

-- Plazo cumplido
reset role; select t_as('anon');
update companies set suspended_until = now() - interval '1 minute' where owner = '00000000-0000-0000-0000-000000000003';
set role authenticated; select t_as('00000000-0000-0000-0000-000000000003');
insert into jobs (company_id, title, area, city, description, apply_email)
  select id, 'Chofer de reparto', 'Ventas', 'Luque', 'Repartir pedidos en la ciudad con vehículo de la empresa.', 'rrhh@empresa3.com.py' from companies where owner = auth.uid();
select t_ok('66. Cumplido el plazo, vuelve a publicar sola', (select status = 'published' from jobs where title = 'Chofer de reparto'));

-- Apelar una vacancia retirada, sin suspensión
select t_as('00000000-0000-0000-0000-00000000000a');
update jobs set status = 'removed' where title = 'Chofer de reparto';
select t_as('00000000-0000-0000-0000-000000000003');
select send_appeal((select id from jobs where title = 'Chofer de reparto'), 'La vacancia es real y no cobra nada a nadie.');
select t_ok('67. No puede apelar la vacancia de otra empresa', t_fails($q$select send_appeal('11111111-1111-1111-1111-111111111111', 'Mensaje suficientemente largo para pasar.')$q$));
select t_as('00000000-0000-0000-0000-00000000000a');
select admin_answer_appeal((select id from appeals where status = 'open' and job_id is not null), true);
select t_ok('68. Aceptar la apelación de una vacancia la publica de nuevo', (select status = 'published' from jobs where title = 'Chofer de reparto'));

-- Cuenta no verificada
update companies set status = 'rejected' where owner = '00000000-0000-0000-0000-000000000003';
select admin_lift_suspension((select id from companies where owner = '00000000-0000-0000-0000-000000000003'));
select t_as('00000000-0000-0000-0000-000000000003');
select send_appeal(null, 'Envío el RUC correcto para que puedan verificarlo.');
select t_as('00000000-0000-0000-0000-00000000000a');
select admin_answer_appeal((select id from appeals where status = 'open' and job_id is null and ref is null), true);
select t_ok('69. Aceptar la apelación de una cuenta rechazada la aprueba', (select status = 'approved' from companies where owner = '00000000-0000-0000-0000-000000000003'));
reset role; select t_as('anon');

-- Estadísticas por vacancia (empresa 3 y empresa 1)
set role anon; select t_as('anon');
insert into events (kind, job_id, country) select 'job_view', id, 'PY' from public_jobs where title = 'Repositor de salón';
select set_config('request.headers', '{"cf-ipcountry":"BR"}', false);
insert into events (kind, job_id, country) select 'job_view', id, 'PY' from public_jobs where title = 'Repositor de salón';
insert into events (kind, job_id) select 'apply', id from public_jobs where title = 'Repositor de salón';
select set_config('request.headers', '{"cf-ipcountry":"XX"}', false);
insert into events (kind, job_id, country) select 'job_view', id, 'AR' from public_jobs where title = 'Repositor de salón';
select set_config('request.headers', '', false);
select t_ok('70. Un país inventado se rechaza', t_fails($q$insert into events (kind, country) values ('view', 'Marte')$q$));
select t_ok('71. El público no puede leer estadísticas', t_fails($q$select job_stats(gen_random_uuid())$q$) and t_fails('select * from job_totals()') and t_fails('select site_countries()') and t_fails('select * from events'));
reset role;
set role authenticated; select t_as('00000000-0000-0000-0000-000000000003');
select t_ok('72. La empresa ve lecturas y postulaciones de su vacancia', (select (s->>'views')::int = 3 and (s->>'applies')::int = 1 from job_stats((select id from jobs where title = 'Repositor de salón')) s), (select job_stats((select id from jobs where title = 'Repositor de salón'))::text));
select t_ok('73. El país de la red manda; si no viene, vale el del navegador', (select count(*) = 3 from jsonb_array_elements(job_stats((select id from jobs where title = 'Repositor de salón'))->'countries') c where c->>'country' in ('PY', 'BR', 'AR')));
select t_ok('74. Totales: solo de sus propias vacancias', (select count(*) > 0 and bool_and(job_id in (select id from jobs)) from job_totals()));
select t_ok('75. Una empresa no ve el mapa de todo el sitio', t_fails('select site_countries()'));
create temp table ajeno as select id from jobs where title = 'Repositor de salón';
grant select on ajeno to authenticated;
select t_as('00000000-0000-0000-0000-000000000001');
select t_ok('76. Otra empresa no ve esas estadísticas', t_fails('select job_stats((select id from ajeno))') and (select count(*) = 0 from job_totals() t where t.job_id in (select id from ajeno)));
select t_as('00000000-0000-0000-0000-00000000000a');
select t_ok('77. El administrador ve cualquier vacancia y el mapa del sitio', (select (job_stats((select id from ajeno))->>'views')::int = 3 and jsonb_typeof(site_countries()) = 'array' and (select count(*) from job_totals()) >= 1));
select t_ok('78. Las lecturas de vacancias no inflan las visitas del sitio', (select (admin_stats()->>'views')::int = 1));
reset role; select t_as('anon');

-- Restaurar desde el panel: el administrador devuelve una vacancia retirada
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
create temp table vuelve as select id from jobs where title = 'Repositor de salón';
grant select on vuelve to anon, authenticated;
update jobs set status = 'removed', admin_note = 'prueba' where id = (select id from vuelve);
update jobs set status = 'published', admin_note = null, expires_at = greatest(expires_at, now() + interval '7 days') where id = (select id from vuelve);
select t_ok('79. El administrador restaura una vacancia retirada', (select status = 'published' and admin_note is null from jobs where id = (select id from vuelve)));
update reports set status = 'archived' where job_id = (select id from vuelve) and status = 'open';
reset role; set role anon; select t_as('anon');
select t_ok('80. La vacancia restaurada vuelve a verse en el sitio', (select count(*) = 1 from public_jobs where id = (select id from vuelve)));
reset role; select t_as('anon');

-- Edición de una vacancia por la propia empresa
create temp table antes as select id, slug, expires_at from jobs where title = 'Repositor de salón';
grant select on antes to anon, authenticated;
set role authenticated; select t_as('00000000-0000-0000-0000-000000000003');
update jobs set description = 'Reposición de productos en salón, turno mañana y tarde.', status = 'published' where id = (select id from antes);
select t_ok('81. Al editar el texto de una vacancia publicada vuelve a revisión, con el mismo enlace y vencimiento', (select j.status = 'review' and j.review_reason = 'edit' and j.slug = a.slug and j.expires_at = a.expires_at and j.description like 'Reposición%' from jobs j, antes a where j.id = a.id));
update jobs set review_reason = null, status = 'published' where id = (select id from antes);
select t_ok('99. La empresa no puede saltarse la revisión guardando de nuevo', (select status = 'review' and review_reason = 'edit' from jobs where id = (select id from antes)));
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update jobs set status = 'published' where id = (select id from antes);
select t_ok('101. Cuando el administrador publica, se limpia el motivo', (select status = 'published' and review_reason is null from jobs where id = (select id from antes)));
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-000000000003');
update jobs set modality = 'hibrido', salary_min = 3000000 where id = (select id from antes);
select t_ok('102. Cambiar solo salario o modalidad no pide revisión', (select status = 'published' from jobs where id = (select id from antes)));
update jobs set status = 'closed' where id = (select id from antes);
update jobs set description = 'Texto distinto escrito con la vacancia cerrada.' where id = (select id from antes);
update jobs set status = 'closed' where id = (select id from antes);
update jobs set status = 'review', expires_at = now() + interval '30 days' where id = (select id from antes);
select t_ok('100. Cerrar, cambiar el texto y renovar no se salta la revisión', (select status = 'review' and review_reason = 'edit' from jobs where id = (select id from antes)));
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update jobs set status = 'published' where id = (select id from antes);
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-000000000003');
update jobs set description = 'Para empezar hay que pagar un curso de capacitación obligatorio.' where id = (select id from antes);
select t_ok('82. Si la edición agrega un cobro, vuelve a revisión', (select status = 'review' from jobs where id = (select id from antes)));
reset role; set role anon; select t_as('anon');
select t_ok('83. Mientras está en revisión no se ve en el sitio', (select count(*) = 0 from public_jobs where id = (select id from antes)));
reset role; select t_as('anon');


-- Salario con números
reset role; select t_as('anon');
update companies set status = 'approved', suspended_until = null where owner = '00000000-0000-0000-0000-000000000001';
set role authenticated; select t_as('00000000-0000-0000-0000-000000000001');
insert into jobs (company_id, title, area, city, description, apply_email, salary_min, salary_max, salary_commission, salary)
  select id, 'Sueldo en rango', 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'rrhh@empresa1.com.py', 4000000, 5000000, true, 'Pagar el curso' from companies where owner = auth.uid();
insert into jobs (company_id, title, area, city, description, apply_email, salary_currency, salary_min)
  select id, 'Sueldo en reales', 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'rrhh@empresa1.com.py', 'BRL', 1500.5 from companies where owner = auth.uid();
insert into jobs (company_id, title, area, city, description, apply_email, salary, published_at)
  select id, 'Sueldo vacio', 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'rrhh@empresa1.com.py', 'Se abona Gs. 150.000', '2099-01-01' from companies where owner = auth.uid();
select t_ok('84. Un rango de salario al revés se rechaza', t_fails($q$update jobs set salary_min = 10, salary_max = 5 where title = 'Sueldo vacio'$q$));
update jobs set published_at = '2099-01-01' where title = 'Sueldo vacio';
reset role; select t_as('anon');
select t_ok('85. El texto del salario lo arma la base', (select salary = 'Gs. 4.000.000 a 5.000.000 + comisiones' from jobs where title = 'Sueldo en rango'), (select salary from jobs where title = 'Sueldo en rango'));
select t_ok('86. Moneda en reales y decimales', (select salary = 'Desde R$ 1.500,50' from jobs where title = 'Sueldo en reales'), (select salary from jobs where title = 'Sueldo en reales'));
select t_ok('87. El texto libre en salario se ignora', (select salary is null from jobs where title = 'Sueldo vacio'));
select t_ok('88. La empresa no puede elegir la fecha de publicación', (select status = 'published' and published_at <= now() from jobs where title = 'Sueldo vacio'), (select published_at::text from jobs where title = 'Sueldo vacio'));

-- Filtro de riesgo: variantes que antes pasaban
select t_ok('89. Voseo, P.I.X y Tigo Money', job_flag_words('Tenés que depositá Gs. 100.000 y pagás el curso. Mandá P.I.X o giro Tigo Money.') @> array['depositá','pagás','pix','tigo money','giro tigo'], array_to_string(job_flag_words('Tenés que depositá Gs. 100.000 y pagás el curso. Mandá P.I.X o giro Tigo Money.'), ','));
select t_ok('90. Seña para reservar', job_flag_words('Se requiere SEÑA de Gs. 200.000, enviar por giro.') @> array['seña','por giro']);
select t_ok('91. Espacios dobles y caracteres invisibles', job_flag_words(E'pagar  el\n curso. D​epositar') @> array['pagar el curso','depositar']);
select t_ok('92. Sin acento también cuenta', job_flag_words('DEPOSITO PREVIO e inversion inicial') @> array['depósito previo','inversión inicial']);
select t_ok('93. Textos normales no se retienen', job_flag_words('Manejo de píxeles, lengua de señas y contraseñas. El sueldo se deposita en cuenta. Costo-beneficio y costos. Se pagan horas extras pagas. E-mail y giro comercial.') = '{}', array_to_string(job_flag_words('Manejo de píxeles, lengua de señas y contraseñas. El sueldo se deposita en cuenta. Costo-beneficio y costos. Se pagan horas extras pagas. E-mail y giro comercial.'), ','));

-- Límites
set role anon; select t_as('anon');
select t_ok('94. No se pueden grabar muchas visitas en un envío', t_fails($q$insert into events (kind, page) select 'view', '/' from generate_series(1, 50)$q$));
select t_ok('95. Ni muchas denuncias en un envío', t_fails($q$insert into reports (job_id, reason) select id, 0 from public_jobs, generate_series(1, 3)$q$));
reset role; select t_as('anon');
create temp table lim as select id from jobs where title = 'Sueldo en rango';
grant select on lim to anon, authenticated;
delete from reports; delete from events;
set role anon; select t_as('anon');
select format('insert into reports (job_id, reason) values (%L, 0);', id) from lim, generate_series(1, 25) \gexec
select format('insert into events (kind, job_id) values (%L, %L);', 'job_view', id) from lim, generate_series(1, 510) \gexec
reset role; select t_as('anon');
select t_ok('96. Máximo 20 denuncias abiertas por vacancia al día', (select count(*) = 20 from reports where job_id = (select id from lim)), (select count(*)::text from reports));
select t_ok('97. Máximo 500 visitas por vacancia por hora', (select count(*) = 500 from events where job_id = (select id from lim)), (select count(*)::text from events));
insert into events (kind, page) select 'view', '/' from generate_series(1, 2600);
set role anon; select t_as('anon');
insert into events (kind, page) values ('view', '/tope');
reset role; select t_as('anon');
select t_ok('98. Tope general de visitas por hora', (select count(*) = 0 from events where page = '/tope'));


-- ===== Endurecimiento 10/12/2026 =====
reset role; select t_as('anon');
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000007', 'rrhh@nueva.com.py', '{"company_name":"Empresa Nueva","ruc":"80077777-7","city":"Luque","recruiter_name":"Eva","whatsapp":"+595 981 777777","consent_version":"2026-12-10"}');
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update companies set status = 'approved' where owner = '00000000-0000-0000-0000-000000000007';
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-000000000007');
select t_ok('103. Área inventada se rechaza', t_fails($q$insert into jobs (company_id, title, area, city, description, apply_email) select id, 'Prueba', 'Inventada', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'a@b.com' from companies where owner = auth.uid()$q$));
select t_ok('104. Ciudad inventada se rechaza', t_fails($q$insert into jobs (company_id, title, area, city, description, apply_email) select id, 'Prueba', 'Ventas', 'Narnia', 'Descripcion limpia de la vacancia de prueba.', 'a@b.com' from companies where owner = auth.uid()$q$));
select t_ok('105. Título solo con espacios se rechaza', t_fails($q$insert into jobs (company_id, title, area, city, description, apply_email) select id, '      ', 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'a@b.com' from companies where owner = auth.uid()$q$));
insert into jobs (company_id, title, area, city, description, apply_url) select c.id, 'Link ' || g, 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'https://nueva.com.py/' || g from companies c, generate_series(1, 4) g where c.owner = auth.uid();
select t_ok('106. Las primeras vacancias con link quedan en revisión', (select count(*) = 4 from jobs where title like 'Link %' and status = 'review' and review_reason = 'link'));
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
update jobs set status = 'published' where title in ('Link 1', 'Link 2', 'Link 3');
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-000000000007');
insert into jobs (company_id, title, area, city, description, apply_url) select id, 'Link 5', 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'https://nueva.com.py/5' from companies where owner = auth.uid();
select t_ok('107. Con 3 vacancias publicadas, la siguiente con link sale al instante', (select status = 'published' from jobs where title = 'Link 5'));
select t_ok('108. No entran más de 30 vacancias por día, ni en un solo envío', t_fails($q$insert into jobs (company_id, title, area, city, description, apply_email) select c.id, 'Masiva ' || g, 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'a@b.com' from companies c, generate_series(1, 26) g where c.owner = auth.uid()$q$));
insert into jobs (company_id, title, area, city, description, apply_email) select c.id, 'Tanda ' || g, 'Ventas', 'Luque', 'Descripcion limpia de la vacancia de prueba.', 'a@b.com' from companies c, generate_series(1, 25) g where c.owner = auth.uid();
select t_ok('109. Hasta 30 en el día sí entran', (select count(*) = 30 from jobs where company_id in (select id from companies where owner = auth.uid())));
update companies set created_at = '2000-01-01', consent_version = 'falsa', contact_email = 'otro@x.com' where owner = auth.uid();
select t_ok('110. La empresa no cambia fecha de registro, consentimiento ni correo', (select created_at > now() - interval '1 hour' and consent_version = '2026-12-10' and contact_email = 'rrhh@nueva.com.py' from companies where owner = auth.uid()));
select t_ok('111. La empresa no lee la lista de RUC sancionados', t_fails($q$select * from ruc_blocks$q$));
reset role; select t_as('anon');
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000008', 'rrhh@copia.com.py', '{"company_name":"Copia","ruc":"80077777-7","city":"Luque","recruiter_name":"Eva","whatsapp":"+595 981 888888"}');
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
select t_ok('112. Dos cuentas con el mismo RUC no pueden estar aprobadas', t_fails($q$update companies set status = 'approved' where owner = '00000000-0000-0000-0000-000000000008'$q$));
select admin_suspend((select id from companies where owner = '00000000-0000-0000-0000-000000000007'), 15, 'Cobro a candidatos');
reset role; set role authenticated; select t_as('00000000-0000-0000-0000-000000000007');
select delete_my_account();
reset role; select t_as('anon');
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000009', 'rrhh@vuelta.com.py', '{"company_name":"Otra Vez","ruc":"80077777-7","city":"Luque","recruiter_name":"Eva","whatsapp":"+595 981 999999"}');
select t_ok('113. Una empresa suspendida que borra la cuenta y vuelve sigue suspendida', (select suspended_until > now() + interval '14 days' and suspension_reason = 'Cobro a candidatos' from companies where owner = '00000000-0000-0000-0000-000000000009'));
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
select admin_lift_suspension((select id from companies where owner = '00000000-0000-0000-0000-000000000009'));
reset role; select t_as('anon');
select t_ok('114. Si el administrador levanta la suspensión, se olvida el RUC', (select count(*) = 0 from ruc_blocks where ruc = '80077777-7'));

-- Segundo factor del administrador
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000a', 'unverified');
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
select t_ok('115. Sin factor verificado el administrador sigue entrando', is_admin());
reset role; select t_as('anon');
update auth.mfa_factors set status = 'verified';
set role authenticated; select t_as('00000000-0000-0000-0000-00000000000a');
select t_ok('116. Con segundo factor, la contraseña sola ya no es administrador', not is_admin());
select t_ok('117. Y no lee las empresas ajenas', (select count(*) = 0 from companies));
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}', false);
select t_ok('118. Con el código del celular vuelve a ser administrador', is_admin() and (select count(*) > 0 from companies));
reset role; select t_as('anon');
delete from auth.mfa_factors;
select t_ok('119. La API no conserva permisos de vaciar tablas', (select count(*) = 0 from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER') and table_name in ('admins', 'companies', 'jobs', 'reports', 'events', 'hire_answers', 'appeals', 'cities', 'ruc_blocks', 'public_jobs')));

\pset format aligned
\pset tuples_only off
select n as "#", case when ok then 'OK' else 'FALLA' end as resultado, name as prueba, detail as detalle from t_results order by n;
select count(*) filter (where ok) || ' de ' || count(*) || ' pruebas OK' as total from t_results;
