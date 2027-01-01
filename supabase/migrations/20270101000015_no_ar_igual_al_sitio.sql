-- «No ar» en el panel, el informe y el resumen semanal = lo que de verdad muestra el sitio (vista public_jobs).
-- Antes contaban también las vacancias de empresas rechazadas o bloqueadas, que el sitio ya no muestra.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_relatorio(integer)'::regprocedure);
  n := replace(d, $q$(j.status = 'published' and j.expires_at > now()) no_ar$q$, $q$exists (select 1 from public_jobs p where p.id = j.id) no_ar$q$);
  if n = d then raise exception 'admin_relatorio: no se encontró no_ar'; end if; d := n;
  n := replace(d, $q$from jobs where status = 'published' and expires_at > now() and expires_at <= now() + interval '3 days'$q$, $q$from public_jobs where expires_at <= now() + interval '3 days'$q$);
  if n = d then raise exception 'admin_relatorio: no se encontró vencem_3d'; end if; d := n;
  n := replace(d, $q$count(j.id) filter (where j.status = 'published') no_ar$q$, $q$count(j.id) filter (where exists (select 1 from public_jobs p where p.id = j.id)) no_ar$q$);
  if n = d then raise exception 'admin_relatorio: no se encontró no_ar por empresa'; end if;
  execute n;

  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'resumo_semana' and p.pronamespace = 'agendador'::regnamespace;
  n := replace(d, $q$from public.jobs where status = 'published' and expires_at > now()$q$, $q$from public.public_jobs where true$q$);
  if n = d then raise exception 'resumo_semana: no se encontró no_ar'; end if;
  execute n;
end $$;

-- Direcciones nuevas sin doble guion cuando el título se corta («…-de-la-ciudad--01060e»). Las que ya existen no cambian.
do $$
declare d text := pg_get_functiondef('public.jobs_before_write()'::regprocedure); n text;
begin
  n := replace(d, $q$left(slugify(new.title || '-' || new.city), 70) || '-'$q$, $q$rtrim(left(slugify(new.title || '-' || new.city), 70), '-') || '-'$q$);
  if n = d then raise exception 'jobs_before_write: no se encontró el slug'; end if;
  execute n;
end $$;
