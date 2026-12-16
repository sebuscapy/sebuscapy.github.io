-- Lista oficial de RUC de la DNIT como refuerzo de la aprobación automática (15/12/2026).
-- La carga una vez por mes el GitHub (.github/workflows/ruc-dnit.yml). Solo personas jurídicas (RUC 80xxxxxx):
-- no se guardan datos de personas físicas. Queda en un esquema propio: fuera de la API y de la copia de seguridad.
create schema if not exists dnit;
revoke all on schema dnit from public;
create table if not exists dnit.ruc (
  ruc    text primary key,   -- con dígito verificador, ej.: 80002201-7
  nombre text not null,
  estado text not null       -- ACTIVO, SUSPENSION TEMPORAL, CANCELADO, CANCELADO DEFINITIVO, BLOQUEADO
);
create table if not exists dnit.carga (
  id         int primary key default 1 check (id = 1),
  lista_de   date,           -- fecha que informa la DNIT («Actualizado al...»)
  cargada_en timestamptz not null default now(),
  filas      int not null
);
revoke all on dnit.ruc, dnit.carga from public, anon, authenticated;

-- Palabras de un nombre, sin acentos, sin la forma jurídica ni palabras vacías.
create or replace function nombre_palabras(t text) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct w), '{}') from regexp_split_to_table(
    replace(lower(translate(coalesce(t, ''), 'áéíóúüñÁÉÍÓÚÜÑçÇãõÃÕâêôÂÊÔàÀ', 'aeiouunaeiouuncCaoAOaeoAEOaA')), '.', ''), '[^a-z0-9]+') w
  where length(w) >= 2 and w <> all (array['sa','sae','saeca','saca','saci','sacia','sacei','saic','saica','srl','sr','rl','ltda','eas','eirl','sac','ca','cia',
    'sociedad','anonima','responsabilidad','limitada','emisora','capital','abierto','acciones','simplificada','unipersonal','compania',
    'inc','corp','corporation','company','group','grupo','holding','de','del','la','las','los','el','en','para','por','da','do','the','and',
    'paraguay','paraguaya','paraguayo','py']);
$$;

-- El nombre del registro corresponde al nombre oficial: todas sus palabras están en él y al menos una es propia
-- de la empresa (no alcanza con «servicios» o «comercial»). También vale si solo cambian los espacios.
create or replace function nombre_parecido(p_escrito text, p_oficial text) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  e text[] := nombre_palabras(p_escrito);
  o text[] := nombre_palabras(p_oficial);
  junto_e text := regexp_replace(slugify(coalesce(p_escrito, '')), '-', '', 'g');
  genericas constant text[] := array['servicios','servicio','service','services','comercial','comercio','industrial','industria','industrias',
    'importadora','exportadora','import','export','importaciones','exportaciones','empresa','empresas','emprendimientos','inversiones','negocios','business',
    'soluciones','solutions','consultora','consultoria','consulting','consultores','inmobiliaria','distribuidora','distribuciones','agencia','asociados',
    'hermanos','agricola','ganadera','agropecuaria','constructora','construcciones','ingenieria','transporte','transportes','logistica','tecnologia','technology',
    'sistemas','seguros','seguridad','banco','financiera','cooperativa','hotel','farmacia','supermercado','universidad','colegio','centro','instituto',
    'fundacion','asociacion','talento','recursos','humanos','internacional','international','nacional','asuncion','este','ciudad','nuevo','nueva','san','santa',
    'productos','alimentos','representaciones','mercosur','america','sur','norte','general','casa','estudio','clinica','hospital','laboratorio','global'];
begin
  if cardinality(e) = 0 or cardinality(o) = 0 then return false; end if;
  if e <@ o and exists (select 1 from unnest(e) w where length(w) >= 3 and w <> all (genericas)) then return true; end if;
  -- «Corp Uno» y «CORPUNO S.A.»
  return cardinality(o) = 1 and length(o[1]) >= 5 and o[1] <> all (genericas) and junto_e = o[1];
end $$;

create or replace function dnit_confirma(p_ruc text, p_nombre text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from dnit.ruc d where d.ruc = p_ruc and d.estado = 'ACTIVO' and nombre_parecido(p_nombre, d.nombre));
end $$;
revoke execute on function nombre_palabras(text), nombre_parecido(text, text), dnit_confirma(text, text) from public, anon, authenticated;

-- La aprobación automática ahora también pide: RUC activo en la DNIT y con un nombre que corresponda.
-- Si la lista no está cargada o la empresa no figura, la cuenta va a la fila de siempre.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.aprobar_por_correo'::regproc) into d;
  n := replace(d, 'if dom is null or not ruc_valido(c.ruc) or c.suspended_until > now()',
                  'if dom is null or not ruc_valido(c.ruc) or not dnit_confirma(c.ruc, c.name) or c.suspended_until > now()');
  n := replace(n, 'set status = ''approved'', approved_auto = true,', 'set status = ''approved'', ruc_checked = true, approved_auto = true,');
  if n not like '%dnit_confirma%' or n not like '%ruc_checked = true%' then raise exception 'aprobar_por_correo: no se encontró el texto a actualizar'; end if;
  execute n;
end $$;

-- Para el panel: qué dice la DNIT de cada empresa.
create or replace function admin_dnit(p_companies uuid[]) returns table (company_id uuid, nombre text, estado text, parecido boolean, lista_de date)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
    select c.id, d.nombre, d.estado, coalesce(nombre_parecido(c.name, d.nombre), false), k.lista_de
    from companies c cross join dnit.carga k left join dnit.ruc d on d.ruc = c.ruc
    where c.id = any (p_companies);
end $$;
revoke execute on function admin_dnit(uuid[]) from public, anon;
grant execute on function admin_dnit(uuid[]) to authenticated;
