CREATE OR REPLACE FUNCTION public.admin_edit_user_plan_and_date(
  _user_id uuid,
  _plan_id text,
  _plan_name text,
  _expires_at timestamptz
)
RETURNS public.user_subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  current_sub public.user_subscriptions;
  result_sub public.user_subscriptions;
  selected_features jsonb := '[]'::jsonb;
  audit_payload jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can edit user plans.' USING ERRCODE = '42501';
  END IF;
  IF _user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN
    RAISE EXCEPTION 'User not found.';
  END IF;
  IF NULLIF(btrim(_plan_id), '') IS NULL OR NULLIF(btrim(_plan_name), '') IS NULL
     OR (_expires_at IS NULL AND _plan_id <> 'unlimited') THEN
    RAISE EXCEPTION 'Choose a plan and enter an exact validity date.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_user_id::text, 31));
  SELECT * INTO current_sub FROM public.user_subscriptions WHERE user_id = _user_id FOR UPDATE;

  IF current_sub.status = 'active'
     AND current_sub.plan_id IN ('monthly', 'yearly')
     AND current_sub.expires_at > now()
     AND current_sub.plan_id = _plan_id
     AND (_expires_at IS NULL OR _expires_at < current_sub.expires_at) THEN
    RAISE EXCEPTION 'This active Monthly/Yearly plan is valid until %. Keeping the same plan cannot shorten that validity.',
      to_char(current_sub.expires_at AT TIME ZONE 'Asia/Qatar', 'YYYY-MM-DD HH24:MI:SS') || ' Asia/Qatar';
  END IF;

  IF current_sub.plan_id = _plan_id THEN
    SELECT plan_features INTO selected_features
      FROM public.user_subscription_plan_snapshots WHERE user_id = _user_id AND plan_id = _plan_id;
    IF NOT FOUND THEN
      SELECT features INTO selected_features FROM public.subscription_plans WHERE id = _plan_id;
    END IF;
  ELSE
    SELECT features INTO selected_features FROM public.subscription_plans WHERE id = _plan_id;
  END IF;
  selected_features := COALESCE(selected_features, '[]'::jsonb);

  INSERT INTO public.user_subscriptions (user_id, plan_id, status, expires_at, updated_at)
  VALUES (_user_id, _plan_id, CASE WHEN _expires_at IS NULL OR _expires_at > now() THEN 'active' ELSE 'expired' END, _expires_at, now())
  ON CONFLICT (user_id) DO UPDATE SET
    plan_id = EXCLUDED.plan_id,
    status = EXCLUDED.status,
    expires_at = EXCLUDED.expires_at,
    updated_at = now()
  RETURNING * INTO result_sub;

  INSERT INTO public.user_subscription_plan_snapshots (user_id, plan_id, plan_name, plan_features, captured_at)
  VALUES (_user_id, _plan_id, btrim(_plan_name), selected_features, now())
  ON CONFLICT (user_id) DO UPDATE SET
    plan_id = EXCLUDED.plan_id,
    plan_name = EXCLUDED.plan_name,
    plan_features = EXCLUDED.plan_features,
    captured_at = EXCLUDED.captured_at;

  audit_payload := jsonb_build_object(
    'action', 'edit_plan_and_date',
    'plan_id_before', current_sub.plan_id,
    'plan_id_after', result_sub.plan_id,
    'expires_at_before', current_sub.expires_at,
    'expires_at_after', result_sub.expires_at,
    'plan_name_after', btrim(_plan_name)
  );
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, payload)
  VALUES (auth.uid(), 'subscription_edit_plan_and_date', 'user_subscriptions', _user_id::text, audit_payload);

  RETURN result_sub;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_edit_user_plan_and_date(uuid, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_edit_user_plan_and_date(uuid, text, text, timestamptz) TO authenticated, service_role;
