-- Store the payment method selected with a paid access request.
-- These nullable fields preserve all existing profiles and request history.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS payment_method_id text,
  ADD COLUMN IF NOT EXISTS payment_method_name text;

ALTER TABLE public.access_request_payment_history
  ADD COLUMN IF NOT EXISTS payment_method_id text,
  ADD COLUMN IF NOT EXISTS payment_method_name text;

-- Resolve the submitted id against active admin-configured methods so the
-- method name stored with a request cannot be forged by signup metadata.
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
    IF v_plan.price_qar > 0 THEN
      IF v_transaction_id IS NULL OR length(v_transaction_id) < 3 OR length(v_transaction_id) > 150 THEN
        RAISE EXCEPTION 'Enter a valid payment transaction reference before submitting.';
      END IF;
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
    v_amount := v_plan.price_qar;
    v_duration := v_plan.duration_days;
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, sgc_id, mobile, department, status,
    requested_plan_id, requested_is_trial, selected_plan_id, selected_plan_name,
    is_trial, payment_amount, payment_transaction_id, selected_plan_duration_days,
    payment_method_id, payment_method_name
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
    v_method_name
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.access_request_payment_history (
    user_id, selected_plan_id, plan_name, payment_amount, is_trial,
    payment_transaction_id, duration_days, payment_method_id, payment_method_name
  ) VALUES (
    NEW.id, v_saved_plan_id, v_plan_name, v_amount, v_is_trial,
    v_transaction_id, v_duration, v_method_id, v_method_name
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
