CREATE OR REPLACE FUNCTION public.distribute_leads_to_vas()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN jsonb_build_object(
    'assigned', 0,
    'va_count', 0,
    'error', 'Legacy unreviewed distribution is disabled. Use the reviewed Brandaro master-lead distributor.'
  );
END;
$$;

COMMENT ON FUNCTION public.distribute_leads_to_vas() IS 'DEPRECATED: fails closed because it ignored phone, suppression, terminal status, and master/qualified assignment consistency. Use the reviewed master-lead distributor.';