CREATE TABLE public.pr_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body text NOT NULL DEFAULT '',
  channels text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','owner_review','approved','rejected','scheduled')),
  author_id uuid NOT NULL DEFAULT auth.uid(),
  approved_by uuid, approved_at timestamptz, review_note text, scheduled_for timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pr_approved_has_approver CHECK (status NOT IN ('approved','scheduled') OR approved_by IS NOT NULL)
);
GRANT SELECT, INSERT, UPDATE ON public.pr_campaigns TO authenticated;
GRANT ALL ON public.pr_campaigns TO service_role;
ALTER TABLE public.pr_campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY pr_select ON public.pr_campaigns FOR SELECT TO authenticated
  USING (author_id = auth.uid() OR public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'admin'));
CREATE POLICY pr_insert ON public.pr_campaigns FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND status = 'draft' AND approved_by IS NULL);
-- Authors edit only drafts and may only submit for review; approval goes through the RPC.
CREATE POLICY pr_update_author ON public.pr_campaigns FOR UPDATE TO authenticated
  USING (author_id = auth.uid() AND status IN ('draft','rejected'))
  WITH CHECK (author_id = auth.uid() AND status IN ('draft','owner_review') AND approved_by IS NULL);

CREATE OR REPLACE FUNCTION public.pr_review_campaign(_id uuid, _decision text, _note text DEFAULT NULL)
RETURNS public.pr_campaigns LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.pr_campaigns; is_owner boolean := public.has_role(auth.uid(),'owner');
BEGIN
  IF NOT (is_owner OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'owner/admin only'; END IF;
  IF _decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'bad decision'; END IF;
  SELECT * INTO r FROM public.pr_campaigns WHERE id = _id FOR UPDATE;
  IF r.id IS NULL OR r.status <> 'owner_review' THEN RAISE EXCEPTION 'not awaiting review'; END IF;
  IF _decision = 'approved' AND r.author_id = auth.uid() AND NOT is_owner THEN RAISE EXCEPTION 'author cannot self-approve'; END IF;
  UPDATE public.pr_campaigns SET status = _decision, review_note = _note,
    approved_by = CASE WHEN _decision='approved' THEN auth.uid() END,
    approved_at = CASE WHEN _decision='approved' THEN now() END, updated_at = now()
  WHERE id = _id RETURNING * INTO r;
  RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.pr_review_campaign(uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pr_review_campaign(uuid,text,text) TO authenticated;
-- Sending is NOT part of this patch: any future sender must check status in ('approved','scheduled') AND outreach_allowed().
