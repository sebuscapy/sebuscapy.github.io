-- Mensaje positivo del día: sale a las 7h y pico en Telegram y WhatsApp (en el lugar de una vacancia suelta) y como historia en Instagram.
alter table canal_posts drop constraint if exists canal_posts_tipo_check;
alter table canal_posts add constraint canal_posts_tipo_check check (tipo in ('resumo', 'avulsa', 'frase'));
alter table agendador.canal_agenda drop constraint if exists canal_agenda_tipo_check;
alter table agendador.canal_agenda add constraint canal_agenda_tipo_check check (tipo in ('resumo', 'avulsa', 'frase'));
alter table instagram_posts drop constraint if exists instagram_posts_tipo_check;
alter table instagram_posts add constraint instagram_posts_tipo_check check (tipo in ('general', 'suelta', 'historia', 'frase'));

create or replace function agendador.canal_sortear(p_dia date) returns void
language sql security definer set search_path = '' as $$
  insert into agendador.canal_agenda (dia, tipo, em, whatsapp)
  select p_dia, t, (p_dia + make_interval(hours => h + 3, mins => case when t = 'resumo' then 50 else 10 + floor(random() * 36)::int end)) at time zone 'UTC',
    t <> 'avulsa' or row_number() over (partition by t, case when h < 9 then 1 when h < 12 then 2 when h < 14 then 3 when h < 17 then 4 when h < 20 then 5 else 6 end order by random()) = 1
  from (select h, case when h in (9, 14, 17) then 'resumo' when h = 7 then 'frase' else 'avulsa' end t from generate_series(6, 21) h) x
  where not exists (select 1 from agendador.canal_agenda a where a.dia = p_dia)
$$;
revoke execute on function agendador.canal_sortear(date) from public, anon, authenticated;
