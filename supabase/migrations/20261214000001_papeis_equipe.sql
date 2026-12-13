-- Tipos de conta (14/12/2026)
--   superadmin: dono do site. Tudo, inclusive a equipe e os outros superadministradores.
--   admin:      modera vagas e empresas (aprovar, suspender, recursos) e cuida das contas das empresas.
--   analista:   vê o painel e modera vagas e denúncias; não mexe em empresas, contas nem equipe.
--   empresa:    conta dona de uma linha em companies (sem mudança).
-- Com o segundo fator ativo, o papel só vale depois do código do celular (aal2), como antes.

alter table admins add column if not exists role text not null default 'admin';
alter table admins drop constraint if exists admins_role_check;
alter table admins add constraint admins_role_check check (role in ('superadmin', 'admin', 'analista'));
alter table admins add column if not exists created_at timestamptz not null default now();
alter table admins add column if not exists created_by uuid;
update admins set role = 'superadmin' where user_id = (select id from auth.users where email = 'wadbl@ymail.com');

-- Convites: o superadmin convida por e-mail; o papel é dado quando a pessoa entra com esse e-mail confirmado.
create table if not exists staff_invites (
  email text primary key check (email = lower(email)),
  role text not null check (role in ('superadmin', 'admin', 'analista')),
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table staff_invites enable row level security;
revoke all on staff_invites from anon, authenticated;

create or replace function staff_role() returns text
language sql stable security definer set search_path = public as $$
  select a.role from admins a
  where a.user_id = auth.uid()
    and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
         or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'));
$$;
-- Qualquer pessoa da equipe (mantém o que já existia: painel, moderação de vagas e denúncias)
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$ select staff_role() is not null $$;
create or replace function is_manager() returns boolean
language sql stable security definer set search_path = public as $$ select staff_role() in ('superadmin', 'admin') $$;
create or replace function is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$ select staff_role() = 'superadmin' $$;
create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$ select staff_role() $$;

-- Empresas: só superadmin e admin alteram ou apagam (analista só vê)
drop policy if exists companies_owner_update on companies;
create policy companies_owner_update on companies for update using (owner = auth.uid() or is_manager());
drop policy if exists companies_admin_delete on companies;
create policy companies_admin_delete on companies for delete using (is_manager());

-- Suspensões e recursos: só superadmin e admin
do $$
declare f text; d text;
begin
  foreach f in array array['admin_suspend', 'admin_lift_suspension', 'admin_answer_appeal'] loop
    for d in select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = f loop
      execute replace(d, 'if not is_admin() then', 'if not is_manager() then');
    end loop;
  end loop;
end $$;

-- ---------- Contas (todas as pessoas com login) ----------
create or replace function admin_accounts()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean,
               has_2fa boolean, blocked boolean, staff_role text, company_id uuid, company_name text, company_status text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select u.id, u.email::text, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null,
         exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
         coalesce(u.banned_until > now(), false), a.role, c.id, c.name, c.status::text
  from auth.users u
  left join admins a on a.user_id = u.id
  left join companies c on c.owner = u.id
  order by u.created_at desc;
end $$;

-- Quem pode agir sobre a conta p_user: superadmin sobre qualquer outra; admin só sobre contas que não são da equipe.
create or replace function can_manage_account(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_user = auth.uid() then false
    when is_superadmin() then true
    when is_manager() then not exists (select 1 from admins where user_id = p_user)
    else false end;
$$;

-- Tira o código do celular (perda do aplicativo). O superadmin pode fazer isso também na própria conta.
create or replace function admin_reset_2fa(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (can_manage_account(p_user) or (p_user = auth.uid() and is_superadmin())) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  delete from auth.mfa_factors where user_id = p_user;
end $$;

create or replace function admin_confirm_email(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_account(p_user) then raise exception 'No autorizado' using errcode = '42501'; end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = p_user;
end $$;

create or replace function admin_block_account(p_user uuid, p_block boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_account(p_user) then raise exception 'No autorizado' using errcode = '42501'; end if;
  update auth.users set banned_until = case when p_block then 'infinity'::timestamptz else null end where id = p_user;
end $$;

-- Apagar a conta (e, em cascata, a empresa e as vagas dela): só o superadmin, nunca uma conta da equipe.
create or replace function admin_delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_superadmin() or p_user = auth.uid() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if exists (select 1 from admins where user_id = p_user) then
    raise exception 'Tire a pessoa da equipe antes de apagar a conta' using errcode = 'P0001';
  end if;
  delete from auth.users where id = p_user;
end $$;

-- ---------- Equipe ----------
create or replace function staff_list()
returns table (user_id uuid, email text, role text, has_2fa boolean, last_sign_in_at timestamptz, pending boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select a.user_id, u.email::text, a.role, exists (select 1 from auth.mfa_factors f where f.user_id = a.user_id and f.status = 'verified'),
         u.last_sign_in_at, false
  from admins a join auth.users u on u.id = a.user_id
  union all
  select null, i.email, i.role, false, null, true from staff_invites i
  order by 6, 3, 2;
end $$;

create or replace function staff_set(p_email text, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid; e text := lower(btrim(p_email));
begin
  if not is_superadmin() then raise exception 'Solo el superadministrador gestiona el equipo' using errcode = '42501'; end if;
  if p_role not in ('superadmin', 'admin', 'analista') then raise exception 'Papel inválido' using errcode = 'P0001'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Correo inválido' using errcode = 'P0001'; end if;
  select id into uid from auth.users where lower(email) = e;
  if uid is null then
    insert into staff_invites (email, role, created_by) values (e, p_role, auth.uid())
    on conflict (email) do update set role = excluded.role, created_by = excluded.created_by, created_at = now();
    return 'convite';
  end if;
  if uid = auth.uid() and p_role <> 'superadmin' and (select count(*) from admins where role = 'superadmin') <= 1 then
    raise exception 'Tem que existir pelo menos um superadministrador' using errcode = 'P0001';
  end if;
  insert into admins (user_id, role, created_by) values (uid, p_role, auth.uid())
  on conflict (user_id) do update set role = excluded.role;
  delete from staff_invites where email = e;
  return 'ok';
end $$;

create or replace function staff_remove(p_user uuid, p_email text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_superadmin() then raise exception 'Solo el superadministrador gestiona el equipo' using errcode = '42501'; end if;
  if p_user is null then delete from staff_invites where email = lower(btrim(p_email)); return; end if;
  if (select role from admins where user_id = p_user) = 'superadmin' and (select count(*) from admins where role = 'superadmin') <= 1 then
    raise exception 'Tem que existir pelo menos um superadministrador' using errcode = 'P0001';
  end if;
  delete from admins where user_id = p_user;
end $$;

-- A pessoa convidada, ao entrar com o e-mail confirmado, recebe o papel.
create or replace function claim_staff_invite() returns text
language plpgsql security definer set search_path = public as $$
declare e text; r text;
begin
  select lower(email) into e from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if e is null then return null; end if;
  select role into r from staff_invites where email = e;
  if r is null then return null; end if;
  insert into admins (user_id, role, created_by) select auth.uid(), r, i.created_by from staff_invites i where i.email = e
  on conflict (user_id) do update set role = excluded.role;
  delete from staff_invites where email = e;
  return r;
end $$;

revoke execute on function staff_role(), my_role(), admin_accounts(), can_manage_account(uuid),
  admin_reset_2fa(uuid), admin_confirm_email(uuid), admin_block_account(uuid, boolean), admin_delete_account(uuid),
  staff_list(), staff_set(text, text), staff_remove(uuid, text), claim_staff_invite() from public, anon;
grant execute on function my_role(), admin_accounts(), admin_reset_2fa(uuid), admin_confirm_email(uuid), admin_block_account(uuid, boolean),
  admin_delete_account(uuid), staff_list(), staff_set(text, text), staff_remove(uuid, text), claim_staff_invite() to authenticated;
grant execute on function staff_role(), can_manage_account(uuid) to authenticated;
-- is_manager() e is_superadmin() ficam abertas (respondem false sem login): as regras de acesso das tabelas as chamam.
