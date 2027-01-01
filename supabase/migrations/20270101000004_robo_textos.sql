-- Pases de un solo uso para la función texto-vaga, que escribe con IA el resumen de cada vacancia del robô.
-- El robô crea el pase con el anuncio leído; la función lo borra al usarlo. Nadie más puede verlos.
create table if not exists robo_textos (
  id        uuid primary key default gen_random_uuid(),
  anuncio   jsonb not null,
  criado_em timestamptz not null default now()
);
alter table robo_textos enable row level security;
revoke all on robo_textos from anon, authenticated;
grant select, delete on robo_textos to service_role;
