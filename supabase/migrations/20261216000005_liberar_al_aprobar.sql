-- Al aprobar una cuenta salen las vacancias que solo esperaban eso (15/12/2026), como promete el sitio.
-- Siguen en revisión las que mencionan cobros o trabajo en el exterior, las de link externo y las editadas.
-- No aplica a las cuentas que se aprueban solas (auto_hold): ahí el equipo revisa primero una vacancia.
create or replace function companies_liberar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.auto_hold or new.suspended_until > now() then return null; end if;
  -- Una cuenta que volvió a análisis puede tener vacancias marcadas como «primera»: la persona ya miró la empresa.
  update jobs set review_reason = case when apply_url is not null then 'link' end
  where company_id = new.id and status = 'review' and review_reason = 'first';
  update jobs set status = 'published'
  where company_id = new.id and status = 'review' and review_reason is null
    and cardinality(flags) = 0 and expires_at > now();
  return null;
end $$;
revoke execute on function companies_liberar() from public, anon, authenticated;
drop trigger if exists companies_liberar on companies;
create trigger companies_liberar after update on companies
for each row when (new.status = 'approved' and old.status is distinct from 'approved') execute function companies_liberar();
