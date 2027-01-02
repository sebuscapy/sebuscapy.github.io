-- Grupo privado de Telegram: el robô publica por su número interno, que encuentra solo cuando lo agregan.
alter table agendador.canal_sessao add column if not exists grupo_telegram text;
