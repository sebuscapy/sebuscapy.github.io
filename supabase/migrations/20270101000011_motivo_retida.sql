-- Toda vaga reunida de outros sites que fica retida precisa dizer por quê (admin_note), seja o robô ou o Claude que a retenha.
-- Vaga com palavras de risco (flags) ou de empresa (review_reason) já se explica sozinha; a equipe, no painel, não passa por aqui.
-- O nome começa com «z» para rodar depois dos outros gatilhos, quando flags e estado já estão definidos.
create or replace function exigir_motivo_retida() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'daily' and new.status = 'review' and auth.uid() is null
     and (tg_op = 'INSERT' or old.status <> 'review' or new.admin_note is distinct from old.admin_note)
     and cardinality(coalesce(new.flags, '{}')) = 0 and new.review_reason is null
     and length(btrim(regexp_replace(coalesce(new.admin_note, ''), '^\s*(rob[oôó]|claude|busca di[aá]ria)\s*:', '', 'i'))) < 10 then
    raise exception 'Vaga retida sem motivo: «%»', new.title using errcode = 'P0001',
      hint = 'Escreva em admin_note uma frase curta em português, por exemplo: «claude: o anúncio pede pagamento de um curso».';
  end if;
  return new;
end $$;
revoke execute on function exigir_motivo_retida() from public, anon, authenticated;
drop trigger if exists zz_exigir_motivo_retida on jobs;
create trigger zz_exigir_motivo_retida before insert or update on jobs for each row execute function exigir_motivo_retida();
