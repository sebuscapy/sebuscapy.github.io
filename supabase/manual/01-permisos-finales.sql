-- Se Busca PY: un último paso que Supabase pide confirmar a mano.
-- Ya aplicado en el proyecto el 09/12/2026. Solo hace falta repetirlo si se crea un proyecto nuevo.

-- 1. Permite que una empresa elimine su propia cuenta (empresa + vacancias + usuario)
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- 2. Cierra las funciones internas para que nadie las llame desde fuera
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public_counts() to anon, authenticated;
grant execute on function is_admin(), export_my_data(), delete_my_account(), admin_stats(int), admin_reports(), my_job_clicks() to authenticated;
grant execute on function job_flag_words(text), slugify(text) to anon, authenticated;
-- expire_jobs() no se expone: lo ejecuta pg_cron cada hora (ver migración schedule_expire_jobs)
