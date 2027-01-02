-- Tres búsquedas por día: 9h, 14h y 17h de Paraguay (UTC-3). La última termina antes del boletín de las 18h.
select cron.schedule('github-robo', '0 12,17,20 * * *', $$select agendador.disparar('robo-vagas.yml')$$);
-- Más vacancias por corrida: 30 por empresa y 50 de MercadoLaboral.
update robo_regras set valor = (valor::jsonb || '{"max_novas": 30}')::text, atualizado_em = now() where tipo = 'fonte' and ativo and valor::jsonb ->> 'tipo' = 'empresa';
update robo_regras set valor = (valor::jsonb || '{"max": 100, "max_novas": 50}')::text, atualizado_em = now() where tipo = 'fonte' and ativo and padrao = 'mercadolaboral';
