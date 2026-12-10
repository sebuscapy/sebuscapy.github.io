create or replace function my_job_clicks() returns table (job_id uuid, clicks bigint)
language sql stable security definer set search_path = public as $$
  select e.job_id, count(*)
  from events e
  join jobs j on j.id = e.job_id
  join companies c on c.id = j.company_id
  where e.kind = 'apply' and c.owner = auth.uid()
  group by e.job_id;
$$;
