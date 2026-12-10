-- Suspensión para publicar (3, 7, 15, 30 días o definitiva) y apelaciones de las empresas.

alter table companies
  add column if not exists suspended_until   timestamptz,   -- 'infinity' = definitiva
  add column if not exists suspended_at      timestamptz,
  add column if not exists suspension_reason text check (suspension_reason is null or char_length(suspension_reason) <= 500),
  add column if not exists suspended_job_id  uuid;          -- vacancia que originó la suspensión

create table if not exists appeals (
  id          bigint generated always as identity primary key,
  company_id  uuid not null references companies (id) on delete cascade,
  job_id      uuid references jobs (id) on delete cascade,  -- null = sobre la cuenta
  ref         timestamptz,                                  -- suspensión a la que responde
  message     text not null check (char_length(message) between 20 and 2000),
  status      text not null default 'open' check (status in ('open', 'accepted', 'denied')),
  response    text check (response is null or char_length(response) <= 1000),
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);
create unique index if not exists appeals_one_open on appeals
  (company_id, coalesce(job_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(ref, '-infinity'::timestamptz))
  where status = 'open';

-- La empresa solo lee sus apelaciones; se escriben únicamente con las funciones de abajo.
alter table appeals enable row level security;
revoke all on appeals from anon, authenticated;
grant select on appeals to authenticated;
create policy appeals_owner_select on appeals for select
  using (is_admin() or company_id in (select id from companies where owner = auth.uid()));

-- ---------------------------------------------------------------
-- Reglas automáticas
-- ---------------------------------------------------------------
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

  -- Una vacancia rechazada o retirada queda congelada: así, si se acepta una apelación,
  -- vuelve exactamente el texto que se revisó.
  if tg_op = 'UPDATE' and old.status in ('rejected', 'removed') then
    return old;
  end if;

  -- Cuenta suspendida: no publica, no renueva ni edita. Sí puede cerrar.
  if comp.suspended_until > now() then
    if tg_op = 'UPDATE' and new.status = 'closed' then
      new := old;
      new.status := 'closed';
      new.updated_at := now();
      return new;
    end if;
    raise exception 'Cuenta suspendida' using errcode = 'P0001';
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
    if old.status = 'approved' and (new.name is distinct from old.name or new.ruc is distinct from old.ruc) then
      new.status := 'pending';
      new.ruc_checked := false;
      new.approved_at := null;
    end if;
  end if;
  return new;
end;
$$;

-- La suspensión definitiva también saca del sitio las demás vacancias de la empresa.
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
  and (j.company_id is null or (c.status = 'approved' and c.suspended_until is distinct from 'infinity'::timestamptz));

-- ---------------------------------------------------------------
-- Funciones
-- ---------------------------------------------------------------
create or replace function admin_suspend(p_company uuid, p_days int, p_reason text default null, p_job uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  -- p_days null = definitiva
  if p_days is not null and p_days not in (3, 7, 15, 30) then raise exception 'Plazo no válido'; end if;
  update companies set
    suspended_until   = case when p_days is null then 'infinity'::timestamptz else now() + make_interval(days => p_days) end,
    suspended_at      = clock_timestamp(),
    suspension_reason = nullif(trim(p_reason), ''),
    suspended_job_id  = p_job
  where id = p_company;
end;
$$;

create or replace function admin_lift_suspension(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update companies set suspended_until = null, suspended_at = null, suspension_reason = null, suspended_job_id = null
  where id = p_company;
end;
$$;

-- La empresa apela: sobre una vacancia (p_job) o sobre su cuenta (p_job null).
create or replace function send_appeal(p_job uuid, p_message text)
returns void language plpgsql security definer set search_path = public as $$
declare
  comp companies;
  v_message text := trim(coalesce(p_message, ''));
begin
  select * into comp from companies where owner = auth.uid();
  if comp.id is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  if char_length(v_message) not between 20 and 2000 then raise exception 'El mensaje debe tener entre 20 y 2000 caracteres'; end if;

  if p_job is not null then
    if not exists (select 1 from jobs where id = p_job and company_id = comp.id and status in ('rejected', 'removed')) then
      raise exception 'No hay nada que apelar';
    end if;
    if exists (select 1 from appeals where job_id = p_job and status in ('open', 'denied')) then
      raise exception 'Ya apelaste esta decisión';
    end if;
    insert into appeals (company_id, job_id, message) values (comp.id, p_job, v_message);
  else
    if not (coalesce(comp.suspended_until > now(), false) or comp.status in ('rejected', 'blocked')) then
      raise exception 'No hay nada que apelar';
    end if;
    if exists (select 1 from appeals where company_id = comp.id and job_id is null and status in ('open', 'denied')
               and ref is not distinct from comp.suspended_at) then
      raise exception 'Ya apelaste esta decisión';
    end if;
    insert into appeals (company_id, ref, message) values (comp.id, comp.suspended_at, v_message);
  end if;
end;
$$;

-- Aceptar deshace el castigo: la vacancia vuelve (con 7 días como mínimo) y/o se levanta la suspensión.
create or replace function admin_answer_appeal(p_id bigint, p_accept boolean, p_response text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  a appeals;
  v_job uuid;
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into a from appeals where id = p_id and status = 'open' for update;
  if a.id is null then raise exception 'La apelación ya fue respondida'; end if;
  update appeals set status = case when p_accept then 'accepted' else 'denied' end,
    response = nullif(trim(p_response), ''), answered_at = now()
  where id = p_id;
  if not p_accept then return; end if;

  v_job := a.job_id;
  if v_job is null then
    select suspended_job_id into v_job from companies where id = a.company_id;
    update companies set suspended_until = null, suspended_at = null, suspension_reason = null, suspended_job_id = null,
      status = case when status in ('rejected', 'blocked') then 'approved'::company_status else status end
    where id = a.company_id;
  end if;
  update jobs set status = 'published', admin_note = null, expires_at = greatest(expires_at, now() + interval '7 days')
  where id = v_job and status in ('rejected', 'removed');
end;
$$;

-- «Descargar mis datos» incluye las apelaciones.
create or replace function export_my_data() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'empresa', (select to_jsonb(c) from companies c where c.owner = auth.uid()),
    'vacancias', coalesce((select jsonb_agg(to_jsonb(j)) from jobs j join companies c on c.id = j.company_id where c.owner = auth.uid()), '[]'),
    'apelaciones', coalesce((select jsonb_agg(to_jsonb(a)) from appeals a join companies c on c.id = a.company_id where c.owner = auth.uid()), '[]'),
    'exportado', now()
  );
$$;

revoke execute on function admin_suspend(uuid, int, text, uuid), admin_lift_suspension(uuid), send_appeal(uuid, text), admin_answer_appeal(bigint, boolean, text) from public, anon, authenticated;
grant execute on function admin_suspend(uuid, int, text, uuid), admin_lift_suspension(uuid), send_appeal(uuid, text), admin_answer_appeal(bigint, boolean, text) to authenticated;
