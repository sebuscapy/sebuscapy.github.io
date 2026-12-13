-- LinkedIn: 8 posts individuales por día en horarios fijos y 2 posts de resumen (10h00 y 16h30), hora de Paraguay/Brasília (UTC-3).
-- 10 posts × 3 créditos × 31 días = 930 de los 1.000 créditos gratis de Make por mes.

-- Disparar un workflow pasando entradas (por ejemplo, el modo del post).
create or replace function agendador.disparar(workflow text, entradas jsonb) returns bigint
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
    body := jsonb_build_object('ref', 'main', 'inputs', coalesce(entradas, '{}'::jsonb)),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || btrim(clave, E' \t\r\n'),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'sebuscapy-agendador',
      'Content-Type', 'application/json'),
    timeout_milliseconds := 10000);
end;
$$;
revoke execute on function agendador.disparar(text, jsonb) from public, anon, authenticated;

-- Individuales (UTC): 9h05, 11h05, 14h05, 18h05, 21h05 y 12h35, 15h35, 19h35 en Paraguay.
select cron.schedule('github-linkedin', '5 0,12,14,17,21 * * *', $$select agendador.disparar('linkedin.yml')$$);
select cron.schedule('github-linkedin-media-hora', '35 15,18,22 * * *', $$select agendador.disparar('linkedin.yml')$$);
-- Resúmenes (UTC): 10h00 y 16h30 en Paraguay.
select cron.schedule('github-linkedin-resumo-noite', '0 13 * * *', $$select agendador.disparar('linkedin.yml', '{"modo":"resumo-noite"}'::jsonb)$$);
select cron.schedule('github-linkedin-resumo-manha', '30 19 * * *', $$select agendador.disparar('linkedin.yml', '{"modo":"resumo-manha"}'::jsonb)$$);
