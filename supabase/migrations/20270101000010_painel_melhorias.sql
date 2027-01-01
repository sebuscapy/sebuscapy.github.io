-- Painel da equipe: alertas, metas, resumo semanal por e-mail, buscas sem resultado, posts do LinkedIn,
-- conferência dos anúncios e ações em várias vagas. Nada aqui identifica visitantes.

-- ---------- o que as pessoas buscam ----------
-- Só somas por dia: o texto buscado, a cidade e quantas vezes não apareceu nenhuma vaga.
create table if not exists buscas (
  dia    date not null,
  termo  text not null default '' check (char_length(termo) <= 60),
  cidade text not null default '' check (char_length(cidade) <= 80),
  n      integer not null default 0,
  vazias integer not null default 0,
  primary key (dia, termo, cidade)
);
alter table buscas enable row level security;
revoke all on buscas from anon, authenticated;

create or replace function registrar_busca(p_termo text, p_cidade text, p_total int) returns void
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
  insert into buscas as b (dia, termo, cidade, n, vazias) values (d, t, c, 1, (coalesce(p_total, 1) = 0)::int)
  on conflict (dia, termo, cidade) do update set n = b.n + 1, vazias = b.vazias + excluded.vazias;
end $$;
revoke execute on function registrar_busca(text, text, int) from public;
grant execute on function registrar_busca(text, text, int) to anon, authenticated;

create or replace function admin_buscas(p_dias int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ini date := case when p_dias between 1 and 366 then (now() at time zone 'America/Asuncion')::date - (p_dias - 1) else '2000-01-01' end;
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'desde', (select min(dia) from buscas),
    'total', (select coalesce(sum(n), 0) from buscas where dia >= ini),
    'vazias', (select coalesce(sum(vazias), 0) from buscas where dia >= ini),
    'sem_resultado', coalesce((select jsonb_agg(x) from (select termo, cidade, sum(vazias) n from buscas where dia >= ini group by 1, 2 having sum(vazias) > 0 order by 3 desc, 1, 2 limit 40) x), '[]'),
    'mais', coalesce((select jsonb_agg(x) from (select termo, cidade, sum(n) n, sum(vazias) vazias from buscas where dia >= ini group by 1, 2 order by 3 desc, 1, 2 limit 40) x), '[]'));
end $$;

-- ---------- posts do LinkedIn ----------
-- Visitas vindas do LinkedIn que entraram direto na página de cada vaga. Os cliques contam a origem desde 01/01/2027;
-- antes disso a origem do clique não era anotada.
create or replace function admin_linkedin() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'visitas', (select count(*) from events where kind = 'view' and source = 'linkedin'),
    'vagas', coalesce((select jsonb_object_agg(x.slug, to_jsonb(x) - 'slug') from (
      select j.slug, max(j.title) titulo, count(*) filter (where e.kind = 'view') visitas, count(*) filter (where e.kind = 'apply') cliques
      from (
        select split_part(page, '/', 3) slug, kind::text kind from events where kind = 'view' and source = 'linkedin' and page like '/vacancia/%'
        union all
        select jj.slug, ev.kind::text from events ev join jobs jj on jj.id = ev.job_id where ev.kind = 'apply' and (ev.source = 'linkedin' or (ev.source is null and ev.created_at < '2027-01-02'))
      ) e join jobs j on j.slug = e.slug group by j.slug) x), '{}'));
end $$;

-- ---------- metas ----------
create table if not exists painel_metas (
  chave text primary key check (chave in ('cliques', 'visitas', 'empresas', 'boletim')),
  valor integer not null check (valor between 1 and 1000000)
);
alter table painel_metas enable row level security;
revoke all on painel_metas from anon, authenticated;

create or replace function admin_meta_salvar(p_chave text, p_valor int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if coalesce(p_valor, 0) <= 0 then delete from painel_metas where chave = p_chave;
  else insert into painel_metas (chave, valor) values (p_chave, p_valor) on conflict (chave) do update set valor = excluded.valor; end if;
end $$;

-- ---------- alertas ----------
-- robo: nenhuma corrida há 20 horas, corrida que não terminou, ou 3 dias sem carregar nenhuma vaga.
-- visitas: os 3 últimos dias completos com menos da metade da média dos 14 anteriores (só com pelo menos 8 visitas por dia).
create or replace function agendador.alertas() returns table (chave text, tipo text, detalhe text)
language sql stable security definer set search_path = '' as $$
  with h as (select (now() at time zone 'America/Asuncion')::date hoje),
  u as (select inicio, fim from public.robo_execucoes where modo = 'real' order by inicio desc limit 1),
  v as (
    select count(*) filter (where d >= hoje - 3)::numeric / 3 recente, count(*) filter (where d < hoje - 3)::numeric / 14 antes
    from (select (created_at at time zone 'America/Asuncion')::date d from public.events where kind = 'view' and created_at > now() - interval '19 days') e, h
    where d between hoje - 17 and hoje - 1)
  select 'robo:' || hoje, 'robo', case
      when u.inicio < now() - interval '20 hours' then 'O robô de vagas não roda há ' || floor(extract(epoch from now() - u.inicio) / 3600) || ' horas.'
      when u.fim is null and u.inicio < now() - interval '2 hours' then 'A última corrida do robô de vagas começou e não terminou.'
      else 'O robô de vagas não carrega nenhuma vaga há mais de 3 dias.' end
  from u, h
  where u.inicio < now() - interval '20 hours' or (u.fim is null and u.inicio < now() - interval '2 hours')
     or not exists (select 1 from public.jobs where ingest = 'robo' and created_at > now() - interval '72 hours')
  union all
  select 'visitas:' || to_char(hoje, 'IYYY-IW'), 'visitas',
    'As visitas caíram: ' || round(recente) || ' por dia nos últimos 3 dias, contra ' || round(antes) || ' por dia nas duas semanas anteriores.'
  from v, h where antes >= 8 and recente < antes / 2;
$$;
revoke execute on function agendador.alertas() from public, anon, authenticated;

-- Os alertas entram na fila de avisos por e-mail. Não geram o lembrete diário nem contam como item para analisar.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('agendador.avisos_pendencias()'::regprocedure) into d;
  if position('agendador.alertas()' in d) = 0 then
    n := replace(d, 'select ''empresa:'' || id, ''empresa'' from public.companies where status = ''pending''',
      'select ''empresa:'' || id, ''empresa'' from public.companies where status = ''pending''' || E'\n  union all select chave, tipo from agendador.alertas()');
    if n = d then raise exception 'avisos_pendencias: texto inesperado'; end if;
    execute n;
  end if;
  select pg_get_functiondef('agendador.avisos_motivo()'::regprocedure) into d;
  if position('''visitas''' in d) = 0 then
    n := replace(d, 'tipo <> ''auto''', 'tipo not in (''auto'', ''robo'', ''visitas'')');
    if n = d then raise exception 'avisos_motivo: texto inesperado'; end if;
    execute n;
  end if;
  select pg_get_functiondef('agendador.avisos_conteudo(boolean)'::regprocedure) into d;
  if position('agendador.alertas()' in d) = 0 then
    n := replace(d, '''motivo'', m,', '''motivo'', m,' || E'\n    ''alertas'', (select coalesce(jsonb_agg(detalhe), ''[]'') from agendador.alertas()),');
    if n = d then raise exception 'avisos_conteudo: texto inesperado'; end if;
    execute n;
  end if;
end $$;

-- ---------- início do painel: alertas, metas e conferência dos anúncios ----------
create or replace function admin_painel() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare semana timestamptz := now() - interval '7 days';
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'alertas', (select coalesce(jsonb_agg(detalhe), '[]') from agendador.alertas()),
    'metas', (select coalesce(jsonb_object_agg(chave, valor), '{}') from painel_metas),
    'atual', jsonb_build_object(
      'cliques', (select count(*) from events where kind = 'apply' and created_at > semana),
      'visitas', (select count(*) from events where kind = 'view' and created_at > semana),
      'empresas', (select count(*) from companies where status = 'approved'),
      'boletim', (select count(*) from newsletter_inscritos where status = 'ativo')),
    'links', jsonb_build_object(
      'ultima', (select max(ingest_meta ->> 'conferida') from jobs where ingest_meta ? 'conferida'),
      'abertas', (select count(*) from jobs where status = 'published' and ingest_meta #>> '{conferencia,r}' = 'aberta'),
      'nao_lidas', (select count(*) from jobs where status = 'published' and expires_at > now() and not coalesce(ingest_meta, '{}') ? 'conferencia'),
      'quebrados', coalesce((select jsonb_agg(x) from (
        select id, title, slug, source_name fonte, coalesce(ingest_meta #>> '{conferencia,url}', source_url, apply_url) url, ingest_meta #>> '{conferencia,m}' motivo, ingest_meta ->> 'conferida' quando
        from jobs where status = 'published' and expires_at > now() and ingest_meta #>> '{conferencia,r}' in ('duvida', 'quebrado')
        order by (ingest_meta #>> '{conferencia,r}' = 'quebrado') desc, ingest_meta ->> 'conferida' desc, title limit 100) x), '[]'),
      'fechadas', coalesce((select jsonb_agg(x) from (
        select id, title, source_name fonte, source_url url, regexp_replace(admin_note, '^conferencia: ', '') motivo, updated_at quando
        from jobs where status = 'expired' and admin_note like 'conferencia: %' and updated_at > now() - interval '14 days' order by updated_at desc limit 100) x), '[]')));
end $$;

-- ---------- várias vagas de uma vez ----------
-- renovar: p_dias a partir de hoje, para vagas no ar ou vencidas. Não volta vaga que a conferência encontrou fechada
-- nem vaga de empresa sem conta aprovada. retirar: tira do ar. Devolve quantas mudaram e quantas ficaram como estavam.
create or replace function admin_vagas_lote(p_ids uuid[], p_acao text, p_dias int default 14) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if cardinality(p_ids) is null or cardinality(p_ids) > 500 then raise exception 'Escolha de 1 a 500 vagas' using errcode = 'P0001'; end if;
  if p_acao = 'renovar' then
    if p_dias is null or p_dias not between 1 and 60 then raise exception 'Prazo de 1 a 60 dias' using errcode = 'P0001'; end if;
    update jobs j set status = 'published', expires_at = now() + make_interval(days => p_dias)
    where j.id = any (p_ids) and j.status in ('published', 'expired')
      and not (j.status = 'expired' and coalesce(j.admin_note, '') like 'conferencia:%')
      and (j.company_id is null or exists (select 1 from companies c where c.id = j.company_id and c.status = 'approved' and (c.suspended_until is null or c.suspended_until < now())));
  elsif p_acao = 'retirar' then
    update jobs set status = 'removed', admin_note = coalesce(admin_note, 'Retirada pela equipe no painel')
    where id = any (p_ids) and status in ('published', 'review', 'expired');
  else raise exception 'Ação desconhecida' using errcode = 'P0001'; end if;
  get diagnostics n = row_count;
  return jsonb_build_object('mudaram', n, 'iguais', (select count(distinct x) from unnest(p_ids) x) - n);
end $$;

-- ---------- resumo da semana por e-mail ----------
create table if not exists agendador.resumo_semana_estado (
  semana date primary key,                 -- segunda-feira em que o resumo sai
  disparado_em timestamptz, enviado_em timestamptz
);
revoke all on agendador.resumo_semana_estado from public, anon, authenticated;

-- Os números da semana passada (segunda a domingo) e da anterior.
create or replace function agendador.resumo_semana() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tz constant text := 'America/Asuncion';
  seg date := date_trunc('week', now() at time zone tz)::date;
  a timestamptz := (seg - 7)::timestamp at time zone tz;
  b timestamptz := seg::timestamp at time zone tz;
  z timestamptz := (seg - 14)::timestamp at time zone tz;
begin
  return jsonb_build_object(
    'semana', seg, 'de', seg - 7, 'ate', seg - 1,
    'numeros', (select jsonb_agg(jsonb_build_array(nome, atual, antes) order by o) from (
      select 1 o, 'Visitas' nome, count(*) filter (where created_at >= a) atual, count(*) filter (where created_at < a) antes from public.events where kind = 'view' and created_at >= z and created_at < b
      union all select 2, 'Leituras de vagas', count(*) filter (where created_at >= a), count(*) filter (where created_at < a) from public.events where kind = 'job_view' and created_at >= z and created_at < b
      union all select 3, 'Cliques para se candidatar', count(*) filter (where created_at >= a), count(*) filter (where created_at < a) from public.events where kind = 'apply' and created_at >= z and created_at < b
      union all select 4, 'Vagas novas', count(*) filter (where published_at >= a), count(*) filter (where published_at < a) from public.jobs where published_at >= z and published_at < b
      union all select 5, 'Empresas novas', count(*) filter (where created_at >= a), count(*) filter (where created_at < a) from public.companies where created_at >= z and created_at < b) x),
    'no_ar', (select count(*) from public.jobs where status = 'published' and expires_at > now()),
    'vencem', (select count(*) from public.jobs where status = 'published' and expires_at > now() and expires_at < now() + interval '7 days'),
    'vagas', coalesce((select jsonb_agg(jsonb_build_array(titulo, n)) from (select max(j.title) titulo, count(*) n from public.events e join public.jobs j on j.id = e.job_id where e.kind = 'apply' and e.created_at >= a and e.created_at < b group by j.id order by 2 desc, 1 limit 5) x), '[]'),
    'origens', coalesce((select jsonb_agg(jsonb_build_array(o, n)) from (select coalesce(source, 'directo') o, count(*) n from public.events where kind = 'view' and created_at >= a and created_at < b group by 1 order by 2 desc limit 5) x), '[]'),
    'buscas', coalesce((select jsonb_agg(jsonb_build_array(termo, cidade, n)) from (select termo, cidade, sum(vazias) n from public.buscas where dia >= seg - 7 and dia < seg group by 1, 2 having sum(vazias) > 0 order by 3 desc, 1, 2 limit 5) x), '[]'),
    'meta_cliques', (select valor from public.painel_metas where chave = 'cliques'),
    'alertas', (select coalesce(jsonb_agg(detalhe), '[]') from agendador.alertas()),
    'destinatarios', (select coalesce(jsonb_agg(d), '[]') from agendador.avisos_destinatarios() d));
end $$;

-- Segunda-feira, a partir das 8h do Paraguai. Se o envio falhar, tenta de novo a cada 40 minutos até o meio-dia.
create or replace function agendador.resumo_semana_verificar() returns boolean
language plpgsql security definer set search_path = '' as $$
declare local timestamp := now() at time zone 'America/Asuncion'; seg date := local::date;
begin
  if extract(isodow from local) <> 1 or extract(hour from local) not between 8 and 11 then return false; end if;
  if not exists (select 1 from agendador.avisos_destinatarios()) then return false; end if;
  insert into agendador.resumo_semana_estado (semana) values (seg) on conflict do nothing;
  update agendador.resumo_semana_estado set disparado_em = now()
  where semana = seg and enviado_em is null and (disparado_em is null or disparado_em < now() - interval '40 minutes');
  if not found then return false; end if;
  perform agendador.disparar('resumo-semana.yml');
  return true;
end $$;
-- O GitHub reserva o envio antes de mandar: duas corridas ao mesmo tempo não mandam dois e-mails.
create or replace function agendador.resumo_semana_registrar(ok boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare seg date := date_trunc('week', now() at time zone 'America/Asuncion')::date;
begin
  insert into agendador.resumo_semana_estado (semana) values (seg) on conflict do nothing;
  update agendador.resumo_semana_estado set enviado_em = case when ok then now() end where semana = seg and (enviado_em is null or not ok);
  return found;
end $$;
revoke execute on function agendador.resumo_semana(), agendador.resumo_semana_verificar(), agendador.resumo_semana_registrar(boolean) from public, anon, authenticated;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('agendador.disparar(text)'::regprocedure) into d;
  if position('''resumo-semana.yml''' in d) = 0 then
    n := replace(d, '''linkedin.yml''', '''linkedin.yml'', ''resumo-semana.yml''');
    if n = d then raise exception 'disparar: no se encontró la lista de tareas'; end if;
    execute n;
  end if;
end $$;
select cron.schedule('resumo-semana', '*/10 11-14 * * 1', $$select agendador.resumo_semana_verificar()$$);

revoke execute on function admin_buscas(int), admin_linkedin(), admin_meta_salvar(text, int), admin_painel(), admin_vagas_lote(uuid[], text, int) from public, anon, authenticated;
grant execute on function admin_buscas(int), admin_linkedin(), admin_meta_salvar(text, int), admin_painel(), admin_vagas_lote(uuid[], text, int) to authenticated;
