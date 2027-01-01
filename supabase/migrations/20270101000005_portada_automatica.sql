-- Portada que se actualiza sola, vacancias parecidas y conferencia diaria de los anuncios originales.

-- Todo lo que la portada muestra y cambia solo, en un pedido. No devuelve cuántas visitas tuvo cada vacancia.
-- «puntos»: lo que la gente abre y, sobre todo, a lo que se postula (un clic en «Postularme» vale por tres lecturas).
create or replace function public.public_portada()
returns jsonb
language sql stable security definer
set search_path to 'public'
as $$
  with abiertas as materialized (
    select id, slug, title, area, city, modality, documents, wants_portuguese, confidential, source, published_at, company_name, verified,
      (modality = 'remoto' and source = 'daily') as solo_remota,
      coalesce(company_name, '') ~* 'confidencial' as sin_nombre
    from public_jobs
  ), uso as materialized (
    select job_id,
      sum(case kind::text when 'apply' then 3 when 'job_view' then 1 else 0 end) filter (where created_at > now() - interval '7 days') as semana,
      sum(case kind::text when 'apply' then 3 when 'job_view' then 1 else 0 end) as mes
    from events where job_id is not null and created_at > now() - interval '30 days' group by job_id
  ), uso_j as (   -- también cuenta el interés en vacancias ya vencidas: dice qué áreas y ciudades busca la gente
    select j.area, case when j.modality = 'remoto' and j.source = 'daily' then null else j.city end as city, sum(u.mes) as mes
    from uso u join jobs j on j.id = u.job_id group by 1, 2
  ), por_empresa as (
    select distinct on (case when confidential or sin_nombre then id::text else lower(company_name) end) *
    from abiertas order by case when confidential or sin_nombre then id::text else lower(company_name) end, published_at desc, id
  ), ult as (select * from abiertas where published_at > now() - interval '24 hours')
  select jsonb_build_object(
    -- una por empresa; home.js elige seis mezclando áreas y ciudades
    'vitrina', coalesce((select jsonb_agg(to_jsonb(x) - 'sin_nombre' - 'solo_remota' order by x.published_at desc, x.id) from (select * from por_empresa order by published_at desc, id limit 40) x), '[]'),
    'nuevas', jsonb_build_object(
      'dia', (select count(*) from ult), 'semana', (select count(*) from abiertas where published_at > now() - interval '7 days'),
      'empresas', (select count(distinct lower(company_name)) from ult where not confidential and not sin_nombre),
      'ciudades', (select count(distinct city) from ult where not solo_remota and city <> 'Ciudad no informada')),
    -- publicadas por hora: con esto el navegador cuenta las nuevas desde la última visita sin mandar esa fecha a nadie
    'horas', coalesce((select jsonb_object_agg(h, n) from (select floor(extract(epoch from published_at) / 3600)::bigint h, count(*) n from abiertas where published_at > now() - interval '45 days' group by 1) x), '{}'),
    -- primero las que contratan en el país; las que solo ofrecen trabajo remoto no entran
    'empresas', coalesce((select jsonb_agg(jsonb_build_object('nombre', nombre, 'n', n) order by aca desc, n desc, nombre) from (
      select max(company_name) nombre, count(*) n, count(*) filter (where modality <> 'remoto') aca from abiertas
      where not confidential and not sin_nombre and company_name is not null group by lower(company_name)
      having count(*) filter (where modality <> 'remoto') >= 2 order by 3 desc, 2 desc, 1 limit 8) e), '[]'),
    -- solo aparece si hay interés suficiente: al menos 4 vacancias abiertas con 2 puntos o más en la semana
    'buscadas', coalesce((select case when count(*) >= 4 then jsonb_agg(to_jsonb(b) - 'semana' - 'sin_nombre' - 'solo_remota' order by b.semana desc, b.published_at desc) end from (
      select a.*, u.semana from abiertas a join uso u on u.job_id = a.id where u.semana >= 2 order by u.semana desc, a.published_at desc limit 5) b), '[]'),
    -- áreas: vacancias abiertas más el interés de los últimos 30 días
    'areas', coalesce((select jsonb_agg(jsonb_build_object('area', area, 'n', n) order by p desc, area) from (
      select a.area, count(*) n, count(*) + coalesce((select sum(mes) from uso_j where uso_j.area = a.area), 0) p
      from abiertas a where a.area <> 'Otros' group by a.area order by 3 desc, 1 limit 6) x), '[]'),
    'atajos', jsonb_build_object(
      'areas', coalesce((select jsonb_agg(area order by p desc, area) from (
        select u.area, sum(u.mes) p from uso_j u where u.area <> 'Otros' and exists (select 1 from abiertas a where a.area = u.area) group by 1 order by 2 desc, 1 limit 3) x), '[]'),
      'ciudades', coalesce((select jsonb_agg(city order by p desc, city) from (
        select u.city, sum(u.mes) p from uso_j u where u.city <> 'Ciudad no informada' and exists (select 1 from abiertas a where a.city = u.city and not a.solo_remota) group by 1 order by 2 desc, 1 limit 2) x), '[]')),
    'remotas', (select count(*) from abiertas where modality = 'remoto'),
    'portugues', (select count(*) from abiertas where wants_portuguese)
  );
$$;
revoke execute on function public.public_portada() from public;
grant execute on function public.public_portada() to anon, authenticated;

-- Vacancia que ya no está abierta: solo el área, la ciudad y la modalidad, para ofrecer otras parecidas.
-- El cargo se devuelve si venció sola; nunca si se retiró o la quitó el equipo.
create or replace function public.public_vacancia_cerrada(p_slug text)
returns jsonb
language sql stable security definer
set search_path to 'public'
as $$
  select jsonb_build_object('area', area, 'city', city, 'modality', modality, 'source', source, 'title', case when status = 'expired' then title end)
  from jobs where slug = p_slug and status in ('expired', 'removed', 'closed') limit 1;
$$;
revoke execute on function public.public_vacancia_cerrada(text) from public;
grant execute on function public.public_vacancia_cerrada(text) to anon, authenticated;

-- Conferencia diaria de los anuncios originales (04:23 de Paraguay), después de la copia de seguridad.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('agendador.disparar(text)'::regprocedure) into d;
  if position('''conferir-anuncios.yml''' in d) = 0 then
    n := replace(d, '''linkedin.yml''', '''linkedin.yml'', ''conferir-anuncios.yml''');
    if n = d then raise exception 'disparar: no se encontró la lista de tareas'; end if;
    execute n;
  end if;
end $$;
select cron.schedule('github-conferir', '23 7 * * *', $$select agendador.disparar('conferir-anuncios.yml')$$);
