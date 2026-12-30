-- Retiro a pedido con verificación del correo (pedido del Willian, 30/12/2026).
-- Antes: cualquier persona retiraba al instante una vacancia de la búsqueda diaria.
-- Ahora: sale al instante solo si el correo de quien pide es del dominio de la empresa de la vacancia
-- (el mismo dominio del correo o del enlace de postulación, o un dominio con el nombre de la empresa).
-- Si no se puede comprobar, el pedido queda para el equipo, que lo confirma o lo archiva.

alter table takedowns add column if not exists verificacao text
  check (verificacao is null or verificacao in ('correo', 'sitio', 'nombre', 'empresa', 'sin_prueba'));

-- Plataformas de selección y formularios: su dominio no identifica a ninguna empresa.
-- (Tampoco se bloquean enteras cuando alguien pide el retiro de una vacancia publicada allí.)
create or replace function block_domain_generic(d text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select d is null or d ~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|proton|protonmail|tutanota|gmx|zoho|mail|tigo|personal|claro)\.'
      or d ~ '(^|\.)(linkedin\.com|lnkd\.in|facebook\.com|fb\.com|instagram\.com|wa\.me|whatsapp\.com|google\.com|forms\.gle|bit\.ly|computrabajo\.com|indeed\.com|buscojobs\.com|jobs\.com\.py|emple\.app|bumeran\.com|trabajando\.com|buscotrabajoparaguay\.com|toptrabajos\.com|empleapy\.com|gupy\.io|lever\.co|greenhouse\.io|myworkdayjobs\.com|workday\.com|smartrecruiters\.com|recruitee\.com|teamtailor\.com|breezy\.hr|hiringroom\.com|pandape\.com|zohorecruit\.com|kenoby\.com|typeform\.com|jotform\.com|airtable\.com|notion\.site|sebuscapy\.github\.io)$'
$$;

-- Nombre principal de un dominio: «rrhh.hidrovias-do-brasil.com.py» → «hidroviasdobrasil».
create or replace function dominio_rotulo(d text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select replace(r, '-', '') from (
    select r from unnest(string_to_array(lower(coalesce(d, '')), '.')) r
    where r !~ '^(www|com|net|org|edu|gov|gob|mil|co|info|biz|py|br|ar|uy|bo|cl|pe|mx|es|us|io|app|mail|rrhh|empleos|jobs|careers|trabajo|trabaja|talento)$'
    order by char_length(r) desc limit 1) x
$$;

-- ¿El correo de quien pide es del dominio de la empresa de la vacancia? Devuelve cómo se comprobó, o null.
create or replace function takedown_prueba(p_company text, p_apply_email text, p_apply_url text, p_email text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  d text := email_domain(p_email);
  u text := url_domain(p_apply_url);
  r text;
  toks text[];
  t text;
begin
  if block_domain_generic(d) then return null; end if;
  if d = email_domain(p_apply_email) then return 'correo'; end if;
  if u is not null and not block_domain_generic(u) and (u = d or u like '%.' || d) then return 'sitio'; end if;
  r := dominio_rotulo(d);
  if r is null or char_length(r) < 4 then return null; end if;
  select array_agg(x) into toks from unnest(string_to_array(coalesce(block_company_key(p_company), ''), ' ')) x where x <> '';
  if toks is null then return null; end if;
  -- Todo el nombre junto («hidroviasdobrasil») o una palabra propia del nombre («itau», «nanduti…»).
  if r = array_to_string(toks, '') then return 'nombre'; end if;
  foreach t in array toks loop
    continue when char_length(t) < 4 or t ~ '^(paraguay|paraguaya|grupo|group|empresa|empresas|servicios|service|services|comercial|industrial|industria|industrias|distribuidora|importadora|exportadora|consultora|consultores|consulting|sociedad|internacional|international|logistica|logistics|solutions|soluciones|global|tecnologia|technology|sistemas|systems|banco|bank|financiera|seguros|construcciones|constructora|inmobiliaria|transporte|transportes|agro|norte|sur|este|oeste|central|nacional|nueva|nuevo|super|casa|centro|corporacion|holding)$';
    if r = t or (char_length(t) >= 5 and r like t || '%' and char_length(t) * 2 >= char_length(r)) then return 'nombre'; end if;
  end loop;
  return null;
end;
$$;

-- Lista «no publicar» a partir de un pedido aceptado.
create or replace function takedown_bloquear(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  t takedowns%rowtype;
  j jobs%rowtype;
  k text;
  d text;
begin
  select * into t from takedowns where id = p_id;
  if not found then return; end if;
  select * into j from jobs where id = t.job_id;
  if not found or j.source <> 'daily' then return; end if;
  foreach k in array array[block_company_key(j.source_company), block_company_key(t.company_name)] loop
    if not block_company_generic(k) then
      insert into publish_blocks (kind, value, takedown_id) values ('company', k, p_id) on conflict do nothing;
    end if;
  end loop;
  -- Correos: el de la vacancia siempre; el de quien pidió, solo si se comprobó que es de la empresa.
  foreach d in array array[lower(trim(coalesce(j.apply_email, ''))), case when t.verificacao in ('correo', 'sitio', 'nombre') then t.contact_email else '' end] loop
    if d <> '' then insert into publish_blocks (kind, value, takedown_id) values ('email', d, p_id) on conflict do nothing; end if;
  end loop;
  foreach d in array array[email_domain(j.apply_email), url_domain(j.apply_url),
                           case when t.verificacao in ('correo', 'sitio', 'nombre') then email_domain(t.contact_email) end] loop
    if not block_domain_generic(d) then
      insert into publish_blocks (kind, value, takedown_id) values ('domain', d, p_id) on conflict do nothing;
    end if;
  end loop;
end;
$$;
revoke execute on function takedown_bloquear(bigint) from public, anon, authenticated;
revoke execute on function dominio_rotulo(text), takedown_prueba(text, text, text, text) from public, anon;
grant execute on function dominio_rotulo(text), takedown_prueba(text, text, text, text) to authenticated;

-- Pedido público. Respuestas: 'removed' (salió en el momento), 'pending' (búsqueda diaria sin prueba:
-- el equipo confirma), 'review' (vacancia de empresa registrada: el equipo confirma), 'not_found'.
create or replace function request_takedown(p_job uuid, p_email text, p_company text default null, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  e text := lower(trim(coalesce(p_email, '')));
  t_id bigint;
  prova text;
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 200 then
    raise exception 'Correo no válido' using errcode = '22023';
  end if;
  if (select count(*) from takedowns where created_at > now() - interval '1 hour') >= 40
     or (select count(*) from takedowns where contact_email = e and created_at > now() - interval '1 hour') >= 15 then
    raise exception 'Demasiados pedidos. Probá de nuevo en una hora.' using errcode = 'P0001';
  end if;

  select * into j from jobs where id = p_job;
  if not found or j.status not in ('published', 'review') then return 'not_found'; end if;
  -- El mismo pedido repetido no se duplica.
  if exists (select 1 from takedowns where job_id = j.id and contact_email = e and status = 'review') then
    return case when j.source = 'daily' then 'pending' else 'review' end;
  end if;

  prova := case when j.source = 'daily' then takedown_prueba(j.source_company, j.apply_email, j.apply_url, e) end;

  insert into takedowns (job_id, job_title, job_company, contact_email, company_name, reason, status, verificacao)
  values (j.id, j.title, j.source_company, e, nullif(left(trim(coalesce(p_company, '')), 120), ''),
          nullif(left(trim(coalesce(p_reason, '')), 1000), ''),
          case when prova is not null then 'removed' else 'review' end,
          case when j.source <> 'daily' then 'empresa' else coalesce(prova, 'sin_prueba') end)
  returning id into t_id;

  if j.source <> 'daily' then return 'review'; end if;
  if prova is null then return 'pending'; end if;

  update jobs set status = 'removed', admin_note = 'Retirada a pedido del responsable', updated_at = now() where id = j.id;
  perform takedown_bloquear(t_id);
  return 'removed';
end;
$$;
revoke execute on function request_takedown(uuid, text, text, text) from public;
grant execute on function request_takedown(uuid, text, text, text) to anon, authenticated;

-- El equipo confirma (retira y, si es de la búsqueda diaria, bloquea) o archiva sin retirar.
create or replace function admin_takedown_close(p_id bigint, p_remove boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_job uuid;
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select job_id into v_job from takedowns where id = p_id;
  if p_remove then
    update jobs set status = 'removed', admin_note = 'Retirada a pedido del responsable', updated_at = now()
     where id = v_job and status in ('published', 'review');
    update takedowns set status = 'removed', handled_at = now() where id = p_id;
    perform takedown_bloquear(p_id);
  else
    update takedowns set status = 'archived', handled_at = now() where id = p_id;
  end if;
end;
$$;
revoke execute on function admin_takedown_close(bigint, boolean) from public, anon;
grant execute on function admin_takedown_close(bigint, boolean) to authenticated;

drop function if exists admin_takedowns();
create function admin_takedowns() returns table (
  id bigint, job_id uuid, slug text, job_title text, job_company text, contact_email text, company_name text,
  reason text, status text, created_at timestamptz, blocks text[], verificacao text, job_source text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
    select t.id, t.job_id, j.slug, t.job_title, t.job_company, t.contact_email, t.company_name, t.reason, t.status, t.created_at,
           coalesce((select array_agg(b.kind || ': ' || b.value order by b.kind, b.value) from publish_blocks b where b.takedown_id = t.id), '{}'),
           t.verificacao, j.source::text
    from takedowns t left join jobs j on j.id = t.job_id
    order by (t.status = 'review') desc, t.created_at desc
    limit 300;
end;
$$;
revoke execute on function admin_takedowns() from public, anon;
grant execute on function admin_takedowns() to authenticated;

-- Avisos por correo al equipo: también pedidos de retiro por confirmar y mensajes del formulario de contacto.
create or replace function agendador.avisos_pendencias() returns table (chave text, tipo text)
language sql stable security definer set search_path = '' as $$
  select 'empresa:' || id, 'empresa' from public.companies where status = 'pending'
  union all select 'auto:' || id, 'auto' from public.companies where status = 'approved' and auto_hold
  union all select 'vaga:' || id, 'vaga' from public.jobs where status = 'review'
  union all select 'denuncia:' || id, 'denuncia' from public.reports where status = 'open'
  union all select 'recurso:' || id, 'recurso' from public.appeals where status = 'open'
  union all select 'retiro:' || id, 'retiro' from public.takedowns where status = 'review'
  union all select 'contato:' || id, 'contato' from public.contact_messages where status = 'novo';
$$;
revoke execute on function agendador.avisos_pendencias() from public, anon, authenticated;
do $$
declare d text; n text;
begin
  select pg_get_functiondef('agendador.avisos_conteudo'::regproc) into d;
  if position('''retiros''' in d) = 0 then
    n := replace(d, '''recursos'', (select count(*)',
      '''retiros'', (select count(*) from agendador.avisos_pendencias() where tipo = ''retiro''),' || chr(10) ||
      '    ''contatos'', (select count(*) from agendador.avisos_pendencias() where tipo = ''contato''),' || chr(10) ||
      '    ''recursos'', (select count(*)');
    if n = d then raise exception 'avisos_conteudo: no se encontró el texto a actualizar'; end if;
    execute n;
  end if;
end $$;

-- Respuesta del asistente del sitio sobre el retiro, con la nueva regla.
update chat_faq set
  resposta_es = 'Si una vacancia publicada en Se Busca PY es tuya y preferís que no la publiquemos, abrí su página y tocá «Solicitar el retiro». Con el correo de la empresa (del mismo dominio que la vacancia o que el sitio de la empresa) sale del sitio en el momento y no volvemos a publicar vacancias de tu empresa; con otro correo, el equipo confirma el pedido antes de retirarla.',
  resposta_pt = 'Se uma vaga publicada no Se Busca PY é sua e você prefere que não a publiquemos, abra a página dela e toque em «Pedir a retirada». Com o e-mail da empresa (do mesmo domínio da vaga ou do site da empresa) ela sai do site na hora e não voltamos a publicar vagas da sua empresa; com outro e-mail, a equipe confirma o pedido antes de retirá-la.',
  atualizado_em = now()
where chave = 'retiro' and origem = 'equipe';
