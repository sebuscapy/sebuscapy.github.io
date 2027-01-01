-- Jornada y preguntas de la empresa en cada vacancia, dos motivos más de denuncia y avisos en el celular (web push).

-- ---------------------------------------------------------------- jornada y preguntas
alter table jobs add column if not exists jornada text check (jornada in ('completo', 'medio', 'temporal', 'pasantia'));
create or replace function preguntas_validas(p text[]) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select p is null or (cardinality(p) between 1 and 3 and not exists (select 1 from unnest(p) x where x is null or char_length(btrim(x)) not between 5 and 150 or x ~ '[\r\n]'))
$$;
alter table jobs add column if not exists preguntas text[] check (preguntas_validas(preguntas));

-- Lo que el propio aviso dice de la jornada. Si habla de las dos («parcial o completo»), no se elige ninguna.
create or replace function jornada_del_texto(p_titulo text, p_texto text) returns text
language sql immutable set search_path = public, pg_temp as $$
  with x as (select lower(coalesce(p_titulo, '')) t, lower(coalesce(p_texto, '')) d),
  y as (select t, t || ' ' || d ~ '(medio tiempo|media jornada|part[- ]?time|tiempo parcial)' medio,
      t || ' ' || d ~ '(tiempo completo|jornada completa|full[- ]?time|(parcial|medio|media) o (tiempo )?complet[oa])' completo,
      t || ' ' || d ~ '(contrato|trabajo|puesto|empleo) temporal|zafral|por temporada' temporal from x)
  select case when t ~ '\m(pasant[ií]a|pasantes?|internship|intern)\M' then 'pasantia' when medio and completo then null
    when medio then 'medio' when temporal then 'temporal' when completo then 'completo' end from y
$$;
revoke execute on function jornada_del_texto(text, text) from public, anon, authenticated;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('jobs_before_write'::regproc);
  n := replace(d, 'new.area, new.department, new.apply_url));', E'new.area, new.department, new.apply_url, array_to_string(new.preguntas, '' '')));\n  if new.jornada is null and new.source = ''daily'' then new.jornada := jornada_del_texto(new.title, concat_ws('' '', new.description, new.requirements)); end if;');
  if n = d then raise exception 'jobs_before_write: no se encontró la línea de las palabras de riesgo'; end if;
  d := n;
  n := replace(d, 'new.apply_email, new.apply_whatsapp)', 'new.apply_email, new.apply_whatsapp, new.preguntas)');
  if n = d then raise exception 'jobs_before_write: no se encontró la comparación (nueva)'; end if;
  d := n;
  n := replace(d, 'old.apply_email, old.apply_whatsapp)', 'old.apply_email, old.apply_whatsapp, old.preguntas)');
  if n = d then raise exception 'jobs_before_write: no se encontró la comparación (anterior)'; end if;
  execute n;
end $$;

create or replace view public_jobs as
 select j.id, j.slug, j.title, j.area, j.city, j.department, j.modality, j.description, j.requirements, j.salary,
    j.documents, j.wants_portuguese, j.apply_url, j.apply_email, j.confidential, j.source, j.source_name, j.source_url,
    j.expires_at, j.published_at,
    case when j.confidential then null::text when j.source = 'daily'::job_source then j.source_company else c.name end as company_name,
    case when j.source = 'company'::job_source then c.industry end as company_industry,
    case when j.source = 'company'::job_source and not j.confidential then c.website end as company_website,
    j.source = 'company'::job_source as verified,
    j.apply_whatsapp, j.jornada, j.preguntas
   from jobs j left join companies c on c.id = j.company_id
  where j.status = 'published'::job_status and j.expires_at > now()
    and (j.company_id is null or c.status = 'approved'::company_status and c.suspended_until is distinct from 'infinity'::timestamptz);
grant select on public_jobs to anon, authenticated;

-- Las que ya están publicadas: la base lee la jornada del texto al volver a escribirlas.
update jobs set jornada = jornada_del_texto(title, concat_ws(' ', description, requirements))
  where source = 'daily' and status = 'published' and jornada is null
    and jornada_del_texto(title, concat_ws(' ', description, requirements)) is not null;

-- ---------------------------------------------------------------- denuncias: «ya cerró» y «datos equivocados»
do $$
declare c text;
begin
  select conname into c from pg_constraint where conrelid = 'reports'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%reason%';
  if c is not null then execute format('alter table reports drop constraint %I', c); end if;
end $$;
alter table reports add constraint reports_reason_check check (reason between 0 and 6);

-- ---------------------------------------------------------------- avisos en el celular
create table if not exists push_inscritos (
  id bigint generated always as identity primary key,
  -- Solo los servicios de los navegadores: nadie puede hacer que el sitio llame a otra dirección.
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  cidades text[] not null default '{}' check (cardinality(cidades) <= 30),
  areas text[] not null default '{}' check (cardinality(areas) <= 12),
  palavra text not null default '' check (char_length(palavra) <= 60),
  lang text not null default 'es' check (lang in ('es', 'pt')),
  falhas int not null default 0,
  criado_em timestamptz not null default now(),
  visto_ate timestamptz not null default now()
);
alter table push_inscritos enable row level security;
revoke all on push_inscritos from anon, authenticated;

-- Claves del sitio para firmar los avisos: las crea scripts/avisos-push.mjs la primera vez. La privada no sale de la base.
create table if not exists agendador.push_chaves (id int primary key default 1 check (id = 1), publica text not null, privada text not null, criada_em timestamptz not null default now());
alter table agendador.push_chaves enable row level security;
revoke all on agendador.push_chaves from public, anon, authenticated;

create or replace function push_chave() returns text
language sql stable security definer set search_path = '' as $$ select publica from agendador.push_chaves where id = 1 $$;

create or replace function push_inscrever(p_endpoint text, p_p256dh text, p_auth text, p_cidades text[] default '{}', p_areas text[] default '{}', p_palavra text default '', p_lang text default 'es')
returns text language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from push_inscritos where endpoint = p_endpoint)
     and (select count(*) from push_inscritos where criado_em > now() - interval '1 hour') >= 100 then
    raise exception 'Demasiadas suscripciones. Probá de nuevo en una hora.' using errcode = 'P0001';
  end if;
  insert into push_inscritos (endpoint, p256dh, auth, cidades, areas, palavra, lang)
  values (p_endpoint, p_p256dh, p_auth, newsletter_limpar_cidades(p_cidades), newsletter_limpar_areas(p_areas), newsletter_limpar_palavra(p_palavra), case when p_lang = 'pt' then 'pt' else 'es' end)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, cidades = excluded.cidades, areas = excluded.areas, palavra = excluded.palavra, lang = excluded.lang, falhas = 0;
  return 'ok';
end $$;

create or replace function push_sair(p_endpoint text) returns text
language sql security definer set search_path = public as $$ delete from push_inscritos where endpoint = p_endpoint; select 'ok' $$;
revoke execute on function push_chave(), push_inscrever(text, text, text, text[], text[], text, text), push_sair(text) from public;
grant execute on function push_chave(), push_inscrever(text, text, text, text[], text[], text, text), push_sair(text) to anon, authenticated;

-- Tres veces por día (08:30, 12:30 y 19:30 de Paraguay), y solo si hay a quién avisar y algo nuevo.
create or replace function agendador.push_verificar() returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.push_inscritos i where exists (select 1 from public.public_jobs j where j.published_at > i.visto_ate)) then return null; end if;
  perform agendador.disparar('avisos-push.yml');
  return 'push';
end $$;
revoke execute on function agendador.push_verificar() from public, anon, authenticated;

do $$
declare d text; n text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'disparar' and p.pronamespace = 'agendador'::regnamespace;
  if position('avisos-push.yml' in d) = 0 then
    n := replace(d, '''linkedin.yml''', '''linkedin.yml'', ''avisos-push.yml''');
    if n = d then raise exception 'disparar: no se encontró la lista de tareas'; end if;
    execute n;
  end if;
end $$;
select cron.schedule('avisos-push', '30 11,15,22 * * *', 'select agendador.push_verificar()');
