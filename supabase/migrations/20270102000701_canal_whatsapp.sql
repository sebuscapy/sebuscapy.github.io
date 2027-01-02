-- Canal de WhatsApp: el panel arma el texto con vacancias que todavía no salieron en el canal y una persona lo pega.
-- No existe una API oficial para canales. No se guarda quién publicó, solo cuándo y cuáles.
create table if not exists canal_posts (id bigint generated always as identity primary key, em timestamptz not null default now(), vagas uuid[] not null);
alter table canal_posts enable row level security;
revoke all on canal_posts from public, anon, authenticated;

create or replace function admin_canal() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ultimo', (select max(em) from canal_posts),
    'posts', (select count(*) from canal_posts),
    'vagas', coalesce((select jsonb_agg(x order by x.published_at desc) from (
      select id, slug, title, city, modality, company_name, confidential, source, source_name, published_at from public_jobs j
      where published_at > now() - interval '3 days' and not exists (select 1 from canal_posts c where j.id = any (c.vagas))
      order by published_at desc limit 300) x), '[]'::jsonb));
end;
$$;
create or replace function admin_canal_publicado(p_vagas uuid[]) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if coalesce(cardinality(p_vagas), 0) not between 1 and 30 then raise exception 'Cantidad inválida' using errcode = 'P0001'; end if;
  insert into canal_posts (vagas) values (p_vagas);
  return 'ok';
end;
$$;
revoke execute on function admin_canal(), admin_canal_publicado(uuid[]) from public, anon;
grant execute on function admin_canal(), admin_canal_publicado(uuid[]) to authenticated;
