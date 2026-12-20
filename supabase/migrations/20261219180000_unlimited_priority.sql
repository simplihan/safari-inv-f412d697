-- Unlimited priority fix: keep flags, subscription expiry and helpers in sync.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_unlimited boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS plan text,
  ADD COLUMN IF NOT EXISTS subscription_status text,
  ADD COLUMN IF NOT EXISTS subscription_expires_at timestamptz;

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS is_unlimited boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS plan text,
  ADD COLUMN IF NOT EXISTS subscription_status text,
  ADD COLUMN IF NOT EXISTS subscription_expires_at timestamptz;

CREATE OR REPLACE FUNCTION public.set_unlimited_subscription(_user_id uuid, _enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can grant unlimited access.' USING ERRCODE = '42501';
  END IF;

  IF _enabled THEN
    INSERT INTO public.user_subscriptions(user_id, plan_id, status, expires_at, updated_at)
    VALUES (_user_id, 'unlimited', 'active', '2099-12-31T23:59:59Z', now())
    ON CONFLICT (user_id) DO UPDATE SET
      plan_id = 'unlimited',
      status = 'active',
      expires_at = '2099-12-31T23:59:59Z',
      updated_at = now();

    UPDATE public.profiles
    SET is_unlimited = true,
        plan = 'unlimited',
        subscription_status = 'unlimited',
        subscription_expires_at = '2099-12-31T23:59:59Z'
    WHERE id = _user_id;

    UPDATE public.companies
    SET is_unlimited = true,
        plan = 'unlimited',
        subscription_status = 'unlimited',
        subscription_expires_at = '2099-12-31T23:59:59Z'
    WHERE manager_user_id = _user_id;
  ELSE
    UPDATE public.user_subscriptions
    SET plan_id = 'free', status = 'expired', expires_at = now(), updated_at = now()
    WHERE user_id = _user_id AND plan_id = 'unlimited';

    UPDATE public.profiles
    SET is_unlimited = false,
        plan = 'free',
        subscription_status = 'expired',
        subscription_expires_at = now()
    WHERE id = _user_id AND is_unlimited = true;

    UPDATE public.companies
    SET is_unlimited = false,
        plan = 'free',
        subscription_status = 'expired',
        subscription_expires_at = now()
    WHERE manager_user_id = _user_id AND is_unlimited = true;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_unlimited_subscription(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_unlimited_subscription(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_app_access()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    private.has_role(auth.uid(), 'admin')
    OR (
      private.is_approved(auth.uid()) AND (
        EXISTS (
          SELECT 1 FROM public.subscription_trials
          WHERE user_id = auth.uid() AND expires_at > now()
        )
        OR EXISTS (
          SELECT 1 FROM public.user_subscriptions
          WHERE user_id = auth.uid() AND status = 'active'
            AND (plan_id = 'unlimited' OR (expires_at IS NOT NULL AND expires_at > now()))
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND (
            p.is_unlimited = true
            OR lower(COALESCE(p.plan, '')) = 'unlimited'
            OR lower(COALESCE(p.subscription_status, '')) = 'unlimited'
            OR EXTRACT(YEAR FROM p.subscription_expires_at) >= 2090
          )
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          JOIN public.companies c ON c.id = p.company_id
          WHERE p.id = auth.uid() AND (
            c.is_unlimited = true
            OR lower(COALESCE(c.plan, '')) = 'unlimited'
            OR lower(COALESCE(c.subscription_status, '')) = 'unlimited'
            OR EXTRACT(YEAR FROM c.subscription_expires_at) >= 2090
          )
        )
      )
    )
  );
$$;
REVOKE ALL ON FUNCTION public.has_app_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_app_access() TO authenticated, service_role;
