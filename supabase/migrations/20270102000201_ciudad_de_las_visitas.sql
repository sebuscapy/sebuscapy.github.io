-- Ciudad aproximada de las visitas, solo de quien aceptó «Medir visitas» con el aviso que lo explica (p_ciudad = true).
-- La dirección IP llega con cada pedido; se compara en el momento con la lista de geo.red y no se escribe en ninguna tabla.
-- La ciudad se suma aparte, sin cruzarla con el idioma, el aparato ni las fechas de la visita, para que nadie quede señalado.
create schema if not exists geo;
revoke all on schema geo from public;
-- Lista gratuita de DB-IP (CC BY 4.0). La carga una vez por mes .github/workflows/geo-ip.yml. Fuera de las copias de seguridad.
create table if not exists geo.red (desde inet primary key, hasta inet not null, pais text not null, depto text not null default '', ciudad text not null default '');
create table if not exists geo.carga (id int primary key default 1 check (id = 1), lista_de text, cargada_en timestamptz);
alter table geo.red enable row level security;
alter table geo.carga enable row level security;
revoke all on geo.red, geo.carga from public, anon, authenticated;

-- ciudad vacía: solo se sabe el departamento. depto vacío: la conexión no está en la lista y el país es el de la hora del aparato.
create table if not exists visitas_ciudad (
  dia date not null, pais text not null default '' check (pais ~ '^([A-Z]{2})?$'), depto text not null default '', ciudad text not null default '',
  n int not null default 1, primary key (dia, pais, depto, ciudad)
);
alter table visitas_ciudad enable row level security;
revoke all on visitas_ciudad from anon, authenticated;

drop function if exists visita_registrar(date, date, text, text, text, text, text);
create or replace function visita_registrar(p_primera date, p_anterior date, p_idioma text, p_pais text, p_aparato text, p_fuente text, p_perfil text, p_ciudad boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Asuncion')::date; h json; ip inet; g record; ps text := case when p_pais ~ '^[A-Z]{2}$' then p_pais else '' end;
begin
  if p_idioma is null or p_idioma not in ('es', 'pt') or p_aparato is null or p_aparato not in ('celular', 'computadora') or p_perfil is null or p_perfil not in ('persona', 'empresa') then return; end if;
  if (p_primera is null) <> (p_anterior is null) or p_anterior >= d or p_primera > p_anterior or p_anterior < d - 200 or p_primera < date '2026-01-01' then return; end if;
  if (select coalesce(sum(n), 0) from visitantes_dia where dia = d) >= 20000 or (select count(*) from visitantes_dia where dia = d) >= 5000 then return; end if;
  insert into visitantes_dia as v (dia, anterior, primera, idioma, pais, aparato, fuente, perfil)
  values (d, p_anterior, coalesce(p_primera, d), p_idioma, ps, p_aparato,
    case when p_fuente in ('google', 'whatsapp', 'facebook', 'instagram', 'linkedin', 'otros') then p_fuente else 'directo' end, p_perfil)
  on conflict (dia, anterior, primera, idioma, pais, aparato, fuente, perfil) do update set n = v.n + 1;

  if p_ciudad is not true then return; end if;
  -- Si algo falla acá, la visita igual queda contada.
  begin
    if not exists (select 1 from geo.red) then return; end if;
    h := nullif(current_setting('request.headers', true), '')::json;
    ip := trim(coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1)))::inet;
    select r.pais, r.depto, r.ciudad, r.hasta into g from geo.red r where r.desde <= ip order by r.desde desc limit 1;
    if g.hasta >= ip and family(g.hasta) = family(ip) then
      insert into visitas_ciudad as v (dia, pais, depto, ciudad) values (d, g.pais, g.depto, g.ciudad) on conflict (dia, pais, depto, ciudad) do update set n = v.n + 1;
    else
      insert into visitas_ciudad as v (dia, pais) values (d, ps) on conflict (dia, pais, depto, ciudad) do update set n = v.n + 1;
    end if;
  exception when others then null;
  end;
end $$;
revoke all on function visita_registrar(date, date, text, text, text, text, text, boolean) from public;
grant execute on function visita_registrar(date, date, text, text, text, text, text, boolean) to anon, authenticated;

-- Para los informes del panel. Las ciudades con menos de 3 visitas en el período van juntas.
create or replace function admin_ciudades(p_de date default null, p_ate date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with v as materialized (select pais, depto, ciudad, sum(n)::int n from visitas_ciudad where (p_de is null or dia >= p_de) and (p_ate is null or dia <= p_ate) group by 1, 2, 3)
  select jsonb_build_object('desde', (select min(dia) from visitas_ciudad), 'lista', (select lista_de from geo.carga),
    'total', (select coalesce(sum(n), 0) from v where pais <> 'US' or depto <> ''),
    'eua', (select coalesce(sum(n), 0) from v where pais = 'US' and depto = ''),
    'ciudades', (select coalesce(jsonb_agg(jsonb_build_object('pais', pais, 'depto', depto, 'ciudad', ciudad, 'n', n) order by n desc, ciudad), '[]') from v where ciudad <> '' and n >= 3),
    'pocas', (select coalesce(sum(n), 0) from v where ciudad <> '' and n < 3),
    'sin_ciudad', (select coalesce(sum(n), 0) from v where pais = 'PY' and depto <> '' and ciudad = ''),
    'deptos', (select coalesce(jsonb_agg(x order by x.n desc, x.depto), '[]') from (select depto, sum(n)::int n from v where pais = 'PY' and depto <> '' group by 1 having sum(n) >= 3) x),
    'fuera', (select coalesce(jsonb_agg(jsonb_build_object('pais', pais, 'n', n) order by n desc), '[]') from v where depto = '' and pais <> 'US')) into r;
  return r;
end $$;
revoke all on function admin_ciudades(date, date) from public, anon;
grant execute on function admin_ciudades(date, date) to authenticated;

-- Lo que el chat sabe sobre privacidad.
update chat_ia_fontes set texto = replace(texto, 'y cuentan cuántas personas vuelven; no hay cookies', 'y cuentan cuántas personas vuelven y desde qué ciudad aproximada entran, sin anotar la dirección IP; no hay cookies') where chave = 'privacidad' and texto not like '%ciudad aproximada%';
