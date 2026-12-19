-- Additive migration for the Super Admin multi-company portal.
-- Adds editable company profile/default columns and company-scoped
-- per-user duty overrides and leave/permission requests.
-- Existing profiles, companies, subscriptions, coupons and break logs are preserved.

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS company_code text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS default_duty_start time NOT NULL DEFAULT '09:00',
  ADD COLUMN IF NOT EXISTS default_duty_end time NOT NULL DEFAULT '17:00',
  ADD COLUMN IF NOT EXISTS default_auto_lunch boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS default_lunch_minutes integer NOT NULL DEFAULT 60 CHECK (default_lunch_minutes >= 0),
  ADD COLUMN IF NOT EXISTS default_max_daily_break_minutes integer NOT NULL DEFAULT 60 CHECK (default_max_daily_break_minutes >= 0),
  ADD COLUMN IF NOT EXISTS default_max_concurrent_out integer NOT NULL DEFAULT 1 CHECK (default_max_concurrent_out >= 0);

ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_status_check;
ALTER TABLE public.companies ADD CONSTRAINT companies_status_check
  CHECK (status IN ('pending', 'active', 'expired', 'cancelled', 'trial', 'suspended'));

CREATE TABLE IF NOT EXISTS public.company_user_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  duty_start time NOT NULL DEFAULT '09:00',
  duty_end time NOT NULL DEFAULT '17:00',
  auto_lunch_enabled boolean NOT NULL DEFAULT true,
  max_daily_break_minutes integer NOT NULL DEFAULT 60 CHECK (max_daily_break_minutes >= 0),
  max_concurrent_out integer NOT NULL DEFAULT 1 CHECK (max_concurrent_out >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);

ALTER TABLE public.company_user_rules ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_user_rules TO authenticated;
GRANT ALL ON public.company_user_rules TO service_role;

DROP POLICY IF EXISTS company_user_rules_company_admin_access ON public.company_user_rules;
CREATE POLICY company_user_rules_company_admin_access ON public.company_user_rules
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

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_type text NOT NULL DEFAULT 'leave' CHECK (request_type IN ('leave', 'short_permission')),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS leave_requests_company_status_idx
  ON public.leave_requests (company_id, status, created_at DESC);

ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.leave_requests TO authenticated;
GRANT ALL ON public.leave_requests TO service_role;

DROP POLICY IF EXISTS leave_requests_company_admin_access ON public.leave_requests;
CREATE POLICY leave_requests_company_admin_access ON public.leave_requests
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

DROP POLICY IF EXISTS leave_requests_own_insert ON public.leave_requests;
CREATE POLICY leave_requests_own_insert ON public.leave_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
  );
