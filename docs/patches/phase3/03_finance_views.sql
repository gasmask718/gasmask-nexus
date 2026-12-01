-- Supplier reporting: activity counts for staff; money columns only for has_finance_access (owner/admin/accountant).
CREATE OR REPLACE VIEW public.v_ut_supplier_report WITH (security_invoker = true) AS
SELECT s.id AS supplier_id,
  count(q.id) AS quotes,
  count(q.id) FILTER (WHERE q.confirmed_at IS NOT NULL) AS quotes_confirmed,
  max(q.created_at) AS last_quote_at,
  CASE WHEN public.has_finance_access(auth.uid()) THEN avg(q.product_cost) END AS avg_product_cost,
  CASE WHEN public.has_finance_access(auth.uid()) THEN sum(q.deposit_amount) END AS deposits_total
FROM public.ut_suppliers s
LEFT JOIN public.ut_supplier_quotes q ON q.supplier_id = s.id
GROUP BY s.id;
REVOKE ALL ON public.v_ut_supplier_report FROM anon;
GRANT SELECT ON public.v_ut_supplier_report TO authenticated;
-- Register in public_view_contracts + the deploy gate when applied.
