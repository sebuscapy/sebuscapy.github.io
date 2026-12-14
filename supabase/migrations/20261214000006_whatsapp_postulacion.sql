-- WhatsApp como forma de postularse (14/12/2026), igual que el correo y el link.
-- Se guarda solo el número con código de país (ej.: 595981123456); el sitio arma el enlace wa.me y la
-- persona escribe su propio mensaje.
alter table jobs add column if not exists apply_whatsapp text;
alter table jobs drop constraint if exists jobs_apply_whatsapp_check;
alter table jobs add constraint jobs_apply_whatsapp_check check (apply_whatsapp is null or apply_whatsapp ~ '^[1-9][0-9]{10,14}$');
alter table jobs drop constraint if exists apply_contact;
alter table jobs add constraint apply_contact check (apply_url is not null or apply_email is not null or apply_whatsapp is not null);
grant select (apply_whatsapp), insert (apply_whatsapp), update (apply_whatsapp) on jobs to authenticated;

-- Cambiar el número en una vacancia ya publicada también vuelve a revisión, como el correo y el link.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.jobs_before_write'::regproc) into d;
  n := replace(replace(d,
    '(new.title, new.description, new.requirements, new.apply_url, new.apply_email)',
    '(new.title, new.description, new.requirements, new.apply_url, new.apply_email, new.apply_whatsapp)'),
    '(old.title, old.description, old.requirements, old.apply_url, old.apply_email)',
    '(old.title, old.description, old.requirements, old.apply_url, old.apply_email, old.apply_whatsapp)');
  if n = d then raise exception 'jobs_before_write: no se encontró la comparación a actualizar'; end if;
  execute n;
end $$;

-- Lista pública: la misma de antes, con el WhatsApp al final.
create or replace view public_jobs as
 SELECT j.id, j.slug, j.title, j.area, j.city, j.department, j.modality, j.description, j.requirements, j.salary,
    j.documents, j.wants_portuguese, j.apply_url, j.apply_email, j.confidential, j.source, j.source_name, j.source_url,
    j.expires_at, j.published_at,
        CASE
            WHEN j.confidential THEN NULL::text
            WHEN j.source = 'daily'::job_source THEN j.source_company
            ELSE c.name
        END AS company_name,
        CASE
            WHEN j.source = 'company'::job_source THEN c.industry
            ELSE NULL::text
        END AS company_industry,
        CASE
            WHEN j.source = 'company'::job_source AND NOT j.confidential THEN c.website
            ELSE NULL::text
        END AS company_website,
    j.source = 'company'::job_source AS verified,
    j.apply_whatsapp
   FROM jobs j
     LEFT JOIN companies c ON c.id = j.company_id
  WHERE j.status = 'published'::job_status AND j.expires_at > now() AND (j.company_id IS NULL OR c.status = 'approved'::company_status AND c.suspended_until IS DISTINCT FROM 'infinity'::timestamp with time zone);
grant select on public_jobs to anon, authenticated;
