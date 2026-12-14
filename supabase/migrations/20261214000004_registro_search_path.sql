-- Registro: estas duas funções já estavam assim na base (ajuste feito direto no painel do Supabase).
-- Fica aqui para o repositório reconstruir a base idêntica.
alter function slugify(text) set search_path = public;
alter function job_flag_words(text) set search_path = public;
-- Esta regra não existe na base de produção (e não teria efeito: ninguém do site tem permissão de apagar vagas direto).
drop policy if exists jobs_admin_delete on jobs;
