-- Correcciones de moderación: vacancias retiradas, cambio de nombre/RUC y palabras de riesgo.

create or replace function job_flag_words(t text) returns text[]
language sql immutable as $$
  select coalesce(array_agg(w order by w), '{}')
  from unnest(array[
    'tiene un costo', 'con costo', 'costo de inscripción', 'costo de inscripcion', 'se paga antes', 'se abona', 'abonar',
    'pagar un curso', 'pagar el curso', 'pagar la capacitación', 'pagar la capacitacion', 'pagar el uniforme', 'pagar la inscripción', 'pagar la inscripcion',
    'depositar', 'depósito previo', 'deposito previo', 'depósito de garantía', 'deposito de garantia',
    'inversión inicial', 'inversion inicial', 'transferencia bancaria', 'pix', 'curso obligatorio', 'kit de trabajo', 'kit de inicio',
    'alojamiento incluido', 'pasaje incluido', 'pasajes incluidos', 'trabajo en el exterior', 'viaje inmediato',
    -- portugués
    'pagar um curso', 'pagar o curso', 'pagar pelo curso', 'pagar o treinamento', 'pagar o uniforme', 'pagar a inscrição', 'pagar a inscricao',
    'taxa de inscrição', 'taxa de inscricao', 'taxa de cadastro', 'depósito antecipado', 'deposito antecipado', 'pagamento antecipado',
    'investimento inicial', 'curso obrigatório', 'curso obrigatorio', 'alojamento incluso', 'alojamento incluído',
    'passagem inclusa', 'passagem incluída', 'trabalho no exterior', 'viagem imediata'
  ]) as w
  -- «pix» y «con costo» solo como palabra entera: «pixel» y «con costos» no son cobros.
  where case when w in ('pix', 'con costo')
             then lower(coalesce(t, '')) ~ ('\m' || w || '\M')
             else lower(coalesce(t, '')) like '%' || w || '%' end;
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
    -- Lo que el administrador rechazó o retiró queda así: ni cerrando ni renovando vuelve al sitio.
    -- La empresa puede corregir y publicar una vacancia nueva.
    if old.status in ('rejected', 'removed') then
      new.status := old.status;
      return new;
    end if;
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
  else
    new.status := old.status;
    new.ruc_checked := old.ruc_checked;
    new.admin_note := old.admin_note;
    new.approved_at := old.approved_at;
    new.owner := old.owner;
    new.consent_at := old.consent_at;
    -- Cambiar el nombre o el RUC de una empresa verificada pide una verificación nueva.
    if old.status = 'approved' and (new.name is distinct from old.name or new.ruc is distinct from old.ruc) then
      new.status := 'pending';
      new.ruc_checked := false;
      new.approved_at := null;
    end if;
  end if;
  return new;
end;
$$;
