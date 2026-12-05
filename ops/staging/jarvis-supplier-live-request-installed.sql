-- Audit copy of manually installed Workforce Staging SQL. Do not auto-apply.
begin;

create or replace function public.jarvis_get_department_status() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare worker public.ut_agents; recurring boolean; held bigint;
begin
  perform jarvis_staging.assert_owner();
  select * into strict worker from public.ut_agents
    where id='a9e0a9e0-0000-4000-8000-000000000005' and synthetic;
  select recurring_enabled into strict recurring from public.ut_agent_control where id=1;
  select count(*) into held from public.ut_agent_tasks
    where agent_id=worker.id and handler='jarvis_supplier_live' and not approved and status='approved';
  return jsonb_build_object('department',worker.name,'employee_id',worker.id,
    'employee_active',worker.active,'recurring_enabled',recurring,'held_requests',held,
    'live_supplier_dispatch','unavailable');
end $$;

create function jarvis_staging.request_supplier_review(p_owner uuid, p_request_id uuid) returns uuid
language plpgsql set search_path = pg_catalog as $$
declare task uuid; employee constant uuid := 'a9e0a9e0-0000-4000-8000-000000000005';
begin
  if p_owner is null or p_request_id is null then
    raise exception 'Owner and request IDs required' using errcode='22023';
  end if;
  if not exists (select 1 from public.ut_businesses where id='7e57b0a5-0000-4000-8000-000000000001' and synthetic)
    or not exists (select 1 from public.ut_agents where id=employee and synthetic) then
    raise exception 'Isolated employee unavailable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jarvis_supplier_live:'||p_owner::text,0));
  select id into task from public.ut_agent_tasks where handler='jarvis_supplier_live'
    and agent_id=employee and snapshot->>'requested_by'=p_owner::text
    and snapshot->>'request_id'=p_request_id::text;
  if found then return task; end if;
  task := gen_random_uuid();
  insert into public.ut_agent_tasks(id,task_type,agent_id,handler,approved,status,max_attempts,snapshot)
  values(task,'ut_supplier_verification_dry_run',employee,'jarvis_supplier_live',false,'approved',3,
    jsonb_build_object('business_id','7e57b0a5-0000-4000-8000-000000000001','requested_by',p_owner,
      'request_id',p_request_id,'ticket','panda_outstanding_quotation',
      'blocked_reason','authenticated_live_supplier_handler_unavailable'));
  return task;
end $$;

create function public.jarvis_create_employee_task(p_task_type text,p_subject text,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform jarvis_staging.assert_owner();
  if p_task_type is distinct from 'supplier_verification' or p_subject is distinct from 'panda_outstanding_quotation' then
    raise exception 'Task is outside staging scope' using errcode='22023';
  end if;
  return jsonb_build_object('task_id',jarvis_staging.request_supplier_review(auth.uid(),p_request_id),
    'status','held','blocked_reason','authenticated_live_supplier_handler_unavailable');
end $$;

create or replace function public.jarvis_create_employee_task(p_task_type text,p_subject text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform jarvis_staging.assert_owner();
  raise exception 'Upgrade the Jarvis client to send a request ID' using errcode='22023';
end $$;

create or replace function public.jarvis_get_task_result(p_task_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare response jsonb;
begin
  perform jarvis_staging.assert_owner();
  select jsonb_build_object('task_id',t.id,'status',case when not t.approved and t.status='approved' then 'held' else t.status end,
    'receipt_id',r.id,'result',r.payload,'blocked_reason',t.snapshot->>'blocked_reason')
  into response from public.ut_agent_tasks t left join lateral
    (select id,payload from public.ut_agent_receipts where task_id=t.id and status='completed'
      and result_sha256=t.result_sha256 order by id desc limit 1) r on true
  where t.id=p_task_id and t.handler='jarvis_supplier_live'
    and t.agent_id='a9e0a9e0-0000-4000-8000-000000000005'
    and t.snapshot->>'business_id'='7e57b0a5-0000-4000-8000-000000000001'
    and t.snapshot->>'requested_by'=auth.uid()::text;
  return coalesce(response,jsonb_build_object('status','not_found'));
end $$;

revoke execute on function jarvis_staging.request_supplier_review(uuid,uuid) from public,anon,authenticated;
revoke execute on function public.jarvis_create_employee_task(text,text,uuid) from public,anon;
grant execute on function public.jarvis_create_employee_task(text,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
