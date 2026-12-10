-- Las vacancias vencidas se marcan dentro de la base, cada hora. Nadie de afuera llama a expire_jobs().
create extension if not exists pg_cron;
select cron.schedule('expire-jobs-hourly', '7 * * * *', $$select public.expire_jobs()$$);
revoke execute on function public.expire_jobs() from anon, authenticated;
