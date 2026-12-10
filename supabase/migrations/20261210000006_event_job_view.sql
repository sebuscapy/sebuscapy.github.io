-- Nuevo tipo de evento: alguien abrió la página de una vacancia.
-- Va solo en su migración: Postgres no deja usar un valor nuevo en la misma transacción que lo crea.
alter type event_kind add value if not exists 'job_view';
