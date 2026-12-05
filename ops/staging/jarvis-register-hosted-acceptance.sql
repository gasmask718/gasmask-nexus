-- Audit copy of manually applied Workforce Staging acceptance SQL. Do not replay automatically.
begin;
CREATE OR REPLACE FUNCTION jarvis_staging.tick(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare t public.ut_agent_tasks; result jsonb; digest text;
begin
  perform pg_advisory_xact_lock(63021807);
  select * into t from public.ut_agent_tasks where id=p_id and p_id in ('f6117c90-e204-4d87-8d87-934a30901d04','f6117c90-e204-4d87-8d87-934a30901d05','f6117c90-e204-4d87-8d87-934a30901d06')
    and handler='jarvis_panda_review' and agent_id='a9e0a9e0-0000-4000-8000-000000000005'
    and snapshot->>'business_id'='7e57b0a5-0000-4000-8000-000000000001' for update;
  if not found or t.status in ('completed','dead_letter') then
    perform cron.unschedule('jarvis-staging-panda-'||p_id);
    return;
  end if;
  if t.status='approved' and p_id in ('f6117c90-e204-4d87-8d87-934a30901d05','f6117c90-e204-4d87-8d87-934a30901d06') then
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
    'follow_up','held','external_messages_sent',0,'execution_origin',case when t.snapshot->>'requested_by' is null then case when t.id='f6117c90-e204-4d87-8d87-934a30901d06' then 'scheduled_register_acceptance' else 'operator_acceptance' end else 'owner_session' end);
  digest := encode(sha256(convert_to(result::text,'UTF8')),'hex');
  insert into public.ut_agent_receipts(idempotency_key,body_sha256,task_id,status,attempt,result_sha256,payload)
    values('jarvis-panda:'||t.id,digest,t.id,'completed',t.attempt,digest,result) on conflict(idempotency_key) do nothing;
  update public.ut_agent_tasks set status='completed',attempt=t.attempt,result_text=result::text,result_sha256=digest,
    completed_at=now(), updated_at=now(),lease_token=null,lease_expires_at=null where id=t.id;
  perform cron.unschedule('jarvis-staging-panda-'||p_id);
end $function$;
select cron.schedule('jarvis-register-panda-acceptance','* * * * *',$seed$
  insert into public.ut_agent_tasks(id,task_type,agent_id,handler,approved,status,max_attempts,snapshot)
  select 'f6117c90-e204-4d87-8d87-934a30901d06',task_type,agent_id,handler,false,'approved',2,snapshot
  from public.ut_agent_tasks where id='f6117c90-e204-4d87-8d87-934a30901d05' and status='completed' and handler='jarvis_panda_review'
  on conflict(id) do nothing;
  select cron.schedule('jarvis-staging-panda-f6117c90-e204-4d87-8d87-934a30901d06','* * * * *','select jarvis_staging.tick(''f6117c90-e204-4d87-8d87-934a30901d06''::uuid)');
  select cron.unschedule('jarvis-register-panda-acceptance');
$seed$) bootstrap_job;
commit;
