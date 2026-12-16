-- Correos para las empresas (15/12/2026): cuenta aprobada, rechazada o suspendida; vacancia retenida que se publica;
-- vacancia rechazada o retirada. La base anota cada hecho en una fila y pide el envío al GitHub (avisos-empresas.yml).
-- Lo que la empresa hace por su cuenta (publicar directo, cerrar, editar) no genera correo.
create table if not exists agendador.correos_empresa (
  id          bigint generated always as identity primary key,
  company_id  uuid references public.companies (id) on delete cascade,
  job_id      uuid references public.jobs (id) on delete cascade,
  tipo        text not null check (tipo in ('cuenta_aprobada', 'cuenta_rechazada', 'cuenta_suspendida',
                'vacante_publicada', 'vacante_rechazada', 'vacante_retirada', 'prueba')),
  creado_en   timestamptz not null default now(),
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'omitido', 'fallido')),
  intentos    int not null default 0,
  tomado_en   timestamptz,
  enviado_en  timestamptz
);
create index if not exists correos_empresa_pendientes on agendador.correos_empresa (creado_en) where estado = 'pendiente';
revoke all on agendador.correos_empresa from public, anon, authenticated;
alter table agendador.avisos_estado add column if not exists empresas_disparado_em timestamptz;

create or replace function agendador.companies_correo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and old.status <> 'approved' then
    insert into agendador.correos_empresa (company_id, tipo) values (new.id, 'cuenta_aprobada');
  elsif new.status in ('rejected', 'blocked') and old.status not in ('rejected', 'blocked') then
    insert into agendador.correos_empresa (company_id, tipo) values (new.id, 'cuenta_rechazada');
  end if;
  if new.suspended_until > now() and new.suspended_until is distinct from old.suspended_until then
    insert into agendador.correos_empresa (company_id, tipo) values (new.id, 'cuenta_suspendida');
  end if;
  return null;
exception when others then
  raise warning 'companies_correo: %', sqlerrm;   -- un aviso nunca frena la moderación
  return null;
end $$;
drop trigger if exists companies_correo on public.companies;
create trigger companies_correo after update on public.companies
for each row when (old.status is distinct from new.status or old.suspended_until is distinct from new.suspended_until)
execute function agendador.companies_correo();

create or replace function agendador.jobs_correo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.company_id is null or new.source <> 'company'
     or exists (select 1 from public.companies c where c.id = new.company_id and c.owner = auth.uid()) then
    return null;
  end if;
  if new.status = 'published' and old.status in ('review', 'rejected', 'removed') then
    insert into agendador.correos_empresa (company_id, job_id, tipo) values (new.company_id, new.id, 'vacante_publicada');
  elsif new.status = 'rejected' then
    insert into agendador.correos_empresa (company_id, job_id, tipo) values (new.company_id, new.id, 'vacante_rechazada');
  elsif new.status = 'removed' then
    insert into agendador.correos_empresa (company_id, job_id, tipo) values (new.company_id, new.id, 'vacante_retirada');
  end if;
  return null;
exception when others then
  raise warning 'jobs_correo: %', sqlerrm;
  return null;
end $$;
drop trigger if exists jobs_correo on public.jobs;
create trigger jobs_correo after update on public.jobs
for each row when (old.status is distinct from new.status) execute function agendador.jobs_correo();

-- Listos para enviar: esperan 2 minutos, así lo que se decide junto sale en un solo correo. Si un envío falla,
-- se reintenta después de 20 minutos, hasta 5 veces.
create or replace function agendador.empresas_listos() returns setof agendador.correos_empresa
language sql stable security definer set search_path = '' as $$
  select * from agendador.correos_empresa
  where estado = 'pendiente' and intentos < 5 and creado_en < now() - interval '2 minutes'
    and (tomado_en is null or tomado_en < now() - interval '20 minutes');
$$;

-- La llama pg_cron cada 5 minutos.
create or replace function agendador.empresas_verificar() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from agendador.correos_empresa where creado_en < now() - interval '90 days';
  select count(*) into n from agendador.empresas_listos();
  if n = 0 or (select empresas_disparado_em > now() - interval '10 minutes' from agendador.avisos_estado where id = 1) then return 0; end if;
  update agendador.avisos_estado set empresas_disparado_em = now() where id = 1;
  perform agendador.disparar('avisos-empresas.yml');
  return n;
end $$;

-- La usa el GitHub: qué mandar y a quién, un correo por empresa. Lo que ya no es cierto al momento de enviar se omite.
create or replace function agendador.empresas_correos(p_max int default 40) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  update agendador.correos_empresa q set estado = 'omitido'
  from public.companies c left join auth.users u on u.id = c.owner
  where q.id in (select id from agendador.empresas_listos()) and c.id = q.company_id and not coalesce(
    u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until < now())
    and case q.tipo
      when 'cuenta_aprobada' then c.status = 'approved' and (c.suspended_until is null or c.suspended_until <= now())
      when 'cuenta_rechazada' then c.status in ('rejected', 'blocked')
      when 'cuenta_suspendida' then c.suspended_until > now()
      when 'vacante_publicada' then exists (select 1 from public.public_jobs p where p.id = q.job_id)
      when 'vacante_rechazada' then exists (select 1 from public.jobs j where j.id = q.job_id and j.status = 'rejected')
      when 'vacante_retirada' then exists (select 1 from public.jobs j where j.id = q.job_id and j.status = 'removed')
    end, false);

  with empresas as (
    select company_id from agendador.empresas_listos() group by company_id order by min(creado_en) limit p_max
  ), tomados as (
    update agendador.correos_empresa q set tomado_en = now(), intentos = intentos + 1
    where q.id in (select l.id from agendador.empresas_listos() l join empresas e on e.company_id is not distinct from l.company_id)
    returning q.*
  ), hechos as (   -- el mismo hecho repetido cuenta una vez
    select distinct on (company_id, tipo, job_id) * from tomados order by company_id, tipo, job_id, id desc
  ), eventos as (
    select h.company_id, jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'tipo', h.tipo, 'titulo', j.title, 'ciudad', j.city, 'slug', j.slug,
        'motivo', case when h.tipo like 'vacante_%' then j.admin_note when h.tipo <> 'cuenta_aprobada' then c.suspension_reason end,
        'definitiva', case when h.tipo = 'cuenta_suspendida' then c.suspended_until = 'infinity' end,
        'hasta', case when h.tipo = 'cuenta_suspendida' and c.suspended_until <> 'infinity'
                      then to_char(c.suspended_until at time zone 'America/Asuncion', 'DD/MM/YYYY') end,
        'primera', case when h.tipo = 'cuenta_aprobada' then c.auto_hold end,
        'en_revision', case when h.tipo = 'cuenta_aprobada' then (select count(*) from public.jobs x where x.company_id = c.id and x.status = 'review') end
      )) order by h.tipo, h.id) as lista
    from hechos h left join public.companies c on c.id = h.company_id left join public.jobs j on j.id = h.job_id
    group by h.company_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'empresa', coalesce(c.name, 'Empresa de ejemplo'),
      'correos', case when e.company_id is null then (select coalesce(jsonb_agg(d), '[]') from agendador.avisos_destinatarios() d)
                      else jsonb_build_array(lower(u.email::text)) end,
      'ids', (select jsonb_agg(t.id) from tomados t where t.company_id is not distinct from e.company_id),
      'eventos', e.lista)), '[]') into r
  from eventos e left join public.companies c on c.id = e.company_id left join auth.users u on u.id = c.owner;
  return r;
end $$;

-- La llama el GitHub después de cada envío.
create or replace function agendador.empresas_registrar(p_ids bigint[], p_ok boolean) returns void
language sql security definer set search_path = '' as $$
  update agendador.correos_empresa set
    estado = case when p_ok then 'enviado' when intentos >= 5 then 'fallido' else 'pendiente' end,
    enviado_en = case when p_ok then now() end
  where id = any (p_ids) and estado = 'pendiente';
$$;
revoke execute on function agendador.companies_correo(), agendador.jobs_correo(), agendador.empresas_listos(), agendador.empresas_verificar(),
  agendador.empresas_correos(int), agendador.empresas_registrar(bigint[], boolean) from public, anon, authenticated;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('agendador.disparar(text)'::regprocedure) into d;
  n := replace(d, '''linkedin.yml'', ''avisos.yml'')', '''linkedin.yml'', ''avisos.yml'', ''avisos-empresas.yml'')');
  if n = d then raise exception 'disparar: no se encontró el texto a actualizar'; end if;
  execute n;
end $$;

select cron.schedule('correos-empresas', '*/5 * * * *', $$select agendador.empresas_verificar()$$);
