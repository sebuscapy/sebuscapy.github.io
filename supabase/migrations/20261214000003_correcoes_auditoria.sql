-- Correções da auditoria (14/12/2026)

-- 1) Código do celular obrigatório para toda a equipe: o papel só vale depois do código (aal2).
--    Quem está na equipe e ainda não ativou o código vê, no painel, a tela para ativar.
create or replace function staff_role() returns text
language sql stable security definer set search_path = public as $$
  select a.role from admins a
  where a.user_id = auth.uid() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
-- Papel da pessoa na equipe mesmo antes do código: só para o painel saber que deve pedir a ativação.
create or replace function my_staff_membership() returns text
language sql stable security definer set search_path = public as $$
  select role from admins where user_id = auth.uid();
$$;
revoke execute on function my_staff_membership() from public, anon;
grant execute on function my_staff_membership() to authenticated;

-- 2) e 4) Empresas: só superadmin e administrador passam por cima das regras (o analista não);
--    trocar o site da empresa volta a conta para aprovação, como nome e RUC.
create or replace function companies_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_manager() or auth.uid() is null then
    if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
      new.approved_at := now();
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.ruc_checked := false;
    new.admin_note := null;
    new.approved_at := null;
    new.owner := auth.uid();
    new.suspended_until := null;
    new.suspended_at := null;
    new.suspension_reason := null;
    new.suspended_job_id := null;
  else
    new.status := old.status;
    new.ruc_checked := old.ruc_checked;
    new.admin_note := old.admin_note;
    new.approved_at := old.approved_at;
    new.owner := old.owner;
    new.consent_at := old.consent_at;
    new.suspended_until := old.suspended_until;
    new.suspended_at := old.suspended_at;
    new.suspension_reason := old.suspension_reason;
    new.suspended_job_id := old.suspended_job_id;
    if old.status = 'approved' and (new.name is distinct from old.name or new.ruc is distinct from old.ruc
                                    or new.website is distinct from old.website) then
      new.status := 'pending';
      new.ruc_checked := false;
      new.approved_at := null;
    end if;
  end if;
  return new;
end;
$$;

create or replace function companies_lock_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (is_manager() or auth.uid() is null) then
    new.created_at := old.created_at;
    new.consent_version := old.consent_version;
    new.contact_email := old.contact_email;
  end if;
  return new;
end;
$$;

-- 5) Denúncias: sem teto geral por hora (um ataque podia gastar o teto e barrar denúncias verdadeiras).
--    Fica o teto de 20 por vaga por dia: o total continua limitado e uma vaga não bloqueia as outras.
create or replace function limit_public_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  marca text := statement_timestamp()::text;
begin
  -- Solo frena a visitantes y cuentas del sitio; las tareas internas no tienen límite.
  if coalesce(current_setting('role', true), '') not in ('anon', 'authenticated') then
    return new;
  end if;
  if current_setting('sebusca.' || tg_table_name, true) = marca then
    raise exception 'Un registro por envío' using errcode = 'P0001';
  end if;
  perform set_config('sebusca.' || tg_table_name, marca, true);

  if tg_table_name = 'events' then
    if new.job_id is not null and (select count(*) from events
         where job_id = new.job_id and kind = new.kind and created_at > now() - interval '1 hour') >= 500 then
      return null;
    end if;
    if (select count(*) from events where created_at > now() - interval '1 hour') >= 3000 then
      return null;
    end if;
  else
    if (select count(*) from reports
         where job_id = new.job_id and status = 'open' and created_at > now() - interval '1 day') >= 20 then
      return null;
    end if;
  end if;
  return new;
end;
$$;
