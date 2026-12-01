-- PREPARED ONLY. Run after the owner's explicit go. Reversible via the backup table.
CREATE TABLE IF NOT EXISTS public._bk_dc_campaigns_pause_20261201 AS
  SELECT id, status, updated_at FROM public.dc_campaigns
  WHERE status = 'active' AND updated_at < now() - interval '30 days';
UPDATE public.dc_campaigns c SET status = 'paused', updated_at = now()
FROM public._bk_dc_campaigns_pause_20261201 b WHERE c.id = b.id AND c.status = 'active';
-- Expected: 29 rows (TopTier 20, Dynasty Direct 5, UT 2, RE 4 — counted 2026-12-01; all QA/smoke/upload test campaigns from Jun 30–Jul 15).
-- Revert: UPDATE public.dc_campaigns c SET status = b.status FROM public._bk_dc_campaigns_pause_20261201 b WHERE c.id = b.id;
-- Check first that the dc UI/workers accept 'paused' (verified 2026-12-01: dc_campaigns has no CHECK constraints).
