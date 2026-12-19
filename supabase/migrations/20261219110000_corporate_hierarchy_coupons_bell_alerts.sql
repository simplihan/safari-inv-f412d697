-- Corporate hierarchy, coupon checkout and bell-alert foundations.
-- Idempotent: safe to re-run. Existing profiles, companies, coupons and
-- payment rows are never rewritten or deleted.
-- 1. Track coupon redemptions.
ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS used_count integer NOT NULL DEFAULT 0;

-- 2. Company-scoped departments for the Company Team Portal.
CREATE TABLE IF NOT EXISTS public.company_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);

ALTER TABLE public.company_departments ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.company_departments TO authenticated;
GRANT ALL ON public.company_departments TO service_role;

DROP POLICY IF EXISTS company_departments_member_read ON public.company_departments;
CREATE POLICY company_departments_member_read ON public.company_departments
  FOR SELECT TO authenticated
  USING (
    private.has_role(auth.uid(), 'admin'::public.app_role)
    OR company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS company_departments_company_admin_all ON public.company_departments;
CREATE POLICY company_departments_company_admin_all ON public.company_departments
  FOR ALL TO authenticated
  USING (
    private.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.is_company_admin(auth.uid())
      AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
    )
  )
  WITH CHECK (
    private.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.is_company_admin(auth.uid())
      AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

-- 3. Allow a company admin to edit their own company's identity details.
DROP POLICY IF EXISTS companies_company_admin_update ON public.companies;
CREATE POLICY companies_company_admin_update ON public.companies
  FOR UPDATE TO authenticated
  USING (
    public.is_company_admin(auth.uid())
    AND id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
  )
  WITH CHECK (
    public.is_company_admin(auth.uid())
    AND id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
  );

-- 4. Public coupon validation: usable before sign-in, returns the discounted
--    final QAR amount for a plan. Enforces activity, dates and usage limits.
CREATE OR REPLACE FUNCTION public.validate_coupon_code(_code text, _plan_amount numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  c public.coupons%ROWTYPE;
  code_norm text := nullif(btrim(_code), '');
  price numeric := COALESCE(_plan_amount, 0);
  discount numeric := 0;
  used integer := 0;
BEGIN
  IF code_norm IS NULL OR price < 0 THEN
    RETURN jsonb_build_object('original', price, 'discount', 0, 'total', price);
  END IF;

  SELECT * INTO c FROM public.coupons
  WHERE upper(code) = upper(code_norm)
  LIMIT 1;

  IF NOT FOUND OR NOT c.active THEN
    RAISE EXCEPTION 'Coupon code is invalid or inactive.';
  END IF;
  IF c.starts_at IS NOT NULL AND c.starts_at > now() THEN
    RAISE EXCEPTION 'Coupon code is not yet valid.';
  END IF;
  IF c.ends_at IS NOT NULL AND c.ends_at <= now() THEN
    RAISE EXCEPTION 'Coupon code has expired.';
  END IF;
  IF c.usage_limit IS NOT NULL THEN
    SELECT count(*) INTO used FROM public.payment_requests
    WHERE upper(coupon_code) = upper(c.code) AND status IN ('pending', 'approved');
    IF used >= c.usage_limit THEN
      RAISE EXCEPTION 'Coupon usage limit reached.';
    END IF;
  END IF;

  discount := least(price, round(
    CASE WHEN c.discount_type = 'percentage' THEN price * c.value / 100 ELSE c.value END,
    2
  ));

  RETURN jsonb_build_object('original', price, 'discount', discount, 'total', price - discount, 'code', c.code);
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_coupon_code(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_coupon_code(text, numeric) TO anon, authenticated;

-- 5. Bell alert: every new corporate inquiry creates a global admin
--    notification; the notifications table is already in the realtime
--    publication so the top-bar bell counter updates live.
CREATE OR REPLACE FUNCTION public.notify_corporate_inquiry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  INSERT INTO public.notifications (title, message, priority, scope, created_by)
  VALUES (
    'New corporate inquiry',
    format('New company inquiry from %s (%s) · %s expected users · %s', NEW.contact_name, NEW.company_name, NEW.expected_users, NEW.whatsapp),
    'info',
    'global'
  );
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS corporate_inquiry_notification ON public.corporate_inquiries;
CREATE TRIGGER corporate_inquiry_notification
  AFTER INSERT ON public.corporate_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.notify_corporate_inquiry();

-- 6. Count coupon redemptions when a payment is approved (manual queue or
--    any other approval path through this RPC).
CREATE OR REPLACE FUNCTION public.review_payment_request(_request_id uuid, _decision text, _note text DEFAULT NULL)
RETURNS public.payment_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  r public.payment_requests;
  expiry timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can verify payments.' USING ERRCODE = '42501';
  END IF;
  IF _decision NOT IN ('approved', 'rejected') OR _decision IS NULL THEN
    RAISE EXCEPTION 'Invalid payment decision.';
  END IF;
  IF length(COALESCE(_note, '')) > 1000 THEN
    RAISE EXCEPTION 'Note must be 1000 characters or fewer.';
  END IF;

  SELECT * INTO r FROM public.payment_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment request not found.';
  END IF;
  IF r.status <> 'pending' THEN
    RAISE EXCEPTION 'This payment has already been reviewed.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(r.user_id::text, 18));

  IF _decision = 'approved' THEN
    SELECT expires_at INTO expiry FROM public.user_subscriptions WHERE user_id = r.user_id AND status = 'active' FOR UPDATE;
    expiry := GREATEST(now(), COALESCE(expiry, now())) + make_interval(days => r.duration_days);
    INSERT INTO public.user_subscriptions (user_id, plan_id, status, expires_at)
    VALUES (r.user_id, r.plan_id, 'active', expiry)
    ON CONFLICT (user_id) DO UPDATE SET
      plan_id = EXCLUDED.plan_id,
      status = EXCLUDED.status,
      expires_at = EXCLUDED.expires_at,
      updated_at = now();

    IF r.coupon_code IS NOT NULL THEN
      UPDATE public.coupons
      SET used_count = COALESCE(used_count, 0) + 1
      WHERE upper(code) = upper(r.coupon_code);
    END IF;
  END IF;

  UPDATE public.payment_requests
  SET status = _decision,
      admin_note = NULLIF(btrim(_note), ''),
      reviewed_at = now(),
      reviewed_by = auth.uid()
  WHERE id = r.id
  RETURNING * INTO r;

  RETURN r;
END;
$function$;

REVOKE ALL ON FUNCTION public.review_payment_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_payment_request(uuid, text, text) TO authenticated;

-- 7. Let a registered access request pay the coupon-discounted total.
--    Without a coupon code the exact plan price is still required.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS coupon_code text;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_sgc text := NULLIF(btrim(NEW.raw_user_meta_data->>'sgc_id'), '');
  v_mobile text := NULLIF(btrim(NEW.raw_user_meta_data->>'mobile'), '');
  v_plan_id text := NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'selected_plan_id', NEW.raw_user_meta_data->>'plan_id')), '');
  v_is_trial boolean := COALESCE((NEW.raw_user_meta_data->>'is_trial')::boolean, false);
  v_transaction_id text := NULLIF(btrim(NEW.raw_user_meta_data->>'payment_transaction_id'), '');
  v_expected_amount numeric(12,2) := NULLIF(btrim(NEW.raw_user_meta_data->>'payment_amount'), '')::numeric;
  v_method_id text := NULLIF(btrim(NEW.raw_user_meta_data->>'payment_method_id'), '');
  v_method_name text;
  v_coupon_code text := NULLIF(btrim(NEW.raw_user_meta_data->>'coupon_code'), '');
  v_coupon public.coupons%ROWTYPE;
  v_expected_total numeric(12,2);
  v_plan public.subscription_plans%ROWTYPE;
  v_saved_plan_id text;
  v_plan_name text;
  v_amount numeric(12,2) := 0;
  v_duration integer;
BEGIN
  IF v_sgc IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(btrim(sgc_id)) = lower(v_sgc)
  ) THEN
    RAISE EXCEPTION 'This SGC ID is already registered.' USING ERRCODE = 'unique_violation';
  END IF;

  IF v_mobile IS NOT NULL AND regexp_replace(v_mobile, '\D', '', 'g') <> '' AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE regexp_replace(COALESCE(mobile, ''), '\D', '', 'g') = regexp_replace(v_mobile, '\D', '', 'g')
  ) THEN
    RAISE EXCEPTION 'This mobile number is already registered.' USING ERRCODE = 'unique_violation';
  END IF;

  IF v_is_trial THEN
    IF v_plan_id IS NOT NULL AND v_plan_id <> 'trial' THEN
      RAISE EXCEPTION 'Choose either a paid plan or the free trial.';
    END IF;
    v_saved_plan_id := 'trial';
    v_plan_name := '3-Day Trial';
    v_transaction_id := NULL;
    v_method_id := NULL;
    v_method_name := NULL;
    v_coupon_code := NULL;
    v_duration := 3;
    v_expected_total := 0;
  ELSE
    IF v_plan_id IS NULL OR v_plan_id = 'trial' THEN
      RAISE EXCEPTION 'Choose an available paid plan.';
    END IF;
    SELECT * INTO v_plan FROM public.subscription_plans WHERE id = v_plan_id AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'The selected plan is no longer available.'; END IF;

    IF v_coupon_code IS NOT NULL THEN
      SELECT * INTO v_coupon FROM public.coupons
      WHERE upper(code) = upper(v_coupon_code) LIMIT 1;
      IF NOT FOUND OR NOT v_coupon.active THEN
        RAISE EXCEPTION 'Coupon code is invalid or inactive.';
      END IF;
      IF v_coupon.starts_at IS NOT NULL AND v_coupon.starts_at > now() THEN
        RAISE EXCEPTION 'Coupon code is not yet valid.';
      END IF;
      IF v_coupon.ends_at IS NOT NULL AND v_coupon.ends_at <= now() THEN
        RAISE EXCEPTION 'Coupon code has expired.';
      END IF;
      v_expected_total := least(
        v_plan.price_qar,
        round(
          CASE WHEN v_coupon.discount_type = 'percentage'
               THEN v_plan.price_qar * v_coupon.value / 100
               ELSE v_coupon.value END,
          2
        )
      );
    ELSE
      v_expected_total := v_plan.price_qar;
    END IF;

    IF v_expected_amount IS NOT NULL AND v_expected_amount <> v_expected_total THEN
      RAISE EXCEPTION 'The plan price has changed. Return to plan selection and review the current amount.';
    END IF;
    IF v_plan.price_qar > 0 AND (v_transaction_id IS NULL OR length(v_transaction_id) < 3 OR length(v_transaction_id) > 150) THEN
      RAISE EXCEPTION 'Enter a valid payment transaction reference before submitting.';
    END IF;
    IF v_plan.price_qar > 0 THEN
      IF v_method_id IS NULL THEN RAISE EXCEPTION 'Choose an active payment method before submitting.'; END IF;
      SELECT id, name INTO v_method_id, v_method_name
      FROM public.payment_methods
      WHERE id = v_method_id AND active IS TRUE;
      IF NOT FOUND THEN RAISE EXCEPTION 'The selected payment method is no longer active.'; END IF;
    ELSE
      v_method_id := NULL;
      v_method_name := NULL;
      v_transaction_id := NULL;
    END IF;

    v_saved_plan_id := v_plan.id;
    v_plan_name := v_plan.name;
    v_amount := v_expected_total;
    v_duration := v_plan.duration_days;
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, sgc_id, mobile, department, status,
    requested_plan_id, requested_is_trial, selected_plan_id, selected_plan_name,
    is_trial, payment_amount, payment_transaction_id, selected_plan_duration_days,
    payment_method_id, payment_method_name, coupon_code
  ) VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.email,
    v_sgc,
    v_mobile,
    NEW.raw_user_meta_data->>'department',
    'pending',
    CASE WHEN v_is_trial THEN NULL ELSE v_saved_plan_id END,
    v_is_trial,
    v_saved_plan_id,
    v_plan_name,
    v_is_trial,
    v_amount,
    v_transaction_id,
    v_duration,
    v_method_id,
    v_method_name,
    v_coupon_code
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.access_request_payment_history (
    user_id, selected_plan_id, plan_name, payment_amount, is_trial,
    payment_transaction_id, duration_days, payment_method_id, payment_method_name, coupon_code
  ) VALUES (
    NEW.id, v_saved_plan_id, v_plan_name, v_amount, v_is_trial,
    v_transaction_id, v_duration, v_method_id, v_method_name, v_coupon_code
  );

  BEGIN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'staff')
    ON CONFLICT (user_id, role) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user user_roles insert failed: %', SQLERRM;
  END;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO authenticated, service_role;

-- Count coupon redemptions when a registered access request is approved.
CREATE OR REPLACE FUNCTION public.increment_coupon_usage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  UPDATE public.coupons
  SET used_count = COALESCE(used_count, 0) + 1
  WHERE upper(code) = upper(NEW.coupon_code);
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.increment_coupon_usage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_coupon_usage() TO authenticated, service_role;

DROP TRIGGER IF EXISTS corporate_inquiry_coupon_count ON public.profiles;
CREATE TRIGGER corporate_inquiry_coupon_count
  AFTER UPDATE OF status ON public.profiles
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM 'approved' AND NEW.status = 'approved' AND NEW.coupon_code IS NOT NULL)
  EXECUTE FUNCTION public.increment_coupon_usage();
