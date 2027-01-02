-- Relatórios estratégicos do painel: só leitura, só para a equipe, sem nada que identifique visitantes.
-- Nenhum número é estimado aqui: o que não existe na base volta vazio e a tela diz que falta.

-- Medições técnicas do site (scripts/medir-sitio.mjs, uma linha por dia).
create table if not exists medicoes (dia date primary key, dados jsonb not null, atualizado_em timestamptz not null default now());
-- Site no ar: uma linha somada por dia (agendador.disponibilidade, a cada 5 minutos).
create table if not exists disponibilidade (dia date primary key, checagens int not null default 0, no_ar int not null default 0);
-- Textos e premissas dos relatórios que não são medição (comparativo, cenários, riscos, próximos passos). Ficam só na base.
create table if not exists relatorio_textos (chave text primary key check (chave in ('comparativo', 'premissas', 'riscos', 'conformidade', 'roteiro')), dados jsonb not null, atualizado_em timestamptz not null default now());
-- Casos reais contados por empresas e candidatos, anotados pela equipe. Sem nome nem contato.
create table if not exists relatorio_casos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('contratacao', 'entrevista', 'nps_candidato', 'nps_empresa')),
  nota smallint check (nota between 0 and 10),
  relato text not null default '' check (char_length(relato) <= 600),
  publicar boolean not null default false,
  quando date not null default (now() at time zone 'America/Asuncion')::date,
  criado_em timestamptz not null default now(),
  check ((tipo like 'nps%') = (nota is not null))
);
alter table medicoes enable row level security;
alter table disponibilidade enable row level security;
alter table relatorio_textos enable row level security;
alter table relatorio_casos enable row level security;
revoke all on medicoes, disponibilidade, relatorio_textos, relatorio_casos from anon, authenticated;

-- ---------- site no ar ----------
-- pg_net responde depois: cada passada anota a resposta da anterior e faz um pedido novo de um arquivo pequeno.
create table if not exists agendador.disponibilidade_pedido (unica boolean primary key default true check (unica), pedido bigint, em timestamptz);
create or replace function agendador.disponibilidade() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p agendador.disponibilidade_pedido%rowtype; cod int; achou boolean; d date;
begin
  select * into p from agendador.disponibilidade_pedido where unica for update;
  -- Só vale a resposta de uma passada recente; se a própria base ficou parada, não conta contra o site.
  if p.pedido is not null and p.em > now() - interval '15 minutes' then
    select r.status_code, true into cod, achou from net._http_response r where r.id = p.pedido;
    if achou then
      d := (p.em at time zone 'America/Asuncion')::date;
      insert into disponibilidade as x (dia, checagens, no_ar) values (d, 1, coalesce(cod = 200, false)::int)
        on conflict (dia) do update set checagens = x.checagens + 1, no_ar = x.no_ar + excluded.no_ar;
    end if;
  end if;
  insert into agendador.disponibilidade_pedido (unica, pedido, em)
    values (true, net.http_get(url := 'https://sebuscapy.github.io/robots.txt', timeout_milliseconds := 20000), now())
    on conflict (unica) do update set pedido = excluded.pedido, em = excluded.em;
end;
$$;
revoke execute on function agendador.disponibilidade() from public, anon, authenticated;
select cron.schedule('site-no-ar', '*/5 * * * *', 'select agendador.disponibilidade()');

-- ---------- escrita pela equipe ----------
create or replace function admin_relatorio_premissas(p_dados jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if jsonb_typeof(p_dados) is distinct from 'object' or length(p_dados::text) > 20000 then raise exception 'Datos no válidos' using errcode = '22023'; end if;
  insert into relatorio_textos (chave, dados) values ('premissas', p_dados)
    on conflict (chave) do update set dados = excluded.dados, atualizado_em = now();
end;
$$;
create or replace function admin_relatorio_caso(p_tipo text, p_nota int, p_relato text, p_publicar boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  insert into relatorio_casos (tipo, nota, relato, publicar) values (p_tipo, p_nota, left(trim(coalesce(p_relato, '')), 600), coalesce(p_publicar, false));
end;
$$;
create or replace function admin_relatorio_caso_apagar(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from relatorio_casos where id = p_id;
end;
$$;

-- ---------- leitura ----------
-- Período: os últimos p_dias (0 = desde a primeira visita) ou, com p_de e p_ate, as datas escolhidas na tela.
-- As leituras vindas dos Estados Unidos ficam separadas: até 02/01/2027 foram 165 leituras de vaga e nenhum clique,
-- o padrão de robôs que abrem links. Os totais voltam nas duas formas e a tela mostra quantas ficaram de fora.
create or replace function admin_estrategico(p_dias int default 30, p_de date default null, p_ate date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  tz constant text := 'America/Asuncion';
  hoje date := (now() at time zone 'America/Asuncion')::date;
  primeiro timestamptz; ini timestamptz; lim timestamptz; dfim date; nd int; r jsonb; aud jsonb;
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select min(created_at) into primeiro from events;
  dfim := least(coalesce(p_ate, hoje), hoje);
  if p_de > dfim then raise exception 'Período inválido' using errcode = '22023'; end if;
  nd := case when p_de is not null then least(1100, dfim - p_de + 1) when p_dias between 1 and 366 then p_dias else least(366, greatest(1, dfim - (coalesce(primeiro, now()) at time zone tz)::date + 1)) end;
  ini := ((dfim - (nd - 1))::timestamp) at time zone tz; lim := ((dfim + 1)::timestamp) at time zone tz;

  with ev as materialized (
    select e.kind::text kind, e.job_id, split_part(split_part(coalesce(e.page, '/'), '?', 1), '#', 1) pag, coalesce(e.source, 'directo') origem,
      coalesce(e.country, '') pais, e.created_at, e.created_at at time zone tz local, coalesce(e.country, '') = 'US' eua
    from events e where e.created_at >= ini and e.created_at < lim
  ), ac as materialized (
    select job_id, count(*) filter (where kind = 'job_view' and not eua) v, count(*) filter (where kind = 'job_view' and eua) eua,
      count(*) filter (where kind = 'apply') c, count(*) filter (where kind in ('share_whatsapp', 'copy_link')) s
    from ev where job_id is not null group by 1
  ), t48 as materialized (
    select j.id job_id, count(*) filter (where e.kind = 'job_view') v, count(*) filter (where e.kind = 'apply') c
    from jobs j join events e on e.job_id = j.id and e.created_at >= j.published_at and e.created_at < j.published_at + interval '48 hours'
    where j.published_at >= ini and j.published_at < lim and coalesce(e.country, '') <> 'US' group by 1
  ), vg as materialized (
    select j.*, pj.id is not null no_ar,
      case when j.source = 'company' then c.name else j.source_company end empresa,
      lower(concat_ws(' ', j.title, j.description, j.requirements)) txt
    from jobs j left join companies c on c.id = j.company_id left join public_jobs pj on pj.id = j.id
    where pj.id is not null or j.published_at >= ini and j.published_at < lim or exists (select 1 from ac where ac.job_id = j.id)
    order by j.published_at desc nulls last limit 3000
  )
  select jsonb_build_object(
    'dias', nd, 'desde', ini, 'ate', case when dfim = hoje then now() else lim - interval '1 second' end, 'primeira_visita', primeiro,
    'total', (select jsonb_build_object('visitas', count(*) filter (where kind = 'view' and not eua), 'visitas_eua', count(*) filter (where kind = 'view' and eua),
      'leituras', count(*) filter (where kind = 'job_view' and not eua), 'leituras_eua', count(*) filter (where kind = 'job_view' and eua),
      'cliques', count(*) filter (where kind = 'apply'), 'cliques_vaga', count(*) filter (where kind = 'apply' and job_id is not null), 'cliques_eua', count(*) filter (where kind = 'apply' and eua),
      'whatsapp', count(*) filter (where kind = 'share_whatsapp'), 'copias', count(*) filter (where kind = 'copy_link')) from ev),
    'vagas', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'slug', v.slug, 't', v.title, 'area', v.area, 'cid', v.city, 'dep', v.department, 'mod', v.modality, 'emp', v.empresa, 'fonte', coalesce(v.source_name, ''), 'src', v.source,
        'st', v.status, 'pub', v.published_at, 'exp', v.expires_at, 'no_ar', v.no_ar, 'conf', v.confidential or nullif(trim(v.empresa), '') is null,
        'smin', v.salary_min, 'smax', v.salary_max, 'cur', case when coalesce(v.salary_min, v.salary_max) is not null then v.salary_currency end,
        'len', char_length(coalesce(v.description, '') || coalesce(v.requirements, '')), 'req', nullif(trim(coalesce(v.requirements, '')), '') is not null, 'jor', v.jornada,
        'canal', case when v.apply_email is not null then 'email' when v.apply_whatsapp is not null then 'whatsapp' when v.apply_url is not null then 'link' end,
        'link', v.ingest_meta->'conferencia'->>'r',
        'pt', v.wants_portuguese or v.txt ~ 'portugu',
        'junior', v.txt ~ '(sin experiencia|no se requiere experiencia|primer empleo|\m(pasant[ií]as?|pasantes?|trainee|j[uú]nior|jr|practicantes?|aprendiz)\M)' and v.title !~* '\m(senior|s[eé]nior|sr|principal|staff|lead|l[ií]der|gerente|jefe|director|manager)\M',
        'expe', v.txt ~ '(experiencia (m[ií]nima|de|comprobable|previa|en)|a[ñn]os de experiencia)',
        'comp', (select jsonb_agg(k.nome) from (values ('Português', 'portugu[eé]s'), ('Inglês', 'ingl[eé]s|english'), ('Guarani', 'guaran[ií]\M'), ('Excel e planilhas', '\mexcel\M|planilla'), ('ERP e SAP', '\merp\M|\msap\M'), ('Vendas', 'venta|vendedor|comercial'), ('Logística e estoque', 'log[ií]stic|dep[oó]sito|inventario|stock'), ('Atendimento ao cliente', 'atenci[oó]n al cliente|servicio al cliente'), ('Carteira de motorista', 'registro de conducir|licencia de conducir|\mchofer'), ('Programação', 'javascript|python|\mjava\M|developer|desarrollador|programador|software engineer'), ('Contabilidade', 'contab|contador'), ('Liderança', 'liderazgo|supervis|team lead')) k(nome, re) where v.txt ~ k.re),
        'ben', (select jsonb_agg(k.nome) from (values ('IPS', '\mips\M'), ('Comissões', 'comision'), ('Bônus', 'bonificaci|\mbono|incentivo'), ('Seguro médico', 'seguro m[eé]dico|medicina prepaga|health insurance'), ('Alimentação', 'almuerzo|comedor|vi[aá]tico|vale de alimentaci'), ('Capacitação', 'capacitaci[oó]n (paga|a cargo|constante|continua|permanente)|plan de carrera'), ('Transporte', 'transporte (a cargo|propio de la empresa|para el personal)'), ('Uniforme', 'uniforme')) k(nome, re) where v.txt ~ k.re),
        'v', coalesce(a.v, 0), 'eua', coalesce(a.eua, 0), 'c', coalesce(a.c, 0), 's', coalesce(a.s, 0),
        'v48', case when v.published_at >= ini and v.published_at < lim then coalesce(t.v, 0) end, 'c48', case when v.published_at >= ini and v.published_at < lim then coalesce(t.c, 0) end)))
      from vg v left join ac a on a.job_id = v.id left join t48 t on t.job_id = v.id), '[]'),
    'vaga_pais', coalesce((select jsonb_agg(x) from (select j.slug, e.pais, count(*) filter (where e.kind = 'job_view') v, count(*) filter (where e.kind = 'apply') c from ev e join jobs j on j.id = e.job_id where not e.eua group by 1, 2 order by 3 desc limit 1500) x), '[]'),
    'paises', coalesce((select jsonb_agg(x) from (select pais, count(*) filter (where kind = 'view') visitas, count(*) filter (where kind = 'job_view') leituras, count(*) filter (where kind = 'apply') cliques from ev group by 1 order by 2 desc, 3 desc) x), '[]'),
    'origens', coalesce((select jsonb_agg(x) from (select origem, count(*) n from ev where kind = 'view' and not eua group by 1 order by 2 desc) x), '[]'),
    'paginas', coalesce((select jsonb_agg(x) from (select case when pag like '/vacancia/%' then '/vacancia/' when pag like '/trabajo/%' then '/trabajo/' when pag like '/empresas/%' then '/empresas/' else pag end pagina, count(*) n from ev where kind = 'view' and not eua group by 1 order by 2 desc limit 60) x), '[]'),
    'semana', coalesce((select jsonb_agg(x) from (select extract(isodow from local)::int d, count(*) n from ev where kind = 'view' and not eua group by 1 order by 1) x), '[]'),
    'horas', coalesce((select jsonb_agg(x) from (select extract(hour from local)::int h, count(*) n from ev where kind = 'view' and not eua group by 1 order by 1) x), '[]'),
    'meses', coalesce((select jsonb_agg(x order by x.mes) from (
      select to_char(m, 'YYYY-MM') mes,
        (select count(*) from events e where e.kind = 'view' and coalesce(e.country, '') <> 'US' and date_trunc('month', e.created_at at time zone tz) = m) visitas,
        (select count(*) from events e where e.kind = 'job_view' and coalesce(e.country, '') <> 'US' and date_trunc('month', e.created_at at time zone tz) = m) leituras,
        (select count(*) from events e where e.kind = 'apply' and date_trunc('month', e.created_at at time zone tz) = m) cliques,
        (select count(*) from jobs j where date_trunc('month', j.published_at at time zone tz) = m) vagas,
        (select count(*) from jobs j where date_trunc('month', j.published_at at time zone tz) = m and j.modality = 'remoto') remotas,
        (select count(*) from jobs j where date_trunc('month', j.published_at at time zone tz) = m and j.modality = 'hibrido') hibridas,
        (select count(distinct lower(j.source_company)) from jobs j where date_trunc('month', j.published_at at time zone tz) = m) empregadores,
        (select count(*) from companies c where date_trunc('month', c.created_at at time zone tz) = m) empresas
      from generate_series(date_trunc('month', greatest(coalesce(primeiro, now()), now() - interval '23 months') at time zone tz), date_trunc('month', now() at time zone tz), interval '1 month') m) x), '[]'),
    'meses_area', coalesce((select jsonb_agg(x) from (select to_char(published_at at time zone tz, 'YYYY-MM') mes, area, count(*) n from jobs where published_at > now() - interval '24 months' group by 1, 2 order by 1, 3 desc) x), '[]'),
    'meses_cidade', coalesce((select jsonb_agg(x) from (select to_char(published_at at time zone tz, 'YYYY-MM') mes, city cidade, count(*) n from jobs where published_at > now() - interval '24 months' and not (source <> 'company' and modality = 'remoto') group by 1, 2 order by 1, 3 desc limit 2000) x), '[]'),
    'sempre', (select jsonb_build_object('vagas', count(*) filter (where published_at is not null), 'vencidas', count(*) filter (where status = 'expired'), 'retiradas', count(*) filter (where status = 'removed'),
      'recusadas', count(*) filter (where status = 'rejected'), 'retidas_agora', count(*) filter (where status = 'review'), 'de_empresas', count(*) filter (where source = 'company' and published_at is not null), 'vencidas_no_ar', count(*) filter (where status = 'published' and expires_at <= now())) from jobs),
    'moderacao', jsonb_build_object(
      'motivos', coalesce((select jsonb_agg(x) from (select case when admin_note ilike 'claude:%' then 'Revisão assistida' when admin_note ilike 'rob_:%' then 'Robô de vagas' when admin_note ilike 'retirada a pedido%' then 'Pedido de retirada' when admin_note is null then 'Sem motivo anotado' else 'Equipe' end quem, left(coalesce(admin_note, ''), 90) nota, status::text st, count(*) n from jobs where status in ('review', 'rejected', 'removed') and updated_at >= ini and updated_at < lim group by 1, 2, 3 order by 4 desc limit 40) x), '[]'),
      'denuncias', (select count(*) from reports where created_at >= ini and created_at < lim), 'denuncias_abertas', (select count(*) from reports where status = 'open'),
      'retirada_pedidos', (select count(*) from takedowns where created_at >= ini and created_at < lim), 'bloqueios', (select count(*) from publish_blocks), 'correcoes', (select count(*) from robo_correcoes where criado_em >= ini and criado_em < lim),
      'retidas_periodo', (select count(*) from jobs where created_at >= ini and created_at < lim and (status = 'review' or coalesce(cardinality(flags), 0) > 0 or review_reason is not null)),
      'sla_n', (select count(*) from jobs where source = 'company' and published_at >= ini and published_at < lim),
      'sla_horas', (select round((percentile_cont(0.5) within group (order by extract(epoch from published_at - created_at) / 3600))::numeric, 1) from jobs where source = 'company' and published_at >= ini and published_at < lim)),
    'robo', jsonb_build_object('corridas', (select count(*) from robo_execucoes where modo = 'real' and inicio >= ini and inicio < lim), 'com_erro', (select count(*) from robo_execucoes where modo = 'real' and inicio >= ini and inicio < lim and coalesce(cardinality(erros), 0) > 0),
      'filtro', coalesce((select jsonb_object_agg(k, s) from (select i.key k, sum(i.value::numeric) s from robo_execucoes x, jsonb_each(x.resumo) f, jsonb_each_text(f.value) i where x.modo = 'real' and x.inicio >= ini and x.inicio < lim and jsonb_typeof(x.resumo) = 'object' and jsonb_typeof(f.value) = 'object' and i.value ~ '^\d+$' group by 1) y), '{}')),
    'contas', jsonb_build_object('total', (select count(*) from companies), 'estados', coalesce((select jsonb_object_agg(status, q) from (select status::text, count(*) q from companies group by 1) s), '{}'),
      'ruc', (select count(*) from companies where ruc_checked), 'email', (select count(*) from companies c join auth.users u on u.id = c.owner where u.email_confirmed_at is not null),
      'auto', (select count(*) from companies where approved_auto), 'motivos', coalesce((select jsonb_agg(suspension_reason) from (select suspension_reason from companies where status in ('rejected', 'blocked') and suspension_reason is not null order by created_at desc limit 20) s), '[]')),
    'contratou', coalesce((select jsonb_object_agg(answer, q) from (select answer, count(*) q from hire_answers group by 1) h), '{}'),
    'casos', coalesce((select jsonb_agg(c order by c.quando desc, c.id desc) from (select id, tipo, nota, relato, publicar, quando from relatorio_casos order by quando desc, id desc limit 500) c), '[]'),
    'textos', coalesce((select jsonb_object_agg(chave, dados) from relatorio_textos), '{}'),
    'buscas', jsonb_build_object('desde', (select min(dia) from buscas), 'total', (select coalesce(sum(q.n), 0) from buscas q where q.dia between dfim - (nd - 1) and dfim), 'vazias', (select coalesce(sum(q.vazias), 0) from buscas q where q.dia between dfim - (nd - 1) and dfim),
      'termos', coalesce((select jsonb_agg(x) from (select termo, sum(q.n) n, sum(q.vazias) vazias from buscas q where q.dia between dfim - (nd - 1) and dfim and termo <> '' group by 1 order by 2 desc limit 200) x), '[]'),
      'cidades', coalesce((select jsonb_agg(x) from (select cidade, sum(q.n) n, sum(q.vazias) vazias from buscas q where q.dia between dfim - (nd - 1) and dfim and cidade <> '' group by 1 order by 2 desc limit 100) x), '[]')),
    'alertas', jsonb_build_object('boletim', (select count(*) from newsletter_inscritos where status = 'ativo'), 'celular', (select count(*) from push_inscritos), 'edicoes', (select count(*) from newsletter_edicoes where inicio >= ini and inicio < lim), 'enviados', (select coalesce(sum(enviados), 0) from newsletter_edicoes where inicio >= ini and inicio < lim)),
    'metas', coalesce((select jsonb_object_agg(chave, valor) from painel_metas), '{}'),
    'semana7', (select jsonb_build_object('visitas', count(*) filter (where kind = 'view'), 'cliques', count(*) filter (where kind = 'apply')) from events where created_at >= ((hoje - 6)::timestamp) at time zone tz),
    'banco', jsonb_build_object('bytes', pg_database_size(current_database()), 'eventos', (select count(*) from events), 'eventos_30d', (select count(*) from events where created_at > now() - interval '30 days'),
      'posts_li', (select count(*) from events where kind = 'view' and source = 'linkedin' and created_at >= ini and created_at < lim)),
    'medicoes', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'dados', dados) order by dia desc) from (select * from medicoes where dia <= dfim order by dia desc limit 1) m), '[]'),
    'medicoes_hist', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'lh', dados->'resumo') order by dia) from (select * from medicoes where dia <= dfim order by dia desc limit 90) m), '[]'),
    'concorrentes', (select jsonb_build_object('dia', dia, 'dados', dados->'concorrentes') from medicoes where dados ? 'concorrentes' and dia <= dfim order by dia desc limit 1),
    'no_ar', coalesce((select jsonb_agg(x) from (select to_char(dia, 'YYYY-MM') mes, min(dia) desde, sum(checagens) checagens, sum(no_ar) no_ar from disponibilidade group by 1 order by 1 desc limit 13) x), '[]')
  ) into r;

  -- Execuções do agendador da base, que só existem no Supabase.
  if to_regclass('cron.job_run_details') is not null then
    execute $q$ select coalesce(jsonb_agg(x), '[]') from (select j.jobname nome, count(d.*) filter (where d.status = 'succeeded') ok, count(d.*) filter (where d.status = 'failed') falhas, max(d.start_time) ultima
      from cron.job j left join cron.job_run_details d on d.jobid = j.jobid and d.start_time >= $1 and d.start_time < $2 group by 1 order by 1) x $q$ into aud using greatest(ini, now() - interval '30 days'), lim;
    r := r || jsonb_build_object('agenda', aud);
  end if;

  -- Medição de quem aceitou no aviso de cookies (migração 20270102000001). Sem as tabelas, a tela diz que falta medir.
  if to_regclass('public.visitantes_dia') is not null and to_regclass('public.paginas_dia') is not null then
    execute $q$
      with v as materialized (select * from visitantes_dia where dia <= $1), p as materialized (select * from paginas_dia where dia > $1 - $2 and dia <= $1)
      select jsonb_build_object('desde', (select min(dia) from v),
        'dau', (select coalesce(sum(n), 0) from v where dia = $1 - 1),
        'wau', (select coalesce(sum(n), 0) from v where dia between $1 - 7 and $1 - 1 and (anterior is null or anterior < $1 - 7)),
        'mau', (select coalesce(sum(n), 0) from v where dia between $1 - 30 and $1 - 1 and (anterior is null or anterior < $1 - 30)),
        'unicos', (select coalesce(sum(n), 0) from v where dia > $1 - $2 and (anterior is null or anterior <= $1 - $2)),
        'novos', (select coalesce(sum(n), 0) from v where dia > $1 - $2 and dia = primera),
        'recorrentes', (select coalesce(sum(n), 0) from v where dia > $1 - $2 and dia > primera and (anterior is null or anterior <= $1 - $2)),
        'meses', (select coalesce(jsonb_object_agg(mes, q), '{}') from (select to_char(dia, 'YYYY-MM') mes, sum(n) q from v where anterior is null or anterior < date_trunc('month', dia)::date group by 1) m),
        'idioma', (select coalesce(jsonb_object_agg(idioma, q), '{}') from (select idioma, sum(n) q from v where dia > $1 - $2 group by 1) m),
        'aparelho', (select coalesce(jsonb_object_agg(aparato, q), '{}') from (select aparato, sum(n) q from v where dia > $1 - $2 group by 1) m),
        'retorno', (select jsonb_agg(jsonb_build_object('dias', k, 'perfil', pf,
            'base', (select coalesce(sum(n), 0) from v where perfil = pf and dia = primera and primera <= $1 - k),
            'voltaram', (select coalesce(sum(n), 0) from v where perfil = pf and primera <= $1 - k and dia >= primera + k and (anterior is null or anterior < primera + k))) order by pf desc, k)
          from unnest(array[7, 30, 90]) k, unnest(array['persona', 'empresa']) pf),
        'paginas_vistas', (select coalesce(sum(n), 0) from p), 'segundos', (select coalesce(sum(segundos), 0) from p),
        'paginas', (select coalesce(jsonb_agg(x), '[]') from (select pagina, sum(n) n, sum(segundos) segundos from p group by 1 order by 2 desc limit 60) x),
        'vitais', (select jsonb_build_object('lcp', jsonb_build_array(sum(lcp_b), sum(lcp_m), sum(lcp_r)), 'inp', jsonb_build_array(sum(inp_b), sum(inp_m), sum(inp_r)), 'cls', jsonb_build_array(sum(cls_b), sum(cls_m), sum(cls_r))) from p))
    $q$ into aud using dfim, nd;
    r := r || jsonb_build_object('audiencia', aud);
  end if;
  return r;
end;
$$;
revoke execute on function admin_estrategico(int, date, date), admin_relatorio_premissas(jsonb), admin_relatorio_caso(text, int, text, boolean), admin_relatorio_caso_apagar(bigint) from public, anon, authenticated;
grant execute on function admin_estrategico(int, date, date), admin_relatorio_premissas(jsonb), admin_relatorio_caso(text, int, text, boolean), admin_relatorio_caso_apagar(bigint) to authenticated;
