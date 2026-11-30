CREATE TABLE public._bk_brandaro_qualified_leads_20261130 AS
SELECT q.*, now() AS backed_up_at
FROM public.brandaro_qualified_leads q;

GRANT ALL ON public._bk_brandaro_qualified_leads_20261130 TO service_role;
REVOKE ALL ON public._bk_brandaro_qualified_leads_20261130 FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bk_brandaro_qualified_leads_20261130 ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public._bk_brandaro_qualified_leads_20261130 IS 'Service-role-only pre-reconciliation backup of all Brandaro qualified leads; originals remain unchanged.';

ALTER TABLE public.brandaro_leads_master
  ADD COLUMN IF NOT EXISTS qualified_lead_id uuid,
  ADD COLUMN IF NOT EXISTS source_assigned_va_id uuid,
  ADD COLUMN IF NOT EXISTS source_status text,
  ADD COLUMN IF NOT EXISTS source_priority_tier text,
  ADD COLUMN IF NOT EXISTS source_hash text,
  ADD COLUMN IF NOT EXISTS source_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS phone_e164 text,
  ADD COLUMN IF NOT EXISTS phone_last10 text,
  ADD COLUMN IF NOT EXISTS callable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suppression_status text NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS suppression_reason text,
  ADD COLUMN IF NOT EXISTS language_evidence text,
  ADD COLUMN IF NOT EXISTS region_evidence text,
  ADD COLUMN IF NOT EXISTS historical_has_website boolean,
  ADD COLUMN IF NOT EXISTS historical_website_status text,
  ADD COLUMN IF NOT EXISTS call_notes text,
  ADD COLUMN IF NOT EXISTS va_notes text,
  ADD COLUMN IF NOT EXISTS demo_status text,
  ADD COLUMN IF NOT EXISTS demo_link text,
  ADD COLUMN IF NOT EXISTS demo_url text,
  ADD COLUMN IF NOT EXISTS demo_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS demo_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS call_attempts integer,
  ADD COLUMN IF NOT EXISTS last_call_at timestamptz,
  ADD COLUMN IF NOT EXISTS next_callback_at timestamptz,
  ADD COLUMN IF NOT EXISTS reconciliation_error text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'brandaro_leads_master_qualified_lead_id_fkey'
      AND conrelid = 'public.brandaro_leads_master'::regclass
  ) THEN
    ALTER TABLE public.brandaro_leads_master
      ADD CONSTRAINT brandaro_leads_master_qualified_lead_id_fkey
      FOREIGN KEY (qualified_lead_id) REFERENCES public.brandaro_qualified_leads(id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_brandaro_master_qualified_lead
  ON public.brandaro_leads_master (qualified_lead_id)
  WHERE qualified_lead_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_brandaro_master_phone_e164
  ON public.brandaro_leads_master (phone_e164)
  WHERE phone_e164 IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_brandaro_master_phone_last10
  ON public.brandaro_leads_master (phone_last10);
CREATE INDEX IF NOT EXISTS idx_brandaro_master_assigned_language
  ON public.brandaro_leads_master (assigned_va_id, language);
CREATE INDEX IF NOT EXISTS idx_brandaro_master_callable
  ON public.brandaro_leads_master (callable, language, assigned_va_id)
  WHERE callable IS TRUE;

CREATE OR REPLACE FUNCTION public.brandaro_master_normalize_and_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  digits text;
  phone_changed boolean;
BEGIN
  phone_changed := TG_OP = 'INSERT' OR OLD.phone IS DISTINCT FROM NEW.phone OR OLD.region IS DISTINCT FROM NEW.region;
  digits := regexp_replace(coalesce(NEW.phone, ''), '\\D', '', 'g');
  NEW.phone_e164 := NULL;
  NEW.phone_last10 := CASE WHEN length(digits) >= 10 THEN right(digits, 10) ELSE NULL END;

  IF NEW.phone IS NOT NULL AND btrim(NEW.phone) ~ '^\\s*\\+' AND length(digits) BETWEEN 8 AND 15 THEN
    NEW.phone_e164 := '+' || digits;
  ELSIF length(digits) = 11 AND digits LIKE '1%' THEN
    NEW.phone_e164 := '+' || digits;
  ELSIF length(digits) = 10 AND coalesce(NEW.region, 'US') IN ('US', 'US-Hispanic', 'PR', 'DR') THEN
    NEW.phone_e164 := '+1' || digits;
  END IF;

  IF NEW.phone_e164 IS NOT NULL THEN
    NEW.phone := NEW.phone_e164;
  END IF;

  IF NEW.phone_e164 IS NULL THEN
    NEW.callable := false;
    NEW.suppression_status := 'unverified';
    NEW.suppression_reason := 'invalid_or_uncertain_phone';
  ELSIF EXISTS (SELECT 1 FROM public.dnc_list d WHERE d.phone_last10 = NEW.phone_last10)
     OR EXISTS (SELECT 1 FROM public.opt_out_events o WHERE o.phone_last10 = NEW.phone_last10) THEN
    NEW.callable := false;
    NEW.suppression_status := 'suppressed';
    NEW.suppression_reason := 'dnc_or_opt_out';
  ELSE
    IF phone_changed OR NEW.suppression_status IS NULL OR NEW.suppression_status IN ('unverified', 'suppressed') THEN
      NEW.suppression_status := 'checked_clear';
      NEW.suppression_reason := NULL;
    END IF;
    IF phone_changed AND TG_OP = 'UPDATE' THEN
      NEW.callable := false;
    END IF;
  END IF;

  IF NEW.status IN ('quarantine_missing_phone', 'quarantine_invalid_phone', 'not_interested', 'disqualified', 'wrong_number', 'do_not_call', 'dnc', 'sold', 'closed') THEN
    NEW.callable := false;
  END IF;

  IF NEW.callable IS TRUE AND (TG_OP = 'INSERT' OR OLD.callable IS DISTINCT FROM TRUE) THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_brandaro_admin(auth.uid()) THEN
      RAISE EXCEPTION 'Only a Brandaro owner or admin can mark a lead callable';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.brandaro_master_normalize_and_guard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brandaro_master_normalize_and_guard() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_brandaro_master_normalize_and_guard ON public.brandaro_leads_master;
CREATE TRIGGER trg_brandaro_master_normalize_and_guard
BEFORE INSERT OR UPDATE ON public.brandaro_leads_master
FOR EACH ROW EXECUTE FUNCTION public.brandaro_master_normalize_and_guard();

COMMENT ON COLUMN public.brandaro_leads_master.callable IS 'Safety gate for AI calling and automatic distribution; reconciliation inserts always start false.';
COMMENT ON COLUMN public.brandaro_leads_master.historical_website_status IS 'Historical source label only; not a fresh website verification.';
COMMENT ON COLUMN public.brandaro_leads_master.language_evidence IS 'Evidence for spanish, spanish_probable, english, or unknown; never surname-based.';