-- Estadísticas por vacancia: lecturas, toques en «Postularme» y país aproximado.
-- No se guarda la dirección IP ni nada que identifique a la persona.

alter table events add column if not exists country text check (country is null or country ~ '^[A-Z]{2}$');
create index if not exists events_job_idx on events (job_id, kind);
grant insert (country) on events to anon, authenticated;

-- El país sale de la cabecera de la red (Cloudflare). Si no viene, queda el que informa
-- el navegador según su huso horario.
create or replace function events_before_insert() returns trigger
language plpgsql set search_path = public as $$
declare h text;
begin
  begin
    h := upper(nullif(current_setting('request.headers', true), '')::json->>'cf-ipcountry');
  exception when others then h := null;
  end;
  if h ~ '^[A-Z]{2}$' and h not in ('XX', 'T1') then new.country := h; end if;
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists events_before_insert on events;
create trigger events_before_insert before insert on events
for each row execute function events_before_insert();

-- Detalle de una vacancia: solo la empresa dueña o el administrador.
create or replace function job_stats(p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_admin() or exists (select 1 from jobs j join companies c on c.id = j.company_id where j.id = p_job and c.owner = auth.uid())) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'views',   (select count(*) from events where job_id = p_job and kind = 'job_view'),
    'applies', (select count(*) from events where job_id = p_job and kind = 'apply'),
    'shares',  (select count(*) from events where job_id = p_job and kind in ('share_whatsapp', 'copy_link')),
    'countries', coalesce((select jsonb_agg(x) from (
        select country, count(*) filter (where kind = 'job_view') as views, count(*) filter (where kind = 'apply') as applies
        from events where job_id = p_job and kind in ('job_view', 'apply')
        group by country order by 2 desc, 3 desc) x), '[]'),
    'since', (select min(created_at) from events where job_id = p_job and kind in ('job_view', 'apply'))
  );
end;
$$;

-- Totales para las listas: la empresa ve las suyas; el administrador, todas.
create or replace function job_totals() returns table (job_id uuid, views bigint, applies bigint)
language sql stable security definer set search_path = public as $$
  select e.job_id, count(*) filter (where e.kind = 'job_view'), count(*) filter (where e.kind = 'apply')
  from events e
  join jobs j on j.id = e.job_id
  left join companies c on c.id = j.company_id
  where e.kind in ('job_view', 'apply') and (is_admin() or c.owner = auth.uid())
  group by e.job_id;
$$;

-- De dónde vienen las visitas al sitio (solo administrador).
create or replace function site_countries(days int default 90) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x) from (
    select country, count(*) as views from events
    where kind = 'view' and created_at >= now() - make_interval(days => days)
    group by country order by 2 desc) x), '[]');
end;
$$;

revoke execute on function events_before_insert(), job_stats(uuid), job_totals(), site_countries(int) from public, anon, authenticated;
grant execute on function job_stats(uuid), job_totals(), site_countries(int) to authenticated;
