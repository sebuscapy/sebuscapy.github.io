-- Aprendizaje de la página «Armá tu currículum»: qué vacancias sugerir. NO guarda currículums ni datos de personas.
--   cv_fichas: lo que la IA leyó en cada VACANCIA (oficios, estudios, años que pide).
--   cv_votos: cuentas por día de «me sirve» / «no me sirve», solo con el oficio del perfil y el de la vacancia.
--   cv_palabras: nombres de oficios que el sitio no conocía; los clasifica la IA y quedan para todos.
create table if not exists cv_oficios (id text primary key, nombre text not null, area text);
insert into cv_oficios (id, nombre, area) values
  ('compras', 'Compras', 'Compras y logística'),
  ('deposito', 'Depósito y stock', 'Compras y logística'),
  ('logistica', 'Logística', 'Compras y logística'),
  ('chofer', 'Chofer y reparto', 'Compras y logística'),
  ('ventas', 'Ventas', 'Ventas'),
  ('caja', 'Caja', 'Ventas'),
  ('tienda', 'Tienda y salón', 'Ventas'),
  ('marketing', 'Marketing', 'Ventas'),
  ('administracion', 'Administración', 'Administración'),
  ('contabilidad', 'Contabilidad', 'Administración'),
  ('finanzas', 'Finanzas', 'Administración'),
  ('facturacion', 'Facturación', 'Administración'),
  ('rrhh', 'Recursos humanos', 'Administración'),
  ('legal', 'Derecho', 'Administración'),
  ('atencion', 'Atención al cliente', 'Atención al cliente'),
  ('recepcion', 'Recepción', 'Atención al cliente'),
  ('cobranza', 'Cobranzas', 'Atención al cliente'),
  ('desarrollo', 'Programación', 'Tecnología'),
  ('datos', 'Datos', 'Tecnología'),
  ('nube', 'Nube e infraestructura', 'Tecnología'),
  ('soporte', 'Soporte técnico', 'Tecnología'),
  ('qa', 'Pruebas de software', 'Tecnología'),
  ('diseno', 'Diseño', 'Tecnología'),
  ('produccion', 'Producción', 'Producción y maquila'),
  ('costura', 'Costura', 'Producción y maquila'),
  ('calidad', 'Control de calidad', 'Producción y maquila'),
  ('mecanica', 'Mecánica', 'Producción y maquila'),
  ('electricidad', 'Electricidad', 'Producción y maquila'),
  ('mantenimiento', 'Mantenimiento', 'Producción y maquila'),
  ('soldadura', 'Soldadura', 'Producción y maquila'),
  ('agro', 'Agro y campo', 'Producción y maquila'),
  ('enfermeria', 'Enfermería', 'Salud'),
  ('salud', 'Salud', 'Salud'),
  ('farmacia', 'Farmacia', 'Salud'),
  ('docencia', 'Docencia', 'Educación'),
  ('construccion', 'Construcción', 'Construcción'),
  ('cocina', 'Cocina', 'Gastronomía y turismo'),
  ('mozo', 'Mozo y barra', 'Gastronomía y turismo'),
  ('hoteleria', 'Hotelería y turismo', 'Gastronomía y turismo'),
  ('seguridad', 'Seguridad', 'Otros'),
  ('limpieza', 'Limpieza', 'Otros'),
  ('higiene', 'Seguridad e higiene', 'Otros'),
  ('ninera', 'Cuidado de personas', 'Otros'),
  ('belleza', 'Belleza', 'Otros'),
  ('jefatura', 'Jefatura', null),
  ('proyectos', 'Proyectos', null),
  ('auxiliar', 'Auxiliar', null),
  ('analista', 'Analista', null),
  ('tecnico', 'Técnico', null),
  ('ingeniero', 'Ingeniería', null),
  ('asesor', 'Asesor', null)
on conflict (id) do update set nombre = excluded.nombre, area = excluded.area;

create table if not exists cv_fichas (
  job_id uuid primary key references jobs(id) on delete cascade,
  ficha  jsonb not null,
  huella text not null,               -- del texto leído: si la vacancia cambia, se lee de nuevo
  em     timestamptz not null default now()
);
create table if not exists cv_votos (
  dia    date not null,
  perfil text not null references cv_oficios(id),
  vaga   text not null references cv_oficios(id),
  motivo text not null check (motivo in ('sirve', 'oficio', 'lejos', 'nivel', 'estudios')),
  n      int not null default 1,
  primary key (dia, perfil, vaga, motivo)
);
create table if not exists cv_palabras (
  frase  text primary key check (length(frase) between 3 and 60),
  oficio text references cv_oficios(id),
  estado text not null default 'nueva' check (estado in ('nueva', 'aprendida', 'descartada', 'revisar')),
  origen text not null default 'persona' check (origen in ('persona', 'vacancia', 'equipo')),
  n      int not null default 1,
  nota   text,
  em     timestamptz not null default now()
);
alter table cv_oficios enable row level security;
alter table cv_fichas enable row level security;
alter table cv_votos enable row level security;
alter table cv_palabras enable row level security;
revoke all on cv_oficios, cv_fichas, cv_votos, cv_palabras from anon, authenticated;

-- «Me sirve» / «No me sirve». Solo entra si la persona toca el botón; llegan claves de oficio, nunca texto.
create or replace function cv_votar(p_perfil text, p_vaga text, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Asuncion')::date;
begin
  if p_motivo is null or p_motivo not in ('sirve', 'oficio', 'lejos', 'nivel', 'estudios') then return; end if;
  if not exists (select 1 from cv_oficios where id = p_perfil and area is not null) or not exists (select 1 from cv_oficios where id = p_vaga and area is not null) then return; end if;
  if (select coalesce(sum(n), 0) from cv_votos where dia = d) >= 2000 then return; end if;
  insert into cv_votos as v (dia, perfil, vaga, motivo) values (d, p_perfil, p_vaga, p_motivo)
  on conflict (dia, perfil, vaga, motivo) do update set n = least(v.n + 1, 200);
end $$;

-- Un oficio que el sitio no conoce, cuando la persona acepta enseñarlo. Con números, correos o muchas palabras no se guarda.
create or replace function cv_ensenar(p_frase text) returns void
language plpgsql security definer set search_path = public as $$
declare f text := btrim(regexp_replace(lower(coalesce(p_frase, '')), '\s+', ' ', 'g'));
begin
  if length(f) not between 3 and 60 or f !~ '^[[:alpha:]/().,ºª-]+( [[:alpha:]/().,ºª-]+){0,6}$' then return; end if;
  if (select count(*) from cv_palabras where estado = 'nueva') >= 500 and not exists (select 1 from cv_palabras where frase = f) then return; end if;
  insert into cv_palabras as p (frase) values (f) on conflict (frase) do update set n = least(p.n + 1, 100000);
end $$;

-- Lo aprendido, para que la página lo use en el navegador. Todo es público: habla de vacancias y de oficios.
-- afinidad: de -10 a 10, con cinco respuestas o más por par. factores: cuánto más pesa lo que la gente más rechaza (de 1 a 1,6).
create or replace function cv_aprendido() returns jsonb
language sql stable security definer set search_path = public as $$
  with v as (select perfil, vaga, motivo, sum(n)::numeric n from cv_votos where dia > current_date - 180 group by 1, 2, 3),
  t as (select coalesce(sum(n), 0) total, coalesce(sum(n) filter (where motivo = 'lejos'), 0) lejos, coalesce(sum(n) filter (where motivo = 'nivel'), 0) nivel, coalesce(sum(n) filter (where motivo = 'estudios'), 0) estudios from v),
  a as (select perfil, vaga, coalesce(sum(n) filter (where motivo = 'sirve'), 0) si, coalesce(sum(n) filter (where motivo = 'oficio'), 0) no from v group by 1, 2)
  select jsonb_build_object(
    'fichas', coalesce((select jsonb_object_agg(j.slug, f.ficha) from cv_fichas f join public_jobs j on j.id = f.job_id), '{}'),
    'palabras', coalesce((select jsonb_object_agg(frase, oficio) from cv_palabras where estado = 'aprendida' and oficio is not null), '{}'),
    'afinidad', coalesce((select jsonb_object_agg(perfil || '>' || vaga, round(10 * (si - no) / (si + no + 4))) from a where si + no >= 5), '{}'),
    'factores', (select jsonb_build_object('lejos', case when total >= 20 then round(1 + least(0.6, 2 * lejos / total), 2) else 1 end, 'nivel', case when total >= 20 then round(1 + least(0.6, 2 * nivel / total), 2) else 1 end, 'estudios', case when total >= 20 then round(1 + least(0.6, 2 * estudios / total), 2) else 1 end) from t))
$$;
revoke execute on function cv_votar(text, text, text), cv_ensenar(text), cv_aprendido() from public;
grant execute on function cv_votar(text, text, text), cv_ensenar(text), cv_aprendido() to anon, authenticated;
