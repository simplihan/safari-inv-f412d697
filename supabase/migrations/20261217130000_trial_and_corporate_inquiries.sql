-- Persist the visitor's requested plan alongside the pending profile.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS requested_plan_id text,
  ADD COLUMN IF NOT EXISTS requested_is_trial boolean NOT NULL DEFAULT false;

-- Anonymous visitors may view active plans before requesting access.
GRANT SELECT ON public.subscription_plans TO anon, authenticated;
DROP POLICY IF EXISTS plans_anon_active_read ON public.subscription_plans;
CREATE POLICY plans_anon_active_read
  ON public.subscription_plans
  FOR SELECT TO anon
  USING (is_active);

-- Keep the existing signup safeguards and save plan selection from trusted
-- Supabase auth metadata into the new profile request columns.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_sgc text := NULLIF(btrim(NEW.raw_user_meta_data->>'sgc_id'), '');
  v_mobile text := NULLIF(btrim(NEW.raw_user_meta_data->>'mobile'), '');
  v_plan_id text := NULLIF(btrim(NEW.raw_user_meta_data->>'plan_id'), '');
  v_is_trial boolean := COALESCE((NEW.raw_user_meta_data->>'is_trial')::boolean, false);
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

  IF v_is_trial AND v_plan_id IS NOT NULL THEN
    RAISE EXCEPTION 'Choose either a plan or the free trial.';
  END IF;

  IF v_plan_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.subscription_plans WHERE id = v_plan_id AND is_active
  ) THEN
    RAISE EXCEPTION 'The selected plan is no longer available.';
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, sgc_id, mobile, department, status,
    requested_plan_id, requested_is_trial
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.email,
    v_sgc,
    v_mobile,
    NEW.raw_user_meta_data->>'department',
    'pending',
    v_plan_id,
    v_is_trial
  )
  ON CONFLICT (id) DO NOTHING;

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

-- Preserve the existing one-time trial trigger, but do not start trials for
-- every new profile. A selected trial begins only after approval.
CREATE OR REPLACE FUNCTION public.start_one_time_trial()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'approved' AND NEW.requested_is_trial THEN
    INSERT INTO public.subscription_trials (user_id, started_at, expires_at)
    VALUES (
      NEW.id,
      now(),
      date_trunc('day', (now() AT TIME ZONE 'Asia/Qatar') + interval '3 days')
        AT TIME ZONE 'Asia/Qatar'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS activate_requested_trial ON public.profiles;
CREATE TRIGGER activate_requested_trial
  AFTER UPDATE OF status ON public.profiles
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM 'approved' AND NEW.status = 'approved')
  EXECUTE FUNCTION public.start_one_time_trial();

CREATE TABLE IF NOT EXISTS public.corporate_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL CHECK (length(btrim(company_name)) BETWEEN 1 AND 200),
  contact_name text NOT NULL CHECK (length(btrim(contact_name)) BETWEEN 1 AND 200),
  email text NOT NULL CHECK (email ~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)+$'),
  whatsapp text NOT NULL CHECK (whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  expected_users text NOT NULL CHECK (length(btrim(expected_users)) BETWEEN 1 AND 100),
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 5000),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.corporate_inquiries ENABLE ROW LEVEL SECURITY;
GRANT INSERT (company_name, contact_name, email, whatsapp, expected_users, message)
  ON public.corporate_inquiries TO anon, authenticated;
GRANT SELECT, UPDATE ON public.corporate_inquiries TO authenticated;
GRANT ALL ON public.corporate_inquiries TO service_role;

DROP POLICY IF EXISTS corporate_inquiries_public_insert ON public.corporate_inquiries;
CREATE POLICY corporate_inquiries_public_insert
  ON public.corporate_inquiries
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'new'
    AND length(btrim(company_name)) BETWEEN 1 AND 200
    AND length(btrim(contact_name)) BETWEEN 1 AND 200
    AND email ~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)+$'
    AND whatsapp ~ '^\+[1-9][0-9]{7,14}$'
    AND length(btrim(expected_users)) BETWEEN 1 AND 100
    AND length(btrim(message)) BETWEEN 1 AND 5000
  );

DROP POLICY IF EXISTS corporate_inquiries_admin_read ON public.corporate_inquiries;
CREATE POLICY corporate_inquiries_admin_read
  ON public.corporate_inquiries
  FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS corporate_inquiries_admin_update ON public.corporate_inquiries;
CREATE POLICY corporate_inquiries_admin_update
  ON public.corporate_inquiries
  FOR UPDATE TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role));
