-- El horario de GitHub Actions no se dispara en este repositorio: la base pide la publicación y la copia.
-- La clave de GitHub (solo «Actions» de este repositorio) está en Vault con el nombre «github_agendador».
-- No se guarda aquí. Si vence, se crea otra en GitHub y se cambia en Vault.

create extension if not exists pg_net;

create schema if not exists agendador;
revoke all on schema agendador from public;

create or replace function agendador.disparar(workflow text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  clave text;
begin
  if workflow not in ('publicar.yml', 'copia-de-seguridad.yml') then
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

select cron.schedule('github-publicar', '7,37 * * * *', $$select agendador.disparar('publicar.yml')$$);
select cron.schedule('github-copia', '17 6 * * *', $$select agendador.disparar('copia-de-seguridad.yml')$$);
