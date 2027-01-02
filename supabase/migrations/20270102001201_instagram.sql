-- Instagram: un carrusel después de cada búsqueda. El token vigente queda fuera de la API, como una contraseña.
create table if not exists instagram_posts (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  vagas uuid[] not null default '{}',
  erro text);
alter table instagram_posts enable row level security;
revoke all on instagram_posts from public, anon, authenticated;
create table if not exists agendador.instagram (
  id int primary key default 1 check (id = 1),
  token text, semente text, renovado_em timestamptz);
alter table agendador.instagram enable row level security;
revoke all on agendador.instagram from public, anon, authenticated;
insert into agendador.instagram (id) values (1) on conflict do nothing;

create or replace function agendador.disparar(workflow text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  clave text;
begin
  if workflow not in ('publicar.yml', 'copia-de-seguridad.yml', 'linkedin.yml', 'avisos-push.yml', 'resumo-semana.yml', 'conferir-anuncios.yml', 'robo-vagas.yml', 'newsletter.yml', 'avisos.yml', 'avisos-empresas.yml', 'canais.yml', 'instagram.yml') then
    raise exception 'Tarea desconocida: %', workflow;
  end if;
  select decrypted_secret into clave from vault.decrypted_secrets where name = 'github_agendador';
  if clave is null then
    raise exception 'Falta la clave github_agendador en Vault';
  end if;
  return net.http_post(
    url := 'https://api.github.com/repos/sebuscapy/sebuscapy.github.io/actions/workflows/' || workflow || '/dispatches',
    body := jsonb_build_object('ref', 'main'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || btrim(clave, E' \t\r\n'),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'sebuscapy-agendador',
      'Content-Type', 'application/json'),
    timeout_milliseconds := 10000);
end;
$$;
revoke execute on function agendador.disparar(text) from public, anon, authenticated;

create or replace function admin_canais() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s agendador.canal_sessao;
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into s from agendador.canal_sessao where id = 1;
  return jsonb_build_object(
    'whatsapp', jsonb_build_object(
      'estado', case when s.estado in ('pedido', 'codigo') and s.pedido_em < now() - interval '8 minutes' then 'desligado' else s.estado end,
      'codigo', case when s.estado = 'codigo' and is_manager() and s.codigo_em > now() - interval '3 minutes' then s.codigo end),
    'instagram', (select jsonb_build_object('ligado', i.token is not null, 'post', (select to_jsonb(p) from (select em, cardinality(vagas) n, erro from instagram_posts order by em desc limit 1) p)) from agendador.instagram i where i.id = 1),
    'agenda', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'em', a.em, 'whatsapp', a.whatsapp) order by a.em) from agendador.canal_agenda a
      where a.feito_em is null and a.em > now() and a.dia = ((now() at time zone 'UTC') - interval '3 hours')::date), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(x) from (select canal, destino, tipo, em, cardinality(vagas) n, erro from canal_posts order by em desc limit 24) x), '[]'::jsonb));
end;
$$;

select cron.schedule('github-instagram', '20 13,18,21 * * *', $$select agendador.disparar('instagram.yml')$$);
