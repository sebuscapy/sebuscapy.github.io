-- Asistente del sitio (chat automático, gratis, sin inteligencia artificial paga).
-- Responde con las preguntas frecuentes de chat_faq (en español y portugués) y busca vacancias.
-- Lo que no sabe queda en chat_duvidas (para que Claude o el equipo agreguen respuestas: memoria del asistente)
-- y la persona puede dejar un mensaje en el formulario de contacto (contact_messages).

create table if not exists chat_faq (
  id          bigint generated always as identity primary key,
  chave       text not null unique check (char_length(chave) between 2 and 60),
  palavras    text[] not null default '{}',            -- palabras clave normalizadas (sin acento), en es y pt
  pergunta_es text not null check (char_length(pergunta_es) <= 200),
  pergunta_pt text not null check (char_length(pergunta_pt) <= 200),
  resposta_es text not null check (char_length(resposta_es) <= 1500),
  resposta_pt text not null check (char_length(resposta_pt) <= 1500),
  link        text check (link is null or link ~ '^(/|https://)'),
  rapida      boolean not null default false,          -- aparece como botón al abrir el chat
  ordem       smallint not null default 100,
  ativo       boolean not null default true,
  origem      text not null default 'equipe' check (origem in ('equipe', 'claude')),
  usos        integer not null default 0,
  atualizado_em timestamptz not null default now()
);

create table if not exists chat_duvidas (
  id         bigint generated always as identity primary key,
  pergunta   text not null check (char_length(pergunta) between 2 and 300),
  lang       text not null default 'es' check (lang in ('es', 'pt')),
  pagina     text check (pagina is null or char_length(pagina) <= 200),
  resolvida  boolean not null default false,
  criado_em  timestamptz not null default now()
);

create table if not exists contact_messages (
  id         bigint generated always as identity primary key,
  nome       text not null check (char_length(nome) between 2 and 80),
  email      text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  mensagem   text not null check (char_length(mensagem) between 5 and 2000),
  pagina     text check (pagina is null or char_length(pagina) <= 200),
  lang       text not null default 'es' check (lang in ('es', 'pt')),
  status     text not null default 'novo' check (status in ('novo', 'respondido', 'arquivado')),
  criado_em  timestamptz not null default now()
);

alter table chat_faq enable row level security;
alter table chat_duvidas enable row level security;
alter table contact_messages enable row level security;
revoke all on chat_faq, chat_duvidas, contact_messages from anon, authenticated;
grant select (id, chave, palavras, pergunta_es, pergunta_pt, resposta_es, resposta_pt, link, rapida, ordem) on chat_faq to anon, authenticated;
drop policy if exists chat_faq_publica on chat_faq;
create policy chat_faq_publica on chat_faq for select to anon, authenticated using (ativo);

-- Pregunta que el asistente no supo responder (anónima).
create or replace function chat_registrar_duvida(p_pergunta text, p_lang text default 'es', p_pagina text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(coalesce(p_pergunta, ''))) < 2 then return; end if;
  if (select count(*) from chat_duvidas where criado_em > now() - interval '1 hour') >= 200 then return; end if;
  insert into chat_duvidas (pergunta, lang, pagina)
  values (left(trim(p_pergunta), 300), case when p_lang = 'pt' then 'pt' else 'es' end, left(p_pagina, 200));
end;
$$;
revoke execute on function chat_registrar_duvida(text, text, text) from public;
grant execute on function chat_registrar_duvida(text, text, text) to anon, authenticated;

-- Cuenta cuántas veces se usó cada respuesta (sin datos de la persona).
create or replace function chat_usou(p_chave text) returns void
language sql security definer set search_path = public as $$
  update chat_faq set usos = usos + 1 where chave = p_chave and ativo;
$$;
revoke execute on function chat_usou(text) from public;
grant execute on function chat_usou(text) to anon, authenticated;

-- Formulario de contacto del asistente.
create or replace function contact_send(p_nome text, p_email text, p_mensagem text, p_pagina text default null, p_lang text default 'es') returns void
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Correo no válido' using errcode = '22023'; end if;
  if (select count(*) from contact_messages where criado_em > now() - interval '1 hour') >= 30
     or (select count(*) from contact_messages where email = e and criado_em > now() - interval '1 day') >= 5 then
    raise exception 'Demasiados mensajes. Probá de nuevo más tarde.' using errcode = 'P0001';
  end if;
  insert into contact_messages (nome, email, mensagem, pagina, lang)
  values (left(trim(p_nome), 80), e, left(trim(p_mensagem), 2000), left(p_pagina, 200), case when p_lang = 'pt' then 'pt' else 'es' end);
end;
$$;
revoke execute on function contact_send(text, text, text, text, text) from public;
grant execute on function contact_send(text, text, text, text, text) to anon, authenticated;

-- Panel del equipo
create or replace function admin_contatos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'mensagens', coalesce((select jsonb_agg(m order by m.criado_em desc) from (select * from contact_messages where status <> 'arquivado' order by criado_em desc limit 200) m), '[]'),
    'duvidas', coalesce((select jsonb_agg(d order by d.criado_em desc) from (select * from chat_duvidas where not resolvida order by criado_em desc limit 200) d), '[]'),
    'faq', coalesce((select jsonb_agg(f order by f.ordem, f.id) from (select id, chave, pergunta_es, origem, ativo, usos, ordem from chat_faq) f), '[]'));
end;
$$;
grant execute on function admin_contatos() to authenticated;

create or replace function admin_contato_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update contact_messages set status = p_status where id = p_id and p_status in ('novo', 'respondido', 'arquivado');
end;
$$;
grant execute on function admin_contato_status(bigint, text) to authenticated;

create or replace function admin_duvida_resolvida(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update chat_duvidas set resolvida = true where id = p_id;
end;
$$;
grant execute on function admin_duvida_resolvida(bigint) to authenticated;

-- Respuestas iniciales (tomadas de lo que ya dice el sitio).
insert into chat_faq (chave, palavras, pergunta_es, pergunta_pt, resposta_es, resposta_pt, link, rapida, ordem) values
('buscar', '{buscar,busco,trabajo,trabalho,empleo,emprego,vacancia,vacancias,vaga,vagas,puesto,oportunidad}',
 'Quiero buscar trabajo', 'Quero procurar emprego',
 'Escribí el puesto y la ciudad (por ejemplo «vendedor en Luque») y te muestro las vacancias abiertas. También podés ver todas en la página de vacancias, con filtros por ciudad, área y modalidad.',
 'Escreva o cargo e a cidade (por exemplo «vendedor em Luque») e eu mostro as vagas abertas. Você também pode ver todas na página de vagas, com filtros por cidade, área e modalidade.',
 '/vacancias.html', true, 10),
('gratis', '{gratis,gratuito,cobran,cobrar,costo,custo,pagar,pago,precio,preco,dinero,dinheiro}',
 '¿Es gratis?', 'É grátis?',
 'Sí. Se Busca PY es gratis para quien busca trabajo y para las empresas. Nunca te pedimos dinero, y ninguna empresa debe cobrarte para postularte, para una entrevista ni por un curso.',
 'Sim. O Se Busca PY é grátis para quem procura emprego e para as empresas. Nunca pedimos dinheiro, e nenhuma empresa deve cobrar para você se candidatar, para uma entrevista ou por um curso.',
 null, true, 20),
('postular', '{postular,postulo,postularme,candidatar,aplicar,curriculum,curriculo,cv,enviar}',
 '¿Cómo me postulo?', 'Como me candidato?',
 'Abrí la vacancia y tocá «Postularme»: te lleva al correo, al WhatsApp o al sitio de la empresa. Tu currículum va directo a la empresa; Se Busca PY no recibe ni guarda currículums.',
 'Abra a vaga e toque em «Candidatar-me»: ela leva ao e-mail, ao WhatsApp ou ao site da empresa. Seu currículo vai direto para a empresa; o Se Busca PY não recebe nem guarda currículos.',
 '/vacancias.html', false, 30),
('empresa', '{empresa,empresas,publicar,publico,anunciar,anuncio,reclutar,contratar,rrhh,cuenta,conta,registrar,cadastrar}',
 'Soy empresa y quiero publicar', 'Sou empresa e quero publicar',
 'Creá una cuenta gratis de empresa y publicá todas las vacancias que necesites. Con el correo corporativo del mismo dominio que tu sitio web y un RUC activo, la aprobación es automática; si no, el equipo te contacta por WhatsApp o correo.',
 'Crie uma conta grátis de empresa e publique todas as vagas de que precisar. Com o e-mail corporativo do mesmo domínio do site e um RUC ativo, a aprovação é automática; senão, a equipe entra em contato por WhatsApp ou e-mail.',
 '/empresa/registro.html', true, 40),
('retiro', '{retirar,retiro,sacar,quitar,borrar,eliminar,remover,excluir,mia,minha,suya,publicaron,publicaram}',
 'Quiero retirar una vacancia mía', 'Quero retirar uma vaga minha',
 'Si una vacancia publicada en Se Busca PY es tuya y preferís que no la publiquemos, abrí su página y tocá «Solicitar el retiro»: sale del sitio en el momento y no volvemos a publicar vacancias de tu empresa ni de tu correo.',
 'Se uma vaga publicada no Se Busca PY é sua e você prefere que não a publiquemos, abra a página dela e toque em «Pedir a retirada»: ela sai do site na hora e não voltamos a publicar vagas da sua empresa nem do seu e-mail.',
 null, true, 50),
('estafa', '{estafa,golpe,fraude,falsa,falso,denuncia,denunciar,sospechoso,suspeito,piden,pedem}',
 '¿Cómo evito estafas?', 'Como evito golpes?',
 'Si te piden dinero para postularte, para un curso, un uniforme o un «depósito», no es un trabajo. No pagues y tocá «Denunciar esta vacancia» en su página: la revisamos y la retiramos si se confirma.',
 'Se pedirem dinheiro para se candidatar, por um curso, um uniforme ou um «depósito», não é trabalho. Não pague e toque em «Denunciar esta vaga» na página dela: revisamos e retiramos se for confirmado.',
 '/seguridad.html', false, 60),
('extranjero', '{extranjero,estrangeiro,brasileno,brasileiro,brasil,residencia,migraciones,migracao,documento,documentos,cedula,mercosur}',
 'Soy de otro país: ¿qué documentos necesito?', 'Sou de outro país: que documentos preciso?',
 'Necesitás la residencia en la Dirección Nacional de Migraciones (para brasileños y países del Mercosur existe la residencia temporaria Mercosur, por dos años) y después la cédula paraguaya de extranjero. Si la vacancia dice «Acepta extranjeros» o «Ayuda con trámites», podés postularte con la residencia en trámite.',
 'Você precisa da residência na Dirección Nacional de Migraciones (para brasileiros e países do Mercosul existe a residência temporária Mercosul, por dois anos) e depois da cédula paraguaia de estrangeiro. Se a vaga diz «Aceita estrangeiros» ou «Ajuda com trâmites», dá para se candidatar com a residência em andamento.',
 '/guia.html?situacion=ext', true, 70),
('frontera', '{frontera,fronteira,fronterizo,fronteirico,foz,iguazu,iguacu,franco,hernandarias,cruzar,otro lado}',
 'Vivo en la frontera y trabajo del otro lado', 'Moro na fronteira e trabalho do outro lado',
 'Brasil y Paraguay tienen un acuerdo de localidades fronterizas vinculadas (por ejemplo Foz do Iguaçu con Ciudad del Este, Presidente Franco y Hernandarias). Quien vive en una de ellas puede sacar un documento fronterizo para trabajar en la ciudad vinculada: en Paraguay se tramita en Migraciones y en Brasil en la Policía Federal.',
 'Brasil e Paraguai têm um acordo de localidades fronteiriças vinculadas (por exemplo Foz do Iguaçu com Ciudad del Este, Presidente Franco e Hernandarias). Quem mora numa delas pode tirar um documento fronteiriço para trabalhar na cidade vinculada: no Paraguai se faz na Migraciones e no Brasil na Polícia Federal.',
 '/guia.html?situacion=front', false, 80),
('salario', '{salario,sueldo,minimo,ips,aguinaldo,vacaciones,ferias,derechos,direitos,horas extras,jornal}',
 '¿Cuáles son mis derechos y el salario mínimo?', 'Quais são meus direitos e o salário mínimo?',
 'El salario mínimo para actividades diversas es Gs. 3.044.000 por mes desde el 1 de julio de 2026. Tenés IPS desde el primer día (te descuentan el 9 %), aguinaldo, vacaciones pagadas y horas extras con recargo. Los detalles están en la guía.',
 'O salário mínimo para atividades diversas é Gs. 3.044.000 por mês desde 1º de julho de 2026. Você tem IPS desde o primeiro dia (desconto de 9 %), aguinaldo, férias pagas e horas extras com adicional. Os detalhes estão no guia.',
 '/guia.html', false, 90),
('portugues', '{portugues,portuguese,idioma,lingua,espanol,espanhol,hablar,falar}',
 '¿Hay vacancias que piden portugués?', 'Tem vagas que pedem português?',
 'Sí. En la página de vacancias marcá el filtro «Pide portugués». El sitio también está en portugués: cambiá el idioma arriba (ES / PT).',
 'Sim. Na página de vagas marque o filtro «Pede português». O site também está em português: troque o idioma no topo (ES / PT).',
 '/vacancias.html?pt=1', false, 100),
('fuente', '{fuente,fonte,origen,origem,reunida,otro sitio,outro site,verificada,confiable,confiavel}',
 '¿De dónde salen las vacancias?', 'De onde vêm as vagas?',
 'Hay dos tipos: las que publican las empresas registradas (con el sello «Publicada por la empresa») y vacancias públicas que reunimos de otros sitios, siempre con la fuente y el enlace al anuncio original, donde te postulás.',
 'Há dois tipos: as que as empresas cadastradas publicam (com o selo «Publicada pela empresa») e vagas públicas que reunimos de outros sites, sempre com a fonte e o link do anúncio original, onde você se candidata.',
 null, false, 110),
('contato', '{contacto,contato,hablar,falar,equipo,equipe,persona,humano,ayuda,ajuda,soporte,suporte,correo,email}',
 'Quiero hablar con el equipo', 'Quero falar com a equipe',
 'Dejame tu mensaje y el equipo te responde por correo.',
 'Deixe sua mensagem e a equipe responde por e-mail.',
 null, true, 120)
on conflict (chave) do nothing;
