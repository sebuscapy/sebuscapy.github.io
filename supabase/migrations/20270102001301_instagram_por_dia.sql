-- Instagram: por día, 8 vacancias sueltas, 3 generales y 6 historias, a las 7, 9, 10, 11, 12, 13, 15, 17, 18, 20 y 21h20 de Paraguay.
-- La vuelta de las 22h20 es de reserva. El robot decide qué toca y repone lo que falló.
alter table instagram_posts add column if not exists tipo text not null default 'general' check (tipo in ('general', 'suelta', 'historia'));
select cron.schedule('github-instagram', '20 10,12,13,14,15,16,18,20,21,23,0,1 * * *', $$select agendador.disparar('instagram.yml')$$);
