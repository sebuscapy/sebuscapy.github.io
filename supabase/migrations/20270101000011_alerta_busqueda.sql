-- «Avisame de esta búsqueda»: el boletín acepta una palabra clave y cada correo puede tener hasta 3 alertas.
-- Cada alerta es una fila con su propio token: se confirma, se cambia y se cancela por separado.
-- Compatible con el sitio anterior: los parámetros nuevos tienen valor por defecto.

alter table newsletter_inscritos add column if not exists palavra text not null default '' check (char_length(palavra) <= 60);
alter table newsletter_inscritos drop constraint if exists newsletter_inscritos_email_key;
-- Como mucho una sin confirmar por correo: nadie puede llenar de confirmaciones la casilla de otra persona.
create unique index if not exists newsletter_inscritos_pendente_unica on newsletter_inscritos (email) where status = 'pendente';
create index if not exists newsletter_inscritos_email_idx on newsletter_inscritos (email);
-- Un departamento entero tiene hasta 30 ciudades.
alter table newsletter_inscritos drop constraint if exists newsletter_inscritos_cidades_check;
alter table newsletter_inscritos add constraint newsletter_inscritos_cidades_check check (cardinality(cidades) <= 30);

create or replace function newsletter_limpar_palavra(p text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select left(trim(regexp_replace(regexp_replace(coalesce(p, ''), '[<>"%\\[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')), 60)
$$;
create or replace function newsletter_limpar_cidades(p text[]) returns text[]
language sql stable set search_path = public, pg_temp as $$
  select (coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p, '{}')) x where x = 'Remoto' or exists (select 1 from cities where name = x)), '{}'))[1:30]
$$;
create or replace function newsletter_limpar_areas(p text[]) returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p, '{}')) x where x = any (newsletter_areas_validas())), '{}')
$$;
revoke execute on function newsletter_limpar_palavra(text), newsletter_limpar_cidades(text[]), newsletter_limpar_areas(text[]) from public, anon, authenticated;

drop function if exists newsletter_inscrever(text, text[], text[], text);
create function newsletter_inscrever(p_email text, p_cidades text[] default '{}', p_areas text[] default '{}', p_lang text default 'es', p_palavra text default '')
returns text language plpgsql security definer set search_path = public as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  c text[] := newsletter_limpar_cidades(p_cidades);
  a text[] := newsletter_limpar_areas(p_areas);
  w text := newsletter_limpar_palavra(p_palavra);
  l text := case when p_lang = 'pt' then 'pt' else 'es' end;
  r newsletter_inscritos%rowtype;
begin
  if e !~* '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' or char_length(e) > 200 then
    raise exception 'Correo no válido' using errcode = '22023';
  end if;
  if (select count(*) from newsletter_inscritos where criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Demasiadas suscripciones. Probá de nuevo en una hora.' using errcode = 'P0001';
  end if;
  select * into r from newsletter_inscritos where email = e and status = 'pendente';
  if found then
    -- Todavía sin confirmar: vale el último pedido. La confirmación se reenvía como máximo 3 veces y cada 10 minutos.
    update newsletter_inscritos set cidades = c, areas = a, palavra = w, lang = l,
      confirmacao_enviada_em = case when r.confirmacoes < 3 and r.confirmacao_enviada_em < now() - interval '10 minutes' then null else r.confirmacao_enviada_em end
      where id = r.id;
  elsif (select count(*) from newsletter_inscritos where email = e) < 3
    and not exists (select 1 from newsletter_inscritos where email = e and cidades = c and areas = a and lower(palavra) = lower(w)) then
    insert into newsletter_inscritos (email, cidades, areas, palavra, lang) values (e, c, a, w, l) on conflict do nothing;
  end if;
  -- Siempre 'ok': no revela si el correo ya estaba suscripto. Las alertas activas no se tocan.
  return 'ok';
end;
$$;

-- Darse de baja de una alerta o de todas. Si no queda ninguna activa, el correo se borra por completo.
drop function if exists newsletter_sair(uuid);
create function newsletter_sair(p_token uuid, p_todas boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare e text;
begin
  delete from newsletter_inscritos where token = p_token returning email into e;
  if e is null then return 'not_found'; end if;
  if not coalesce(p_todas, false) and exists (select 1 from newsletter_inscritos where email = e and status = 'ativo') then return 'quedan'; end if;
  delete from newsletter_inscritos where email = e;
  return 'ok';
end;
$$;

create or replace function newsletter_preferencias(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('cidades', cidades, 'areas', areas, 'palavra', palavra, 'lang', lang, 'status', status) from newsletter_inscritos where token = p_token
$$;

-- p_palavra nulo (sitio anterior): la palabra no cambia.
drop function if exists newsletter_atualizar(uuid, text[], text[], text);
create function newsletter_atualizar(p_token uuid, p_cidades text[], p_areas text[], p_lang text default null, p_palavra text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  update newsletter_inscritos set
    cidades = newsletter_limpar_cidades(p_cidades), areas = newsletter_limpar_areas(p_areas),
    palavra = case when p_palavra is null then palavra else newsletter_limpar_palavra(p_palavra) end,
    lang = case when p_lang in ('es', 'pt') then p_lang else lang end
  where token = p_token;
  return case when found then 'ok' else 'not_found' end;
end;
$$;

revoke execute on function newsletter_inscrever(text, text[], text[], text, text), newsletter_sair(uuid, boolean), newsletter_atualizar(uuid, text[], text[], text, text) from public;
grant execute on function newsletter_inscrever(text, text[], text[], text, text), newsletter_sair(uuid, boolean), newsletter_atualizar(uuid, text[], text[], text, text) to anon, authenticated;

-- El panel cuenta personas, no alertas.
do $$
declare f record; d text; n text;
begin
  for f in select oid, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('admin_newsletter', 'admin_painel', 'admin_relatorio') loop
    d := pg_get_functiondef(f.oid);
    n := replace(d, 'select count(*) from newsletter_inscritos where status = ''ativo''', 'select count(distinct email) from newsletter_inscritos where status = ''ativo''');
    if n <> d then execute n; end if;
  end loop;
end $$;
