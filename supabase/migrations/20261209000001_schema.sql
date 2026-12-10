-- Se Busca PY: esquema principal
-- Ejecutar en el editor SQL de Supabase (o con `supabase db push`).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------
create type company_status as enum ('pending', 'approved', 'rejected', 'blocked');
create type job_status     as enum ('review', 'published', 'rejected', 'removed', 'expired', 'closed');
create type job_source     as enum ('company', 'daily');
create type job_modality   as enum ('presencial', 'hibrido', 'remoto');
create type job_documents  as enum ('acepta_extranjeros', 'ayuda_tramites', 'cedula_py', 'no_especifica');
create type event_kind     as enum ('view', 'apply', 'share_whatsapp', 'copy_link');
create type hire_answer    as enum ('si', 'no', 'aun');

-- ---------------------------------------------------------------
-- Administradores (Willian). Se agrega a mano: insert into admins values ('<uuid>');
-- ---------------------------------------------------------------
create table admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------
-- Empresas: una por cuenta de reclutador
-- ---------------------------------------------------------------
create table companies (
  id              uuid primary key default gen_random_uuid(),
  owner           uuid not null unique references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 120),
  ruc             text not null check (ruc ~ '^[0-9]{3,10}-[0-9]$'),
  city            text not null check (char_length(city) between 2 and 80),
  website         text check (website is null or website ~* '^https?://'),
  industry        text check (industry is null or char_length(industry) <= 80),
  recruiter_name  text not null check (char_length(recruiter_name) between 2 and 120),
  contact_email   text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  whatsapp        text not null check (whatsapp ~ '^\+?[0-9 ()-]{8,20}$'),
  status          company_status not null default 'pending',
  ruc_checked     boolean not null default false,
  admin_note      text,
  consent_version text not null default '2026-12-09',
  consent_at      timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  approved_at     timestamptz
);

-- ---------------------------------------------------------------
-- Vacancias
-- ---------------------------------------------------------------
create table jobs (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  company_id    uuid references companies (id) on delete cascade,
  source        job_source not null default 'company',
  source_name   text,                         -- para vacancias de la búsqueda diaria (EmpleaPy, LinkedIn...)
  source_url    text check (source_url is null or source_url ~* '^https?://'),
  source_company text,                        -- nombre de la empresa cuando la vacancia viene de otra fuente
  title         text not null check (char_length(title) between 3 and 120),
  area          text not null check (char_length(area) between 2 and 60),
  city          text not null check (char_length(city) between 2 and 80),
  department    text,
  modality      job_modality not null default 'presencial',
  description   text not null check (char_length(description) between 20 and 6000),
  requirements  text check (requirements is null or char_length(requirements) <= 4000),
  salary        text check (salary is null or char_length(salary) <= 80),
  documents     job_documents not null default 'no_especifica',
  wants_portuguese boolean not null default false,
  apply_url     text check (apply_url is null or apply_url ~* '^https?://'),
  apply_email   text check (apply_email is null or apply_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  confidential  boolean not null default false,
  status        job_status not null default 'review',
  flags         text[] not null default '{}',
  admin_note    text,
  expires_at    timestamptz not null default (now() + interval '30 days'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  published_at  timestamptz,
  constraint apply_contact check (apply_url is not null or apply_email is not null),
  constraint owner_or_daily check (company_id is not null or source = 'daily')
);
create index jobs_public_idx on jobs (status, expires_at desc);
create index jobs_company_idx on jobs (company_id);
create index jobs_city_idx on jobs (city);

-- ---------------------------------------------------------------
-- Denuncias (anónimas), eventos (sin datos personales) y respuestas de contratación
-- ---------------------------------------------------------------
create table reports (
  id         bigint generated always as identity primary key,
  job_id     uuid not null references jobs (id) on delete cascade,
  reason     smallint not null check (reason between 0 and 4),
  details    text check (details is null or char_length(details) <= 1000),
  status     text not null default 'open' check (status in ('open', 'archived')),
  created_at timestamptz not null default now()
);
create index reports_job_idx on reports (job_id, status);

create table events (
  id         bigint generated always as identity primary key,
  kind       event_kind not null,
  job_id     uuid references jobs (id) on delete set null,
  page       text check (page is null or char_length(page) <= 200),
  source     text check (source is null or source in ('google', 'whatsapp', 'facebook', 'instagram', 'linkedin', 'directo', 'otros')),
  created_at timestamptz not null default now()
);
create index events_kind_idx on events (kind, created_at);

create table hire_answers (
  job_id      uuid primary key references jobs (id) on delete cascade,
  answer      hire_answer not null,
  answered_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Reglas automáticas
-- ---------------------------------------------------------------

-- Palabras que mandan una vacancia a revisión manual (cobros, trabajo en el exterior).
create or replace function job_flag_words(t text) returns text[]
language sql immutable as $$
  select coalesce(array_agg(w order by w), '{}')
  from unnest(array[
    'tiene un costo', 'con costo', 'costo de inscripción', 'costo de inscripcion', 'se paga antes', 'se abona', 'abonar',
    'pagar un curso', 'pagar el curso', 'pagar la capacitación', 'pagar la capacitacion', 'pagar el uniforme', 'pagar la inscripción', 'pagar la inscripcion',
    'depositar', 'depósito previo', 'deposito previo', 'depósito de garantía', 'deposito de garantia',
    'inversión inicial', 'inversion inicial', 'transferencia bancaria', 'pix', 'curso obligatorio', 'kit de trabajo', 'kit de inicio',
    'alojamiento incluido', 'pasaje incluido', 'pasajes incluidos', 'trabajo en el exterior', 'viaje inmediato'
  ]) as w
  where lower(coalesce(t, '')) like '%' || w || '%';
$$;

create or replace function slugify(t text) returns text
language sql immutable as $$
  select trim(both '-' from regexp_replace(
           lower(translate(t, 'áéíóúüñÁÉÍÓÚÜÑçÇãõÃÕâêôÂÊÔàÀ', 'aeiouunaeiouuncCaoAOaeoAEOaA')),
           '[^a-z0-9]+', '-', 'g'));
$$;

create or replace function jobs_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  comp companies;
  admin boolean := is_admin();
begin
  -- Normalizaciones
  if tg_op = 'INSERT' then
    new.slug := left(slugify(new.title || '-' || new.city), 70) || '-' || substr(replace(new.id::text, '-', ''), 1, 6);
    new.created_at := now();
  else
    new.slug := old.slug;           -- el enlace nunca cambia
    new.created_at := old.created_at;
    new.company_id := old.company_id;
  end if;
  new.updated_at := now();
  if new.expires_at > now() + interval '60 days' then
    new.expires_at := now() + interval '60 days';
  end if;

  new.flags := job_flag_words(coalesce(new.title, '') || ' ' || coalesce(new.description, '') || ' ' || coalesce(new.requirements, '') || ' ' || coalesce(new.city, ''));

  if admin or auth.uid() is null then
    -- Administrador o tareas automáticas (service role): pueden fijar el estado.
    if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
      new.published_at := now();
    end if;
    return new;
  end if;

  -- Empresa: solo sobre su propia cuenta y nunca elige el estado libremente.
  select * into comp from companies where id = new.company_id and owner = auth.uid();
  if comp.id is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  new.source := 'company';
  new.source_name := null;
  new.source_url := null;
  new.source_company := null;
  new.admin_note := case when tg_op = 'UPDATE' then old.admin_note else null end;

  if tg_op = 'UPDATE' then
    -- La empresa puede cerrar su vacancia o renovarla; lo demás lo decide el sistema.
    if new.status = 'closed' then
      return new;
    end if;
    if old.status in ('rejected', 'removed') then
      new.status := old.status;
      return new;
    end if;
  end if;

  if comp.status = 'approved' and cardinality(new.flags) = 0 then
    new.status := 'published';
    if tg_op = 'INSERT' or old.status <> 'published' then
      new.published_at := now();
    end if;
  else
    new.status := 'review';
  end if;
  return new;
end;
$$;

create trigger jobs_before_write before insert or update on jobs
for each row execute function jobs_before_write();

-- La empresa no puede aprobarse a sí misma.
create or replace function companies_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_admin() or auth.uid() is null then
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
  else
    new.status := old.status;
    new.ruc_checked := old.ruc_checked;
    new.admin_note := old.admin_note;
    new.approved_at := old.approved_at;
    new.owner := old.owner;
    new.consent_at := old.consent_at;
  end if;
  return new;
end;
$$;

create trigger companies_before_write before insert or update on companies
for each row execute function companies_before_write();

-- Al confirmar el registro, la empresa se crea con los datos que la persona envió en el formulario.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := new.raw_user_meta_data;
begin
  if m ? 'company_name' then
    insert into companies (owner, name, ruc, city, website, industry, recruiter_name, contact_email, whatsapp, consent_version)
    values (
      new.id,
      m->>'company_name', m->>'ruc', m->>'city', nullif(m->>'website', ''), nullif(m->>'industry', ''),
      m->>'recruiter_name', new.email, m->>'whatsapp', coalesce(m->>'consent_version', '2026-12-09')
    );
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();

-- ---------------------------------------------------------------
-- Vista pública: lo único que ve un candidato
-- ---------------------------------------------------------------
create or replace view public_jobs as
select
  j.id, j.slug, j.title, j.area, j.city, j.department, j.modality, j.description, j.requirements,
  j.salary, j.documents, j.wants_portuguese, j.apply_url, j.apply_email, j.confidential,
  j.source, j.source_name, j.source_url, j.expires_at, j.published_at,
  case
    when j.confidential then null
    when j.source = 'daily' then j.source_company
    else c.name
  end as company_name,
  case when j.source = 'company' then c.industry end as company_industry,
  case when j.source = 'company' and not j.confidential then c.website end as company_website,
  (j.source = 'company') as verified
from jobs j
left join companies c on c.id = j.company_id
where j.status = 'published'
  and j.expires_at > now()
  and (j.company_id is null or c.status = 'approved');

-- ---------------------------------------------------------------
-- Seguridad por filas (RLS)
-- ---------------------------------------------------------------
alter table admins       enable row level security;
alter table companies    enable row level security;
alter table jobs         enable row level security;
alter table reports      enable row level security;
alter table events       enable row level security;
alter table hire_answers enable row level security;

create policy admins_self on admins for select using (user_id = auth.uid());

create policy companies_owner_select on companies for select using (owner = auth.uid() or is_admin());
create policy companies_owner_insert on companies for insert with check (owner = auth.uid());
create policy companies_owner_update on companies for update using (owner = auth.uid() or is_admin());
create policy companies_admin_delete on companies for delete using (is_admin());

create policy jobs_owner_select on jobs for select
  using (is_admin() or company_id in (select id from companies where owner = auth.uid()));
create policy jobs_owner_insert on jobs for insert
  with check (is_admin() or company_id in (select id from companies where owner = auth.uid()));
create policy jobs_owner_update on jobs for update
  using (is_admin() or company_id in (select id from companies where owner = auth.uid()));
create policy jobs_admin_delete on jobs for delete using (is_admin());

create policy reports_anyone_insert on reports for insert with check (status = 'open');
create policy reports_admin_select on reports for select using (is_admin());
create policy reports_admin_update on reports for update using (is_admin());

create policy events_anyone_insert on events for insert with check (true);
create policy events_admin_select on events for select using (is_admin());

create policy hire_owner_all on hire_answers for all
  using (is_admin() or job_id in (select j.id from jobs j join companies c on c.id = j.company_id where c.owner = auth.uid()))
  with check (job_id in (select j.id from jobs j join companies c on c.id = j.company_id where c.owner = auth.uid()));

-- Permisos de tabla (Supabase usa los roles anon y authenticated)
revoke all on all tables in schema public from anon, authenticated;
grant select on public_jobs to anon, authenticated;
grant insert (job_id, reason, details) on reports to anon, authenticated;
grant insert (kind, job_id, page, source) on events to anon, authenticated;
grant select, insert, update on companies to authenticated;
grant select, insert, update on jobs to authenticated;
grant select, insert, update on hire_answers to authenticated;
grant select on admins to authenticated;
grant select, update on reports to authenticated;
grant select on events to authenticated;
grant delete on companies, jobs to authenticated;

-- ---------------------------------------------------------------
-- Funciones para el panel
-- ---------------------------------------------------------------

-- Conteos públicos por ciudad y por área (para "[N] vacancias")
create or replace function public_counts() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'total', (select count(*) from public_jobs),
    'cities', coalesce((select jsonb_object_agg(city, n) from (select city, count(*) n from public_jobs group by city) x), '{}'),
    'areas',  coalesce((select jsonb_object_agg(area, n) from (select area, count(*) n from public_jobs group by area) y), '{}')
  );
$$;
grant execute on function public_counts() to anon, authenticated;

-- Descargar mis datos
create or replace function export_my_data() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'empresa', (select to_jsonb(c) from companies c where c.owner = auth.uid()),
    'vacancias', coalesce((select jsonb_agg(to_jsonb(j)) from jobs j join companies c on c.id = j.company_id where c.owner = auth.uid()), '[]'),
    'exportado', now()
  );
$$;
grant execute on function export_my_data() to authenticated;

-- Eliminar mi cuenta (empresa, vacancias y usuario)
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;
grant execute on function delete_my_account() to authenticated;

-- Estadísticas del test (solo administrador)
create or replace function admin_stats(days int default 90) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => days);
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'views',      (select count(*) from events where kind = 'view' and created_at >= since),
    'applies',    (select count(*) from events where kind = 'apply' and created_at >= since),
    'shares',     (select count(*) from events where kind in ('share_whatsapp', 'copy_link') and created_at >= since),
    'jobs_company', (select count(*) from jobs where source = 'company' and published_at >= since),
    'jobs_daily',   (select count(*) from jobs where source = 'daily' and published_at >= since),
    'companies',    (select count(*) from companies),
    'companies_approved', (select count(*) from companies where status = 'approved'),
    'reports',      (select count(*) from reports where created_at >= since),
    'removed',      (select count(*) from jobs where status = 'removed' and updated_at >= since),
    'hires', coalesce((select jsonb_object_agg(answer, n) from (select answer, count(*) n from hire_answers group by answer) h), '{}'),
    'by_city', coalesce((select jsonb_agg(x) from (select j.city, count(*) n from events e join jobs j on j.id = e.job_id where e.kind = 'apply' and e.created_at >= since group by j.city order by n desc limit 8) x), '[]'),
    'by_source', coalesce((select jsonb_agg(x) from (select coalesce(source, 'directo') as source, count(*) n from events where kind = 'view' and created_at >= since group by 1 order by n desc) x), '[]'),
    'first_event', (select min(created_at) from events)
  );
end;
$$;
grant execute on function admin_stats(int) to authenticated;

-- Denuncias agrupadas por vacancia (solo administrador)
create or replace function admin_reports() returns table (
  job_id uuid, title text, company text, slug text, total bigint, top_reason smallint, first_at timestamptz, last_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
    select r.job_id, j.title, coalesce(c.name, j.source_company), j.slug, count(*),
           mode() within group (order by r.reason), min(r.created_at), max(r.created_at)
    from reports r join jobs j on j.id = r.job_id left join companies c on c.id = j.company_id
    where r.status = 'open'
    group by r.job_id, j.title, c.name, j.source_company, j.slug
    order by count(*) desc, max(r.created_at) desc;
end;
$$;
grant execute on function admin_reports() to authenticated;

-- Vencimiento: marca como vencidas las que pasaron la fecha (se llama desde la tarea automática)
create or replace function expire_jobs() returns integer
language sql security definer set search_path = public as $$
  with x as (update jobs set status = 'expired' where status = 'published' and expires_at <= now() returning 1)
  select count(*)::int from x;
$$;
revoke execute on function expire_jobs() from public, anon, authenticated;
