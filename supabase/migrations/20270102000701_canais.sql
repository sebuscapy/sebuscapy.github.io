-- Canales de Telegram (robô oficial) y WhatsApp (sesión vinculada a un número reservado): un resumen después de cada búsqueda.
create table if not exists canal_posts (
  id bigint generated always as identity primary key,
  canal text not null check (canal in ('telegram', 'whatsapp')),
  em timestamptz not null default now(),
  vagas uuid[] not null default '{}',
  erro text);
alter table canal_posts enable row level security;
revoke all on canal_posts from public, anon, authenticated;

-- La sesión de WhatsApp vale como una contraseña: queda fuera de la API. El número se borra al terminar de conectar.
create table if not exists agendador.canal_sessao (
  id int primary key default 1 check (id = 1),
  estado text not null default 'desligado' check (estado in ('desligado', 'pedido', 'codigo', 'ligado', 'caiu')),
  telefone text, codigo text, pedido_em timestamptz, codigo_em timestamptz, mudou_em timestamptz not null default now(),
  arquivos jsonb);
alter table agendador.canal_sessao enable row level security;
revoke all on agendador.canal_sessao from public, anon, authenticated;
insert into agendador.canal_sessao (id) values (1) on conflict do nothing;

create or replace function agendador.disparar(workflow text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  clave text;
begin
  if workflow not in ('publicar.yml', 'copia-de-seguridad.yml', 'linkedin.yml', 'avisos-push.yml', 'resumo-semana.yml', 'conferir-anuncios.yml', 'robo-vagas.yml', 'newsletter.yml', 'avisos.yml', 'avisos-empresas.yml', 'canais.yml') then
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
    'posts', coalesce((select jsonb_agg(x) from (select canal, em, cardinality(vagas) n, erro from canal_posts order by em desc limit 12) x), '[]'::jsonb));
end;
$$;
create or replace function admin_canal_conectar(p_telefone text) returns text
language plpgsql security definer set search_path = public as $$
declare t text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if t !~ '^[1-9][0-9]{9,14}$' then raise exception 'Escreva o número com o código do país' using errcode = 'P0001'; end if;
  update agendador.canal_sessao set estado = 'pedido', telefone = t, codigo = null, pedido_em = now(), mudou_em = now()
    where id = 1 and (pedido_em is null or pedido_em < now() - interval '2 minutes');
  if not found then raise exception 'Espere 2 minutos para tentar de novo' using errcode = 'P0001'; end if;
  perform agendador.disparar('canais.yml');
  return 'ok';
end;
$$;
revoke execute on function admin_canais(), admin_canal_conectar(text) from public, anon;
grant execute on function admin_canais(), admin_canal_conectar(text) to authenticated;

-- 50 minutos después de cada búsqueda: el sitio ya tiene las páginas nuevas.
select cron.schedule('github-canais', '50 12,17,20 * * *', $$select agendador.disparar('canais.yml')$$);
