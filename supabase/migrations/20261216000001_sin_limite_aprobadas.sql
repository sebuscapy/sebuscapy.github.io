-- Sin límite diario para empresas aprobadas (15/12/2026): publican todas las vacancias que quieran.
-- Mientras la cuenta no está aprobada sigue el tope de 30 por día, para que nadie llene la cola de revisión.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.jobs_before_write'::regproc) into d;
  n := replace(d,
    'if tg_op = ''INSERT'' and (select count(*) from jobs where company_id = new.company_id and created_at > now() - interval ''1 day'') >= 30 then',
    'if tg_op = ''INSERT'' and comp.status is distinct from ''approved'' and (select count(*) from jobs where company_id = new.company_id and created_at > now() - interval ''1 day'') >= 30 then');
  if n = d then raise exception 'jobs_before_write: no se encontró el límite diario a actualizar'; end if;
  execute n;
end $$;
