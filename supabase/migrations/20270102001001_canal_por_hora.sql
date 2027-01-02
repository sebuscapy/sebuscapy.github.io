-- Una publicación por hora entre las 6h y las 22h de Paraguay: resumen a las 9h50, 14h50 y 17h50; en las otras trece horas, una vacancia suelta.
-- El minuto se sortea entre el 10 y el 45, para que nunca salgan dos mensajes casi juntos.
create or replace function agendador.canal_sortear(p_dia date) returns void
language sql security definer set search_path = '' as $$
  insert into agendador.canal_agenda (dia, tipo, em)
  select p_dia, case when h in (9, 14, 17) then 'resumo' else 'avulsa' end,
    (p_dia + make_interval(hours => h + 3, mins => case when h in (9, 14, 17) then 50 else 10 + floor(random() * 36)::int end)) at time zone 'UTC'
  from generate_series(6, 21) h
  where not exists (select 1 from agendador.canal_agenda a where a.dia = p_dia)
$$;
