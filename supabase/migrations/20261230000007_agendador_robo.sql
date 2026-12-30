-- robo-vagas.yml entra en la lista de tareas que la base puede pedir al GitHub.
-- La tarea «github-robo» se creó en 20261230000002 sin agregarla a la lista y fallaba con «Tarea desconocida».
-- Se conserva el resto de la función tal como está; solo cambia la versión de un parámetro, que es la que usa el robô.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('agendador.disparar(text)'::regprocedure) into d;
  if position('''robo-vagas.yml''' in d) = 0 then
    n := replace(d, '''linkedin.yml''', '''linkedin.yml'', ''robo-vagas.yml''');
    if n = d then raise exception 'disparar: no se encontró la lista de tareas'; end if;
    execute n;
  end if;
end $$;
