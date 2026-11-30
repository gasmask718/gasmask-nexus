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
  digits := regexp_replace(coalesce(NEW.phone, ''), '[^0-9]', '', 'g');
  NEW.phone_e164 := NULL;
  NEW.phone_last10 := CASE WHEN length(digits) >= 10 THEN right(digits, 10) ELSE NULL END;

  IF NEW.phone IS NOT NULL AND left(btrim(NEW.phone), 1) = '+' AND length(digits) BETWEEN 8 AND 15 THEN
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