-- Imitação mínima do ambiente do Supabase para testar as migrações localmente.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role owner login password 'teste' bypassrls createrole;   -- faz o papel do «postgres» do Supabase (não é superusuário)
    grant anon, authenticated, service_role to owner;
  end if;
end $$;
alter schema public owner to owner;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text, encrypted_password text,
  email_confirmed_at timestamptz, confirmation_sent_at timestamptz, raw_user_meta_data jsonb default '{}',
  created_at timestamptz default now(), last_sign_in_at timestamptz, banned_until timestamptz, deleted_at timestamptz);
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade,
  factor_type text default 'totp', status text, friendly_name text, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'sub', '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
grant usage on schema auth to anon, authenticated, service_role, owner;
grant all on all tables in schema auth to owner;
grant execute on all functions in schema auth to anon, authenticated, service_role, owner;

create schema cron; create table cron.job (jobid bigserial, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
create table cron.job_run_details (jobid bigint, status text, start_time timestamptz);
grant usage on schema cron to owner; grant all on all tables in schema cron to owner; grant all on all sequences in schema cron to owner; grant execute on all functions in schema cron to owner;

create schema net; create table net.chamadas (id bigserial, url text, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ insert into net.chamadas (url, body, headers) values (url, body, headers) returning id $$;
create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ insert into net.chamadas (url, headers) values (url, headers) returning id $$;
create table net._http_response (id bigint, status_code int, timed_out boolean, error_msg text, created timestamptz default now());
grant usage on schema net to owner; grant all on all tables in schema net to owner; grant all on all sequences in schema net to owner; grant execute on all functions in schema net to owner;

create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('github_agendador', 'token-falso');
grant usage on schema vault to owner; grant select on vault.decrypted_secrets to owner;

-- Privilégios padrão do Supabase no esquema public (as migrações depois restringem).
alter default privileges for role owner in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role owner in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role owner in schema public grant execute on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
