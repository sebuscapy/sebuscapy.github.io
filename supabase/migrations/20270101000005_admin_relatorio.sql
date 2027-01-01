-- Dados do painel: início, resultados clicáveis e relatório. Só leitura, só para a equipe, sem nada que identifique visitantes.
-- p_dias = 0 conta desde a primeira visita. Os dias são os do Paraguai.
create or replace function admin_relatorio(p_dias int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'America/Asuncion';
  primeiro timestamptz;
  ini timestamptz;
  ant timestamptz;
  n int;
  r jsonb;
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select min(created_at) into primeiro from events;
  n := case when p_dias between 1 and 366 then p_dias
            else least(366, (now() at time zone tz)::date - (coalesce(primeiro, now()) at time zone tz)::date + 1) end;
  ini := (((now() at time zone tz)::date - (n - 1))::timestamp) at time zone tz;
  -- O período anterior tem a mesma duração, até a mesma hora do dia; só existe se o site já era medido nele.
  ant := ini - make_interval(days => n);

  with ev as materialized (
    select e.kind::text kind, e.job_id, e.page, coalesce(e.source, 'directo') origem, e.created_at
    from events e where e.created_at >= ini
  ), vg as materialized (
    select j.id, j.title, j.area, j.slug, j.status::text status, j.published_at, j.updated_at, j.source::text source,
      case when j.source = 'company' then 'Empresas cadastradas' else coalesce(j.source_name, 'Sem fonte') end fonte,
      case when j.source <> 'company' and j.modality = 'remoto' then 'Remoto' else j.city end cidade,
      (j.status = 'published' and j.expires_at > now()) no_ar
    from jobs j
  ), ac as materialized (
    select job_id, count(*) filter (where kind = 'job_view') leituras, count(*) filter (where kind = 'apply') cliques,
      count(*) filter (where kind in ('share_whatsapp', 'copy_link')) envios
    from ev where job_id is not null group by 1
  ), va as materialized (
    select vg.*, coalesce(ac.leituras, 0) leituras, coalesce(ac.cliques, 0) cliques, coalesce(ac.envios, 0) envios
    from vg left join ac on ac.job_id = vg.id
  )
  select jsonb_build_object(
    'dias', n, 'desde', ini, 'ate', now(), 'primeira_visita', primeiro,
    'agora', jsonb_build_object(
      'no_ar', (select count(*) from vg where no_ar),
      'vencem_3d', (select count(*) from jobs where status = 'published' and expires_at > now() and expires_at <= now() + interval '3 days'),
      'boletim', (select count(*) from newsletter_inscritos where status = 'ativo')),
    'total', (select jsonb_build_object(
      'visitas', count(*) filter (where kind = 'view'), 'leituras', count(*) filter (where kind = 'job_view'),
      'cliques', count(*) filter (where kind = 'apply'), 'envios', count(*) filter (where kind in ('share_whatsapp', 'copy_link')),
      'vagas', (select count(*) from vg where published_at >= ini),
      'vagas_empresas', (select count(*) from vg where published_at >= ini and source = 'company'),
      'retiradas', (select count(*) from vg where status = 'removed' and updated_at >= ini),
      'denuncias', (select count(*) from reports where created_at >= ini),
      'empresas', (select count(*) from companies where created_at >= ini)) from ev),
    'anterior', case when primeiro < ini - make_interval(days => n - 1) then (select jsonb_build_object(
      'visitas', count(*) filter (where kind = 'view'), 'leituras', count(*) filter (where kind = 'job_view'),
      'cliques', count(*) filter (where kind = 'apply'), 'envios', count(*) filter (where kind in ('share_whatsapp', 'copy_link')),
      'vagas', (select count(*) from jobs where published_at >= ant and published_at < now() - make_interval(days => n)),
      'denuncias', (select count(*) from reports where created_at >= ant and created_at < now() - make_interval(days => n)),
      'empresas', (select count(*) from companies where created_at >= ant and created_at < now() - make_interval(days => n)))
      from events where created_at >= ant and created_at < now() - make_interval(days => n)) end,
    'serie', (select jsonb_agg(jsonb_build_object('dia', d.dia, 'visitas', coalesce(e.v, 0), 'leituras', coalesce(e.l, 0), 'cliques', coalesce(e.c, 0), 'vagas', coalesce(p.n, 0)) order by d.dia)
      from (select (ini at time zone tz)::date + g as dia from generate_series(0, n - 1) g) d
      left join (select (created_at at time zone tz)::date dia, count(*) filter (where kind = 'view') v, count(*) filter (where kind = 'job_view') l, count(*) filter (where kind = 'apply') c from ev group by 1) e using (dia)
      left join (select (published_at at time zone tz)::date dia, count(*) n from jobs where published_at >= ini group by 1) p using (dia)),
    'horas', coalesce((select jsonb_agg(x) from (select extract(hour from created_at at time zone tz)::int hora, count(*) n from ev where kind = 'view' group by 1 order by 1) x), '[]'),
    'origens', coalesce((select jsonb_agg(x) from (select origem, count(*) n from ev where kind = 'view' group by 1 order by 2 desc) x), '[]'),
    'paginas', coalesce((select jsonb_agg(x) from (select origem, coalesce(page, '/') pagina, count(*) n from ev where kind = 'view' group by 1, 2 order by 3 desc, 2 limit 200) x), '[]'),
    'cidades', coalesce((select jsonb_agg(x) from (select cidade nome, count(*) filter (where no_ar) no_ar, sum(leituras) leituras, sum(cliques) cliques from va group by 1 having bool_or(no_ar) or sum(leituras + cliques) > 0 order by 4 desc, 3 desc, 2 desc) x), '[]'),
    'areas', coalesce((select jsonb_agg(x) from (select area nome, count(*) filter (where no_ar) no_ar, sum(leituras) leituras, sum(cliques) cliques from va group by 1 having bool_or(no_ar) or sum(leituras + cliques) > 0 order by 4 desc, 3 desc, 2 desc) x), '[]'),
    'fontes', coalesce((select jsonb_agg(x) from (select min(fonte) nome, count(*) filter (where published_at >= ini) novas, count(*) filter (where no_ar) no_ar, sum(leituras) leituras, sum(cliques) cliques, count(*) filter (where status = 'removed' and updated_at >= ini) retiradas
      from va group by lower(fonte) having bool_or(no_ar) or bool_or(published_at >= ini) or sum(leituras + cliques) > 0 order by 5 desc, 4 desc, 2 desc) x), '[]'),
    'vagas', coalesce((select jsonb_agg(x) from (select id, title, cidade, area, fonte, status, slug, no_ar, leituras, cliques, envios from va where leituras + cliques + envios > 0 order by cliques desc, leituras desc, title limit 400) x), '[]'),
    'curriculos', coalesce((select jsonb_agg(x) from (select split_part(page, '#', 2) empresa, count(*) n from ev where kind = 'apply' and job_id is null and page like '%#%' group by 1 order by 2 desc) x), '[]'),
    'retiradas', coalesce((select jsonb_agg(x) from (select title, cidade, fonte, updated_at quando from vg where status = 'removed' and updated_at >= ini order by updated_at desc limit 60) x), '[]'),
    'denuncias', coalesce((select jsonb_agg(x) from (select rp.reason motivo, rp.status, rp.created_at quando, j.title from reports rp left join jobs j on j.id = rp.job_id where rp.created_at >= ini order by rp.created_at desc limit 60) x), '[]'),
    'empresas', coalesce((select jsonb_agg(x) from (select c.name nome, c.city cidade, c.status::text status, c.created_at quando, count(j.id) vagas, count(j.id) filter (where j.status = 'published') no_ar
      from companies c left join jobs j on j.company_id = c.id group by c.id order by c.created_at desc limit 60) x), '[]'),
    'contratou', coalesce((select jsonb_object_agg(answer, q) from (select answer, count(*) q from hire_answers group by 1) h), '{}')
  ) into r;
  return r;
end;
$$;
revoke execute on function admin_relatorio(int) from public, anon, authenticated;
grant execute on function admin_relatorio(int) to authenticated;
