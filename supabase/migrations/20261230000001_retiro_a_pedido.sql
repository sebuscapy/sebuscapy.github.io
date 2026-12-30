-- Retiro a pedido del responsable de la vacancia y lista de «no publicar».
-- Quien publicó la vacancia original (empresa, consultora o reclutador/a) pide el retiro desde la página de la vacancia:
--  * vacancia de la búsqueda diaria: sale del sitio en el acto, sin revisión previa;
--  * su empresa, su correo y su dominio corporativo entran en la lista «no publicar»,
--    y la búsqueda diaria ya no puede volver a cargar vacancias de ellos;
--  * vacancia publicada por una empresa registrada: no se retira sola (podría ser un pedido falso), queda para el equipo.
-- El equipo ve los pedidos en el panel y puede deshacer un retiro (vuelve la vacancia y salen sus bloqueos).

create table if not exists takedowns (
  id            bigint generated always as identity primary key,
  job_id        uuid references jobs (id) on delete set null,
  job_title     text,
  job_company   text,
  contact_email text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(contact_email) <= 200),
  company_name  text check (company_name is null or char_length(company_name) <= 120),
  reason        text check (reason is null or char_length(reason) <= 1000),
  status        text not null default 'removed' check (status in ('removed', 'review', 'restored', 'archived')),
  created_at    timestamptz not null default now(),
  handled_at    timestamptz
);
create index if not exists takedowns_created_idx on takedowns (created_at desc);

create table if not exists publish_blocks (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('company', 'email', 'domain')),
  value       text not null check (char_length(value) between 2 and 200),
  takedown_id bigint references takedowns (id) on delete set null,
  note        text check (note is null or char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  unique (kind, value)
);

alter table takedowns enable row level security;
alter table publish_blocks enable row level security;
revoke all on takedowns, publish_blocks from anon, authenticated;

-- Nombre de empresa comparable: minúsculas, sin acentos comunes, sin puntuación ni la forma jurídica.
create or replace function block_company_key(t text) returns text
language sql immutable as $$
  select nullif(trim(regexp_replace(regexp_replace(regexp_replace(
    translate(lower(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9 ]', ' ', 'g'),
    '\m(s ?a ?e ?c ?a|s ?a|s ?r ?l|s ?a ?c ?i|e ?i ?r ?l|ltda|ltd|sociedad anonima|y cia|cia)\M', ' ', 'g'),
    '\s+', ' ', 'g')), '')
$$;

-- Nombres que no identifican a nadie: no se bloquean (bloquearían vacancias de todo el mundo).
create or replace function block_company_generic(k text) returns boolean
language sql immutable as $$
  select k is null or char_length(k) < 3
      or k ~ '^(empresa )?(confidencial|reservad[oa]|anonim[oa])( .*)?$'
      or k ~ '^(importante empresa|empresa importante|empresa lider|reconocida empresa|empresa reconocida)( .*)?$'
      or k in ('empresa', 'particular', 'no informado', 'no informada', 'a convenir', 'consultora', 'rrhh')
$$;

create or replace function block_domain_generic(d text) returns boolean
language sql immutable as $$
  select d is null or d ~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|proton|protonmail|tutanota|gmx|zoho|mail|tigo|personal|claro)\.'
      or d ~ '(^|\.)(linkedin\.com|lnkd\.in|facebook\.com|fb\.com|instagram\.com|wa\.me|whatsapp\.com|google\.com|forms\.gle|bit\.ly|computrabajo\.com|indeed\.com|buscojobs\.com|jobs\.com\.py|emple\.app|bumeran\.com|trabajando\.com)$'
$$;

create or replace function email_domain(e text) returns text
language sql immutable as $$ select nullif(lower(split_part(trim(coalesce(e, '')), '@', 2)), '') $$;

create or replace function url_domain(u text) returns text
language sql immutable as $$
  select nullif(regexp_replace(lower(substring(coalesce(u, '') from '^https?://([^/:?#]+)')), '^www\.', ''), '')
$$;

-- ¿Esta vacancia de la búsqueda diaria choca con la lista «no publicar»?
-- Compara la empresa, el nombre de la fuente, el correo y los dos enlaces (postulación y anuncio original).
create or replace function job_blocked(p_company text, p_email text, p_url text, p_source_url text default null, p_source_name text default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from publish_blocks b
    where (b.kind = 'company' and not block_company_generic(b.value)
           and b.value in (block_company_key(p_company), block_company_key(p_source_name)))
       or (b.kind = 'email'   and b.value = lower(trim(coalesce(p_email, ''))))
       or (b.kind = 'domain'  and (b.value = email_domain(p_email)
                                   or b.value = url_domain(p_url) or url_domain(p_url) like '%.' || b.value
                                   or b.value = url_domain(p_source_url) or url_domain(p_source_url) like '%.' || b.value))
  )
$$;
revoke execute on function job_blocked(text, text, text, text, text) from public, anon, authenticated;

-- La búsqueda diaria no puede cargar (ni volver a publicar) vacancias bloqueadas: se descartan en silencio.
create or replace function jobs_respect_blocks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'daily' and new.status in ('review', 'published')
     and (tg_op = 'INSERT' or old.status not in ('review', 'published'))
     and job_blocked(new.source_company, new.apply_email, new.apply_url, new.source_url, new.source_name) then
    if tg_op = 'INSERT' then
      raise notice 'Vacancia descartada: está en la lista «no publicar» (%)', new.source_company;
      return null;
    end if;
    -- Solo el equipo puede volver a publicar una retirada a pedido, deshaciendo el retiro (eso borra el bloqueo).
    raise exception 'Esta vacancia está en la lista «no publicar»' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists jobs_respect_blocks on jobs;
create trigger jobs_respect_blocks before insert or update of status on jobs
  for each row execute function jobs_respect_blocks();
revoke execute on function jobs_respect_blocks() from public, anon, authenticated;

-- Pedido público de retiro (sin cuenta). Devuelve 'removed' (salió del sitio), 'review' (lo mira el equipo) o 'not_found'.
create or replace function request_takedown(p_job uuid, p_email text, p_company text default null, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  e text := lower(trim(coalesce(p_email, '')));
  t_id bigint;
  k text;
  d text;
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 200 then
    raise exception 'Correo no válido' using errcode = '22023';
  end if;
  -- Freno contra abusos: pocos pedidos por hora en todo el sitio y por correo.
  if (select count(*) from takedowns where created_at > now() - interval '1 hour') >= 40
     or (select count(*) from takedowns where contact_email = e and created_at > now() - interval '1 hour') >= 15 then
    raise exception 'Demasiados pedidos. Probá de nuevo en una hora.' using errcode = 'P0001';
  end if;

  select * into j from jobs where id = p_job;
  if not found or j.status not in ('published', 'review') then return 'not_found'; end if;

  insert into takedowns (job_id, job_title, job_company, contact_email, company_name, reason, status)
  values (j.id, j.title, j.source_company, e, nullif(left(trim(coalesce(p_company, '')), 120), ''),
          nullif(left(trim(coalesce(p_reason, '')), 1000), ''),
          case when j.source = 'daily' then 'removed' else 'review' end)
  returning id into t_id;

  if j.source <> 'daily' then return 'review'; end if;

  update jobs set status = 'removed', admin_note = 'Retirada a pedido del responsable', updated_at = now() where id = j.id;

  -- Lista «no publicar»: empresa de la vacancia y la indicada en el pedido, correos y dominios corporativos.
  foreach k in array array[block_company_key(j.source_company), block_company_key(p_company)] loop
    if not block_company_generic(k) then
      insert into publish_blocks (kind, value, takedown_id) values ('company', k, t_id) on conflict do nothing;
    end if;
  end loop;
  foreach d in array array[lower(trim(coalesce(j.apply_email, ''))), e] loop
    if d <> '' then insert into publish_blocks (kind, value, takedown_id) values ('email', d, t_id) on conflict do nothing; end if;
  end loop;
  foreach d in array array[email_domain(j.apply_email), email_domain(e), url_domain(j.apply_url)] loop
    if not block_domain_generic(d) then
      insert into publish_blocks (kind, value, takedown_id) values ('domain', d, t_id) on conflict do nothing;
    end if;
  end loop;
  return 'removed';
end;
$$;
revoke execute on function request_takedown(uuid, text, text, text) from public;
grant execute on function request_takedown(uuid, text, text, text) to anon, authenticated;

-- ---------- Panel del equipo ----------
create or replace function admin_takedowns() returns table (
  id bigint, job_id uuid, slug text, job_title text, job_company text, contact_email text, company_name text,
  reason text, status text, created_at timestamptz, blocks text[]
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
    select t.id, t.job_id, j.slug, t.job_title, t.job_company, t.contact_email, t.company_name, t.reason, t.status, t.created_at,
           coalesce((select array_agg(b.kind || ': ' || b.value order by b.kind, b.value) from publish_blocks b where b.takedown_id = t.id), '{}')
    from takedowns t left join jobs j on j.id = t.job_id
    order by (t.status = 'review') desc, t.created_at desc
    limit 300;
end;
$$;
grant execute on function admin_takedowns() to authenticated;

-- Deshacer un retiro (pedido falso o equivocado): vuelve la vacancia, si no venció, y salen sus bloqueos.
create or replace function admin_takedown_restore(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_job uuid;
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select job_id into v_job from takedowns where id = p_id;
  delete from publish_blocks where takedown_id = p_id;
  update jobs set status = case when expires_at > now() then 'published'::job_status else 'expired'::job_status end,
                  admin_note = null, updated_at = now()
   where id = v_job and status = 'removed';
  update takedowns set status = 'restored', handled_at = now() where id = p_id;
end;
$$;
grant execute on function admin_takedown_restore(bigint) to authenticated;

-- Pedido sobre vacancia de empresa registrada: el equipo decide (retirar la vacancia o archivar el pedido).
create or replace function admin_takedown_close(p_id bigint, p_remove boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_job uuid;
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select job_id into v_job from takedowns where id = p_id;
  if p_remove then
    update jobs set status = 'removed', admin_note = 'Retirada a pedido del responsable', updated_at = now()
     where id = v_job and status in ('published', 'review');
  end if;
  update takedowns set status = case when p_remove then 'removed' else 'archived' end, handled_at = now() where id = p_id;
end;
$$;
grant execute on function admin_takedown_close(bigint, boolean) to authenticated;

create or replace function admin_blocks() returns table (id bigint, kind text, value text, note text, created_at timestamptz, takedown_id bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query select b.id, b.kind, b.value, b.note, b.created_at, b.takedown_id from publish_blocks b order by b.created_at desc;
end;
$$;
grant execute on function admin_blocks() to authenticated;

create or replace function admin_block_add(p_kind text, p_value text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  v := case p_kind when 'company' then block_company_key(p_value) else lower(trim(coalesce(p_value, ''))) end;
  if p_kind not in ('company', 'email', 'domain') or v is null or char_length(v) < 2
     or (p_kind = 'company' and block_company_generic(v)) then
    raise exception 'Valor no válido' using errcode = '22023';
  end if;
  insert into publish_blocks (kind, value, note) values (p_kind, v, nullif(trim(coalesce(p_note, '')), '')) on conflict do nothing;
end;
$$;
grant execute on function admin_block_add(text, text, text) to authenticated;

create or replace function admin_block_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from publish_blocks where id = p_id;
end;
$$;
grant execute on function admin_block_delete(bigint) to authenticated;

revoke execute on function block_company_key(text), block_company_generic(text), block_domain_generic(text),
  email_domain(text), url_domain(text) from anon;

-- Pedido del dueño del sitio (16/12/2026): no publicar vacancias de Jobs Paraguay (jobs.com.py).
insert into publish_blocks (kind, value, note) values
  ('company', 'jobs paraguay', 'Pedido del dueño del sitio (16/12/2026)'),
  ('domain', 'jobs.com.py', 'Pedido del dueño del sitio (16/12/2026)')
on conflict do nothing;
