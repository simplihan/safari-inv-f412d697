-- Additive tenant and gender foundations. 20261218030000 is already used by
-- 20261218030000_access_request_payment_method.sql, so this migration uses the
-- next available version. Existing profile and payment rows are not rewritten.
DO $$ BEGIN
  ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'company_admin';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  contact_email text,
  whatsapp_no text,
  seat_limit integer NOT NULL DEFAULT 1 CHECK (seat_limit > 0),
  plan_id text,
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'expired', 'cancelled')),
  manager_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  stripe_session_id text UNIQUE,
  stripe_payment_intent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS gender text;

DO $$ BEGIN
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_gender_check
    CHECK (gender IN ('Male', 'Female', 'Other') OR gender IS NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.corporate_purchase_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL CHECK (length(btrim(company_name)) BETWEEN 1 AND 200),
  manager_name text NOT NULL CHECK (length(btrim(manager_name)) BETWEEN 1 AND 120),
  manager_email text NOT NULL,
  manager_whatsapp text NOT NULL,
  manager_gender text CHECK (manager_gender IN ('Male', 'Female', 'Other') OR manager_gender IS NULL),
  plan_id text NOT NULL,
  seat_count integer NOT NULL CHECK (seat_count BETWEEN 1 AND 10000),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  amount_qar numeric(14,2) NOT NULL CHECK (amount_qar >= 0),
  payment_method_id text,
  payment_method_name text,
  transaction_id text,
  payment_provider text NOT NULL DEFAULT 'manual' CHECK (payment_provider IN ('manual', 'stripe')),
  stripe_session_id text UNIQUE,
  stripe_payment_intent text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'approved', 'rejected')),
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_purchase_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.companies TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.corporate_purchase_requests TO authenticated;
GRANT ALL ON public.companies, public.corporate_purchase_requests TO service_role;

DROP POLICY IF EXISTS companies_admin_all ON public.companies;
CREATE POLICY companies_admin_all ON public.companies FOR ALL TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS companies_member_read ON public.companies;
CREATE POLICY companies_member_read ON public.companies FOR SELECT TO authenticated
  USING (
    id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
    OR manager_user_id = auth.uid()
  );

DROP POLICY IF EXISTS corporate_purchase_admin_all ON public.corporate_purchase_requests;
CREATE POLICY corporate_purchase_admin_all ON public.corporate_purchase_requests FOR ALL TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.is_company_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    JOIN public.companies c ON c.id = p.company_id AND c.manager_user_id = p.id
    WHERE ur.user_id = _user_id AND ur.role::text = 'company_admin'
      AND c.status = 'active' AND (c.expires_at IS NULL OR c.expires_at > now())
  );
$function$;

CREATE OR REPLACE FUNCTION public.company_seat_usage(_company_id uuid)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $function$
  SELECT count(*)::integer FROM public.profiles p
  JOIN public.companies c ON c.id = p.company_id
  WHERE p.company_id = _company_id AND p.id IS DISTINCT FROM c.manager_user_id
    AND p.status <> 'rejected';
$function$;

CREATE OR REPLACE FUNCTION public.enforce_company_seat_limit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  company_row public.companies%ROWTYPE;
  used_seats integer;
BEGIN
  IF NEW.company_id IS NULL OR NEW.company_id IS NOT DISTINCT FROM OLD.company_id
     OR NEW.id = (SELECT manager_user_id FROM public.companies WHERE id = NEW.company_id)
     OR NEW.status = 'rejected' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO company_row FROM public.companies WHERE id = NEW.company_id FOR UPDATE;
  IF NOT FOUND OR company_row.status <> 'active'
     OR (company_row.expires_at IS NOT NULL AND company_row.expires_at <= now()) THEN
    RAISE EXCEPTION 'Company plan is not active.' USING ERRCODE = '42501';
  END IF;

  SELECT count(*)::integer INTO used_seats FROM public.profiles p
  WHERE p.company_id = NEW.company_id AND p.id IS DISTINCT FROM company_row.manager_user_id
    AND p.status <> 'rejected' AND p.id <> NEW.id;
  IF used_seats >= company_row.seat_limit THEN
    RAISE EXCEPTION 'Company seat limit reached (% of %).', used_seats, company_row.seat_limit;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS enforce_company_seat_limit ON public.profiles;
CREATE TRIGGER enforce_company_seat_limit
  BEFORE INSERT OR UPDATE OF company_id, status ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_seat_limit();

CREATE OR REPLACE FUNCTION public.protect_company_membership()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
BEGIN
  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     AND auth.uid() IS NOT NULL
     AND NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only a global admin can change company membership.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS protect_company_membership ON public.profiles;
CREATE TRIGGER protect_company_membership
  BEFORE UPDATE OF company_id ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_company_membership();

CREATE OR REPLACE FUNCTION public.list_visible_user_ids()
RETURNS TABLE(user_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  me uuid := auth.uid();
  is_admin boolean;
  is_company_admin boolean;
  my_company uuid;
  is_manager boolean;
  is_supervisor boolean;
  cross_dept boolean;
  allowed public.app_role[];
BEGIN
  IF me IS NULL THEN RETURN; END IF;
  is_admin := private.has_role(me, 'admin'::public.app_role);
  IF is_admin THEN
    RETURN QUERY SELECT p.id FROM public.profiles p;
    RETURN;
  END IF;

  SELECT p.company_id INTO my_company FROM public.profiles p WHERE p.id = me;
  is_company_admin := my_company IS NOT NULL AND public.is_company_admin(me);
  IF is_company_admin THEN
    RETURN QUERY
      SELECT p.id FROM public.profiles p
      WHERE p.company_id = my_company
        AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role::text = 'admin');
    RETURN;
  END IF;

  is_manager := private.has_role(me, 'manager'::public.app_role);
  is_supervisor := private.has_role(me, 'supervisor'::public.app_role);
  cross_dept := public.has_global_permission(me, 'cross_department'::public.app_permission);
  IF is_manager THEN allowed := ARRAY['manager','supervisor','staff']::public.app_role[];
  ELSIF is_supervisor THEN allowed := ARRAY['supervisor','staff']::public.app_role[];
  ELSE allowed := ARRAY['supervisor','staff']::public.app_role[];
  END IF;

  RETURN QUERY
  SELECT DISTINCT p.id FROM public.profiles p
  LEFT JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE p.id = me OR (
    NOT EXISTS (SELECT 1 FROM public.user_roles ur2 WHERE ur2.user_id = p.id AND ur2.role::text IN ('admin','company_admin'))
    AND (cross_dept OR private.same_department(me, p.id))
    AND COALESCE(ur.role, 'staff'::public.app_role) = ANY(allowed)
  );
END;
$function$;

DROP POLICY IF EXISTS profiles_company_admin_read ON public.profiles;
CREATE POLICY profiles_company_admin_read ON public.profiles FOR SELECT TO authenticated
  USING (public.is_company_admin(auth.uid()) AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid()));
DROP POLICY IF EXISTS profiles_company_admin_update ON public.profiles;
CREATE POLICY profiles_company_admin_update ON public.profiles FOR UPDATE TO authenticated
  USING (public.is_company_admin(auth.uid()) AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid()))
  WITH CHECK (public.is_company_admin(auth.uid()) AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid()));

DROP POLICY IF EXISTS break_logs_company_admin_read ON public.break_logs;
CREATE POLICY break_logs_company_admin_read ON public.break_logs FOR SELECT TO authenticated
  USING (public.is_company_admin(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.profiles target JOIN public.profiles caller ON caller.id = auth.uid()
    WHERE target.id = break_logs.user_id AND target.company_id = caller.company_id
  ));
DROP POLICY IF EXISTS break_logs_company_admin_update ON public.break_logs;
CREATE POLICY break_logs_company_admin_update ON public.break_logs FOR UPDATE TO authenticated
  USING (public.is_company_admin(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.profiles target JOIN public.profiles caller ON caller.id = auth.uid()
    WHERE target.id = break_logs.user_id AND target.company_id = caller.company_id
  ))
  WITH CHECK (public.is_company_admin(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.profiles target JOIN public.profiles caller ON caller.id = auth.uid()
    WHERE target.id = break_logs.user_id AND target.company_id = caller.company_id
  ));

CREATE OR REPLACE FUNCTION public.capture_profile_gender()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
BEGIN
  UPDATE public.profiles SET gender = NULLIF(NEW.raw_user_meta_data->>'gender', '')
  WHERE id = NEW.id;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS zz_capture_profile_gender ON auth.users;
CREATE TRIGGER zz_capture_profile_gender AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.capture_profile_gender();

REVOKE ALL ON FUNCTION public.is_company_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_company_admin(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.company_seat_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_seat_usage(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.enforce_company_seat_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_company_membership() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.capture_profile_gender() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_visible_user_ids() TO authenticated;
