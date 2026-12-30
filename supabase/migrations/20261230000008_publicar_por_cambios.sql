-- El código pasa a un repositorio privado (sebuscapy/portal). Dos cambios:
-- 1. agendador.disparar llama a las tareas en el repositorio nuevo.
-- 2. El sitio se publica solo cuando cambió una vacancia o una empresa, o una vez por día.
do $$
declare f text; d text;
begin
  foreach f in array array['agendador.disparar(text)', 'agendador.disparar(text,jsonb)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('repos/sebuscapy/portal/' in d) = 0 then
      if position('repos/sebuscapy/sebuscapy.github.io/' in d) = 0 then raise exception '%: no se encontró la dirección', f; end if;
      execute replace(d, 'repos/sebuscapy/sebuscapy.github.io/', 'repos/sebuscapy/portal/');
    end if;
  end loop;
end $$;

create table if not exists agendador.publicar_estado (
  id int primary key default 1 check (id = 1),
  huella text,
  publicado_em timestamptz,
  disparado_em timestamptz
);
insert into agendador.publicar_estado (id) values (1) on conflict do nothing;
alter table agendador.publicar_estado enable row level security;
revoke all on agendador.publicar_estado from public, anon, authenticated;

-- Resumen de lo que se ve en las páginas: cambia si cambia una vacancia publicada o una empresa aprobada.
create or replace function agendador.publicar_huella() returns text
language sql stable security definer set search_path to '' as $$
  select md5(coalesce((select string_agg(j.id::text || j.updated_at::text || coalesce(j.expires_at::text, ''), ',' order by j.id)
                         from public.jobs j where j.status = 'published'), '')
          || coalesce((select string_agg(c.id::text || c.name || coalesce(c.website, '') || coalesce(c.city, '') || coalesce(c.industry, ''), ',' order by c.id)
                         from public.companies c where c.status = 'approved'), ''));
$$;

create or replace function agendador.publicar_registrar(p_huella text) returns void
language sql security definer set search_path to '' as $$
  update agendador.publicar_estado set huella = p_huella, publicado_em = now() where id = 1;
$$;

create or replace function agendador.publicar_verificar() returns boolean
language plpgsql security definer set search_path to '' as $$
declare e agendador.publicar_estado;
begin
  select * into e from agendador.publicar_estado where id = 1;
  if e.huella is not distinct from agendador.publicar_huella() and e.publicado_em > now() - interval '24 hours' then return false; end if;
  if e.disparado_em > now() - interval '20 minutes' then return false; end if;
  update agendador.publicar_estado set disparado_em = now() where id = 1;
  perform agendador.disparar('publicar.yml');
  return true;
end $$;
revoke execute on function agendador.publicar_huella(), agendador.publicar_registrar(text), agendador.publicar_verificar() from public, anon, authenticated;

select cron.schedule('github-publicar', '7,37 * * * *', 'select agendador.publicar_verificar()');
