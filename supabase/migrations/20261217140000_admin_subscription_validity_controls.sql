-- Store the plan terms each subscriber is entitled to independently from the
-- editable plan template. This table does not rewrite existing subscriptions.
CREATE TABLE IF NOT EXISTS public.user_subscription_plan_snapshots (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id text NOT NULL,
  plan_name text NOT NULL,
  plan_features jsonb NOT NULL DEFAULT '[]'::jsonb,
  captured_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_subscription_plan_snapshots ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.user_subscription_plan_snapshots TO authenticated;
GRANT ALL ON public.user_subscription_plan_snapshots TO service_role;
DROP POLICY IF EXISTS user_plan_snapshots_admin_read ON public.user_subscription_plan_snapshots;
CREATE POLICY user_plan_snapshots_admin_read
  ON public.user_subscription_plan_snapshots FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS user_plan_snapshots_owner_read ON public.user_subscription_plan_snapshots;
CREATE POLICY user_plan_snapshots_owner_read
  ON public.user_subscription_plan_snapshots FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Before a plan template changes, retain its current name/features for each
-- subscriber whose paid validity is still active. Existing snapshots remain
-- untouched, so a later edit cannot replace previously entitled terms.
CREATE OR REPLACE FUNCTION public.snapshot_active_plan_subscribers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF (OLD.name, OLD.features, OLD.is_active) IS DISTINCT FROM (NEW.name, NEW.features, NEW.is_active) THEN
    INSERT INTO public.user_subscription_plan_snapshots
      (user_id, plan_id, plan_name, plan_features)
    SELECT s.user_id, OLD.id, OLD.name, OLD.features
    FROM public.user_subscriptions s
    WHERE s.plan_id = OLD.id
      AND s.status = 'active'
      AND s.expires_at > now()
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS snapshot_active_plan_subscribers ON public.subscription_plans;
CREATE TRIGGER snapshot_active_plan_subscribers
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_active_plan_subscribers();

CREATE OR REPLACE FUNCTION public.admin_manage_user_subscription(
  _user_id uuid,
  _action text,
  _extend_days integer DEFAULT NULL,
  _new_expires_at timestamptz DEFAULT NULL,
  _plan_id text DEFAULT NULL,
  _force_revoke boolean DEFAULT false
)
RETURNS public.user_subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  current_sub public.user_subscriptions;
  chosen_plan public.subscription_plans;
  base_expiry timestamptz;
  result_sub public.user_subscriptions;
  audit_payload jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can manage user subscriptions.' USING ERRCODE = '42501';
  END IF;
  IF _user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN
    RAISE EXCEPTION 'User not found.';
  END IF;
  IF _action NOT IN ('extend', 'assign', 'revoke') OR _action IS NULL THEN
    RAISE EXCEPTION 'Action must be extend, assign, or revoke.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_user_id::text, 31));
  SELECT * INTO current_sub FROM public.user_subscriptions WHERE user_id = _user_id FOR UPDATE;

  IF _action = 'extend' THEN
    IF NOT FOUND THEN RAISE EXCEPTION 'User has no subscription to extend; assign a plan first.'; END IF;
    IF current_sub.plan_id = 'unlimited' AND current_sub.status = 'active' THEN
      RAISE EXCEPTION 'Unlimited subscriptions do not have an expiry date.';
    END IF;
    base_expiry := GREATEST(now(), COALESCE(current_sub.expires_at, now()));
    IF _new_expires_at IS NOT NULL THEN
      IF _new_expires_at <= base_expiry THEN RAISE EXCEPTION 'New expiry must be later than the current validity end.'; END IF;
      current_sub.expires_at := _new_expires_at;
    ELSE
      IF _extend_days IS NULL OR _extend_days < 1 OR _extend_days > 36500 THEN
        RAISE EXCEPTION 'Extension days must be between 1 and 36500.';
      END IF;
      current_sub.expires_at := base_expiry + make_interval(days => _extend_days);
    END IF;
    current_sub.status := 'active';
    UPDATE public.user_subscriptions
      SET status = current_sub.status, expires_at = current_sub.expires_at, updated_at = now()
      WHERE user_id = _user_id RETURNING * INTO result_sub;

  ELSIF _action = 'assign' THEN
    IF _plan_id IS NULL THEN RAISE EXCEPTION 'Choose an active subscription plan.'; END IF;
    SELECT * INTO chosen_plan FROM public.subscription_plans WHERE id = _plan_id AND is_active FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected plan is unavailable or inactive.'; END IF;
    base_expiry := now();
    IF current_sub.status = 'active' AND current_sub.plan_id <> 'unlimited' THEN
      base_expiry := GREATEST(now(), COALESCE(current_sub.expires_at, now()));
    END IF;
    IF _new_expires_at IS NOT NULL THEN
      IF _new_expires_at <= base_expiry THEN RAISE EXCEPTION 'New plan expiry must preserve any remaining validity.'; END IF;
      base_expiry := _new_expires_at;
    ELSE
      base_expiry := base_expiry + make_interval(days => chosen_plan.duration_days);
    END IF;
    INSERT INTO public.user_subscriptions (user_id, plan_id, status, expires_at, updated_at)
      VALUES (_user_id, chosen_plan.id, 'active', base_expiry, now())
      ON CONFLICT (user_id) DO UPDATE SET plan_id = EXCLUDED.plan_id,
        status = EXCLUDED.status, expires_at = EXCLUDED.expires_at, updated_at = now()
      RETURNING * INTO result_sub;
    INSERT INTO public.user_subscription_plan_snapshots (user_id, plan_id, plan_name, plan_features, captured_at)
      VALUES (_user_id, chosen_plan.id, chosen_plan.name, chosen_plan.features, now())
      ON CONFLICT (user_id) DO UPDATE SET plan_id = EXCLUDED.plan_id,
        plan_name = EXCLUDED.plan_name, plan_features = EXCLUDED.plan_features,
        captured_at = EXCLUDED.captured_at;

  ELSE
    IF NOT FOUND THEN RAISE EXCEPTION 'User has no subscription to revoke.'; END IF;
    IF current_sub.status = 'active'
       AND current_sub.plan_id IN ('monthly', 'yearly')
       AND current_sub.expires_at > now()
       AND NOT COALESCE(_force_revoke, false) THEN
      RAISE EXCEPTION 'User still has active Monthly/Yearly validity until %. Use force revoke to override.',
        to_char(current_sub.expires_at AT TIME ZONE 'Asia/Qatar', 'YYYY-MM-DD HH24:MI:SS') || ' Asia/Qatar';
    END IF;
    UPDATE public.user_subscriptions SET plan_id = 'free', status = 'expired', expires_at = now(), updated_at = now()
      WHERE user_id = _user_id RETURNING * INTO result_sub;
    DELETE FROM public.user_subscription_plan_snapshots WHERE user_id = _user_id;
  END IF;

  audit_payload := jsonb_build_object(
    'action', _action,
    'plan_id_before', current_sub.plan_id,
    'plan_id_after', result_sub.plan_id,
    'expires_at_before', current_sub.expires_at,
    'expires_at_after', result_sub.expires_at,
    'extend_days', _extend_days,
    'force_revoke', COALESCE(_force_revoke, false)
  );
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, payload)
    VALUES (auth.uid(), 'subscription_' || _action, 'user_subscriptions', _user_id::text, audit_payload);
  RETURN result_sub;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_manage_user_subscription(uuid, text, integer, timestamptz, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_user_subscription(uuid, text, integer, timestamptz, text, boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.snapshot_active_plan_subscribers() FROM PUBLIC, anon, authenticated;
