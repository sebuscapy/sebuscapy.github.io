-- Relatórios, fase 1: indicadores de um período, histórico (fotos semanais e mensais), limiares e textos editáveis no painel.
-- Nada aqui é estimado: sem dado, o valor volta nulo e a camada reports/metrics diz o que falta.
-- Os números e os textos ficam só na base; o repositório é público e guarda apenas o formato e o código.

-- ---------- idioma das buscas ----------
-- Idioma em que a pessoa usava o site ao buscar: só a soma por dia. Antes desta migração não era contado.
alter table buscas add column if not exists n_es integer not null default 0;
alter table buscas add column if not exists n_pt integer not null default 0;
drop function if exists registrar_busca(text, text, int);
create or replace function registrar_busca(p_termo text, p_cidade text, p_total int, p_idioma text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  t text := left(btrim(regexp_replace(lower(coalesce(p_termo, '')), '\s+', ' ', 'g')), 60);
  c text := coalesce(p_cidade, '');
  d date := (now() at time zone 'America/Asuncion')::date;
begin
  -- Um texto com e-mail, telefone ou cédula não é uma busca de vaga: não se guarda.
  if t ~ '@|https?:|www\.' or length(regexp_replace(t, '\D', '', 'g')) >= 5 then return; end if;
  if c <> '' and c <> 'Remoto' and not exists (select 1 from cities where name = c) then c := ''; end if;
  if (t = '' and c = '') or (t <> '' and length(t) < 2) then return; end if;
  if (select coalesce(sum(n), 0) from buscas where dia = d) >= 5000
     or ((select count(*) from buscas where dia = d) >= 1500 and not exists (select 1 from buscas where dia = d and termo = t and cidade = c)) then return; end if;
  insert into buscas as b (dia, termo, cidade, n, vazias, n_es, n_pt)
  values (d, t, c, 1, (coalesce(p_total, 1) = 0)::int, (p_idioma is not distinct from 'es')::int, (p_idioma is not distinct from 'pt')::int)
  on conflict (dia, termo, cidade) do update set n = b.n + 1, vazias = b.vazias + excluded.vazias, n_es = b.n_es + excluded.n_es, n_pt = b.n_pt + excluded.n_pt;
end $$;
revoke execute on function registrar_busca(text, text, int, text) from public;
grant execute on function registrar_busca(text, text, int, text) to anon, authenticated;

-- ---------- indicadores de um período ----------
-- O que aconteceu entre duas datas; dá para recalcular o passado. Leituras e visitas dos Estados Unidos ficam fora (padrão de robôs).
-- p_fontes_antes: «comparaveis» conta só vagas de fontes que já publicavam antes dessa data, para uma fonte nova não parecer mercado aquecido.
create or replace function relatorio_movimento(p_de date, p_ate date, p_fontes_antes date default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with lim as (select (p_de::timestamp) at time zone 'America/Asuncion' ini, ((p_ate + 1)::timestamp) at time zone 'America/Asuncion' fim),
  ev as materialized (
    select e.kind::text kind, e.job_id, coalesce(e.country, '') = 'US' eua from events e, lim where e.created_at >= lim.ini and e.created_at < lim.fim
  ), fontes as materialized (
    select case when source = 'company' then '(empresas)' else coalesce(source_name, '') end fonte, min(published_at) desde from jobs where published_at is not null group by 1
  ), vg as materialized (
    select j.id, j.area, j.city, j.source::text src, j.created_at, j.published_at, p_fontes_antes is not null and (f.desde at time zone 'America/Asuncion')::date < p_fontes_antes comp
    from jobs j join fontes f on f.fonte = case when j.source = 'company' then '(empresas)' else coalesce(j.source_name, '') end, lim
    where j.published_at >= lim.ini and j.published_at < lim.fim
  ), mv as materialized (
    select j.area, j.city, count(*) filter (where ev.kind = 'job_view' and not ev.eua) v, count(*) filter (where ev.kind = 'apply' and not ev.eua) c
    from ev join jobs j on j.id = ev.job_id group by 1, 2
  ), vc as materialized (select area, city, count(*) n, count(*) filter (where comp) comp from vg group by 1, 2),
  tudo as materialized (select area, city, n, comp, 0::bigint v, 0::bigint c from vc union all select area, city, 0, 0, v, c from mv),
  rb as materialized (select x.* from robo_execucoes x, lim where x.modo = 'real' and x.inicio >= lim.ini and x.inicio < lim.fim)
  select jsonb_build_object(
    'visitas', (select count(*) from ev where kind = 'view' and not eua), 'leituras', (select count(*) from ev where kind = 'job_view' and not eua),
    'cliques', (select count(*) from ev where kind = 'apply' and not eua), 'cliques_vaga', (select count(*) from ev where kind = 'apply' and not eua and job_id is not null),
    'compartilhamentos', (select count(*) from ev where kind in ('share_whatsapp', 'copy_link')),
    'vagas', (select count(*) from vg), 'vagas_comparaveis', case when p_fontes_antes is not null then (select count(*) from vg where comp) end, 'vagas_empresas', (select count(*) from vg where src = 'company'),
    'sla_horas', (select round((percentile_cont(0.5) within group (order by extract(epoch from published_at - created_at) / 3600))::numeric, 1) from vg where src = 'company'),
    'buscas', (select coalesce(sum(n), 0) from buscas where dia between p_de and p_ate), 'buscas_vazias', (select coalesce(sum(vazias), 0) from buscas where dia between p_de and p_ate),
    'buscas_es', (select coalesce(sum(n_es), 0) from buscas where dia between p_de and p_ate), 'buscas_pt', (select coalesce(sum(n_pt), 0) from buscas where dia between p_de and p_ate),
    'visitantes', (select coalesce(sum(n), 0) from visitantes_dia where dia between p_de and p_ate and (anterior is null or anterior < p_de)),
    'visitantes_pt', (select coalesce(sum(n), 0) from visitantes_dia where dia between p_de and p_ate and (anterior is null or anterior < p_de) and idioma = 'pt'),
    'visitantes_desde', (select min(dia) from visitantes_dia),
    'denuncias', (select count(*) from reports r, lim where r.created_at >= lim.ini and r.created_at < lim.fim), 'retiradas_pedidas', (select count(*) from takedowns r, lim where r.created_at >= lim.ini and r.created_at < lim.fim),
    'empresas_novas', (select count(*) from companies r, lim where r.created_at >= lim.ini and r.created_at < lim.fim),
    'robo_execucoes', (select count(*) from rb), 'robo_com_erro', (select count(*) from rb where coalesce(cardinality(erros), 0) > 0), 'robo_desde', (select min((inicio at time zone 'America/Asuncion')::date) from robo_execucoes where modo = 'real'),
    'robo_filtro', coalesce((select jsonb_object_agg(k, s) from (select i.key k, sum(i.value::numeric) s from rb, jsonb_each(rb.resumo) f, jsonb_each_text(f.value) i
      where jsonb_typeof(rb.resumo) = 'object' and jsonb_typeof(f.value) = 'object' and i.value ~ '^\d+$' group by 1) y), '{}'),
    'areas', coalesce((select jsonb_agg(x order by x.vagas desc, x.nome) from (select area nome, sum(n)::int vagas, sum(comp)::int comparaveis, sum(v)::int leituras, sum(c)::int cliques from tudo group by 1) x), '[]'),
    'cidades', coalesce((select jsonb_agg(x order by x.vagas desc, x.nome) from (select city nome, sum(n)::int vagas, sum(comp)::int comparaveis, sum(v)::int leituras, sum(c)::int cliques from tudo group by 1) x), '[]'),
    'por_vaga', coalesce((select jsonb_agg(x) from (select j.slug, j.title t, j.area, j.city cidade, j.published_at pub, count(*) filter (where ev.kind = 'job_view' and not ev.eua) v, count(*) filter (where ev.kind = 'apply' and not ev.eua) c
      from ev join jobs j on j.id = ev.job_id group by j.id having count(*) filter (where not ev.eua) > 0 order by 6 desc, 7 desc, 1 limit 300) x), '[]')
  );
$$;
-- O que muda sem deixar rastro: só se sabe do passado se houver uma foto.
create or replace function relatorio_situacao() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with a as materialized (select j.*, lower(concat_ws(' ', j.title, j.description, j.requirements)) txt from jobs j join public_jobs p on p.id = j.id)
  select jsonb_build_object(
    'vagas_no_ar', (select count(*) from a), 'com_salario', (select count(*) from a where coalesce(salary_min, salary_max) is not null), 'citam_portugues', (select count(*) from a where wants_portuguese or txt ~ 'portugu'),
    'mais_7_dias', (select count(*) from a where published_at < now() - interval '7 days'),
    'links_conferidos', (select count(*) from a where ingest_meta->'conferencia'->>'r' is not null), 'links_abertos', (select count(*) from a where ingest_meta->'conferencia'->>'r' = 'aberta'),
    'retidas', (select count(*) from jobs where status = 'review'), 'denuncias_abertas', (select count(*) from reports where status = 'open'),
    'empresas', (select count(*) from companies), 'empresas_aprovadas', (select count(*) from companies where status = 'approved'), 'empresas_esperando', (select count(*) from companies where status = 'pending'),
    'boletim', (select count(*) from newsletter_inscritos where status = 'ativo'), 'celular', (select count(*) from push_inscritos),
    'metas', coalesce((select jsonb_object_agg(chave, valor) from painel_metas), '{}'),
    'areas', coalesce((select jsonb_object_agg(area, n) from (select area, count(*) n from a group by 1) x), '{}'), 'cidades', coalesce((select jsonb_object_agg(city, n) from (select city, count(*) n from a group by 1) x), '{}'),
    'fontes', coalesce((select jsonb_object_agg(f, n) from (select case when source = 'company' then '(empresas)' else coalesce(source_name, '') end f, count(*) n from a group by 1) x), '{}'));
$$;
revoke all on function relatorio_movimento(date, date, date), relatorio_situacao() from public, anon, authenticated;

-- ---------- histórico ----------
create table if not exists relatorio_snapshots (
  tipo text not null check (tipo in ('semanal', 'mensal')), de date not null, ate date not null check (ate >= de),
  dados jsonb not null, criado_em timestamptz not null default now(), primary key (tipo, ate)
);
alter table relatorio_snapshots enable row level security;
revoke all on relatorio_snapshots from anon, authenticated;

-- Foto da última semana completa (segunda a domingo) ou do último mês completo. Não troca a que já existe.
create or replace function agendador.relatorio_fotografar(p_tipo text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare hoje date := (now() at time zone 'America/Asuncion')::date; a date; z date;
begin
  if p_tipo = 'semanal' then z := date_trunc('week', hoje)::date - 1; a := z - 6;
  elsif p_tipo = 'mensal' then z := date_trunc('month', hoje)::date - 1; a := date_trunc('month', z)::date;
  else raise exception 'Tipo inválido' using errcode = '22023'; end if;
  -- A situação é a do momento da foto: mais de 3 dias depois ela já não conta o fim do período.
  if hoje - z > 3 then return; end if;
  insert into relatorio_snapshots (tipo, de, ate, dados)
  values (p_tipo, a, z, jsonb_build_object('versao', 1, 'movimento', relatorio_movimento(a, z) - 'por_vaga', 'situacao', relatorio_situacao(),
    'tecnica', (select jsonb_build_object('dia', dia, 'resumo', dados->'resumo') from medicoes where dia <= z order by dia desc limit 1)))
  on conflict (tipo, ate) do nothing;
end $$;
revoke all on function agendador.relatorio_fotografar(text) from public, anon, authenticated;
select cron.schedule('relatorio-semanal', '20 4 * * 1,2', $$select agendador.relatorio_fotografar('semanal')$$);
select cron.schedule('relatorio-mensal', '25 4 1,2 * *', $$select agendador.relatorio_fotografar('mensal')$$);

-- ---------- limiares e textos editáveis ----------
alter table relatorio_textos drop constraint if exists relatorio_textos_chave_check;
alter table relatorio_textos add constraint relatorio_textos_chave_check check (chave in ('comparativo', 'premissas', 'riscos', 'conformidade', 'roteiro', 'limiares'));
-- A tela confere os campos (reports/metrics/qualitativos.js); aqui só quem pode, a chave e o tamanho. null volta ao modelo em branco.
create or replace function admin_relatorio_texto(p_chave text, p_dados jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_dados is null or jsonb_typeof(p_dados) = 'null' then delete from relatorio_textos where chave = p_chave; return; end if;
  if jsonb_typeof(p_dados) <> 'object' or length(p_dados::text) > 60000 then raise exception 'Datos no válidos' using errcode = '22023'; end if;
  insert into relatorio_textos (chave, dados) values (p_chave, p_dados) on conflict (chave) do update set dados = excluded.dados, atualizado_em = now();
end $$;
revoke all on function admin_relatorio_texto(text, jsonb) from public, anon;
grant execute on function admin_relatorio_texto(text, jsonb) to authenticated;

-- ---------- leitura para a camada de dados ----------
-- Devolve o período pedido e o anterior do mesmo tamanho. O anterior só vale se o site já registrava visitas em todo ele.
create or replace function admin_relatorio_medidas(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare hoje date := (now() at time zone 'America/Asuncion')::date; z date := least(p_ate, hoje); n int; a0 date; z0 date; primeiro date; tem boolean;
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_de is null or p_ate is null or p_de > z or z - p_de > 1100 then raise exception 'Período inválido' using errcode = '22023'; end if;
  n := z - p_de + 1; a0 := p_de - n; z0 := p_de - 1;
  select (min(created_at) at time zone 'America/Asuncion')::date into primeiro from events;
  tem := coalesce(a0 >= primeiro, false);
  return jsonb_build_object('hoje', hoje, 'historico_desde', primeiro,
    'atual', jsonb_build_object('de', p_de, 'ate', z, 'movimento', relatorio_movimento(p_de, z, a0),
      'situacao', case when z = hoje then relatorio_situacao() else (select dados->'situacao' from relatorio_snapshots where ate = z order by tipo desc limit 1) end,
      'tecnica', (select jsonb_build_object('dia', dia, 'dados', dados) from medicoes where dia <= z order by dia desc limit 1)),
    'anterior', jsonb_build_object('de', a0, 'ate', z0, 'movimento', case when tem then relatorio_movimento(a0, z0, a0) end,
      'foto', (select jsonb_build_object('tipo', tipo, 'ate', ate) from relatorio_snapshots where ate between z0 - 3 and z0 + 3 order by abs(ate - z0), tipo desc limit 1),
      'situacao', (select dados->'situacao' from relatorio_snapshots where ate between z0 - 3 and z0 + 3 order by abs(ate - z0), tipo desc limit 1),
      'tecnica', (select jsonb_build_object('dia', dia, 'dados', dados) from medicoes where dia <= z0 order by dia desc limit 1)),
    'fotos', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'de', de, 'ate', ate, 'vagas_no_ar', dados->'situacao'->'vagas_no_ar', 'visitas', dados->'movimento'->'visitas', 'leituras', dados->'movimento'->'leituras', 'cliques', dados->'movimento'->'cliques') order by ate desc, tipo)
      from (select * from relatorio_snapshots order by ate desc limit 80) s), '[]'),
    'textos', coalesce((select jsonb_object_agg(chave, jsonb_build_object('dados', dados, 'em', atualizado_em)) from relatorio_textos), '{}'));
end $$;
revoke all on function admin_relatorio_medidas(date, date) from public, anon;
grant execute on function admin_relatorio_medidas(date, date) to authenticated;
