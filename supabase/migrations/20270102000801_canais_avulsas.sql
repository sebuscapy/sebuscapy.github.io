-- Mensajes con una sola vacancia, cinco por día, en horarios sorteados entre las 6h y las 22h de Paraguay, además de los tres resúmenes.
alter table canal_posts add column if not exists tipo text not null default 'resumo' check (tipo in ('resumo', 'avulsa'));
alter table canal_posts add column if not exists destino text not null default 'canal' check (destino in ('canal', 'grupo'));
alter table agendador.canal_sessao add column if not exists grupo jsonb;   -- grupo de WhatsApp creado por el robô: { id, convite }

create table if not exists agendador.canal_agenda (
  id bigint generated always as identity primary key,
  dia date not null,
  tipo text not null check (tipo in ('resumo', 'avulsa')),
  em timestamptz not null,
  pedido_em timestamptz, feito_em timestamptz,
  unique (dia, em));
alter table agendador.canal_agenda enable row level security;
revoke all on agendador.canal_agenda from public, anon, authenticated;

-- Un horario al azar dentro de cada franja: así las cinco quedan repartidas y lejos de los resúmenes (9h50, 14h50 y 17h50).
create or replace function agendador.canal_sortear(p_dia date) returns void
language sql security definer set search_path = '' as $$
  insert into agendador.canal_agenda (dia, tipo, em)
  select p_dia, x.tipo, (p_dia + x.de + make_interval(mins => floor(random() * (x.minutos + 1))::int) + interval '3 hours') at time zone 'UTC'
  from (values ('resumo', time '09:50', 0), ('resumo', time '14:50', 0), ('resumo', time '17:50', 0),
    ('avulsa', time '06:05', 175), ('avulsa', time '10:30', 105), ('avulsa', time '12:45', 90), ('avulsa', time '15:30', 105), ('avulsa', time '18:35', 185)) x (tipo, de, minutos)
  where not exists (select 1 from agendador.canal_agenda a where a.dia = p_dia)
$$;
-- Cada cinco minutos: si llegó un horario, pide la publicación. Si GitHub no la atendió, insiste a los 15 minutos; después de 50, la deja pasar.
create or replace function agendador.canal_tick() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform agendador.canal_sortear(((now() at time zone 'UTC') - interval '3 hours')::date);
  update agendador.canal_agenda set pedido_em = now()
    where feito_em is null and em between now() - interval '50 minutes' and now() and (pedido_em is null or pedido_em < now() - interval '15 minutes');
  if found then perform agendador.disparar('canais.yml'); end if;
end;
$$;
revoke execute on function agendador.canal_sortear(date), agendador.canal_tick() from public, anon, authenticated;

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
    'agenda', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'em', a.em) order by a.em) from agendador.canal_agenda a
      where a.feito_em is null and a.em > now() and a.dia = ((now() at time zone 'UTC') - interval '3 hours')::date), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(x) from (select canal, destino, tipo, em, cardinality(vagas) n, erro from canal_posts order by em desc limit 24) x), '[]'::jsonb));
end;
$$;

-- El mismo nombre reemplaza el horario anterior (solo los tres resúmenes). De 6h00 a 21h55 de Paraguay.
select cron.schedule('github-canais', '*/5 0,9-23 * * *', $$select agendador.canal_tick()$$);
