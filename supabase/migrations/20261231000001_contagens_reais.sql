-- public_counts: las vacancias remotas reunidas de otros sitios no cuentan para una ciudad (la fuente les pone
-- una cualquiera, casi siempre Asunción) y se agregan los totales por documentos y portugués, para no ofrecer filtros vacíos.
create or replace function public.public_counts()
returns jsonb
language sql stable security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'total', (select count(*) from public_jobs),
    'cities', coalesce((select jsonb_object_agg(city, n) from (select city, count(*) n from public_jobs where not (modality = 'remoto' and source = 'daily') group by city) x), '{}'),
    'areas',  coalesce((select jsonb_object_agg(area, n) from (select area, count(*) n from public_jobs group by area) y), '{}'),
    'docs',   coalesce((select jsonb_object_agg(documents, n) from (select documents, count(*) n from public_jobs group by documents) z), '{}'),
    'portuguese', (select count(*) from public_jobs where wants_portuguese)
  );
$$;
