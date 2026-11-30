
CREATE OR REPLACE FUNCTION public.registry_reject_secrets(_t text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _t IS NULL OR NOT (
    _t ~* '(password|passwd|pwd|otp|one[- ]time code|api[_ -]?key|secret|token|bearer)\s*[:=]'
    OR _t ~ '(sk-[A-Za-z0-9_-]{16,}|sk_live_[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[abp]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.)'
  )
$$;

CREATE TABLE public.business_account_registry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seed_key text UNIQUE,
  business text,
  service_name text NOT NULL,
  purpose text,
  login_email text,
  workspace_label text,
  login_url text,
  recovery_url text,
  connection_state text NOT NULL DEFAULT 'unknown' CHECK (connection_state IN ('verified_connected','installed','user_reported','historical_observation','not_connected','not_deployed','in_progress','unknown')),
  connection_source text NOT NULL DEFAULT 'none' CHECK (connection_source IN ('os_backend_tested','chatgpt_observation','user_report','manual_evidence','none')),
  billing_status text NOT NULL DEFAULT 'unknown' CHECK (billing_status IN ('active','free','trial','past_due','temporary_restored','inactive','exhausted','unknown')),
  monthly_cost numeric(12,2),
  monthly_cost_basis text NOT NULL DEFAULT 'unknown' CHECK (monthly_cost_basis IN ('confirmed','historical','user_reported','unknown')),
  outstanding_balance numeric(12,2),
  balance_basis text NOT NULL DEFAULT 'unknown' CHECK (balance_basis IN ('confirmed','historical','user_reported','unknown')),
  currency text NOT NULL DEFAULT 'USD',
  renewal_date date,
  temp_access_expires_at timestamptz,
  temp_access_note text,
  responsible_role text DEFAULT 'owner',
  last_verified_at timestamptz,
  evidence_ref text,
  vault_ref_label text,
  next_action text,
  needs_recovery boolean NOT NULL DEFAULT false,
  notes text,
  archived boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bar_no_secrets CHECK (
    public.registry_reject_secrets(notes) AND public.registry_reject_secrets(purpose)
    AND public.registry_reject_secrets(next_action) AND public.registry_reject_secrets(evidence_ref)
    AND public.registry_reject_secrets(vault_ref_label) AND public.registry_reject_secrets(temp_access_note)
    AND public.registry_reject_secrets(login_url) AND public.registry_reject_secrets(recovery_url))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_account_registry TO authenticated;
GRANT ALL ON public.business_account_registry TO service_role;
REVOKE ALL ON public.business_account_registry FROM anon;
ALTER TABLE public.business_account_registry ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner only select" ON public.business_account_registry FOR SELECT TO authenticated USING ((select public.is_owner((select auth.uid()))));
CREATE POLICY "Owner only insert" ON public.business_account_registry FOR INSERT TO authenticated WITH CHECK ((select public.is_owner((select auth.uid()))));
CREATE POLICY "Owner only update" ON public.business_account_registry FOR UPDATE TO authenticated USING ((select public.is_owner((select auth.uid())))) WITH CHECK ((select public.is_owner((select auth.uid()))));
CREATE POLICY "Owner only delete" ON public.business_account_registry FOR DELETE TO authenticated USING ((select public.is_owner((select auth.uid()))));
CREATE UNIQUE INDEX bar_dedupe_known_email ON public.business_account_registry (lower(service_name), lower(coalesce(workspace_label,'')), lower(login_email)) WHERE login_email IS NOT NULL;

CREATE TABLE public.business_account_registry_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  action text NOT NULL,
  changed_fields jsonb,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.business_account_registry_history TO authenticated;
GRANT ALL ON public.business_account_registry_history TO service_role;
REVOKE ALL ON public.business_account_registry_history FROM anon;
ALTER TABLE public.business_account_registry_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner only select" ON public.business_account_registry_history FOR SELECT TO authenticated USING ((select public.is_owner((select auth.uid()))));
CREATE INDEX barh_account_idx ON public.business_account_registry_history (account_id, changed_at desc);

CREATE TABLE public.business_account_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES public.business_account_registry(id),
  source text NOT NULL CHECK (source IN ('gmail','whatsapp','chatgpt_observation','user_report','manual')),
  source_ref text,
  summary text NOT NULL,
  observed_at date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bae_no_secrets CHECK (public.registry_reject_secrets(summary) AND public.registry_reject_secrets(source_ref) AND public.registry_reject_secrets(review_note) AND length(summary) <= 2000)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_account_evidence TO authenticated;
GRANT ALL ON public.business_account_evidence TO service_role;
REVOKE ALL ON public.business_account_evidence FROM anon;
ALTER TABLE public.business_account_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner only select" ON public.business_account_evidence FOR SELECT TO authenticated USING ((select public.is_owner((select auth.uid()))));
CREATE POLICY "Owner only insert" ON public.business_account_evidence FOR INSERT TO authenticated WITH CHECK ((select public.is_owner((select auth.uid()))));
CREATE POLICY "Owner only update" ON public.business_account_evidence FOR UPDATE TO authenticated USING ((select public.is_owner((select auth.uid())))) WITH CHECK ((select public.is_owner((select auth.uid()))));
CREATE POLICY "Owner only delete" ON public.business_account_evidence FOR DELETE TO authenticated USING ((select public.is_owner((select auth.uid()))));
CREATE INDEX bae_account_idx ON public.business_account_evidence (account_id);
CREATE INDEX bae_status_idx ON public.business_account_evidence (status, created_at desc);

CREATE OR REPLACE FUNCTION public.business_account_registry_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE diff jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  SELECT jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)) INTO diff
  FROM jsonb_each(to_jsonb(NEW)) n JOIN jsonb_each(to_jsonb(OLD)) o USING (key)
  WHERE n.value IS DISTINCT FROM o.value AND n.key NOT IN ('updated_at');
  IF diff IS NOT NULL THEN
    INSERT INTO public.business_account_registry_history(account_id, action, changed_fields, changed_by)
    VALUES (NEW.id, 'update', diff, auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.business_account_registry_audit_after()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.business_account_registry_history(account_id, action, changed_fields, changed_by) VALUES (NEW.id, 'create', NULL, auth.uid());
    RETURN NEW;
  ELSE
    INSERT INTO public.business_account_registry_history(account_id, action, changed_fields, changed_by) VALUES (OLD.id, 'delete', jsonb_build_object('service_name', OLD.service_name), auth.uid());
    RETURN OLD;
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.business_account_registry_audit(), public.business_account_registry_audit_after() FROM public, anon, authenticated;
CREATE TRIGGER bar_audit_before BEFORE INSERT OR UPDATE ON public.business_account_registry FOR EACH ROW EXECUTE FUNCTION public.business_account_registry_audit();
CREATE TRIGGER bar_audit_after AFTER INSERT OR DELETE ON public.business_account_registry FOR EACH ROW EXECUTE FUNCTION public.business_account_registry_audit_after();

-- Owner-only CSV import with dedupe (service + workspace + email). Unknown emails always become separate rows.
CREATE OR REPLACE FUNCTION public.business_account_registry_import(p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; v_email text; v_id uuid; ins int := 0; upd int := 0; unk int := 0; errs jsonb := '[]'::jsonb; i int := 0;
BEGIN
  IF NOT public.is_owner(auth.uid()) THEN RAISE EXCEPTION 'Owner only' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 1000 THEN RAISE EXCEPTION 'Expected an array of at most 1000 rows'; END IF;
  FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    i := i + 1;
    BEGIN
      IF coalesce(trim(r->>'service_name'),'') = '' THEN RAISE EXCEPTION 'service_name required'; END IF;
      v_email := nullif(lower(trim(coalesce(r->>'login_email',''))), '');
      IF v_email IN ('unknown','n/a','na','?','tbd') THEN v_email := NULL; END IF;
      v_id := NULL;
      IF v_email IS NOT NULL THEN
        SELECT id INTO v_id FROM business_account_registry
         WHERE lower(service_name) = lower(trim(r->>'service_name'))
           AND lower(coalesce(workspace_label,'')) = lower(coalesce(nullif(trim(r->>'workspace_label'),''),''))
           AND lower(login_email) = v_email;
      END IF;
      IF v_id IS NULL THEN
        INSERT INTO business_account_registry(service_name, business, purpose, login_email, workspace_label, login_url, recovery_url,
          connection_state, connection_source, billing_status, monthly_cost, monthly_cost_basis, outstanding_balance, balance_basis,
          currency, renewal_date, responsible_role, evidence_ref, vault_ref_label, next_action, notes)
        VALUES (trim(r->>'service_name'), nullif(r->>'business',''), nullif(r->>'purpose',''), v_email, nullif(trim(r->>'workspace_label'),''),
          nullif(r->>'login_url',''), nullif(r->>'recovery_url',''),
          coalesce(nullif(r->>'connection_state',''),'unknown'), coalesce(nullif(r->>'connection_source',''),'none'),
          coalesce(nullif(r->>'billing_status',''),'unknown'), nullif(r->>'monthly_cost','')::numeric,
          coalesce(nullif(r->>'monthly_cost_basis',''),'unknown'), nullif(r->>'outstanding_balance','')::numeric,
          coalesce(nullif(r->>'balance_basis',''),'unknown'), coalesce(nullif(upper(r->>'currency'),''),'USD'),
          nullif(r->>'renewal_date','')::date, coalesce(nullif(r->>'responsible_role',''),'owner'), nullif(r->>'evidence_ref',''),
          nullif(r->>'vault_ref_label',''), nullif(r->>'next_action',''), nullif(r->>'notes',''));
        ins := ins + 1; IF v_email IS NULL THEN unk := unk + 1; END IF;
      ELSE
        UPDATE business_account_registry SET
          business = coalesce(nullif(r->>'business',''), business), purpose = coalesce(nullif(r->>'purpose',''), purpose),
          login_url = coalesce(nullif(r->>'login_url',''), login_url), recovery_url = coalesce(nullif(r->>'recovery_url',''), recovery_url),
          next_action = coalesce(nullif(r->>'next_action',''), next_action), notes = coalesce(nullif(r->>'notes',''), notes),
          evidence_ref = coalesce(nullif(r->>'evidence_ref',''), evidence_ref)
        WHERE id = v_id;
        upd := upd + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      errs := errs || jsonb_build_object('row', i, 'error', CASE WHEN SQLSTATE = '23514' THEN 'Rejected: invalid value or text that looks like a secret' ELSE SQLERRM END);
    END;
  END LOOP;
  RETURN jsonb_build_object('inserted', ins, 'updated', upd, 'unknown_email_separate', unk, 'errors', errs);
END $$;
REVOKE EXECUTE ON FUNCTION public.business_account_registry_import(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.business_account_registry_import(jsonb) TO authenticated, service_role;

INSERT INTO public.business_account_registry (seed_key, service_name, business, purpose, connection_state, connection_source, billing_status, monthly_cost, monthly_cost_basis, outstanding_balance, balance_basis, temp_access_note, needs_recovery, next_action, notes) VALUES
('higgsfield','Higgsfield',NULL,'AI video/image generation','unknown','none','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Confirm login email and plan',NULL),
('openart','OpenArt',NULL,'AI image generation','historical_observation','user_report','free',NULL,'unknown',NULL,'unknown',NULL,false,'Re-check credit balance','Last observed: free plan, 40 credits.'),
('elevenlabs','ElevenLabs',NULL,'AI voice','unknown','none','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Confirm login email and plan','Not tested from the OS.'),
('metricool','Metricool',NULL,'Social scheduling','historical_observation','chatgpt_observation','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Connect social profiles','Prior ChatGPT session observed it connected to ChatGPT; social profiles last observed NOT connected. Not connected to the OS.'),
('fal_ai','fal.ai','Gasmask Approved','AI model API','historical_observation','chatgpt_observation','exhausted',NULL,'unknown',NULL,'unknown',NULL,false,'Top up only after owner decision','Last observed connected under "Gasmask Approved" in a ChatGPT session; balance exhausted. Not tested from the OS.'),
('lovable','Lovable','GasMask Nexus','App builder / hosting','user_reported','user_report','active',NULL,'unknown',NULL,'unknown',NULL,false,'Record plan and billing email','In use for this app; billing details not recorded here.'),
('shopify_ut','Shopify','Unforgettable Times','UT storefront','user_reported','user_report','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Confirm store owner email and plan',NULL),
('google_drive','Google Drive',NULL,'Backups / files','installed','user_report','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Test access','Installed; access not tested.'),
('gmail_milecrown','Gmail','MileCrown','Inbox','user_reported','user_report','unknown',NULL,'unknown',NULL,'unknown',NULL,false,NULL,'MileCrown inbox confirmed by user.'),
('gmail_other','Gmail (other inboxes)',NULL,'Inboxes','unknown','none','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'List and confirm other inboxes','Other inboxes pending.'),
('google_workspace','Google Workspace',NULL,'Business email / workspace','user_reported','user_report','temporary_restored',NULL,'unknown',38.36,'user_reported','Three-day temporary service restored Nov 30, 2026; exact expiry unknown.',false,'Pay or resolve the $38.36 balance before temporary access ends','Outstanding $38.36 is user-reported, not confirmed.'),
('amazon_kdp','Amazon KDP',NULL,'Book publishing','user_reported','user_report','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Verify publishing readiness','User reports account verified and payment method updated; readiness unverified.'),
('amazon_associates','Amazon Associates',NULL,'Affiliate program','in_progress','user_report','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Finish signup',NULL),
('autods','AutoDS',NULL,'Dropshipping automation','not_connected','user_report','inactive',43.44,'historical',NULL,'unknown',NULL,false,'Find support reply in the other inbox','Inactive. $43.44/month is a historical Shopify charge, not verified current.'),
('n8n','n8n',NULL,'Workflow automation','unknown','none','unknown',NULL,'unknown',NULL,'unknown',NULL,true,'Recover login','Login email unknown; recovery needed.'),
('make_com','Make.com',NULL,'Workflow automation','unknown','none','unknown',NULL,'unknown',NULL,'unknown',NULL,true,'Recover login','Login email unknown; recovery needed.'),
('whatsapp','WhatsApp',NULL,'Messaging','unknown','none','unknown',NULL,'unknown',NULL,'unknown',NULL,false,'Owner decides whether to authorize access','Historical access not authorized in this chat. No logs stored.'),
('ffmpeg','FFmpeg',NULL,'Media processing','not_deployed','none','free',NULL,'unknown',NULL,'unknown',NULL,false,NULL,'Not deployed.')
ON CONFLICT (seed_key) DO NOTHING;
