-- Correção urgente (14/12/2026): para quem não é da equipe, staff_role() é nulo e as comparações
-- «nulo in (...)» / «nulo = ...» também davam nulo. Com isso, «if not is_manager() then erro» não barrava
-- uma empresa comum nas funções de administração. Agora as duas respostas são sempre verdadeiro ou falso.
create or replace function is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(staff_role() in ('superadmin', 'admin'), false) $$;
create or replace function is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(staff_role() = 'superadmin', false) $$;
