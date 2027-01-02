-- WhatsApp recibe solo seis de las trece vacancias sueltas del día (una de cada franja); Telegram recibe todas. Los resúmenes van a los dos.
alter table agendador.canal_agenda add column if not exists whatsapp boolean not null default true;
create or replace function agendador.canal_sortear(p_dia date) returns void
language sql security definer set search_path = '' as $$
  insert into agendador.canal_agenda (dia, tipo, em, whatsapp)
  select p_dia, case when h in (9, 14, 17) then 'resumo' else 'avulsa' end,
    (p_dia + make_interval(hours => h + 3, mins => case when h in (9, 14, 17) then 50 else 10 + floor(random() * 36)::int end)) at time zone 'UTC',
    h in (9, 14, 17) or row_number() over (partition by h in (9, 14, 17), case when h < 9 then 1 when h < 12 then 2 when h < 14 then 3 when h < 17 then 4 when h < 20 then 5 else 6 end order by random()) = 1
  from generate_series(6, 21) h
  where not exists (select 1 from agendador.canal_agenda a where a.dia = p_dia)
$$;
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
    'agenda', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'em', a.em, 'whatsapp', a.whatsapp) order by a.em) from agendador.canal_agenda a
      where a.feito_em is null and a.em > now() and a.dia = ((now() at time zone 'UTC') - interval '3 hours')::date), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(x) from (select canal, destino, tipo, em, cardinality(vagas) n, erro from canal_posts order by em desc limit 24) x), '[]'::jsonb));
end;
$$;
