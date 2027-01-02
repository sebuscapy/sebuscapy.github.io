-- El robô trabaja sin Claude: lee con Gemini las páginas de empleo sin datos ordenados, Gemini le enseña después de cada búsqueda
-- y el equipo puede pedir una búsqueda desde el panel.
alter table empresas_sitios drop constraint if exists empresas_sitios_lectura_check;
alter table empresas_sitios add constraint empresas_sitios_lectura_check check (lectura in ('robo', 'ia', 'claude', 'formulario', 'sin_pagina', 'bloqueado', 'pendiente'));   -- ia: el robô la lee con Gemini
alter table empresas_sitios add column if not exists huella text;              -- del texto de la página: si no cambió, no se gasta cupo
alter table empresas_sitios add column if not exists leidas jsonb;             -- vacancias abiertas en la última lectura
alter table empresas_sitios add column if not exists leido_em timestamptz;
alter table empresas_sitios add column if not exists solo_paraguay boolean;    -- null: se decide por la dirección (.py o «paraguay»)

alter table empresas_sitios add column if not exists sede text;                -- ciudad de la casa central, para las vacancias que no dicen la ciudad

alter table robo_regras drop constraint if exists robo_regras_origem_check;
alter table robo_regras add constraint robo_regras_origem_check check (origem in ('claude', 'auto', 'equipe', 'gemini'));
alter table chat_ia_respostas drop constraint if exists chat_ia_respostas_revisado_por_check;
alter table chat_ia_respostas add constraint chat_ia_respostas_revisado_por_check check (revisado_por in ('claude', 'equipe', 'gemini'));
alter table chat_faq drop constraint if exists chat_faq_origem_check;
alter table chat_faq add constraint chat_faq_origem_check check (origem in ('equipe', 'claude', 'gemini'));

-- El mismo aprendizaje de siempre; cuando corrige Gemini, la regla queda con su nombre y no cambia una del equipo ni de Claude.
create or replace function robo_aprende() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  fonte text := coalesce(old.ingest_meta ->> 'fonte', old.source_name);
  gemini boolean := coalesce(current_setting('robo.professor', true), '') = 'gemini';
  quem text := case when gemini then 'gemini' else 'auto' end;
  nota_regra text := case when gemini then 'corregida por Gemini' else 'aprendida de una corrección' end;
begin
  if old.ingest is distinct from 'robo' then return new; end if;
  if new.area is distinct from old.area then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'area', old.area, new.area, old.title, old.source_company, fonte);
    insert into robo_regras as r (tipo, padrao, valor, origem, nota)
    values ('area_titulo', robo_norm(coalesce(old.ingest_meta ->> 'titulo', old.title)), new.area, quem, nota_regra)
    on conflict (tipo, padrao) do update set valor = excluded.valor, origem = case when gemini or r.origem = 'gemini' then excluded.origem else r.origem end, ativo = true, atualizado_em = now()
    where not gemini or r.origem not in ('equipe', 'claude');
  end if;
  if new.city is distinct from old.city then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'city', old.city, new.city, old.title, old.source_company, fonte);
    if robo_norm(old.ingest_meta ->> 'cidade') is not null and not gemini then   -- Gemini corrige esa vacancia; no generaliza el nombre de la ciudad
      insert into robo_regras (tipo, padrao, valor, origem, nota)
      values ('cidade', robo_norm(old.ingest_meta ->> 'cidade'), new.city, 'auto', 'aprendida de una corrección')
      on conflict (tipo, padrao) do update set valor = excluded.valor, ativo = true, atualizado_em = now();
    end if;
  end if;
  if new.title is distinct from old.title then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'title', old.title, new.title, old.title, old.source_company, fonte);
    insert into robo_regras as r (tipo, padrao, valor, origem, nota)
    values ('titulo', coalesce(old.ingest_meta ->> 'titulo', old.title), new.title, quem, nota_regra)
    on conflict (tipo, padrao) do update set valor = excluded.valor, origem = case when gemini or r.origem = 'gemini' then excluded.origem else r.origem end, ativo = true, atualizado_em = now()
    where not gemini or r.origem not in ('equipe', 'claude');
  end if;
  if new.status in ('removed', 'rejected') and old.status not in ('removed', 'rejected')
     and coalesce(new.admin_note, '') <> 'Retirada a pedido del responsable' then
    insert into robo_correcoes (job_id, campo, antes, depois, titulo, empresa, fonte) values (old.id, 'retirada', old.status::text, new.admin_note, old.title, old.source_company, fonte);
  end if;
  return new;
end;
$$;
revoke execute on function robo_aprende() from public, anon, authenticated;

-- «Novas vagas» del panel: pide una búsqueda ahora. Una por vez y con 20 minutos entre pedidos.
create table if not exists robo_pedidos (
  id        bigint generated always as identity primary key,
  pedido_em timestamptz not null default now(),
  por       uuid
);
alter table robo_pedidos enable row level security;
revoke all on robo_pedidos from anon, authenticated;

create or replace function robo_estado() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pedido_em', p.pedido_em,
    'execucao', case when e.id is not null then jsonb_build_object('inicio', e.inicio, 'fim', e.fim, 'resumo', e.resumo - 'professor_ensaio') end,
    'estado', case when e.id is not null and e.fim is null then 'buscando' when p.pedido_em > now() - interval '15 minutes' and e.id is null then 'na_fila'
      when p.pedido_em is not null and e.id is null then 'nao_comecou' when p.pedido_em is not null then 'pronta' else 'livre' end)
  from (select 1) u
  left join lateral (select pedido_em from robo_pedidos where pedido_em > now() - interval '12 hours' order by id desc limit 1) p on true
  left join lateral (select * from robo_execucoes x where x.modo = 'real' and ((p.pedido_em is not null and x.inicio >= p.pedido_em) or (x.fim is null and x.inicio > now() - interval '90 minutes'))
    order by (x.fim is null) desc, x.id limit 1) e on true;
$$;
revoke execute on function robo_estado() from public, anon, authenticated;

create or replace function admin_robo_buscar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text;
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('robo_pedidos'));
  e := robo_estado() ->> 'estado';
  if e in ('buscando', 'na_fila') then raise exception 'Já há uma busca em andamento' using errcode = 'P0001'; end if;
  if exists (select 1 from robo_pedidos where pedido_em > now() - interval '20 minutes') then raise exception 'Espere 20 minutos entre uma busca e outra' using errcode = 'P0001'; end if;
  insert into robo_pedidos (por) values (auth.uid());
  perform agendador.disparar('robo-vagas.yml');
  return robo_estado();
end;
$$;
create or replace function admin_robo_estado() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return robo_estado();
end;
$$;
revoke execute on function admin_robo_buscar(), admin_robo_estado() from public, anon;
grant execute on function admin_robo_buscar(), admin_robo_estado() to authenticated;

-- Sitios que el robô pasa a leer con Gemini (probados el 02/01/2027). Quedan para lectura a mano los que bloquean robots
-- (BCP, LDC, Deloitte, Prosegur, Citi, Unilever), los que no cargan completos (Itaú, Bayer) y los que publican en imágenes (Mega, El Productor).
update empresas_sitios set lectura = 'ia' where lectura = 'claude' and empresa not in ('Banco Central del Paraguay (BCP)', 'Louis Dreyfus Company Paraguay', 'Deloitte Paraguay', 'Prosegur Paraguay',
  'Citibank Paraguay', 'Unilever Paraguay', 'Banco Itaú Paraguay', 'Bayer Paraguay', 'Mega Eletrônicos', 'El Productor Seguros');
update empresas_sitios set sede = case empresa when 'Cooperativa Fernheim' then 'Filadelfia' else 'Asunción' end where empresa in ('Cooperativa Fernheim', 'Interfisa Banco', 'Roshka');
update empresas_sitios set solo_paraguay = true where empresa = 'Roshka';
update empresas_sitios set vacancias = 'https://apply.corteva.com/careers?location=Paraguay' where empresa = 'Corteva Agriscience Paraguay';
-- Reglas que nunca trajeron vacancias; esos sitios ahora se leen con Gemini o no dejan leer. Quedan apagadas, no borradas.
update robo_regras set ativo = false, atualizado_em = now(), nota = 'Apagada el 02/01/2027: la reemplaza la lectura con Gemini o el sitio no deja leer'
  where tipo = 'fonte' and padrao in ('emp-rieder', 'emp-agrotec', 'emp-ferrere', 'emp-paracel', 'emp-terport', 'emp-prosegur');
