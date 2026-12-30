-- Endurecimento após a auditoria de 30/12/2026.
-- 1) Funções de administração criadas para retiros, robô e chat: só usuários conectados podem chamá-las
--    (por dentro elas já exigiam is_admin(); agora o visitante nem chega a executá-las).
do $$
declare f text;
begin
  foreach f in array array[
    'admin_takedowns()', 'admin_takedown_restore(bigint)', 'admin_takedown_close(bigint, boolean)',
    'admin_blocks()', 'admin_block_add(text, text, text)', 'admin_block_delete(bigint)',
    'admin_robo()', 'admin_robo_regra(bigint, boolean)',
    'admin_contatos()', 'admin_contato_status(bigint, text)', 'admin_duvida_resolvida(bigint)',
    'is_manager()', 'is_superadmin()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 2) Funções auxiliares com search_path fixo (evita sequestro por objetos com o mesmo nome).
alter function public.email_domain(text) set search_path = public, pg_temp;
alter function public.url_domain(text) set search_path = public, pg_temp;
alter function public.block_company_generic(text) set search_path = public, pg_temp;
alter function public.block_company_key(text) set search_path = public, pg_temp;
alter function public.block_domain_generic(text) set search_path = public, pg_temp;
alter function public.robo_norm(text) set search_path = public, pg_temp;

-- 3) Auxiliares puras: fora do alcance do visitante (continuam disponíveis para gatilhos e usuários conectados).
revoke execute on function public.block_company_key(text), public.block_company_generic(text), public.block_domain_generic(text),
  public.email_domain(text), public.url_domain(text), public.robo_norm(text) from public, anon;
grant execute on function public.block_company_key(text), public.block_company_generic(text), public.block_domain_generic(text),
  public.email_domain(text), public.url_domain(text), public.robo_norm(text) to authenticated;
