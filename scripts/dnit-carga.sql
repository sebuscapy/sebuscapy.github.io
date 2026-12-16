-- Cambia la lista de RUC entera de una sola vez. Si algo falla, queda la lista anterior.
-- Uso: psql "$DB" -v lista="AAAA-MM-DD o vacío" -v minimo=150000 -f scripts/dnit-carga.sql < empresas.csv
\set ON_ERROR_STOP on
begin;
set local statement_timeout = '5min';
create temp table nueva (ruc text, nombre text, estado text) on commit drop;
\copy nueva from pstdin with (format csv)
select set_config('dnit.minimo', :'minimo', true) \g /dev/null
do $$
declare n int := (select count(*) from nueva); antes int := coalesce((select filas from dnit.carga), 0);
begin
  -- Una lista incompleta dejaría a empresas reales sin aprobación automática.
  if n < current_setting('dnit.minimo')::int or n < antes * 0.9 then
    raise exception 'Lista incompleta: % empresas (antes: %). No se cambia nada.', n, antes;
  end if;
end $$;
truncate dnit.ruc;
insert into dnit.ruc (ruc, nombre, estado) select ruc, nombre, estado from nueva;
insert into dnit.carga (id, lista_de, cargada_en, filas)
  values (1, nullif(:'lista', '')::date, now(), (select count(*) from dnit.ruc))
  on conflict (id) do update set lista_de = excluded.lista_de, cargada_en = excluded.cargada_en, filas = excluded.filas;
commit;
analyze dnit.ruc;
select 'Cargadas: ' || filas || ' empresas, lista del ' || coalesce(lista_de::text, 'sin fecha') from dnit.carga;
