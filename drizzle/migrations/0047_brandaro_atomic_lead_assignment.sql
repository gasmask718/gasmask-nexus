CREATE OR REPLACE FUNCTION public.brandaro_assign_master_lead(
  p_lead_id uuid,
  p_va_id uuid,
  p_require_unassigned boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_admin boolean;
  v_lead public.brandaro_leads_master%ROWTYPE;
  v_has_profile boolean;
  v_has_va_role boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign-in required';
  END IF;

  v_is_admin := EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = v_actor AND ur.role::text IN ('owner', 'admin')
  );

  SELECT * INTO v_lead
  FROM public.brandaro_leads_master
  WHERE id = p_lead_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead not found';
  END IF;

  IF p_require_unassigned AND v_lead.assigned_va_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'skipped', true, 'reason', 'already_assigned');
  END IF;

  IF p_va_id IS NULL THEN
    IF NOT v_is_admin AND v_lead.assigned_manager_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'Only the assigned manager or an owner/admin can unassign this lead';
    END IF;
  ELSE
    SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_va_id) INTO v_has_profile;
    SELECT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = p_va_id AND ur.role::text = 'va'
    ) INTO v_has_va_role;

    IF NOT v_has_profile OR NOT v_has_va_role THEN
      RAISE EXCEPTION 'The selected representative is not an active VA account';
    END IF;

    IF NOT v_is_admin THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.brandaro_team_hierarchy h
        WHERE h.manager_id = v_actor AND h.va_id = p_va_id AND h.status = 'active'
      ) THEN
        RAISE EXCEPTION 'You can assign only to active VAs on your own team';
      END IF;
      IF v_lead.language NOT IN ('spanish', 'spanish_probable') THEN
        RAISE EXCEPTION 'This manager can assign only Spanish or probable-Spanish leads';
      END IF;
    END IF;

    IF v_lead.phone_e164 IS NULL THEN
      RAISE EXCEPTION 'A valid normalized phone is required before assignment';
    END IF;
    IF v_lead.suppression_status <> 'checked_clear' THEN
      RAISE EXCEPTION 'Suppressed or unverified contacts cannot be assigned';
    END IF;
    IF v_lead.status IN (
      'quarantine_missing_phone', 'quarantine_invalid_phone', 'not_interested',
      'disqualified', 'wrong_number', 'do_not_call', 'dnc', 'sold', 'closed'
    ) THEN
      RAISE EXCEPTION 'Rejected, closed, or quarantined leads cannot be assigned';
    END IF;
  END IF;

  UPDATE public.brandaro_leads_master
  SET assigned_va_id = p_va_id,
      assigned_manager_id = CASE WHEN p_va_id IS NULL THEN NULL ELSE v_actor END,
      assigned_locked_until = NULL,
      lock_assigned_by = CASE WHEN p_va_id IS NULL THEN NULL ELSE 'manual_assignment' END,
      updated_at = now()
  WHERE id = p_lead_id;

  IF v_lead.qualified_lead_id IS NOT NULL THEN
    UPDATE public.brandaro_qualified_leads
    SET assigned_va = p_va_id,
        updated_at = now()
    WHERE id = v_lead.qualified_lead_id;
  END IF;

  IF p_va_id IS NOT NULL THEN
    INSERT INTO public.brandaro_lead_assignments (lead_id, assigned_by, assigned_to)
    VALUES (p_lead_id, v_actor, p_va_id);
  END IF;

  RETURN jsonb_build_object('success', true, 'lead_id', p_lead_id, 'assigned_to', p_va_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.brandaro_assign_master_lead(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brandaro_assign_master_lead(uuid, uuid, boolean) TO authenticated, service_role;