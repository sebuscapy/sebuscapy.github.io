-- Boletín: el correo de confirmación sale apenas la persona se suscribe, sin esperar la revisión periódica.
create or replace function agendador.newsletter_verificar()
returns text language plpgsql security definer set search_path to '' as $$
declare
  m text := agendador.newsletter_motivo();
  espera interval := interval '15 minutes';
begin
  if m is null then return null; end if;
  -- Confirmaciones: una llamada por minuto. Si una lleva más de 10 minutos sin salir, algo falla: se vuelve a la espera larga.
  if m = 'confirmacao' and not exists (select 1 from public.newsletter_inscritos
      where status = 'pendente' and confirmacao_enviada_em is null and criado_em < now() - interval '10 minutes') then
    espera := interval '55 seconds';
  end if;
  if (select disparado_em > now() - espera from agendador.newsletter_estado where id = 1) then return null; end if;
  update agendador.newsletter_estado set disparado_em = now() where id = 1;
  perform agendador.disparar('newsletter.yml');
  return m;
end $$;

create or replace function agendador.newsletter_al_inscribir()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform agendador.newsletter_verificar();
  return null;
exception when others then
  raise warning 'newsletter_al_inscribir: %', sqlerrm;   -- el envío nunca frena la suscripción
  return null;
end $$;
revoke execute on function agendador.newsletter_al_inscribir() from public, anon, authenticated;

drop trigger if exists newsletter_al_inscribir on public.newsletter_inscritos;
create trigger newsletter_al_inscribir after insert or update of confirmacao_enviada_em on public.newsletter_inscritos
  for each row when (new.status = 'pendente' and new.confirmacao_enviada_em is null)
  execute function agendador.newsletter_al_inscribir();

-- La revisión periódica recoge, cada minuto, a quien se suscribió durante la espera.
select cron.schedule('newsletter', '* * * * *', 'select agendador.newsletter_verificar()');
