-- Chat: cuando una pregunta sin respuesta deja dudas, Claude anota una consulta para el equipo en vez de inventar.
-- La consulta aparece en el panel y en los avisos por correo; la orientación del equipo sirve para escribir la respuesta.
alter table chat_duvidas add column if not exists consulta text check (consulta is null or char_length(consulta) <= 500);
alter table chat_duvidas add column if not exists orientacao text check (orientacao is null or char_length(orientacao) <= 1000);

create or replace function admin_duvida_orientar(p_id bigint, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_texto, ''))) < 2 then raise exception 'Escreva a orientação' using errcode = '22023'; end if;
  update chat_duvidas set orientacao = left(trim(p_texto), 1000) where id = p_id and not resolvida;
end;
$$;
revoke execute on function admin_duvida_orientar(bigint, text) from public, anon;
grant execute on function admin_duvida_orientar(bigint, text) to authenticated;

create or replace function agendador.avisos_pendencias() returns table (chave text, tipo text)
language sql stable security definer set search_path = '' as $$
  select 'empresa:' || id, 'empresa' from public.companies where status = 'pending'
  union all select 'auto:' || id, 'auto' from public.companies where status = 'approved' and auto_hold
  union all select 'vaga:' || id, 'vaga' from public.jobs where status = 'review'
  union all select 'denuncia:' || id, 'denuncia' from public.reports where status = 'open'
  union all select 'recurso:' || id, 'recurso' from public.appeals where status = 'open'
  union all select 'retiro:' || id, 'retiro' from public.takedowns where status = 'review'
  union all select 'contato:' || id, 'contato' from public.contact_messages where status = 'novo'
  union all select 'duvida:' || id, 'duvida' from public.chat_duvidas where not resolvida and consulta is not null and orientacao is null;
$$;
revoke execute on function agendador.avisos_pendencias() from public, anon, authenticated;

do $mig$
declare def text := pg_get_functiondef('agendador.avisos_conteudo'::regproc);
begin
  if position('''duvidas''' in def) = 0 then
    def := replace(def, '''contatos'', (select', '''duvidas'', (select count(*) from agendador.avisos_pendencias() where tipo = ''duvida''),' || chr(10) || '    ''contatos'', (select');
    if position('''duvidas''' in def) = 0 then raise exception 'avisos_conteudo mudou: revisar'; end if;
    execute def;
  end if;
end $mig$;
