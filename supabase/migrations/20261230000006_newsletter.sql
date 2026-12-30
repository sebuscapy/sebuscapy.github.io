-- Boletín de vacancias por correo (pedido del Willian, 30/12/2026): dos resúmenes por día, 06:00 y 18:00
-- (hora de Paraguay), solo con las vacancias nuevas del período y, si la persona eligió, de sus ciudades y áreas.
-- Suscripción con confirmación por correo (doble opt-in) y baja con un clic en cada correo.
-- El envío lo hace el GitHub (newsletter.yml) con la misma cuenta de los avisos del equipo.

create table if not exists newsletter_inscritos (
  id            bigint generated always as identity primary key,
  email         text not null unique check (email ~* '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' and char_length(email) <= 200),
  token         uuid not null unique default gen_random_uuid(),
  status        text not null default 'pendente' check (status in ('pendente', 'ativo')),
  cidades       text[] not null default '{}' check (cardinality(cidades) <= 10),
  areas         text[] not null default '{}' check (cardinality(areas) <= 11),
  lang          text not null default 'es' check (lang in ('es', 'pt')),
  criado_em     timestamptz not null default now(),
  confirmado_em timestamptz,
  confirmacao_enviada_em timestamptz,
  confirmacoes  smallint not null default 0,
  ultimo_envio_em timestamptz
);
create index if not exists newsletter_inscritos_status_idx on newsletter_inscritos (status);

create table if not exists newsletter_edicoes (
  id        bigint generated always as identity primary key,
  turno     timestamptz not null unique,
  desde     timestamptz not null,
  ate       timestamptz not null,
  vagas     integer not null default 0,
  enviados  integer not null default 0,
  sem_vagas integer not null default 0,
  falhas    integer not null default 0,
  inicio    timestamptz not null default now(),
  fim       timestamptz
);

create table if not exists newsletter_envios (
  edicao_id   bigint not null references newsletter_edicoes (id) on delete cascade,
  inscrito_id bigint not null references newsletter_inscritos (id) on delete cascade,
  enviado_em  timestamptz not null default now(),
  primary key (edicao_id, inscrito_id)
);

alter table newsletter_inscritos enable row level security;
alter table newsletter_edicoes enable row level security;
alter table newsletter_envios enable row level security;
revoke all on newsletter_inscritos, newsletter_edicoes, newsletter_envios from anon, authenticated;

-- Áreas válidas (las mismas del sitio).
create or replace function newsletter_areas_validas() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array['Compras y logística', 'Ventas', 'Administración', 'Atención al cliente', 'Tecnología', 'Producción y maquila',
               'Salud', 'Educación', 'Construcción', 'Gastronomía y turismo', 'Otros']
$$;

-- Suscribirse. Siempre responde 'ok' (no revela si el correo ya estaba suscripto).
create or replace function newsletter_inscrever(p_email text, p_cidades text[] default '{}', p_areas text[] default '{}', p_lang text default 'es')
returns text language plpgsql security definer set search_path = public as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  c text[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_cidades, '{}')) x where x = 'Remoto' or exists (select 1 from cities where name = x)), '{}');
  a text[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_areas, '{}')) x where x = any (newsletter_areas_validas())), '{}');
  l text := case when p_lang = 'pt' then 'pt' else 'es' end;
  r newsletter_inscritos%rowtype;
begin
  if e !~* '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' or char_length(e) > 200 then
    raise exception 'Correo no válido' using errcode = '22023';
  end if;
  if (select count(*) from newsletter_inscritos where criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Demasiadas suscripciones. Probá de nuevo en una hora.' using errcode = 'P0001';
  end if;
  c := c[1:10];
  select * into r from newsletter_inscritos where email = e;
  if not found then
    insert into newsletter_inscritos (email, cidades, areas, lang) values (e, c, a, l);
  elsif r.status = 'pendente' and r.confirmacoes < 3
        and (r.confirmacao_enviada_em is null or r.confirmacao_enviada_em < now() - interval '10 minutes') then
    -- Todavía sin confirmar: actualiza las preferencias y vuelve a mandar la confirmación (máximo 3 veces).
    update newsletter_inscritos set cidades = c, areas = a, lang = l, confirmacao_enviada_em = null where id = r.id;
  end if;
  -- Ya activo: no cambia nada (otra persona no puede alterar la suscripción ajena).
  return 'ok';
end;
$$;

create or replace function newsletter_confirmar(p_token uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r newsletter_inscritos%rowtype;
begin
  select * into r from newsletter_inscritos where token = p_token;
  if not found then return 'not_found'; end if;
  if r.status = 'pendente' then
    update newsletter_inscritos set status = 'ativo', confirmado_em = now() where id = r.id;
  end if;
  return 'ok';
end;
$$;

-- Darse de baja: el correo se borra por completo (no guardamos datos de quien salió).
create or replace function newsletter_sair(p_token uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  delete from newsletter_inscritos where token = p_token;
  return case when found then 'ok' else 'not_found' end;
end;
$$;

revoke execute on function newsletter_inscrever(text, text[], text[], text), newsletter_confirmar(uuid), newsletter_sair(uuid) from public;
grant execute on function newsletter_inscrever(text, text[], text[], text), newsletter_confirmar(uuid), newsletter_sair(uuid) to anon, authenticated;
revoke execute on function newsletter_areas_validas() from public, anon;
grant execute on function newsletter_areas_validas() to authenticated;

-- Panel del equipo: cuántos reciben y cómo salieron las últimas ediciones (sin listar correos).
create or replace function admin_newsletter() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ativos', (select count(*) from newsletter_inscritos where status = 'ativo'),
    'pendentes', (select count(*) from newsletter_inscritos where status = 'pendente'),
    'novos_7d', (select count(*) from newsletter_inscritos where status = 'ativo' and confirmado_em > now() - interval '7 days'),
    'edicoes', coalesce((select jsonb_agg(e order by e.turno desc) from (select turno, vagas, enviados, sem_vagas, falhas, fim from newsletter_edicoes order by turno desc limit 10) e), '[]'));
end;
$$;
revoke execute on function admin_newsletter() from public, anon;
grant execute on function admin_newsletter() to authenticated;

-- ---------- Agenda: la base decide cuándo llamar al GitHub ----------
create table if not exists agendador.newsletter_estado (id int primary key check (id = 1), disparado_em timestamptz);
insert into agendador.newsletter_estado (id) values (1) on conflict do nothing;

-- Turno vigente: las 06:00 o las 18:00 de Paraguay más recientes.
create or replace function agendador.newsletter_turno(p_agora timestamptz default now()) returns timestamptz
language sql stable set search_path = '' as $$
  select (case when extract(hour from l) >= 18 then l::date + time '18:00'
               when extract(hour from l) >= 6 then l::date + time '06:00'
               else (l::date - 1) + time '18:00' end) at time zone 'America/Asuncion'
  from (select p_agora at time zone 'America/Asuncion' l) x
$$;

-- ¿Hay algo que mandar? Confirmaciones pendientes, o la edición del turno (hasta 3 horas después de la hora).
create or replace function agendador.newsletter_motivo() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.newsletter_inscritos where status = 'pendente' and confirmacao_enviada_em is null) then 'confirmacao'
    when now() - agendador.newsletter_turno() < interval '3 hours'
         and exists (select 1 from public.newsletter_inscritos where status = 'ativo')
         and not exists (select 1 from public.newsletter_edicoes where turno = agendador.newsletter_turno() and fim is not null) then 'edicao'
  end
$$;

create or replace function agendador.newsletter_verificar() returns text
language plpgsql security definer set search_path = '' as $$
declare m text := agendador.newsletter_motivo();
begin
  if m is null then return null; end if;
  if (select disparado_em > now() - interval '15 minutes' from agendador.newsletter_estado where id = 1) then return null; end if;
  update agendador.newsletter_estado set disparado_em = now() where id = 1;
  perform agendador.disparar('newsletter.yml');
  return m;
end $$;
revoke execute on function agendador.newsletter_turno(timestamptz), agendador.newsletter_motivo(), agendador.newsletter_verificar() from public, anon, authenticated;

-- newsletter.yml entra en la lista de tareas que la base puede pedir al GitHub.
do $$
declare f record; d text; n text;
begin
  for f in select oid from pg_proc where proname = 'disparar' and pronamespace = 'agendador'::regnamespace loop
    d := pg_get_functiondef(f.oid);
    if position('newsletter.yml' in d) = 0 then
      n := replace(d, '''linkedin.yml''', '''linkedin.yml'', ''newsletter.yml''');
      if n = d then raise exception 'disparar: no se encontró la lista de tareas'; end if;
      execute n;
    end if;
  end loop;
end $$;

select cron.schedule('newsletter', '*/10 * * * *', 'select agendador.newsletter_verificar()');

-- Respuesta del asistente del sitio.
insert into chat_faq (chave, palavras, pergunta_es, pergunta_pt, resposta_es, resposta_pt, link, rapida, ordem) values
('boletin', '{boletin,newsletter,correo,email,suscribir,suscribirme,inscrever,avisos,alertas,recibir,receber,diario,todos los dias}',
 '¿Puedo recibir las vacancias por correo?', 'Posso receber as vagas por e-mail?',
 'Sí. Suscribite gratis al boletín y recibí dos resúmenes por día, a las 06:00 y a las 18:00, solo con las vacancias nuevas (podés elegir ciudades y áreas). Para salir, tocá «Darme de baja» en cualquier correo.',
 'Sim. Inscreva-se grátis no boletim e receba dois resumos por dia, às 06:00 e às 18:00, só com as vagas novas (dá para escolher cidades e áreas). Para sair, toque em «Cancelar inscrição» em qualquer e-mail.',
 '/boletin.html', true, 15)
on conflict (chave) do nothing;

-- Cambiar ciudades y áreas desde el enlace del correo (el token prueba que es la misma persona).
create or replace function newsletter_preferencias(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('cidades', cidades, 'areas', areas, 'lang', lang, 'status', status) from newsletter_inscritos where token = p_token
$$;
create or replace function newsletter_atualizar(p_token uuid, p_cidades text[], p_areas text[], p_lang text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  update newsletter_inscritos set
    cidades = (coalesce((select array_agg(distinct x) from unnest(coalesce(p_cidades, '{}')) x where x = 'Remoto' or exists (select 1 from cities where name = x)), '{}'))[1:10],
    areas = coalesce((select array_agg(distinct x) from unnest(coalesce(p_areas, '{}')) x where x = any (newsletter_areas_validas())), '{}'),
    lang = case when p_lang in ('es', 'pt') then p_lang else lang end
  where token = p_token;
  return case when found then 'ok' else 'not_found' end;
end;
$$;
revoke execute on function newsletter_preferencias(uuid), newsletter_atualizar(uuid, text[], text[], text) from public;
grant execute on function newsletter_preferencias(uuid), newsletter_atualizar(uuid, text[], text[], text) to anon, authenticated;
