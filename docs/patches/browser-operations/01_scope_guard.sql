-- OFFLINE ONLY. Not applied. Requires an independently isolated staging backend.
-- Existing workforce remains canonical; no duplicate queue/worker/evidence tables.
ALTER TABLE public.ai_work_tasks ADD COLUMN IF NOT EXISTS browser_operation boolean NOT NULL DEFAULT false;
ALTER TABLE public.ai_workers ADD COLUMN IF NOT EXISTS browser_operation boolean NOT NULL DEFAULT false;
ALTER TABLE public.ai_task_artifacts ADD COLUMN IF NOT EXISTS browser_operation boolean NOT NULL DEFAULT false;

-- Current permissive policies are too broad for tenant-scoped browser sessions.
-- A restrictive policy ANDs with those policies. Browser rows are service-only;
-- operators access them only via a future JWT+role+tenant checked narrow RPC/proxy.
CREATE POLICY browser_tasks_service_boundary ON public.ai_work_tasks AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (NOT browser_operation) WITH CHECK (NOT browser_operation);
CREATE POLICY browser_workers_service_boundary ON public.ai_workers AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (NOT browser_operation) WITH CHECK (NOT browser_operation);
CREATE POLICY browser_artifacts_service_boundary ON public.ai_task_artifacts AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (NOT browser_operation) WITH CHECK (NOT browser_operation);

-- Require worker/parent artifact classification through the service adapter;
-- caller-supplied department/task_type flags are never trusted as permissions.
-- No GRANTs are widened, no rows are seeded, and existing rows remain false.
-- Gateway, atomic lease and classification triggers MUST be supplied and tested
-- before this patch is considered staging-ready. This file alone is insufficient.