begin;

create function public.ut_isolated_supplier_receipts(p_before timestamptz default null)
returns table (
  task_id uuid,
  task_type text,
  department text,
  outcome text,
  attempts integer,
  follow_up_suppressed boolean,
  recorded_at timestamptz,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select c.id, c.task_type, c.owner_department, c.state, c.attempts,
         c.follow_up_suppressed, c.recorded_at, c.completed_at
  from supplier_acceptance.checkpoints c
  where not c.production_dispatch
    and c.state in ('awaiting_supplier_document', 'needs_operator')
    and (p_before is null or c.recorded_at < p_before)
  order by c.recorded_at desc, c.id
  limit 20
$function$;

revoke all on function public.ut_isolated_supplier_receipts(timestamptz)
from public, anon, authenticated;
grant execute on function public.ut_isolated_supplier_receipts(timestamptz)
to service_role;

commit;
