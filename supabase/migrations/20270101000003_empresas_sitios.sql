-- Sitios propios de las empresas: dónde publica cada una sus vacancias y quién los lee.
-- El robô lee los que tienen un portal legible (regla «fonte» con tipo «empresa» en robo_regras);
-- Claude revisa los que solo se leen a mano y vuelve a mirar, por turnos, los que aún no tienen página de vacancias.
create table if not exists empresas_sitios (
  id          integer generated always as identity primary key,
  empresa     text not null unique check (char_length(empresa) between 2 and 120),
  sitio       text not null check (sitio ~ '^https?://'),
  vacancias   text check (vacancias is null or vacancias ~ '^https?://'),   -- página o portal de vacancias
  lectura     text not null default 'pendiente' check (lectura in (
                'robo',         -- el robô la lee solo (regla «fonte»)
                'claude',       -- muestra vacancias, pero hay que leerlas a mano
                'formulario',   -- solo recibe currículums: no publica vacancias
                'sin_pagina',   -- el sitio no tiene página de empleo
                'bloqueado',    -- el sitio no permite o no responde a la lectura automática
                'pendiente')),  -- todavía no revisado
  nota        text check (nota is null or char_length(nota) <= 500),
  revisado_em timestamptz
);
create index if not exists empresas_sitios_turno on empresas_sitios (lectura, revisado_em nulls first);
alter table empresas_sitios enable row level security;
revoke all on empresas_sitios from anon, authenticated;
