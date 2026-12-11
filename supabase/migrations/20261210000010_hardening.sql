-- Endurecimiento tras la segunda revisión de seguridad (10/12/2026).

-- 1. Segundo factor del administrador. Se activa solo: mientras la cuenta no tenga un factor verificado, todo sigue igual.
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
     and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'));
$$;

-- 2. Ciudades válidas (las mismas 263 de src/data/distritos.json).
create table if not exists cities (name text primary key);
alter table cities enable row level security;
revoke all on cities from anon, authenticated;
insert into cities (name) values
  ('25 de Diciembre'), ('3 de Febrero'), ('Abaí'), ('Acahay'), ('Alberdi'), ('Alto Verá'),
  ('Altos'), ('Antequera'), ('Areguá'), ('Arroyito'), ('Arroyos y Esteros'), ('Asunción'),
  ('Atyrá'), ('Ayolas'), ('Azotey'), ('Bahía Negra'), ('Bella Vista Norte'), ('Bella Vista Sur'),
  ('Belén'), ('Benjamín Aceval'), ('Boquerón'), ('Borja'), ('Buena Vista'), ('Caacupé'),
  ('Caaguazú'), ('Caapucú'), ('Caazapá'), ('Cambyretá'), ('Campo Aceval'), ('Capiatá'),
  ('Capiibary'), ('Capitán Bado'), ('Capitán Mauricio José Troche'), ('Capitán Meza'), ('Capitán Miranda'), ('Caraguatay'),
  ('Carapeguá'), ('Carayaó'), ('Carlos Antonio López'), ('Carmelo Peralta'), ('Carmen del Paraná'), ('Cerrito'),
  ('Cerro Corá'), ('Choré'), ('Ciudad del Este'), ('Colonia Independencia'), ('Concepción'), ('Coronel Bogado'),
  ('Coronel Martínez'), ('Coronel Oviedo'), ('Corpus Christi'), ('Curuguaty'), ('Desmochados'), ('Doctor Bottrell'),
  ('Doctor Cecilio Báez'), ('Doctor J. Eulogio Estigarribia'), ('Doctor Juan León Mallorquín'), ('Doctor Juan Manuel Frutos'), ('Doctor Moisés S. Bertoni'), ('Doctor Raúl Peña'),
  ('Domingo Martínez de Irala'), ('Edelira'), ('Emboscada'), ('Encarnación'), ('Escobar'), ('Eusebio Ayala'),
  ('Fernando de la Mora'), ('Filadelfia'), ('Fram'), ('Fuerte Olimpo'), ('Fulgencio Yegros'), ('Félix Pérez Cardozo'),
  ('General Artigas'), ('General Bernardino Caballero'), ('General Delgado'), ('General Elizardo Aquino'), ('General Eugenio A. Garay'), ('General Francisco Caballero Álvarez'),
  ('General Higinio Morínigo'), ('General Isidoro Resquín'), ('General José Eduvigis Díaz'), ('General José María Bruguez'), ('Guarambaré'), ('Guayaibí'),
  ('Guazú Cuá'), ('Hernandarias'), ('Hohenau'), ('Horqueta'), ('Humaitá'), ('Iruña'),
  ('Isla Pucú'), ('Isla Umbú'), ('Itacurubí de la Cordillera'), ('Itacurubí del Rosario'), ('Itacuá'), ('Itakyry'),
  ('Itanará'), ('Itapé'), ('Itapúa Poty'), ('Itauguá'), ('Iturbe'), ('Itá'),
  ('J. Augusto Saldívar'), ('Jesús'), ('José A. Fassardi'), ('José Domingo Ocampos'), ('José Falcón'), ('José Leandro Oviedo'),
  ('Juan Emilio O''Leary'), ('Juan de Mena'), ('Karapaí'), ('Katueté'), ('La Colmena'), ('La Paloma'),
  ('La Pastora'), ('La Paz'), ('Lambaré'), ('Laurel'), ('Laureles'), ('Liberación'),
  ('Lima'), ('Limpio'), ('Loma Grande'), ('Loma Plata'), ('Loreto'), ('Los Cedrales'),
  ('Luque'), ('Maciel'), ('Maracaná'), ('Mariano Roque Alonso'), ('Mariscal Francisco Solano López'), ('Mariscal José Félix Estigarribia'),
  ('María Antonia'), ('Mayor José J. Martínez'), ('Mayor Julio D. Otaño'), ('Mbaracayú'), ('Mbocayaty del Guairá'), ('Mbocayaty del Yhaguy'),
  ('Mbuyapey'), ('Minga Guazú'), ('Minga Porá'), ('Nanawa'), ('Naranjal'), ('Natalicio Talavera'),
  ('Natalio'), ('Nueva Alborada'), ('Nueva Asunción'), ('Nueva Colombia'), ('Nueva Esperanza'), ('Nueva Germania'),
  ('Nueva Italia'), ('Nueva Londres'), ('Nueva Toledo'), ('Obligado'), ('Paraguarí'), ('Paso Barreto'),
  ('Paso Horqueta'), ('Paso Yobái'), ('Paso de Patria'), ('Pedro Juan Caballero'), ('Pilar'), ('Pirapó'),
  ('Pirayú'), ('Piribebuy'), ('Presidente Franco'), ('Primero de Marzo'), ('Puerto Adela'), ('Puerto Casado'),
  ('Puerto Pinasco'), ('Quiindy'), ('Quyquyhó'), ('R. I. 3 Corrales'), ('Raúl Arsenio Oviedo'), ('Repatriación'),
  ('Salto del Guairá'), ('San Alberto'), ('San Alfredo'), ('San Antonio'), ('San Bernardino'), ('San Carlos del Apa'),
  ('San Cosme y Damián'), ('San Cristóbal'), ('San Estanislao'), ('San Ignacio'), ('San Joaquín'), ('San José Obrero'),
  ('San José de los Arroyos'), ('San José del Rosario'), ('San Juan Bautista'), ('San Juan Bautista de Ñeembucú'), ('San Juan Nepomuceno'), ('San Juan del Paraná'),
  ('San Lorenzo'), ('San Lázaro'), ('San Miguel'), ('San Pablo'), ('San Patricio'), ('San Pedro de Ycuamandiyú'),
  ('San Pedro del Paraná'), ('San Rafael del Paraná'), ('San Roque González de Santa Cruz'), ('San Salvador'), ('San Vicente Pancholo'), ('Santa Elena'),
  ('Santa Fe del Paraná'), ('Santa María'), ('Santa Rita'), ('Santa Rosa'), ('Santa Rosa del Aguaray'), ('Santa Rosa del Mbutuy'),
  ('Santa Rosa del Monday'), ('Santiago'), ('Sapucai'), ('Sargento José Félix López'), ('Simón Bolívar'), ('Tacuaras'),
  ('Tacuatí'), ('Tavapy'), ('Tavaí'), ('Tebicuary'), ('Tebicuarymí'), ('Tembiaporá'),
  ('Teniente Esteban Martínez'), ('Teniente Primero Manuel Irala Fernández'), ('Tobatí'), ('Tomás Romero Pereira'), ('Tres de Mayo'), ('Trinidad'),
  ('Unión'), ('Valenzuela'), ('Vaquería'), ('Villa Elisa'), ('Villa Florida'), ('Villa Franca'),
  ('Villa Hayes'), ('Villa Oliva'), ('Villa Ygatimí'), ('Villa del Rosario'), ('Villalbín'), ('Villarrica'),
  ('Villeta'), ('Yabebyry'), ('Yaguarón'), ('Yasy Cañy'), ('Yataity del Guairá'), ('Yataity del Norte'),
  ('Yatytay'), ('Yby Pytã'), ('Yby Yaú'), ('Ybycuí'), ('Ybyrarobaná'), ('Ybytimí'),
  ('Yguazú'), ('Yhú'), ('Ypacaraí'), ('Ypané'), ('Ypejhú'), ('Yrybucuá'),
  ('Yuty'), ('Zanja Pytã'), ('Ñacunday'), ('Ñemby'), ('Ñumí')
on conflict do nothing;

-- 3. Revisión al editar, links de las primeras vacancias, límite diario y validaciones.
alter table jobs add column if not exists review_reason text check (review_reason in ('edit', 'link'));

create or replace function jobs_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  comp companies;
  admin boolean := is_admin();
  hold text;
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
  new.title := btrim(new.title, E' \t\r\n');
  new.city := btrim(new.city, E' \t\r\n');
  new.description := btrim(new.description, E' \t\r\n');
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
    if new.status = 'published' then
      new.review_reason := null;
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

  -- Área y ciudad solo de las listas del sitio.
  if (tg_op = 'INSERT' or new.area is distinct from old.area) and new.area <> all (array[
       'Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila',
       'Salud', 'Educación', 'Construcción', 'Gastronomía y turismo', 'Otros']) then
    raise exception 'Área no válida' using errcode = 'P0001';
  end if;
  if (tg_op = 'INSERT' or new.city is distinct from old.city) and not exists (select 1 from cities where name = new.city) then
    raise exception 'Ciudad no válida' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and (select count(*) from jobs where company_id = new.company_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Límite diario de vacancias' using errcode = 'P0001';
  end if;

  -- Motivos para pasar por revisión aunque el texto no tenga palabras de riesgo. La empresa no puede borrarlos:
  -- solo se quitan cuando el administrador publica la vacancia.
  hold := case when tg_op = 'UPDATE' then old.review_reason end;
  if tg_op = 'UPDATE' and old.published_at is not null
     and (new.title, new.description, new.requirements, new.apply_url, new.apply_email)
         is distinct from (old.title, old.description, old.requirements, old.apply_url, old.apply_email) then
    hold := 'edit';
  elsif (tg_op = 'INSERT' or old.published_at is null) and new.apply_url is not null
     and (select count(*) from jobs where company_id = new.company_id and published_at is not null and id <> new.id) < 3 then
    hold := 'link';
  end if;
  new.review_reason := hold;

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

  if comp.status = 'approved' and cardinality(new.flags) = 0 and new.review_reason is null then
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

-- 4. Datos del registro que la empresa no puede cambiar después.
create or replace function companies_lock_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() or auth.uid() is null) then
    new.created_at := old.created_at;
    new.consent_version := old.consent_version;
    new.contact_email := old.contact_email;
  end if;
  return new;
end;
$$;
drop trigger if exists companies_lock_fields on companies;
create trigger companies_lock_fields before update on companies for each row execute function companies_lock_fields();

-- Un mismo RUC no puede estar aprobado en dos cuentas.
create unique index if not exists companies_ruc_approved on companies (ruc) where status = 'approved';

-- 5. La suspensión se recuerda por RUC aunque la empresa elimine la cuenta y vuelva a registrarse.
create table if not exists ruc_blocks (
  ruc             text primary key,
  suspended_until timestamptz not null,
  reason          text,
  created_at      timestamptz not null default now()
);
alter table ruc_blocks enable row level security;
revoke all on ruc_blocks from anon, authenticated;

create or replace function companies_ruc_block() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  b ruc_blocks;
begin
  -- El administrador levantó la suspensión: se olvida el bloqueo.
  if tg_op = 'UPDATE' and old.suspended_until is not null and new.suspended_until is null then
    delete from ruc_blocks where ruc = old.ruc;
    return new;
  end if;
  if tg_op = 'INSERT' or new.ruc is distinct from old.ruc then
    select * into b from ruc_blocks where ruc = new.ruc and suspended_until > now();
    if b.ruc is not null then
      new.suspended_until := greatest(coalesce(new.suspended_until, b.suspended_until), b.suspended_until);
      new.suspended_at := clock_timestamp();
      new.suspension_reason := b.reason;
    end if;
  end if;
  return new;
end;
$$;
-- El nombre hace que corra después de companies_before_write.
drop trigger if exists companies_ruc_block on companies;
create trigger companies_ruc_block before insert or update on companies for each row execute function companies_ruc_block();

create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  insert into ruc_blocks (ruc, suspended_until, reason)
    select ruc, case when status = 'blocked' then 'infinity'::timestamptz else suspended_until end, suspension_reason
    from companies where owner = auth.uid() and (status = 'blocked' or suspended_until > now())
  on conflict (ruc) do update set suspended_until = greatest(ruc_blocks.suspended_until, excluded.suspended_until), reason = excluded.reason;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function companies_lock_fields(), companies_ruc_block() from public, anon, authenticated;

-- 6. Permisos que sobraban: la API no los usa.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
