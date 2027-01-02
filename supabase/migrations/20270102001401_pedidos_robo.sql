-- «Pedidos ao robô»: el equipo escribe en el panel lo que quiere publicar; el robô lo entiende con Gemini, arma las publicaciones,
-- las muestra (si se lo piden) y las publica en LinkedIn, Instagram, Telegram y WhatsApp.
create table if not exists pedidos_robo (
  id bigint generated always as identity primary key,
  texto text not null check (char_length(texto) between 5 and 3000),
  mostrar boolean not null default true,          -- enseñar antes de publicar
  estado text not null default 'novo' check (estado in ('novo', 'pensando', 'nao_deu', 'aguarda', 'aprovado', 'pronto', 'falhou', 'cancelado')),
  resposta text,                                  -- lo que entendió el robô o por qué no pudo, en portugués
  por uuid, criado_em timestamptz not null default now(), mudou_em timestamptz not null default now(),
  chamado_em timestamptz, tentativas int not null default 0);
-- Una fila por publicación y destino. «ordem» junta la misma publicación en varios destinos.
create table if not exists pedidos_itens (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references pedidos_robo(id),
  ordem int not null,
  rede text not null check (rede in ('linkedin', 'instagram', 'historia', 'telegram', 'whatsapp')),
  destino text not null default 'canal' check (destino in ('canal', 'grupo')),
  titulo text not null, texto text not null default '', vagas uuid[] not null default '{}',
  imagens text[] not null default '{}', arte jsonb, foto text,   -- imágenes del sitio, o el diseño de una propia y su muestra (JPEG en base64)
  link text,
  minutos int not null default 0, em timestamptz,                -- minutos después de aprobar, o la hora pedida
  estado text not null default 'espera' check (estado in ('espera', 'enviando', 'pronto', 'falhou', 'cancelado')),
  erro text, feito_em timestamptz);
create index if not exists pedidos_itens_pedido on pedidos_itens (pedido_id);
alter table pedidos_robo enable row level security;
alter table pedidos_itens enable row level security;
revoke all on pedidos_robo, pedidos_itens from public, anon, authenticated;
-- Lo pedido va aparte del cupo diario de Instagram.
alter table instagram_posts add column if not exists extra boolean not null default false;

create or replace function agendador.disparar(workflow text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  clave text;
begin
  if workflow not in ('publicar.yml', 'copia-de-seguridad.yml', 'linkedin.yml', 'avisos-push.yml', 'resumo-semana.yml', 'conferir-anuncios.yml', 'robo-vagas.yml', 'newsletter.yml', 'avisos.yml', 'avisos-empresas.yml', 'canais.yml', 'instagram.yml', 'pedidos.yml') then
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

-- Cada cinco minutos: llama al robô si hay un pedido sin leer o una publicación aprobada que ya toca. Un envío cortado no se repite solo: podría haber salido.
create or replace function agendador.pedidos_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  update pedidos_itens i set estado = 'falhou', erro = 'O envio foi interrompido e pode ter saído. Confira no canal antes de repetir.'
    from pedidos_robo p where p.id = i.pedido_id and i.estado = 'enviando' and p.mudou_em < now() - interval '40 minutes';
  update pedidos_robo set estado = case when tentativas >= 3 then 'falhou' else 'novo' end, mudou_em = now(), resposta = case when tentativas >= 3 then 'O robô não conseguiu terminar este pedido. Tente de novo mais tarde.' end
    where estado = 'pensando' and mudou_em < now() - interval '20 minutes';
  -- Lo que nadie aprobó en tres días se cierra y sus vacancias quedan libres.
  update pedidos_itens i set estado = 'cancelado' from pedidos_robo p where p.id = i.pedido_id and i.estado = 'espera' and p.estado = 'aguarda' and p.mudou_em < now() - interval '3 days';
  update pedidos_robo set estado = 'cancelado', mudou_em = now() where estado = 'aguarda' and mudou_em < now() - interval '3 days';
  update pedidos_robo p set estado = case when exists (select 1 from pedidos_itens i where i.pedido_id = p.id and i.estado = 'pronto') then 'pronto' else 'falhou' end, mudou_em = now()
    where estado = 'aprovado' and not exists (select 1 from pedidos_itens i where i.pedido_id = p.id and i.estado in ('espera', 'enviando'));
  update pedidos_robo p set chamado_em = now()
    where (chamado_em is null or chamado_em < now() - interval '4 minutes')
      and (estado = 'novo' or (estado = 'aprovado' and exists (select 1 from pedidos_itens i where i.pedido_id = p.id and i.estado = 'espera' and i.em <= now())));
  if found then perform agendador.disparar('pedidos.yml'); end if;
end;
$$;
revoke execute on function agendador.pedidos_tick() from public, anon, authenticated;

create or replace function admin_pedidos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) - 'n' || jsonb_build_object('itens', coalesce((
      select jsonb_agg(jsonb_build_object('ordem', i.ordem, 'rede', i.rede, 'destino', i.destino, 'titulo', i.titulo, 'texto', i.texto, 'vagas', cardinality(i.vagas), 'imagem', i.imagens[1],
        'foto', case when p.n <= 4 then i.foto end, 'em', i.em, 'minutos', i.minutos, 'estado', i.estado, 'erro', i.erro, 'feito_em', i.feito_em) order by i.ordem, i.id)
      from pedidos_itens i where i.pedido_id = p.id and i.estado <> 'cancelado'), '[]'::jsonb)) order by p.id desc)
    from (select id, texto, mostrar, estado, resposta, criado_em, row_number() over (order by id desc) n from pedidos_robo order by id desc limit 15) p), '[]'::jsonb);
end;
$$;
create or replace function admin_pedido_criar(p_texto text, p_mostrar boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint; t text := btrim(coalesce(p_texto, ''));
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if char_length(t) not between 5 and 1500 then raise exception 'Escreva o pedido em até 1.500 letras' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('pedidos_robo'));
  if (select count(*) from pedidos_robo where estado in ('novo', 'pensando')) >= 3 then raise exception 'O robô ainda está lendo os pedidos anteriores' using errcode = 'P0001'; end if;
  if (select count(*) from pedidos_robo where criado_em > now() - interval '24 hours') >= 30 then raise exception 'Limite de 30 pedidos por dia' using errcode = 'P0001'; end if;
  insert into pedidos_robo (texto, mostrar, por, chamado_em) values (t, coalesce(p_mostrar, true), auth.uid(), now()) returning id into n;
  perform agendador.disparar('pedidos.yml');
  return n;
end;
$$;
create or replace function admin_pedido_acao(p_id bigint, p_acao text, p_ordem int default null, p_texto text default null) returns text
language plpgsql security definer set search_path = public as $$
declare p pedidos_robo; t text := btrim(coalesce(p_texto, ''));
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into p from pedidos_robo where id = p_id for update;
  if p.id is null then raise exception 'Pedido não encontrado' using errcode = 'P0001'; end if;
  if p_acao = 'publicar' and p.estado = 'aguarda' then
    update pedidos_itens set em = coalesce(em, now() + make_interval(mins => minutos)) where pedido_id = p.id and estado = 'espera';
    update pedidos_robo set estado = 'aprovado', chamado_em = now(), mudou_em = now() where id = p.id;
  elsif p_acao = 'repetir' and p.estado in ('aprovado', 'pronto', 'falhou') and exists (select 1 from pedidos_itens where pedido_id = p.id and estado = 'falhou') then
    update pedidos_itens set estado = 'espera', erro = null, em = now() where pedido_id = p.id and estado = 'falhou';
    update pedidos_robo set estado = 'aprovado', chamado_em = now(), mudou_em = now() where id = p.id;
  elsif p_acao = 'repetir' and p.estado = 'falhou' then
    update pedidos_robo set estado = 'novo', tentativas = 0, resposta = null, chamado_em = now(), mudou_em = now() where id = p.id;
  elsif p_acao = 'ajustar' and p.estado in ('aguarda', 'nao_deu') then
    if char_length(t) not between 3 and 500 or char_length(p.texto) + char_length(t) > 2950 then raise exception 'Escreva a mudança em até 500 letras' using errcode = 'P0001'; end if;
    update pedidos_itens set estado = 'cancelado' where pedido_id = p.id and estado = 'espera';
    update pedidos_robo set texto = p.texto || E'\nAjuste: ' || t, estado = 'novo', tentativas = 0, resposta = null, chamado_em = now(), mudou_em = now() where id = p.id;
  elsif p_acao = 'tirar' and p.estado in ('aguarda', 'aprovado') then
    update pedidos_itens set estado = 'cancelado' where pedido_id = p.id and ordem = p_ordem and estado = 'espera';
    if not exists (select 1 from pedidos_itens where pedido_id = p.id and estado <> 'cancelado') then update pedidos_robo set estado = 'cancelado', mudou_em = now() where id = p.id; end if;
    return 'ok';
  elsif p_acao = 'cancelar' and p.estado in ('novo', 'aguarda', 'nao_deu', 'aprovado') then
    update pedidos_itens set estado = 'cancelado' where pedido_id = p.id and estado = 'espera';
    update pedidos_robo set estado = case when exists (select 1 from pedidos_itens where pedido_id = p.id and estado in ('pronto', 'enviando')) then 'pronto' else 'cancelado' end, mudou_em = now() where id = p.id;
    return 'ok';
  else raise exception 'Este pedido já mudou. Atualize a página.' using errcode = 'P0001';
  end if;
  perform agendador.disparar('pedidos.yml');
  return 'ok';
end;
$$;
revoke execute on function admin_pedidos(), admin_pedido_criar(text, boolean), admin_pedido_acao(bigint, text, int, text) from public, anon;
grant execute on function admin_pedidos(), admin_pedido_criar(text, boolean), admin_pedido_acao(bigint, text, int, text) to authenticated;

select cron.schedule('github-pedidos', '*/5 * * * *', $$select agendador.pedidos_tick()$$);
