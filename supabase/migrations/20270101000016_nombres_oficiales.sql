-- Un solo nombre por empresa y por fuente. Cada fuente escribe a su manera («EY» / «EY Paraguay»), y eso partía en dos
-- las cuentas del panel, el filtro por empresa y la página /empresas/. Para sumar otro caso basta una fila más.
create table if not exists agendador.nombres_oficiales (
  tipo    text not null check (tipo in ('empresa', 'fuente')),
  escrito text not null,            -- como llega, en minúsculas
  oficial text not null,
  primary key (tipo, escrito)
);
alter table agendador.nombres_oficiales enable row level security;
revoke all on agendador.nombres_oficiales from anon, authenticated;

insert into agendador.nombres_oficiales (tipo, escrito, oficial) values
  ('empresa', 'ey', 'EY Paraguay'),
  ('empresa', 'aureal s.a', 'Aureal S.A.'),
  ('empresa', 'aureal', 'Aureal S.A.'),
  ('empresa', 'minerva foods paraguay', 'Minerva Foods'),
  ('empresa', 'laoffi', 'LA OFFI S.A.'),
  ('fuente', 'mercadolaboral.com.py', 'MercadoLaboral.com.py')
on conflict do nothing;

create or replace function agendador.nombre_oficial(p_tipo text, p_nombre text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select oficial from agendador.nombres_oficiales where tipo = p_tipo and escrito = lower(btrim(p_nombre))), p_nombre)
$$;
revoke all on function agendador.nombre_oficial(text, text) from public, anon, authenticated;

create or replace function agendador.jobs_nombres() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.source = 'daily' then   -- lo que cargan las empresas registradas no se toca
    new.source_company := agendador.nombre_oficial('empresa', new.source_company);
    new.source_name := agendador.nombre_oficial('fuente', new.source_name);
  end if;
  return new;
end $$;
revoke all on function agendador.jobs_nombres() from public, anon, authenticated;

-- Después de jobs_before_write y antes de jobs_respect_blocks (corren por orden alfabético).
create trigger jobs_nombres before insert or update of source_company, source_name on public.jobs
  for each row execute function agendador.jobs_nombres();

update public.jobs set source_company = source_company
  where source = 'daily' and status = 'published' and source_company is distinct from agendador.nombre_oficial('empresa', source_company);
update public.jobs set source_name = source_name
  where source = 'daily' and source_name is distinct from agendador.nombre_oficial('fuente', source_name);
