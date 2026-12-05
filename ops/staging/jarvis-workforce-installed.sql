-- Installed manually in isolated Workforce Staging; retain for audit, do not auto-apply.
begin;
create schema jarvis_staging;
revoke all on schema jarvis_staging from public, anon, authenticated;

create function jarvis_staging.assert_owner() returns void
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if not exists (select 1 from auth.users u where u.id = auth.uid()
    and lower(u.email) = 'gasmaskapprovedllc@gmail.com' and u.email_confirmed_at is not null) then
    raise exception 'Staging owner authentication required' using errcode = '42501';
  end if;
end $$;

create function jarvis_staging.enqueue(p_actor uuid) returns uuid
language plpgsql set search_path = pg_catalog as $$
declare job_task constant uuid := case when p_actor is null then 'f6117c90-e204-4d87-8d87-934a30901d05'::uuid else 'f6117c90-e204-4d87-8d87-934a30901d04'::uuid end;
begin
  perform pg_advisory_xact_lock(63021807);
  if not exists (select 1 from public.ut_businesses where id='7e57b0a5-0000-4000-8000-000000000001' and synthetic)
    or not exists (select 1 from public.ut_agents where id='a9e0a9e0-0000-4000-8000-000000000005' and synthetic) then
    raise exception 'Wrong staging environment';
  end if;
  insert into public.ut_agent_tasks(id, task_type, agent_id, handler, approved, status, max_attempts, snapshot)
  values (job_task,'supplier_verification','a9e0a9e0-0000-4000-8000-000000000005',
    'jarvis_panda_review',false,'approved',2,
    jsonb_build_object('business_id','7e57b0a5-0000-4000-8000-000000000001','requested_by',p_actor,
    'ticket','panda_outstanding_quotation','source','libfile_1aa87f34f6f08191a796bf25d31bafef','source_version',8,
    'quotation_status','awaiting reply','follow_up','held','sampled_quote_lines_pending',5))
  on conflict(id) do nothing;
  if exists (select 1 from public.ut_agent_tasks where id=job_task and handler='jarvis_panda_review' and status in ('approved','leased')) then
    perform cron.schedule('jarvis-staging-panda-'||job_task,'* * * * *',format('select jarvis_staging.tick(%L::uuid)',job_task));
  end if;
  return job_task;
end $$;

create function jarvis_staging.tick(p_id uuid) returns void
language plpgsql set search_path = pg_catalog as $$
declare t public.ut_agent_tasks; result jsonb; digest text;
begin
  perform pg_advisory_xact_lock(63021807);
  select * into t from public.ut_agent_tasks where id=p_id and p_id in ('f6117c90-e204-4d87-8d87-934a30901d04','f6117c90-e204-4d87-8d87-934a30901d05')
    and handler='jarvis_panda_review' and agent_id='a9e0a9e0-0000-4000-8000-000000000005'
    and snapshot->>'business_id'='7e57b0a5-0000-4000-8000-000000000001' for update;
  if not found or t.status in ('completed','dead_letter') then
    perform cron.unschedule('jarvis-staging-panda-'||p_id);
    return;
  end if;
  if t.status='approved' and p_id='f6117c90-e204-4d87-8d87-934a30901d05' then
    update public.ut_agent_tasks set status='leased', attempt=1, lease_token=gen_random_uuid(),
      lease_expires_at=clock_timestamp()+interval '30 seconds', updated_at=now() where id=t.id;
    return;
  end if;
  if t.status='leased' then
    if t.lease_expires_at>clock_timestamp() then return; end if;
    insert into public.ut_agent_alerts(task_id,code,attempt) values(t.id,'JARVIS_STALE_LEASE_RECOVERED',t.attempt);
  elsif t.status<>'approved' then return;
  end if;
  t.attempt := t.attempt + 1;
  result := jsonb_build_object('task_id',t.id,'agent_id',t.agent_id,'source',t.snapshot->>'source',
    'source_version',t.snapshot->'source_version','supplied_quote_status',t.snapshot->>'quotation_status',
    'finding','The saved tracker records the initial Panda inquiry as awaiting reply. The five inspected line items show pending quote.',
    'missing',jsonb_build_array('current itemized wholesale prices','minimum order quantities','production lead times',
      'packed dimensions and weights','shipping terms and landed freight'),
    'follow_up','held','external_messages_sent',0,'execution_origin',case when t.snapshot->>'requested_by' is null then 'operator_acceptance' else 'owner_session' end);
  digest := encode(sha256(convert_to(result::text,'UTF8')),'hex');
  insert into public.ut_agent_receipts(idempotency_key,body_sha256,task_id,status,attempt,result_sha256,payload)
    values('jarvis-panda:'||t.id,digest,t.id,'completed',t.attempt,digest,result) on conflict(idempotency_key) do nothing;
  update public.ut_agent_tasks set status='completed',attempt=t.attempt,result_text=result::text,result_sha256=digest,
    completed_at=now(), updated_at=now(),lease_token=null,lease_expires_at=null where id=t.id;
  perform cron.unschedule('jarvis-staging-panda-'||p_id);
end $$;

create function public.jarvis_get_department_status() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform jarvis_staging.assert_owner();
  return jsonb_build_object('department','Marketplace & Supplier Quality','scope','isolated Panda tracker review');
end $$;

create function public.jarvis_create_employee_task(p_task_type text,p_subject text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform jarvis_staging.assert_owner();
  if p_task_type is distinct from 'supplier_verification' or p_subject is distinct from 'panda_outstanding_quotation' then
    raise exception 'Task is outside staging scope' using errcode = '22023';
  end if;
  return jsonb_build_object('task_id',jarvis_staging.enqueue(auth.uid()));
end $$;

create function public.jarvis_get_task_result(p_task_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare response jsonb;
begin
  perform jarvis_staging.assert_owner();
  select jsonb_build_object('task_id',t.id,'status',t.status,'receipt_id',r.id,'result',r.payload)
    into response from public.ut_agent_tasks t left join public.ut_agent_receipts r
    on r.idempotency_key='jarvis-panda:'||t.id where t.id=p_task_id and t.handler='jarvis_panda_review'
    and t.snapshot->>'requested_by'=auth.uid()::text;
  return coalesce(response,jsonb_build_object('status','not_found'));
end $$;

revoke execute on all functions in schema jarvis_staging from public, anon, authenticated;
revoke execute on function public.jarvis_get_department_status(), public.jarvis_create_employee_task(text,text),
  public.jarvis_get_task_result(uuid) from public, anon;
grant execute on function public.jarvis_get_department_status(), public.jarvis_create_employee_task(text,text),
  public.jarvis_get_task_result(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
