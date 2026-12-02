CREATE OR REPLACE FUNCTION public.set_unlimited_subscription(_user_id uuid, _enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only admins can grant unlimited access.' USING ERRCODE='42501'; END IF;
 IF _enabled THEN
   INSERT INTO public.user_subscriptions(user_id,plan_id,status,expires_at) VALUES(_user_id,'unlimited','active',NULL)
   ON CONFLICT(user_id) DO UPDATE SET plan_id='unlimited',status='active',expires_at=NULL,updated_at=now();
 ELSE
   UPDATE public.user_subscriptions SET plan_id='free',status='expired',expires_at=now(),updated_at=now() WHERE user_id=_user_id AND plan_id='unlimited';
 END IF;
END; $$;
REVOKE EXECUTE ON FUNCTION public.set_unlimited_subscription(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_unlimited_subscription(uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_unlimited_users()
RETURNS TABLE(user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT s.user_id FROM public.user_subscriptions s WHERE s.plan_id='unlimited' AND s.status='active'
   AND auth.uid() IS NOT NULL AND private.has_role(auth.uid(),'admin');
$$;
REVOKE EXECUTE ON FUNCTION public.list_unlimited_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_unlimited_users() TO authenticated;

CREATE OR REPLACE FUNCTION public.review_payment_request(_request_id uuid, _decision text, _note text DEFAULT NULL::text)
 RETURNS payment_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.payment_requests; expiry timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only admins can verify payments.' USING ERRCODE='42501'; END IF;
 IF _decision NOT IN ('approved','rejected') OR _decision IS NULL THEN RAISE EXCEPTION 'Invalid payment decision'; END IF;
 IF length(COALESCE(_note,''))>1000 THEN RAISE EXCEPTION 'Note must be 1000 characters or fewer'; END IF;
 SELECT * INTO r FROM public.payment_requests WHERE id=_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment request not found'; END IF;
 IF r.status<>'pending' THEN RAISE EXCEPTION 'This payment has already been reviewed.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(r.user_id::text, 18));
 IF _decision='approved' AND NOT EXISTS (SELECT 1 FROM public.user_subscriptions WHERE user_id=r.user_id AND plan_id='unlimited' AND status='active') THEN
   SELECT expires_at INTO expiry FROM public.user_subscriptions WHERE user_id=r.user_id AND status='active' FOR UPDATE;
   expiry := GREATEST(now(), COALESCE(expiry,now())) + make_interval(days=>r.duration_days);
   INSERT INTO public.user_subscriptions(user_id,plan_id,status,expires_at) VALUES(r.user_id,r.plan_id,'active',expiry)
   ON CONFLICT(user_id) DO UPDATE SET plan_id=EXCLUDED.plan_id,status='active',expires_at=EXCLUDED.expires_at,updated_at=now();
 END IF;
 UPDATE public.payment_requests SET status=_decision,admin_note=NULLIF(btrim(_note),''),reviewed_at=now(),reviewed_by=auth.uid() WHERE id=r.id RETURNING * INTO r;
 RETURN r;
END; $function$;