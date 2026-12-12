-- «Publicar en LinkedIn»: 1 por hora de 9h05 a 21h05 (UTC-3), máx. 13 por día, para no pasar el plan gratis de Make.
select cron.schedule('github-linkedin', '5 0,12-23 * * *', $$select agendador.disparar('linkedin.yml')$$);
