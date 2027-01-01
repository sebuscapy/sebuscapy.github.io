-- Chat con IA generativa. La IA solo redacta con la información del sitio; cada respuesta pasa por controles antes de
-- mostrarse, queda registrada y la revisan Claude y el equipo. Solo lo revisado se vuelve a usar como conocimiento.
create table if not exists chat_ia_config (
  unica      boolean primary key default true check (unica),
  ativo      boolean not null default true,
  limite_dia integer not null default 80 check (limite_dia between 0 and 5000),
  limite_min integer not null default 3 check (limite_min between 0 and 100)
);
insert into chat_ia_config default values on conflict do nothing;

create table if not exists chat_ia_fontes (
  chave  text primary key check (char_length(chave) between 2 and 60),
  titulo text not null check (char_length(titulo) <= 200),
  texto  text not null check (char_length(texto) <= 1500),
  link   text check (link is null or link ~ '^/'),
  ativo  boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table if not exists chat_ia_respostas (
  id         uuid primary key default gen_random_uuid(),
  pergunta   text not null check (char_length(pergunta) between 2 and 300),
  lang       text not null default 'es' check (lang in ('es', 'pt')),
  pagina     text check (pagina is null or char_length(pagina) <= 200),
  resposta   text check (resposta is null or char_length(resposta) <= 1000),
  base       text[] not null default '{}',
  estado     text not null default 'iniciada' check (estado in ('iniciada', 'mostrada', 'reprovada', 'sem_resposta', 'erro')),
  motivo     text check (motivo is null or char_length(motivo) <= 300),
  util       boolean,
  revisao    text not null default 'pendente' check (revisao in ('pendente', 'correta', 'corrigida', 'descartada')),
  correcao   text check (correcao is null or char_length(correcao) <= 1000),
  revisado_por text check (revisado_por in ('claude', 'equipe')),
  origem     text,                                      -- huella diaria para el límite por persona; se borra al día siguiente
  criado_em  timestamptz not null default now()
);
create index if not exists chat_ia_respostas_criado on chat_ia_respostas (criado_em desc);
alter table chat_ia_config enable row level security;
alter table chat_ia_fontes enable row level security;
alter table chat_ia_respostas enable row level security;
revoke all on chat_ia_config, chat_ia_fontes, chat_ia_respostas from anon, authenticated;

-- Reserva el cupo y devuelve el conocimiento. Solo la llama la función del servidor.
create or replace function chat_ia_iniciar(p_pergunta text, p_lang text, p_pagina text, p_origem text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cfg chat_ia_config; novo uuid;
begin
  perform pg_advisory_xact_lock(hashtext('chat_ia'));
  select * into cfg from chat_ia_config;
  if not coalesce(cfg.ativo, false) then return jsonb_build_object('estado', 'desligada'); end if;
  update chat_ia_respostas set origem = null where origem is not null and criado_em < now() - interval '1 day';
  delete from chat_ia_respostas where criado_em < now() - interval '180 days' and revisao not in ('correta', 'corrigida');
  if (select count(*) from chat_ia_respostas where criado_em > now() - interval '1 day') >= cfg.limite_dia
     or (select count(*) from chat_ia_respostas where criado_em > now() - interval '1 minute') >= cfg.limite_min
     or (p_origem is not null and (select count(*) from chat_ia_respostas where origem = p_origem and criado_em > now() - interval '1 day') >= 15) then
    return jsonb_build_object('estado', 'limite');
  end if;
  insert into chat_ia_respostas (pergunta, lang, pagina, origem)
  values (left(trim(p_pergunta), 300), case when p_lang = 'pt' then 'pt' else 'es' end, left(p_pagina, 200), p_origem) returning id into novo;
  return jsonb_build_object('estado', 'ok', 'id', novo,
    'faq', coalesce((select jsonb_agg(jsonb_build_object('chave', 'faq:' || chave, 'titulo', pergunta_es || ' / ' || pergunta_pt, 'texto', resposta_es, 'palavras', palavras, 'link', link)) from chat_faq where ativo and chave <> 'contato'), '[]'),
    'fontes', coalesce((select jsonb_agg(jsonb_build_object('chave', 'sitio:' || chave, 'titulo', titulo, 'texto', texto, 'link', link)) from chat_ia_fontes where ativo), '[]'),
    'revisadas', coalesce((select jsonb_agg(jsonb_build_object('chave', 'revisada:' || x.id, 'titulo', x.pergunta, 'texto', x.texto)) from
      (select id, pergunta, case when revisao = 'corrigida' then correcao else resposta end texto from chat_ia_respostas
        where revisao = 'correta' and estado = 'mostrada' or revisao = 'corrigida' order by criado_em desc limit 300) x where x.texto is not null), '[]'));
end;
$$;

create or replace function chat_ia_concluir(p_id uuid, p_estado text, p_resposta text, p_base text[], p_motivo text) returns void
language sql security definer set search_path = public as $$
  update chat_ia_respostas set estado = p_estado, resposta = left(p_resposta, 1000), base = coalesce(p_base, '{}'), motivo = left(p_motivo, 300)
  where id = p_id and estado = 'iniciada';
$$;
revoke execute on function chat_ia_iniciar(text, text, text, text), chat_ia_concluir(uuid, text, text, text[], text) from public, anon, authenticated;
grant execute on function chat_ia_iniciar(text, text, text, text), chat_ia_concluir(uuid, text, text, text[], text) to service_role;

-- «¿Te sirvió?»: una sola vez por respuesta, el mismo día.
create or replace function chat_ia_util(p_id uuid, p_util boolean) returns void
language sql security definer set search_path = public as $$
  update chat_ia_respostas set util = p_util where id = p_id and util is null and estado = 'mostrada' and criado_em > now() - interval '1 day';
$$;
revoke execute on function chat_ia_util(uuid, boolean) from public;
grant execute on function chat_ia_util(uuid, boolean) to anon, authenticated;

create or replace function admin_chat_ia() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ativo', (select ativo from chat_ia_config), 'limite_dia', (select limite_dia from chat_ia_config),
    'hoje', (select count(*) from chat_ia_respostas where criado_em > now() - interval '1 day'),
    'respostas', coalesce((select jsonb_agg(to_jsonb(x) - 'origem') from
      (select * from chat_ia_respostas where estado in ('mostrada', 'reprovada') order by (revisao = 'pendente') desc, criado_em desc limit 60) x), '[]'));
end;
$$;

create or replace function admin_chat_ia_revisar(p_id uuid, p_revisao text, p_correcao text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_revisao not in ('correta', 'corrigida', 'descartada') or (p_revisao = 'corrigida' and char_length(trim(coalesce(p_correcao, ''))) < 5) then
    raise exception 'Revisão inválida' using errcode = '22023';
  end if;
  update chat_ia_respostas set revisao = p_revisao, revisado_por = 'equipe', correcao = case when p_revisao = 'corrigida' then left(trim(p_correcao), 1000) end where id = p_id;
end;
$$;

create or replace function admin_chat_ia_ativar(p_ativo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update chat_ia_config set ativo = p_ativo;
end;
$$;
revoke execute on function admin_chat_ia(), admin_chat_ia_revisar(uuid, text, text), admin_chat_ia_ativar(boolean) from public, anon;
grant execute on function admin_chat_ia(), admin_chat_ia_revisar(uuid, text, text), admin_chat_ia_ativar(boolean) to authenticated;

-- Conocimiento inicial: resumen de lo que ya dicen las páginas del sitio.
insert into chat_ia_fontes (chave, titulo, texto, link) values
('guia-antes', 'Antes de postularte: currículum y entrevista', 'Leé la vacancia completa: requisitos, ciudad, horario y si la empresa acepta extranjeros. Currículum de una o dos páginas, en español, con datos de contacto, experiencia reciente primero y referencias; la foto no es obligatoria. Postulate por el enlace o el correo de la vacancia. Nunca pagues para postularte ni para una entrevista. En la entrevista llevá tu cédula y, si lo piden, certificados de estudio o de trabajos anteriores.', '/guia.html'),
('guia-doc-paraguayos', 'Documentos para trabajar: paraguayos', 'Cédula de identidad paraguaya vigente. Para facturar como independiente se necesita RUC, que se tramita en la DNIT. Algunas empresas piden certificado de antecedentes policiales.', '/guia.html'),
('guia-doc-extranjeros', 'Documentos para trabajar: brasileños y extranjeros, residencia y cédula', 'La residencia se pide en la Dirección Nacional de Migraciones. Para brasileños y otros países del Mercosur existe la residencia temporaria Mercosur, válida por dos años. Con la residencia aprobada se puede sacar la cédula paraguaya para extranjeros, con la misma vigencia. Los documentos brasileños en portugués no necesitan traducción, pero pueden necesitar apostilla. El trámite tiene costo: hay que consultar el arancel vigente en Migraciones. Si la vacancia dice «Acepta extranjeros» o «Ayuda con trámites», es posible postularse con la residencia en trámite.', '/guia.html'),
('guia-frontera', 'Vivir en la frontera y trabajar del otro lado', 'Brasil y Paraguay tienen un acuerdo de localidades fronterizas vinculadas, entre ellas Foz do Iguaçu con Ciudad del Este, Presidente Franco y Hernandarias. Quien vive en una de esas ciudades puede sacar un documento fronterizo para trabajar en la ciudad vinculada del otro país: en Paraguay se tramita en Migraciones y en Brasil en la Policía Federal. Vale solo para las localidades vinculadas. Para trabajar en Brasil se necesita además CPF y registro en la Carteira de Trabalho digital.', '/guia.html'),
('guia-derechos', 'Derechos laborales: salario mínimo, IPS, aguinaldo, vacaciones y horas extras', 'Salario mínimo para actividades diversas: Gs. 3.044.000 por mes desde el 1 de julio de 2026 (jornal mínimo Gs. 117.077). IPS desde el primer día: se descuenta el 9 % y la empresa aporta el 16,5 %. Aguinaldo: una doceava parte de todo lo cobrado en el año, a más tardar el 31 de diciembre. Vacaciones pagadas: 12 días hábiles hasta 5 años de antigüedad, 18 días de 5 a 10 años y 30 días con más de 10 años. Horas extras con recargo de al menos 50 %, y de 100 % en horario nocturno, domingos y feriados. Los montos cambian: conviene confirmar en la fuente oficial (MTESS).', '/guia.html'),
('empresas-publicar', 'Cómo publicar una vacancia: registro y verificación de empresas', 'Publicar es gratis, sin tarjeta, sin contrato y sin límite de vacancias para empresas aprobadas. Pasos: registrar la empresa (nombre, RUC, ciudad, correo y WhatsApp), confirmar el correo con el enlace, esperar la verificación y publicar. Con correo corporativo del mismo dominio que el sitio web y RUC activo en la DNIT con ese nombre, la cuenta se aprueba sola y solo se revisa la primera vacancia. Si no, se confirman los datos por WhatsApp o correo, normalmente el mismo día. Cada vacancia vence en la fecha elegida (15 a 60 días) y se puede renovar.', '/empresas.html'),
('empresas-confidencial', 'Vacancias confidenciales y dónde llegan los currículums', 'Una empresa puede marcar «Publicar como empresa confidencial»: igual se verifica, pero el candidato no ve su nombre. Las postulaciones llegan al correo o al enlace que la empresa pone en cada vacancia. El sitio no guarda currículums ni hace de intermediario. La empresa también puede marcar «Pide portugués» y elegir qué documentos acepta.', '/empresas.html'),
('reglas', 'Reglas de publicación: qué vacancias no se aceptan', 'No se aceptan vacancias que cobren algo al candidato (inscripción, entrevista, curso, uniforme, examen, depósito). No se puede pedir edad, sexo, estado civil, religión, foto ni «buena presencia», salvo que la ley lo exija. Los datos tienen que ser reales. Las vacancias fuera del Paraguay o con pasaje y alojamiento se revisan una por una. Si se rechaza una vacancia o se suspende una empresa, puede apelar desde su panel.', '/legal.html'),
('que-es', 'Qué es Se Busca PY y qué no hace', 'Se Busca PY es un sitio gratuito que publica vacancias de trabajo en todo el Paraguay. No es una agencia de empleo: no selecciona candidatos, no recibe currículums, no participa de la contratación y no garantiza que una empresa contrate. Las vacancias de otros sitios se resumen e indican siempre la fuente y el enlace original, donde se hace la postulación. Si algo no está bien, cada vacancia tiene el botón «Denunciar esta vacancia».', '/legal.html'),
('privacidad', 'Privacidad y datos personales', 'Para buscar trabajo o postularse no hace falta cuenta y el sitio no pide datos ni guarda currículums. Las visitas se cuentan de forma agregada, sin cookies. El boletín guarda el correo, las ciudades, las áreas y el idioma; cada envío trae un enlace para darse de baja. Para ver, corregir o borrar datos se puede escribir por el formulario de contacto; se responde en un máximo de 30 días.', '/legal.html'),
('estafas', 'Señales de una vacancia falsa y qué hacer', 'Señales: piden dinero, el sueldo es demasiado bueno, apuran la respuesta, piden foto de la cédula, datos de tarjeta, claves o códigos por SMS antes de una entrevista, ofrecen trabajo en otro país con todo pagado sin contrato, o solo hay un WhatsApp sin nombre de empresa. Si ya pasó: no pagar nada más, guardar capturas y comprobantes, denunciar la vacancia en el sitio y ante la Policía Nacional o el Ministerio Público. Si alguien está en peligro, llamar al 911.', '/seguridad.html')
on conflict (chave) do nothing;
