-- Salario con números, filtro de riesgo más difícil de esquivar, límites contra abuso
-- y fecha de publicación controlada por la base.

alter table jobs
  add column if not exists salary_currency   text not null default 'PYG' check (salary_currency in ('PYG', 'BRL', 'USD')),
  add column if not exists salary_min        numeric(14,2) check (salary_min > 0 and salary_min < 10000000000),
  add column if not exists salary_max        numeric(14,2) check (salary_max > 0 and salary_max < 10000000000),
  add column if not exists salary_commission boolean not null default false;
alter table jobs drop constraint if exists salary_range;
alter table jobs add constraint salary_range check (salary_min is null or salary_max is null or salary_max >= salary_min);

-- 4000000 -> 4.000.000 ; 1500.5 -> 1.500,50
create or replace function salary_amount(n numeric) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(translate(to_char(n, 'FM999,999,999,990.00'), ',.', '.,'), ',00$', '');
$$;

create or replace function salary_text(cur text, lo numeric, hi numeric, commission boolean) returns text
language sql immutable set search_path = public as $$
  select nullif(concat(
    case
      when lo is not null and hi is not null and lo <> hi then s || ' ' || salary_amount(lo) || ' a ' || salary_amount(hi)
      when lo is not null and hi is not null then s || ' ' || salary_amount(lo)
      when lo is not null then 'Desde ' || s || ' ' || salary_amount(lo)
      when hi is not null then 'Hasta ' || s || ' ' || salary_amount(hi)
      when commission then 'A convenir'
    end,
    case when commission then ' + comisiones' end), '')
  from (select case cur when 'BRL' then 'R$' when 'USD' then 'US$' else 'Gs.' end as s) x;
$$;

-- ---------------------------------------------------------------
-- Palabras de riesgo: ahora sin importar acentos, puntos entre letras,
-- espacios repetidos o caracteres invisibles.
-- ---------------------------------------------------------------
create or replace function job_flag_words(t text) returns text[]
language sql immutable set search_path = public as $$
  with a as (
    -- fuera los caracteres invisibles
    select regexp_replace(lower(normalize(left(coalesce(t, ''), 20000), NFC)), E'[\u00AD\u200B-\u200F\u2060\uFEFF]', '', 'g') as s
  ), b as (
    -- «p.i.x», «p i x» o «d.e.p» cuentan como la palabra entera
    select regexp_replace(
             regexp_replace(s, '\mp[._*·[:space:]-]*i[._*·[:space:]-]*x\M', 'pix', 'g'),
             '\m([[:alnum:]])[._*·-]+(?=[[:alnum:]]\M)', '\1', 'g') as s from a
  ), c as (
    select ' ' || regexp_replace(s, '[^[:alnum:]]+', ' ', 'g') || ' ' as con_acento from b
  ), d as (
    select con_acento, translate(con_acento, 'áéíóúüàèìòùâêîôûãõäëïöç', 'aeiouuaeiouaeiouaoaeioc') as sin_acento from c
  ), palabras (w, entera, exacta) as (
    -- se buscan dentro de cualquier texto
    select w, false, false from unnest(array[
      'tiene un costo', 'costo de inscripción', 'se paga antes', 'se abona', 'abonar',
      'pagar un curso', 'pagar el curso', 'pagar la capacitación', 'pagar el uniforme', 'pagar la inscripción',
      'depositar', 'depósito previo', 'depósito de garantía', 'inversión inicial', 'transferencia bancaria', 'curso obligatorio',
      'kit de trabajo', 'kit de inicio', 'alojamiento incluido', 'pasaje incluido', 'pasajes incluidos', 'trabajo en el exterior', 'viaje inmediato',
      'pagas el curso', 'pagas la capacitación', 'pagas el uniforme', 'pagas la inscripción', 'tenés que pagar', 'hay que pagar', 'debes pagar',
      'tigo money', 'giro tigo',
      -- portugués
      'pagar um curso', 'pagar o curso', 'pagar pelo curso', 'pagar o treinamento', 'pagar o uniforme', 'pagar a inscrição',
      'taxa de inscrição', 'taxa de cadastro', 'depósito antecipado', 'pagamento antecipado', 'investimento inicial', 'curso obrigatório',
      'alojamento incluso', 'alojamento incluído', 'passagem inclusa', 'passagem incluída', 'trabalho no exterior', 'viagem imediata'
    ]) w
    union all
    -- solo como palabra entera («pixel», «contraseña» o «lengua de señas» no son cobros)
    select w, true, false from unnest(array['pix', 'con costo', 'seña', 'señar', 'por giro']) w
    union all
    -- órdenes en voseo: aquí el acento sí importa («se deposita el salario» es normal)
    select w, true, true from unnest(array['depositá', 'depositás', 'pagá', 'pagás', 'abonás', 'señá']) w
  )
  select coalesce(array_agg(distinct p.w order by p.w), '{}')
  from palabras p, d
  where position(
    case when p.entera then ' ' else '' end
    || case when p.exacta then p.w else translate(p.w, 'áéíóúüàèìòùâêîôûãõäëïöç', 'aeiouuaeiouaeiouaoaeioc') end
    || case when p.entera then ' ' else '' end
    in case when p.exacta then d.con_acento else d.sin_acento end) > 0;
$$;

-- ---------------------------------------------------------------
-- Reglas de las vacancias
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

  -- El texto del salario lo arma la base a partir de números: nadie escribe texto libre ahí.
  -- Se conserva un salario antiguo (texto) solo si la fila no cambió y nunca tuvo números.
  if new.salary_min is not null or new.salary_max is not null or new.salary_commission then
    new.salary := salary_text(new.salary_currency, new.salary_min, new.salary_max, new.salary_commission);
  elsif not (tg_op = 'UPDATE' and new.salary is not distinct from old.salary
             and old.salary_min is null and old.salary_max is null and not old.salary_commission) then
    new.salary := null;
  end if;

  new.flags := job_flag_words(concat_ws(' ', new.title, new.description, new.requirements, new.city, new.area, new.department, new.apply_url));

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

  -- La fecha de publicación la pone la base: la empresa no puede elegirla.
  if tg_op = 'INSERT' then new.published_at := null; else new.published_at := old.published_at; end if;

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

-- ---------------------------------------------------------------
-- Límites contra abuso en lo que puede grabar cualquiera (visitas y denuncias).
-- Un registro por envío; lo que pasa del límite se descarta sin error. No se guarda la IP.
-- ---------------------------------------------------------------
create index if not exists events_job_idx on events (job_id, kind, created_at);
create index if not exists events_created_idx on events (created_at);
create index if not exists reports_created_idx on reports (created_at);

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
    if (select count(*) from reports where created_at > now() - interval '1 hour') >= 100 then
      return null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists events_limit on events;
create trigger events_limit before insert on events for each row execute function limit_public_insert();
drop trigger if exists reports_limit on reports;
create trigger reports_limit before insert on reports for each row execute function limit_public_insert();

revoke execute on function limit_public_insert(), salary_amount(numeric), salary_text(text, numeric, numeric, boolean) from public, anon, authenticated;
