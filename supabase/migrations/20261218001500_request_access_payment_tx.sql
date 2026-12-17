-- Capture the selected offer and payment reference on new pending profiles.
-- Existing profiles are left intact; the columns are nullable/compatible.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS selected_plan_id text,
  ADD COLUMN IF NOT EXISTS selected_plan_name text,
  ADD COLUMN IF NOT EXISTS is_trial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_transaction_id text,
  ADD COLUMN IF NOT EXISTS selected_plan_duration_days integer;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_payment_transaction_id_unique
  ON public.profiles (lower(btrim(payment_transaction_id)))
  WHERE payment_transaction_id IS NOT NULL AND btrim(payment_transaction_id) <> '';

-- Only intentionally public checkout instructions become readable by anon.
GRANT SELECT ON public.payment_methods TO anon;
DROP POLICY IF EXISTS methods_public_request_read ON public.payment_methods;
CREATE POLICY methods_public_request_read
  ON public.payment_methods FOR SELECT TO anon
  USING (active AND btrim(account) <> '');

GRANT SELECT ON storage.objects TO anon;
DROP POLICY IF EXISTS payment_qr_anon_read ON storage.objects;
CREATE POLICY payment_qr_anon_read
  ON storage.objects FOR SELECT TO anon
  USING (bucket_id = 'payment-qr');

CREATE TABLE IF NOT EXISTS public.access_request_payment_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  selected_plan_id text NOT NULL,
  plan_name text NOT NULL,
  payment_amount numeric(12,2) NOT NULL DEFAULT 0,
  is_trial boolean NOT NULL DEFAULT false,
  payment_transaction_id text,
  duration_days integer,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);

ALTER TABLE public.access_request_payment_history ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.access_request_payment_history TO authenticated;
GRANT ALL ON public.access_request_payment_history TO service_role;
DROP POLICY IF EXISTS access_request_payment_history_admin_read ON public.access_request_payment_history;
CREATE POLICY access_request_payment_history_admin_read
  ON public.access_request_payment_history FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role));
CREATE UNIQUE INDEX IF NOT EXISTS access_request_payment_transaction_unique
  ON public.access_request_payment_history (lower(btrim(payment_transaction_id)))
  WHERE payment_transaction_id IS NOT NULL AND btrim(payment_transaction_id) <> '';

-- Do not trust client-supplied names or amounts. Resolve those from the plan
-- table in this trigger and require a reference for every paid plan.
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
    v_duration := 3;
  ELSE
    IF v_plan_id IS NULL OR v_plan_id = 'trial' THEN
      RAISE EXCEPTION 'Choose an available paid plan.';
    END IF;
    SELECT * INTO v_plan FROM public.subscription_plans WHERE id = v_plan_id AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'The selected plan is no longer available.'; END IF;
    IF v_expected_amount IS NOT NULL AND v_expected_amount <> v_plan.price_qar THEN
      RAISE EXCEPTION 'The plan price changed. Return to plan selection and review the current amount.';
    END IF;
    IF v_plan.price_qar > 0 AND (v_transaction_id IS NULL OR length(v_transaction_id) < 3 OR length(v_transaction_id) > 150) THEN
      RAISE EXCEPTION 'Enter a valid payment transaction reference before submitting.';
    END IF;
    v_saved_plan_id := v_plan.id;
    v_plan_name := v_plan.name;
    v_amount := v_plan.price_qar;
    v_duration := v_plan.duration_days;
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, sgc_id, mobile, department, status,
    requested_plan_id, requested_is_trial, selected_plan_id, selected_plan_name,
    is_trial, payment_amount, payment_transaction_id, selected_plan_duration_days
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
    v_duration
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.access_request_payment_history (
    user_id, selected_plan_id, plan_name, payment_amount, is_trial,
    payment_transaction_id, duration_days
  ) VALUES (
    NEW.id, v_saved_plan_id, v_plan_name, v_amount, v_is_trial,
    v_transaction_id, v_duration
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

CREATE OR REPLACE FUNCTION public.admin_review_access_request(_user_id uuid, _decision text)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  request_row public.profiles;
  existing_sub public.user_subscriptions;
  plan_features jsonb := '[]'::jsonb;
  result_row public.profiles;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can review access requests.' USING ERRCODE = '42501';
  END IF;
  IF _decision NOT IN ('approved', 'rejected') OR _decision IS NULL THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.';
  END IF;

  SELECT * INTO request_row FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND OR request_row.status <> 'pending' THEN
    RAISE EXCEPTION 'Pending access request not found or already reviewed.';
  END IF;

  IF _decision = 'approved' AND NOT (request_row.is_trial OR request_row.requested_is_trial)
     AND request_row.selected_plan_id IS NOT NULL THEN
    IF request_row.payment_amount > 0 AND NULLIF(btrim(request_row.payment_transaction_id), '') IS NULL THEN
      RAISE EXCEPTION 'This paid request has no transaction reference.';
    END IF;
    IF request_row.selected_plan_duration_days IS NULL OR request_row.selected_plan_duration_days < 1 THEN
      RAISE EXCEPTION 'This request is missing its plan duration.';
    END IF;

    SELECT * INTO existing_sub FROM public.user_subscriptions WHERE user_id = _user_id FOR UPDATE;
    IF FOUND AND existing_sub.status = 'active'
       AND (existing_sub.plan_id = 'unlimited' OR existing_sub.expires_at > now()) THEN
      RAISE EXCEPTION 'User already has an active subscription; preserve it and manage access separately.';
    END IF;

    INSERT INTO public.user_subscriptions (user_id, plan_id, status, expires_at, updated_at)
    VALUES (_user_id, request_row.selected_plan_id, 'active', now() + make_interval(days => request_row.selected_plan_duration_days), now())
    ON CONFLICT (user_id) DO UPDATE SET plan_id = EXCLUDED.plan_id,
      status = EXCLUDED.status, expires_at = EXCLUDED.expires_at, updated_at = now();

    SELECT features INTO plan_features FROM public.subscription_plans WHERE id = request_row.selected_plan_id;
    INSERT INTO public.user_subscription_plan_snapshots (user_id, plan_id, plan_name, plan_features, captured_at)
    VALUES (_user_id, request_row.selected_plan_id, request_row.selected_plan_name, COALESCE(plan_features, '[]'::jsonb), now())
    ON CONFLICT (user_id) DO UPDATE SET plan_id = EXCLUDED.plan_id,
      plan_name = EXCLUDED.plan_name, plan_features = EXCLUDED.plan_features, captured_at = EXCLUDED.captured_at;
  END IF;

  UPDATE public.profiles SET status = _decision::public.user_status WHERE id = _user_id RETURNING * INTO result_row;
  UPDATE public.access_request_payment_history
    SET status = _decision, reviewed_at = now(), reviewed_by = auth.uid()
    WHERE user_id = _user_id AND status = 'pending';

  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, payload)
  VALUES (auth.uid(), 'access_request_' || _decision, 'profiles', _user_id::text,
    jsonb_build_object('selected_plan_id', request_row.selected_plan_id,
      'plan_name', request_row.selected_plan_name, 'payment_amount', request_row.payment_amount,
      'is_trial', request_row.is_trial, 'payment_transaction_id', request_row.payment_transaction_id));

  RETURN result_row;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_access_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_access_request(uuid, text) TO authenticated, service_role;
