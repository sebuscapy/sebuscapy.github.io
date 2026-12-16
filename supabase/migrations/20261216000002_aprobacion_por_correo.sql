-- Aprobación automática por correo corporativo (15/12/2026).
-- Al confirmar el correo, la cuenta se aprueba sola si el correo es del mismo dominio que el sitio web de la
-- empresa y el RUC es coherente. Hasta que el equipo revise la primera vacancia (o la cuenta), todas esperan.
-- Si algo no cumple, la cuenta queda en la fila de siempre.
alter table companies add column if not exists approved_auto boolean not null default false; -- la aprobó el sistema
alter table companies add column if not exists auto_hold boolean not null default false;     -- falta que el equipo la mire
alter table jobs drop constraint if exists jobs_review_reason_check;
alter table jobs add constraint jobs_review_reason_check check (review_reason in ('edit', 'link', 'first'));

-- RUC con dígito verificador correcto (módulo 11 de la DNIT) y sin ceros adelante.
create or replace function ruc_valido(p_ruc text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_ruc ~ '^[1-9][0-9]{2,9}-[0-9]$' and (
    select case when s % 11 > 1 then 11 - s % 11 else 0 end = right(p_ruc, 1)::int
    from (select sum(substr(reverse(split_part(p_ruc, '-', 1)), i, 1)::int * (i + 1)) as s
          from generate_series(1, length(split_part(p_ruc, '-', 1))) i) x), false);
$$;

-- Dominio del correo si es propio de la empresa (el mismo del sitio web); null si no sirve como prueba.
create or replace function dominio_corporativo(p_site text, p_email text) returns text
language plpgsql immutable set search_path = public as $$
declare
  host text := lower(substring(coalesce(p_site, '') from '^[hH][tT][tT][pP][sS]?://([^/?#\\]+)'));
  mail text := lower(split_part(coalesce(p_email, ''), '@', 2));
  forma constant text := '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$';
begin
  host := regexp_replace(regexp_replace(host, ':[0-9]+$', ''), '^www\.', '');
  if host is null or host !~ forma or mail !~ forma then return null; end if;
  -- Terminaciones públicas (com.py, com.br...): no son de nadie.
  if host ~ '^((com|net|org|gov|edu|mil|coop|co)\.)?[a-z]{2,3}$' or mail ~ '^((com|net|org|gov|edu|mil|coop|co)\.)?[a-z]{2,3}$' then return null; end if;
  if not (host = mail or host like '%.' || mail or mail like '%.' || host) then return null; end if;
  -- Universidades y colegios: también tienen correo los alumnos.
  if mail ~ '(^|\.)(edu|ac)(\.[a-z]{2})?$' or mail ~ '(^|\.)una\.py$' then return null; end if;
  -- Correos gratuitos, de proveedores de internet o temporales: cualquiera puede tener uno.
  if mail ~ ('(^|\.)(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|rocketmail|aol|icloud|me|mac|proton|protonmail|pm|'
    || 'zoho|zohomail|gmx|mail|email|inbox|yandex|tutanota|tuta|tutamail|hey|fastmail|hushmail|rediffmail|qq|163|126|naver|web|'
    || 'uol|bol|terra|ig|r7|globo|globomail|oi|zipmail|tigo|personal|claro|vox|copaco|rieder|telesurf|click|highway|conexion|pla|'
    || 'duck|mozmail|simplelogin|anonaddy|yopmail|mailinator|guerrillamail|sharklasers|grr|10minutemail|temp-mail|tempmail|'
    || 'tempmailo|trashmail|maildrop|dispostable|getnada|mohmal|moakt|mailnesia|mintemail|throwawaymail|emailondeck|fakeinbox|'
    || 'mytemp|tempail|burnermail|mail-temp|discard|spamgourmet)\.[a-z]{2,6}(\.[a-z]{2})?$') then return null; end if;
  return mail;
end $$;
revoke execute on function ruc_valido(text), dominio_corporativo(text, text) from public, anon, authenticated;

-- Se ejecuta cuando la persona toca el enlace de confirmación (solo quien recibe ese correo puede hacerlo).
create or replace function aprobar_por_correo() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c companies;
  dom text;
begin
  -- Si el equipo confirmó el correo a mano, no prueba que la persona lo controle: sigue la fila normal.
  if auth.uid() is not null then return new; end if;
  begin
    select * into c from companies where owner = new.id and status = 'pending';
    if c.id is null or lower(c.contact_email) is distinct from lower(new.email::text) then return new; end if;
    dom := dominio_corporativo(c.website, new.email::text);
    if dom is null or not ruc_valido(c.ruc) or c.suspended_until > now()
       or exists (select 1 from ruc_blocks b where b.ruc = c.ruc and b.suspended_until > now())
       -- El mismo RUC en otra cuenta, o el mismo dominio con una cuenta rechazada, bloqueada o suspendida: lo mira una persona.
       or exists (select 1 from companies o where o.id <> c.id and ltrim(o.ruc, '0') = c.ruc)
       or exists (select 1 from companies o where o.id <> c.id and lower(split_part(o.contact_email, '@', 2)) = dom
                    and (o.status in ('rejected', 'blocked') or o.suspended_until > now())) then
      return new;
    end if;
    update companies set status = 'approved', approved_auto = true, auto_hold = true where id = c.id;
  exception when others then
    -- Nunca impedir que alguien confirme su correo: en la duda, queda en la fila.
    raise warning 'aprobar_por_correo: %', sqlerrm;
  end;
  return new;
end $$;
revoke execute on function aprobar_por_correo() from public, anon, authenticated;
drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null) execute function aprobar_por_correo();

-- La empresa no puede tocar estas marcas, y si cambia nombre, RUC o sitio vuelve a la fila normal.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.companies_before_write'::regproc) into d;
  n := replace(d, '    new.suspended_job_id := null;' || chr(10) || '  else',
    '    new.suspended_job_id := null;' || chr(10) || '    new.approved_auto := false;' || chr(10) || '    new.auto_hold := false;' || chr(10) || '  else');
  n := replace(n, '    new.suspended_job_id := old.suspended_job_id;',
    '    new.suspended_job_id := old.suspended_job_id;' || chr(10) || '    new.approved_auto := old.approved_auto;' || chr(10)
    || '    new.auto_hold := old.auto_hold and (new.auto_hold or not is_admin());  -- solo el equipo la quita');
  n := replace(n, '      new.approved_at := null;' || chr(10) || '    end if;',
    '      new.approved_at := null;' || chr(10) || '      new.approved_auto := false;' || chr(10) || '      new.auto_hold := false;' || chr(10) || '    end if;');
  if (length(n) - length(replace(n, 'auto_hold :=', ''))) / length('auto_hold :=') <> 3 then raise exception 'companies_before_write: no se encontró el texto a actualizar'; end if;
  execute n;

  select pg_get_functiondef('public.jobs_before_write'::regproc) into d;
  n := replace(d, '  new.review_reason := hold;',
    '  -- Cuenta aprobada por su correo: todo espera hasta que el equipo mire la primera vacancia.' || chr(10)
    || '  if comp.auto_hold and (tg_op = ''INSERT'' or old.published_at is null) then' || chr(10)
    || '    hold := ''first'';' || chr(10) || '  end if;' || chr(10) || '  new.review_reason := hold;');
  if n = d then raise exception 'jobs_before_write: no se encontró el texto a actualizar'; end if;
  execute n;
end $$;

-- El equipo ya miró la empresa: salen las vacancias que solo esperaban eso.
create or replace function liberar_auto(p_company uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update companies set auto_hold = false where id = p_company and auto_hold;
  if not found then return; end if;
  update jobs set
    review_reason = case when apply_url is not null then 'link' end,
    status = case when apply_url is null and cardinality(flags) = 0 then 'published'::job_status else 'review'::job_status end
  where company_id = p_company and status = 'review' and review_reason = 'first';
end $$;
revoke execute on function liberar_auto(uuid) from public, anon, authenticated;

create or replace function jobs_after_publish() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.company_id is not null and new.status = 'published' and is_admin() then perform liberar_auto(new.company_id); end if;
  return null;
end $$;
revoke execute on function jobs_after_publish() from public, anon, authenticated;
drop trigger if exists jobs_after_publish on jobs;
create trigger jobs_after_publish after insert or update of status on jobs
for each row when (new.status = 'published') execute function jobs_after_publish();

-- Botones del panel: «Está tudo certo» (p_ok) o «Voltar para análise».
create or replace function admin_auto_company(p_company uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_ok then
    perform liberar_auto(p_company);
  else
    update companies set status = 'pending', approved_at = null, approved_auto = false, auto_hold = false
    where id = p_company and status = 'approved' and approved_auto;
  end if;
end $$;
revoke execute on function admin_auto_company(uuid, boolean) from public, anon;
grant execute on function admin_auto_company(uuid, boolean) to authenticated;

-- Avisos: un correo por cada aprobación automática; no se repite en el recordatorio diario.
create or replace function agendador.avisos_pendencias() returns table (chave text, tipo text)
language sql stable security definer set search_path = '' as $$
  select 'empresa:' || id, 'empresa' from public.companies where status = 'pending'
  union all select 'auto:' || id, 'auto' from public.companies where status = 'approved' and auto_hold
  union all select 'vaga:' || id, 'vaga' from public.jobs where status = 'review'
  union all select 'denuncia:' || id, 'denuncia' from public.reports where status = 'open'
  union all select 'recurso:' || id, 'recurso' from public.appeals where status = 'open';
$$;
do $$
declare d text; n text;
begin
  select pg_get_functiondef('agendador.avisos_motivo'::regproc) into d;
  n := replace(d, 'e.lembrete_em is distinct from local::date then',
    'e.lembrete_em is distinct from local::date' || chr(10) || '     and exists (select 1 from agendador.avisos_pendencias() where tipo <> ''auto'') then');
  if n = d then raise exception 'avisos_motivo: no se encontró el texto a actualizar'; end if;
  execute n;
  select pg_get_functiondef('agendador.avisos_conteudo'::regproc) into d;
  n := replace(d, '''vagas'', (select count(*)',
    '''auto'', (select count(*) from agendador.avisos_pendencias() where tipo = ''auto''),' || chr(10) || '    ''vagas'', (select count(*)');
  if n = d then raise exception 'avisos_conteudo: no se encontró el texto a actualizar'; end if;
  execute n;
end $$;
