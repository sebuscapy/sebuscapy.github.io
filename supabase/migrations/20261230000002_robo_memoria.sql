-- Robô de vacancias (GitHub Actions, gratis) con memoria activa.
-- El robô lee fuentes públicas dos veces por día y carga vacancias. Aprende de dos maneras:
--  1) sola: cuando el equipo o Claude corrigen una vacancia cargada por el robô (área, ciudad, cargo) o la retiran,
--     un gatillo guarda la corrección y crea la regla equivalente;
--  2) enseñada: Claude (o el equipo) escribe reglas en robo_regras (ciudades nuevas, áreas, qué ignorar, fuentes nuevas, lecciones).
-- En cada corrida el robô lee las reglas activas, las aplica y registra qué usó, qué cargó y qué no entendió (robo_execucoes).

alter table jobs add column if not exists ingest text check (ingest is null or ingest in ('robo', 'claude', 'equipo'));
alter table jobs add column if not exists ingest_meta jsonb;   -- lo que el robô leyó tal cual (ciudad, empresa, fuente)

create table if not exists robo_regras (
  id         bigint generated always as identity primary key,
  tipo       text not null check (tipo in (
               'area_titulo',      -- cargo exacto (normalizado) → área
               'area',             -- expresión regular sobre el cargo → área
               'cidade',           -- texto de ciudad tal como viene (normalizado) → ciudad del sitio (o «ignorar»)
               'titulo',           -- cargo exacto tal como viene → cargo corregido
               'ignorar_titulo',   -- expresión regular: cargos que no se cargan
               'ignorar_empresa',  -- empresa (normalizada): no se carga
               'fonte',            -- fuente nueva: padrao = id, valor = configuración JSON
               'fonte_off',        -- padrao = id de la fuente: no se lee
               'licao')),          -- lección en texto libre (para Claude y para el registro)
  padrao     text not null check (char_length(padrao) between 1 and 300),
  valor      text check (valor is null or char_length(valor) <= 2000),
  nota       text check (nota is null or char_length(nota) <= 500),
  origem     text not null default 'claude' check (origem in ('claude', 'auto', 'equipe')),
  ativo      boolean not null default true,
  usos       integer not null default 0,
  ultimo_uso timestamptz,
  criado_em  timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (tipo, padrao)
);

create table if not exists robo_correcoes (
  id        bigint generated always as identity primary key,
  job_id    uuid references jobs (id) on delete set null,
  campo     text not null,
  antes     text,
  depois    text,
  titulo    text,
  empresa   text,
  fonte     text,
  criado_em timestamptz not null default now()
);

create table if not exists robo_execucoes (
  id        bigint generated always as identity primary key,
  inicio    timestamptz not null default now(),
  fim       timestamptz,
  modo      text not null default 'real' check (modo in ('real', 'ensaio')),
  resumo    jsonb not null default '{}',     -- por fuente: leídas, nuevas, cargadas, descartadas por motivo
  pendentes jsonb not null default '[]',     -- lo que el robô no entendió (ciudades, áreas dudosas) para que Claude enseñe
  erros     text[] not null default '{}'
);

alter table robo_regras enable row level security;
alter table robo_correcoes enable row level security;
alter table robo_execucoes enable row level security;
revoke all on robo_regras, robo_correcoes, robo_execucoes from anon, authenticated;

create or replace function robo_norm(t text) returns text
language sql immutable as $$
  select nullif(trim(regexp_replace(
    translate(lower(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9]+', ' ', 'g')), '')
$$;

-- Aprendizaje automático: correcciones sobre vacancias del robô.
create or replace function robo_aprende() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  fonte text := coalesce(old.ingest_meta ->> 'fonte', old.source_name);
begin
  if old.ingest is distinct from 'robo' then return new; end if;
  if new.area is distinct from old.area then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'area', old.area, new.area, old.title, old.source_company, fonte);
    insert into robo_regras (tipo, padrao, valor, origem, nota)
    values ('area_titulo', robo_norm(coalesce(old.ingest_meta ->> 'titulo', old.title)), new.area, 'auto', 'aprendida de una corrección')
    on conflict (tipo, padrao) do update set valor = excluded.valor, ativo = true, atualizado_em = now();
  end if;
  if new.city is distinct from old.city then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'city', old.city, new.city, old.title, old.source_company, fonte);
    if robo_norm(old.ingest_meta ->> 'cidade') is not null then
      insert into robo_regras (tipo, padrao, valor, origem, nota)
      values ('cidade', robo_norm(old.ingest_meta ->> 'cidade'), new.city, 'auto', 'aprendida de una corrección')
      on conflict (tipo, padrao) do update set valor = excluded.valor, ativo = true, atualizado_em = now();
    end if;
  end if;
  if new.title is distinct from old.title then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'title', old.title, new.title, old.title, old.source_company, fonte);
    insert into robo_regras (tipo, padrao, valor, origem, nota)
    values ('titulo', coalesce(old.ingest_meta ->> 'titulo', old.title), new.title, 'auto', 'aprendida de una corrección')
    on conflict (tipo, padrao) do update set valor = excluded.valor, ativo = true, atualizado_em = now();
  end if;
  -- Retirada por el equipo o por Claude (no por vencimiento ni por pedido del responsable): queda registrada con el motivo.
  if new.status in ('removed', 'rejected') and old.status not in ('removed', 'rejected')
     and coalesce(new.admin_note, '') <> 'Retirada a pedido del responsable' then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'retirada', old.status::text, new.admin_note, old.title, old.source_company, fonte);
  end if;
  return new;
end;
$$;
drop trigger if exists jobs_robo_aprende on jobs;
create trigger jobs_robo_aprende after update of area, city, title, status on jobs
  for each row execute function robo_aprende();
revoke execute on function robo_aprende() from public, anon, authenticated;

-- Reglas iniciales (lo que ya sabemos de la búsqueda diaria).
insert into robo_regras (tipo, padrao, valor, origem, nota) values
  ('cidade', 'gran asuncion', 'Asunción', 'equipe', 'Gran Asunción se publica como Asunción'),
  ('cidade', 'cde', 'Ciudad del Este', 'equipe', null),
  ('cidade', 'distrito capital', 'Asunción', 'equipe', null),
  ('cidade', 'paraguay', 'Asunción', 'equipe', 'Sin ciudad: se usa Asunción, como en la búsqueda diaria'),
  ('cidade', 'remoto', 'Asunción', 'equipe', 'Remoto sin ciudad: Asunción con modalidad remota'),
  ('ignorar_empresa', 'jobs', null, 'equipe', 'Jobs Paraguay (JOBS SRL): pedido del dueño del sitio'),
  ('ignorar_empresa', 'jobs paraguay', null, 'equipe', 'Pedido del dueño del sitio'),
  ('licao', 'nunca copiar descripciones', 'El robô usa un texto propio con cargo, empresa, ciudad y fuente; la descripción completa queda en el anuncio original.', 'equipe', null),
  ('licao', 'respetar robots.txt', 'Antes de leer una página, el robô consulta robots.txt del sitio y no lee lo que está prohibido.', 'equipe', null)
on conflict (tipo, padrao) do nothing;

-- Panel del equipo: últimas corridas del robô y su memoria.
create or replace function admin_robo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'execucoes', coalesce((select jsonb_agg(e order by e.inicio desc) from (select id, inicio, fim, modo, resumo, jsonb_array_length(pendentes) pendentes, erros from robo_execucoes order by inicio desc limit 10) e), '[]'),
    'regras', coalesce((select jsonb_agg(r order by r.atualizado_em desc) from (select id, tipo, padrao, valor, nota, origem, ativo, usos, ultimo_uso, atualizado_em from robo_regras order by atualizado_em desc limit 300) r), '[]'),
    'cargadas_7d', (select count(*) from jobs where ingest = 'robo' and created_at > now() - interval '7 days'),
    'corregidas_7d', (select count(*) from robo_correcoes where criado_em > now() - interval '7 days'));
end;
$$;
grant execute on function admin_robo() to authenticated;

create or replace function admin_robo_regra(p_id bigint, p_ativo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update robo_regras set ativo = p_ativo, atualizado_em = now() where id = p_id;
end;
$$;
grant execute on function admin_robo_regra(bigint, boolean) to authenticated;

-- Horario: 10h47 y 17h47 de Paraguay (UTC-3), antes de las búsquedas de Claude (11h33 y 18h33).
select cron.schedule('github-robo', '47 13,20 * * *', $$select agendador.disparar('robo-vagas.yml')$$);
