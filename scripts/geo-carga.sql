-- Cambia la lista de conexiones por ciudad entera de una sola vez. Si algo falla, queda la anterior.
-- Uso: psql "$DB" -v lista="AAAA-MM" -v minimo=1000 -f scripts/geo-carga.sql < lugares.csv
\set ON_ERROR_STOP on
begin;
set local statement_timeout = '2min';
create temp table nueva (desde inet, hasta inet, pais text, depto text, ciudad text) on commit drop;
\copy nueva from pstdin with (format csv)
select set_config('geo.minimo', :'minimo', true) \g /dev/null
do $$
declare n int := (select count(*) from nueva where pais = 'PY'); antes int := (select count(*) from geo.red where pais = 'PY');
begin
  if n < current_setting('geo.minimo')::int or n < antes * 0.5 then raise exception 'Lista incompleta: % tramos del Paraguay (antes: %). No se cambia nada.', n, antes; end if;
end $$;
delete from geo.red;
insert into geo.red (desde, hasta, pais, depto, ciudad) select desde, hasta, pais, coalesce(depto, ''), coalesce(ciudad, '') from nueva on conflict (desde) do nothing;
insert into geo.carga (id, lista_de, cargada_en) values (1, :'lista', now()) on conflict (id) do update set lista_de = excluded.lista_de, cargada_en = excluded.cargada_en;
commit;
analyze geo.red;
select 'Cargados: ' || (select count(*) from geo.red) || ' tramos, lista de ' || lista_de from geo.carga;
