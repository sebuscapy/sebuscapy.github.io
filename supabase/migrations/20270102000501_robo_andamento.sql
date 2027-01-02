-- El panel muestra la búsqueda en vivo: qué sitio lee el robô, cuántas vacancias encontró en cada uno, cuántas publicó y qué falló.
alter table robo_execucoes add column if not exists andamento jsonb;   -- {fase, agora, feitos, total, sitios, publicadas, revisao, textos, em}

create or replace function robo_estado() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pedido_em', p.pedido_em,
    'execucao', case when e.id is not null then jsonb_build_object('inicio', e.inicio, 'fim', e.fim, 'resumo', e.resumo - 'professor_ensaio') end,
    'ultima', (select jsonb_build_object('id', u.id, 'inicio', u.inicio, 'fim', u.fim, 'resumo', u.resumo - 'professor_ensaio', 'andamento', u.andamento, 'erros', u.erros)
      from robo_execucoes u where u.modo = 'real' order by u.id desc limit 1),
    'estado', case
      when e.id is not null and e.fim is null and coalesce((e.andamento ->> 'em')::timestamptz, e.inicio) < now() - (case when e.andamento is null then interval '90 minutes' else interval '20 minutes' end) then 'parou'
      when e.id is not null and e.fim is null then 'buscando' when p.pedido_em > now() - interval '15 minutes' and e.id is null then 'na_fila'
      when p.pedido_em is not null and e.id is null then 'nao_comecou' when p.pedido_em is not null then 'pronta' else 'livre' end)
  from (select 1) u
  left join lateral (select pedido_em from robo_pedidos where pedido_em > now() - interval '12 hours' order by id desc limit 1) p on true
  left join lateral (select * from robo_execucoes x where x.modo = 'real' and ((p.pedido_em is not null and x.inicio >= p.pedido_em) or (x.fim is null and x.inicio > now() - interval '90 minutes'))
    order by (x.fim is null) desc, x.id desc limit 1) e on true;
$$;
revoke execute on function robo_estado() from public, anon, authenticated;

-- Avisos en el celular para el equipo (web push gratis, con las mismas claves de los avisos del sitio).
create table if not exists push_equipe (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,
  endpoint  text not null unique check (char_length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  p256dh    text not null check (p256dh ~ '^[A-Za-z0-9_=-]{80,100}$'),
  auth      text not null check (auth ~ '^[A-Za-z0-9_=-]{16,40}$'),
  falhas    int not null default 0,
  teste_em  timestamptz,                  -- pidió un aviso de prueba y todavía no salió
  pedido_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists push_equipe_user on push_equipe (user_id);
alter table push_equipe enable row level security;
revoke all on push_equipe from anon, authenticated;

create or replace function admin_push_ativar(p_endpoint text, p_p256dh text, p_auth text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  insert into push_equipe as e (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, falhas = 0;
  delete from push_equipe where user_id = auth.uid() and id not in (select id from push_equipe where user_id = auth.uid() order by id desc limit 10);
  return 'ok';
end;
$$;
-- Aviso de prueba: sale por el mismo camino que los de verdad. Uno por minuto y por aparato.
create or replace function admin_push_teste(p_endpoint text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update push_equipe set teste_em = now(), pedido_em = now() where endpoint = p_endpoint and user_id = auth.uid() and (pedido_em is null or pedido_em < now() - interval '1 minute');
  if not found then return 'espera'; end if;
  perform agendador.disparar('avisos-push.yml');
  return 'ok';
end;
$$;
create or replace function admin_push_sair(p_endpoint text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from push_equipe where endpoint = p_endpoint and user_id = auth.uid();
  return 'ok';
end;
$$;
create or replace function admin_push_ativo(p_endpoint text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return exists (select 1 from push_equipe where endpoint = p_endpoint and user_id = auth.uid());
end;
$$;
revoke execute on function admin_push_ativar(text, text, text), admin_push_teste(text), admin_push_sair(text), admin_push_ativo(text) from public, anon;
grant execute on function admin_push_ativar(text, text, text), admin_push_teste(text), admin_push_sair(text), admin_push_ativo(text) to authenticated;

-- Mega (Ciudad del Este) y El Productor publican sus avisos como imagen: desde ahora los lee el robô con Gemini.
update empresas_sitios set lectura = 'ia', solo_paraguay = true, sede = case empresa when 'Mega Eletrônicos' then 'Ciudad del Este' else 'Asunción' end, nota = 'Avisos en imagen: los lee Gemini' where empresa in ('Mega Eletrônicos', 'El Productor Seguros');
update empresas_sitios set vacancias = 'https://www.megaelectronicos.com.py/curriculum' where empresa = 'Mega Eletrônicos';   -- la versión en español, con los avisos de Paraguay
