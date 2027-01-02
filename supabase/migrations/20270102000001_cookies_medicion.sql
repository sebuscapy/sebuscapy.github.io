-- Medición con permiso (aviso de cookies). Solo sumas por día: sin identificador, sin dirección IP.
--   visitantes_dia: una suma por visitante y por día, en su primera página del día. «anterior» y «primera» son las
--     fechas que guarda su propia cookie. Visitantes distintos entre A y B = filas del período con anterior nula o < A.
--   paginas_dia: páginas vistas, tiempo a la vista y velocidad (b buena, m mejorable, r mala, según los límites de Google).
create table if not exists visitantes_dia (
  dia      date not null,
  anterior date check (anterior < dia),
  primera  date not null check (primera <= dia and (anterior is null) = (primera = dia) and primera <= coalesce(anterior, dia)),
  idioma   text not null check (idioma in ('es', 'pt')),
  pais     text not null default '' check (pais ~ '^([A-Z]{2})?$'),
  aparato  text not null check (aparato in ('celular', 'computadora')),
  fuente   text not null check (fuente in ('directo', 'google', 'whatsapp', 'facebook', 'instagram', 'linkedin', 'otros')),
  perfil   text not null check (perfil in ('persona', 'empresa')),
  n        int  not null default 1,
  unique nulls not distinct (dia, anterior, primera, idioma, pais, aparato, fuente, perfil)
);
create table if not exists paginas_dia (
  dia date not null, pagina text not null, idioma text not null check (idioma in ('es', 'pt')), aparato text not null check (aparato in ('celular', 'computadora')),
  n int not null default 0, segundos bigint not null default 0,
  lcp_b int not null default 0, lcp_m int not null default 0, lcp_r int not null default 0,
  inp_b int not null default 0, inp_m int not null default 0, inp_r int not null default 0,
  cls_b int not null default 0, cls_m int not null default 0, cls_r int not null default 0,
  primary key (dia, pagina, idioma, aparato)
);
alter table visitantes_dia enable row level security;
alter table paginas_dia enable row level security;
revoke all on visitantes_dia, paginas_dia from anon, authenticated;

-- El día lo pone la base. Lo que no cuadra se descarta sin error; los topes frenan a quien quiera inflar las cifras.
create or replace function visita_registrar(p_primera date, p_anterior date, p_idioma text, p_pais text, p_aparato text, p_fuente text, p_perfil text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Asuncion')::date;
begin
  if p_idioma is null or p_idioma not in ('es', 'pt') or p_aparato is null or p_aparato not in ('celular', 'computadora') or p_perfil is null or p_perfil not in ('persona', 'empresa') then return; end if;
  if (p_primera is null) <> (p_anterior is null) or p_anterior >= d or p_primera > p_anterior or p_anterior < d - 200 or p_primera < date '2026-01-01' then return; end if;
  if (select coalesce(sum(n), 0) from visitantes_dia where dia = d) >= 20000 or (select count(*) from visitantes_dia where dia = d) >= 5000 then return; end if;
  insert into visitantes_dia as v (dia, anterior, primera, idioma, pais, aparato, fuente, perfil)
  values (d, p_anterior, coalesce(p_primera, d), p_idioma, case when p_pais ~ '^[A-Z]{2}$' then p_pais else '' end, p_aparato,
    case when p_fuente in ('google', 'whatsapp', 'facebook', 'instagram', 'linkedin', 'otros') then p_fuente else 'directo' end, p_perfil)
  on conflict (dia, anterior, primera, idioma, pais, aparato, fuente, perfil) do update set n = v.n + 1;
end $$;

create or replace function pagina_medir(p_pagina text, p_idioma text, p_aparato text, p_segundos int, p_nueva boolean, p_lcp text default null, p_inp text default null, p_cls text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Asuncion')::date; nueva boolean := coalesce(p_nueva, false);
begin
  if p_pagina is null or p_pagina !~ '^/[a-z0-9/-]{0,60}(\.html)?$' or p_idioma is null or p_idioma not in ('es', 'pt') or p_aparato is null or p_aparato not in ('celular', 'computadora') then return; end if;
  if (select coalesce(sum(n), 0) from paginas_dia where dia = d) >= 200000
     or ((select count(*) from paginas_dia where dia = d) >= 400 and not exists (select 1 from paginas_dia where dia = d and pagina = p_pagina and idioma = p_idioma and aparato = p_aparato)) then return; end if;
  if not nueva and not exists (select 1 from paginas_dia where dia = d and pagina = p_pagina and idioma = p_idioma and aparato = p_aparato) then return; end if;
  insert into paginas_dia as t (dia, pagina, idioma, aparato, n, segundos, lcp_b, lcp_m, lcp_r, inp_b, inp_m, inp_r, cls_b, cls_m, cls_r)
  values (d, p_pagina, p_idioma, p_aparato, nueva::int, least(greatest(coalesce(p_segundos, 0), 0), 1800),
    (nueva and p_lcp is not distinct from 'b')::int, (nueva and p_lcp is not distinct from 'm')::int, (nueva and p_lcp is not distinct from 'r')::int,
    (nueva and p_inp is not distinct from 'b')::int, (nueva and p_inp is not distinct from 'm')::int, (nueva and p_inp is not distinct from 'r')::int,
    (nueva and p_cls is not distinct from 'b')::int, (nueva and p_cls is not distinct from 'm')::int, (nueva and p_cls is not distinct from 'r')::int)
  on conflict (dia, pagina, idioma, aparato) do update set n = t.n + excluded.n, segundos = t.segundos + excluded.segundos,
    lcp_b = t.lcp_b + excluded.lcp_b, lcp_m = t.lcp_m + excluded.lcp_m, lcp_r = t.lcp_r + excluded.lcp_r,
    inp_b = t.inp_b + excluded.inp_b, inp_m = t.inp_m + excluded.inp_m, inp_r = t.inp_r + excluded.inp_r,
    cls_b = t.cls_b + excluded.cls_b, cls_m = t.cls_m + excluded.cls_m, cls_r = t.cls_r + excluded.cls_r;
end $$;
revoke all on function visita_registrar(date, date, text, text, text, text, text), pagina_medir(text, text, text, int, boolean, text, text, text) from public;
grant execute on function visita_registrar(date, date, text, text, text, text, text), pagina_medir(text, text, text, int, boolean, text, text, text) to anon, authenticated;

-- Lo que el chat sabe sobre privacidad.
update chat_ia_fontes set texto = replace(texto, 'Las visitas se cuentan de forma agregada, sin cookies.', 'Las visitas se cuentan sumadas, sin identificar a nadie. El sitio pide permiso para usar cookies propias que recuerdan el idioma y la ciudad y cuentan cuántas personas vuelven; no hay cookies de publicidad, se puede rechazar y cambiar de idea en «Elegir cookies», al pie de cada página.') where chave = 'privacidad';
