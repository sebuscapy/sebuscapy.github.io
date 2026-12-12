-- El horario de GitHub no se dispara en este repositorio: la base también pide «Publicar en LinkedIn».
-- Cada 20 min de 9h05 a 20h45 (UTC-3); el propio workflow sigue apagado sin LINKEDIN_ATIVO=true y limita a 30 por día.



create or replace function agendador.disparar(workflow text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  clave text;
begin
  if workflow not in ('publicar.yml', 'copia-de-seguridad.yml', 'linkedin.yml') then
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

select cron.schedule('github-linkedin', '5,25,45 12-23 * * *', $$select agendador.disparar('linkedin.yml')$$);
