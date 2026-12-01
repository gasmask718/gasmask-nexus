
INSERT INTO public.anon_access_revocation_log (object_name, object_kind, privileges_before, note)
SELECT c.relname, CASE c.relkind WHEN 'v' THEN 'view' ELSE 'table' END,
  (SELECT string_agg(privilege_type, ',' ORDER BY privilege_type) FROM information_schema.role_table_grants g WHERE g.table_schema='public' AND g.table_name=c.relname AND g.grantee='anon'),
  'ut_close_open_access 2026-12-01: UT launch security fix'
FROM pg_class c
WHERE c.relnamespace='public'::regnamespace
  AND c.relname IN ('ut_category_demand','ut_verified_event_halls','ut_verified_rental_companies','ut_city_demand','ut_territory_intelligence',
                    'ut_event_bookings','ut_customers','ut_vendor_payments','ut_ambassador_payouts','ut_ambassador_referrals','ut_business_requests','unforgettable_ambassadors');

CREATE OR REPLACE FUNCTION public.ut_is_admin(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_uid, 'admin') OR public.has_role(_uid, 'owner')
$$;
CREATE OR REPLACE FUNCTION public.ut_my_ambassador_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.unforgettable_ambassadors WHERE auth_user_id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.ut_is_admin(uuid), public.ut_my_ambassador_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ut_is_admin(uuid), public.ut_my_ambassador_ids() TO authenticated, service_role;

REVOKE ALL ON public.ut_category_demand, public.ut_verified_event_halls, public.ut_verified_rental_companies, public.ut_city_demand, public.ut_territory_intelligence FROM anon;
ALTER VIEW public.ut_category_demand SET (security_invoker = on);
ALTER VIEW public.ut_verified_event_halls SET (security_invoker = on);
ALTER VIEW public.ut_verified_rental_companies SET (security_invoker = on);
ALTER VIEW public.ut_city_demand SET (security_invoker = on);
ALTER VIEW public.ut_territory_intelligence SET (security_invoker = on);

REVOKE ALL ON public.ut_event_bookings FROM anon;
DROP POLICY IF EXISTS "Admins can update bookings" ON public.ut_event_bookings;
DROP POLICY IF EXISTS "Authenticated users can read bookings" ON public.ut_event_bookings;
CREATE POLICY "UT admins read bookings" ON public.ut_event_bookings FOR SELECT TO authenticated USING ((select public.ut_is_admin((select auth.uid()))));
CREATE POLICY "UT admins update bookings" ON public.ut_event_bookings FOR UPDATE TO authenticated USING ((select public.ut_is_admin((select auth.uid())))) WITH CHECK ((select public.ut_is_admin((select auth.uid()))));

REVOKE ALL ON public.ut_customers FROM anon;
DROP POLICY IF EXISTS ut_customers_all ON public.ut_customers;
CREATE POLICY "UT admins manage customers" ON public.ut_customers FOR ALL TO authenticated USING ((select public.ut_is_admin((select auth.uid())))) WITH CHECK ((select public.ut_is_admin((select auth.uid()))));

REVOKE ALL ON public.ut_vendor_payments FROM anon;
DROP POLICY IF EXISTS "Auth all vendor_payments" ON public.ut_vendor_payments;
CREATE POLICY "UT admins manage vendor payments" ON public.ut_vendor_payments FOR ALL TO authenticated USING ((select public.ut_is_admin((select auth.uid())))) WITH CHECK ((select public.ut_is_admin((select auth.uid()))));

REVOKE ALL ON public.ut_ambassador_payouts FROM anon;
DROP POLICY IF EXISTS "Authenticated users can manage payouts" ON public.ut_ambassador_payouts;
CREATE POLICY "UT payouts select" ON public.ut_ambassador_payouts FOR SELECT TO authenticated
  USING ((select public.ut_is_admin((select auth.uid()))) OR ambassador_id IN (select public.ut_my_ambassador_ids()));
CREATE POLICY "UT payouts insert" ON public.ut_ambassador_payouts FOR INSERT TO authenticated WITH CHECK ((select public.ut_is_admin((select auth.uid()))));
CREATE POLICY "UT payouts update" ON public.ut_ambassador_payouts FOR UPDATE TO authenticated USING ((select public.ut_is_admin((select auth.uid())))) WITH CHECK ((select public.ut_is_admin((select auth.uid()))));
CREATE POLICY "UT payouts delete" ON public.ut_ambassador_payouts FOR DELETE TO authenticated USING ((select public.ut_is_admin((select auth.uid()))));

REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.ut_ambassador_referrals FROM anon;
DROP POLICY IF EXISTS "Authenticated users can manage referrals" ON public.ut_ambassador_referrals;
CREATE POLICY "UT referrals select" ON public.ut_ambassador_referrals FOR SELECT TO authenticated
  USING ((select public.ut_is_admin((select auth.uid()))) OR ambassador_id IN (select public.ut_my_ambassador_ids()));
CREATE POLICY "UT referrals insert" ON public.ut_ambassador_referrals FOR INSERT TO authenticated WITH CHECK ((select public.ut_is_admin((select auth.uid()))));
CREATE POLICY "UT referrals update" ON public.ut_ambassador_referrals FOR UPDATE TO authenticated USING ((select public.ut_is_admin((select auth.uid())))) WITH CHECK ((select public.ut_is_admin((select auth.uid()))));
CREATE POLICY "UT referrals delete" ON public.ut_ambassador_referrals FOR DELETE TO authenticated USING ((select public.ut_is_admin((select auth.uid()))));

REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.ut_business_requests FROM anon;
DROP POLICY IF EXISTS "Authenticated read ut_business_requests" ON public.ut_business_requests;
DROP POLICY IF EXISTS "Authenticated update ut_business_requests" ON public.ut_business_requests;
CREATE POLICY "UT admins read business requests" ON public.ut_business_requests FOR SELECT TO authenticated USING ((select public.ut_is_admin((select auth.uid()))));
CREATE POLICY "UT admins update business requests" ON public.ut_business_requests FOR UPDATE TO authenticated USING ((select public.ut_is_admin((select auth.uid())))) WITH CHECK ((select public.ut_is_admin((select auth.uid()))));

REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.unforgettable_ambassadors FROM anon;
DROP POLICY IF EXISTS "Authenticated users can read UT ambassadors" ON public.unforgettable_ambassadors;
DROP POLICY IF EXISTS "Authenticated users can update UT ambassadors" ON public.unforgettable_ambassadors;
CREATE POLICY "UT ambassadors select own or admin" ON public.unforgettable_ambassadors FOR SELECT TO authenticated
  USING ((select public.ut_is_admin((select auth.uid()))) OR auth_user_id = (select auth.uid())
         OR (auth_user_id IS NULL AND lower(email) = lower((select auth.jwt() ->> 'email'))));
CREATE POLICY "UT admins update ambassadors" ON public.unforgettable_ambassadors FOR UPDATE TO authenticated
  USING ((select public.ut_is_admin((select auth.uid())))) WITH CHECK ((select public.ut_is_admin((select auth.uid()))));
CREATE INDEX IF NOT EXISTS unforgettable_ambassadors_auth_user_id_idx ON public.unforgettable_ambassadors (auth_user_id);
