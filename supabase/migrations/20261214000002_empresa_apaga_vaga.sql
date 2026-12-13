-- A empresa pode apagar de vez uma vaga própria (14/12/2026).
-- Não pode apagar vaga com denúncia, recurso aberto, ou que a moderação recusou ou retirou:
-- apagar faria sumir a prova. Nesses casos a empresa pode só fechar a vaga.
create or replace function delete_my_job(p_job uuid) returns text
language plpgsql security definer set search_path = public as $$
declare j record;
begin
  select jb.id, jb.status::text as status into j
  from jobs jb join companies c on c.id = jb.company_id
  where jb.id = p_job and c.owner = auth.uid();
  if j.id is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  if j.status in ('rejected', 'removed') then return 'moderada'; end if;
  if exists (select 1 from reports r where r.job_id = p_job) then return 'denunciada'; end if;
  if exists (select 1 from appeals a where a.job_id = p_job and a.status = 'open') then return 'recurso'; end if;
  delete from jobs where id = p_job;
  return 'ok';
end $$;
revoke execute on function delete_my_job(uuid) from public, anon;
grant execute on function delete_my_job(uuid) to authenticated;
