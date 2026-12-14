-- Avisos por e-mail para a equipe quando há algo para analisar:
-- empresas aguardando aprovação, vagas em revisão, denúncias abertas e recursos abertos.
-- A base decide quando avisar e pede ao GitHub o envio (avisos.yml), como já faz com a publicação.
-- Quem recebe: todas as pessoas da equipe (tabela admins) com e-mail confirmado e o aviso ligado.
-- O e-mail leva só as quantidades e o link do painel, nunca o conteúdo das denúncias.

alter table admins add column if not exists email_notices boolean not null default true;

create table if not exists agendador.avisos_estado (
  id          int primary key default 1 check (id = 1),
  avisadas    text[] not null default '{}',  -- pendências que já estavam no último e-mail
  preparadas  text[],                        -- pendências do e-mail que está sendo enviado agora
  enviado_em  timestamptz,
  lembrete_em date,                          -- dia (horário de Asunción) do último lembrete da manhã
  disparado_em timestamptz
);
insert into agendador.avisos_estado (id) values (1) on conflict (id) do nothing;
revoke all on agendador.avisos_estado from public, anon, authenticated;

create or replace function agendador.avisos_pendencias() returns table (chave text, tipo text)
language sql stable security definer set search_path = '' as $$
  select 'empresa:' || id, 'empresa' from public.companies where status = 'pending'
  union all select 'vaga:' || id, 'vaga' from public.jobs where status = 'review'
  union all select 'denuncia:' || id, 'denuncia' from public.reports where status = 'open'
  union all select 'recurso:' || id, 'recurso' from public.appeals where status = 'open';
$$;

create or replace function agendador.avisos_destinatarios() returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct lower(u.email::text)
  from public.admins a join auth.users u on u.id = a.user_id
  where a.email_notices and u.email is not null and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until < now()) and u.deleted_at is null;
$$;

-- 'novo': chegou pendência que ainda não foi avisada (no máximo um e-mail por hora).
-- 'lembrete': ainda há pendências e hoje, a partir das 8h de Asunción, ninguém foi lembrado.
create or replace function agendador.avisos_motivo() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  e agendador.avisos_estado;
  pend text[];
  local timestamp := now() at time zone 'America/Asuncion';
begin
  select * into e from agendador.avisos_estado where id = 1;
  select coalesce(array_agg(chave), '{}') into pend from agendador.avisos_pendencias();
  if cardinality(pend) = 0 or not exists (select 1 from agendador.avisos_destinatarios()) then
    return null;
  end if;
  if not pend <@ e.avisadas and (e.enviado_em is null or e.enviado_em < now() - interval '1 hour') then
    return 'novo';
  end if;
  if extract(hour from local) >= 8 and e.lembrete_em is distinct from local::date then
    return 'lembrete';
  end if;
  return null;
end $$;

-- Chamada pelo pg_cron a cada 10 minutos. Só pede o envio se houver motivo, e no máximo a cada 30 minutos.
create or replace function agendador.avisos_verificar() returns text
language plpgsql security definer set search_path = '' as $$
declare m text := agendador.avisos_motivo();
begin
  if m is null then return null; end if;
  if (select disparado_em > now() - interval '30 minutes' from agendador.avisos_estado where id = 1) then
    return null;
  end if;
  update agendador.avisos_estado set disparado_em = now() where id = 1;
  perform agendador.disparar('avisos.yml');
  return m;
end $$;

-- Usada pelo GitHub (avisos.yml) com a conexão do banco: o que mandar e para quem.
-- teste = true manda um e-mail de teste mesmo sem pendências e não mexe no estado.
create or replace function agendador.avisos_conteudo(teste boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m text := case when teste then 'teste' else agendador.avisos_motivo() end;
  pend text[];
  e agendador.avisos_estado;
begin
  if m is null then return jsonb_build_object('motivo', null); end if;
  select * into e from agendador.avisos_estado where id = 1;
  select coalesce(array_agg(chave), '{}') into pend from agendador.avisos_pendencias();
  if not teste then
    update agendador.avisos_estado set preparadas = pend where id = 1;
  end if;
  return jsonb_build_object(
    'motivo', m,
    'empresas', (select count(*) from agendador.avisos_pendencias() where tipo = 'empresa'),
    'vagas', (select count(*) from agendador.avisos_pendencias() where tipo = 'vaga'),
    'denuncias', (select count(*) from agendador.avisos_pendencias() where tipo = 'denuncia'),
    'recursos', (select count(*) from agendador.avisos_pendencias() where tipo = 'recurso'),
    'novas', (select count(*) from unnest(pend) k where not k = any (e.avisadas)),
    'destinatarios', (select coalesce(jsonb_agg(d), '[]') from agendador.avisos_destinatarios() d));
end $$;

-- Chamada pelo GitHub depois que o e-mail saiu.
create or replace function agendador.avisos_registrar() returns void
language plpgsql security definer set search_path = '' as $$
declare local timestamp := now() at time zone 'America/Asuncion';
begin
  update agendador.avisos_estado set
    avisadas = coalesce(preparadas, avisadas), preparadas = null, enviado_em = now(), disparado_em = null,
    lembrete_em = case when extract(hour from local) >= 8 then local::date else lembrete_em end
  where id = 1;
end $$;

revoke execute on function agendador.avisos_pendencias(), agendador.avisos_destinatarios(), agendador.avisos_motivo(),
  agendador.avisos_verificar(), agendador.avisos_conteudo(boolean), agendador.avisos_registrar() from public, anon, authenticated;

-- Lista de tarefas que a base pode pedir ao GitHub: entra avisos.yml.
create or replace function agendador.disparar(workflow text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  clave text;
begin
  if workflow not in ('publicar.yml', 'copia-de-seguridad.yml', 'linkedin.yml', 'avisos.yml') then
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

select cron.schedule('avisos-email', '*/10 * * * *', $$select agendador.avisos_verificar()$$);

-- Cada pessoa da equipe liga ou desliga os próprios avisos no painel (aba Sistema).
create or replace function my_email_notices() returns boolean
language sql stable security definer set search_path = public as $$
  select email_notices from admins where user_id = auth.uid();
$$;
create or replace function set_my_email_notices(p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare r boolean;
begin
  if staff_role() is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  update admins set email_notices = coalesce(p_on, true) where user_id = auth.uid() returning email_notices into r;
  return r;
end $$;
revoke execute on function my_email_notices(), set_my_email_notices(boolean) from public, anon;
grant execute on function my_email_notices(), set_my_email_notices(boolean) to authenticated;
