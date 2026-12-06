-- Chat settings: only managers and admins may change
DROP POLICY IF EXISTS "edit-permission holders create dept chat row" ON public.dept_chat_settings;
DROP POLICY IF EXISTS "edit-permission holders toggle dept chat" ON public.dept_chat_settings;

-- Department report settings: hide report columns from non-admins
REVOKE SELECT ON public.departments FROM authenticated, anon;
GRANT SELECT (id, name, created_at, updated_at) ON public.departments TO authenticated;

CREATE OR REPLACE FUNCTION public.list_department_report_settings()
RETURNS TABLE(id uuid, monthly_report_email boolean, monthly_report_subject text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY SELECT d.id, d.monthly_report_email, d.monthly_report_subject FROM public.departments d;
END; $$;
REVOKE EXECUTE ON FUNCTION public.list_department_report_settings() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.list_department_report_settings() TO authenticated;

-- Admins cannot approve their own payment
CREATE OR REPLACE FUNCTION public.review_payment_request(_request_id uuid, _decision text, _note text DEFAULT NULL::text)
 RETURNS payment_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r public.payment_requests; expiry timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only admins can verify payments.' USING ERRCODE='42501'; END IF;
 IF _decision NOT IN ('approved','rejected') OR _decision IS NULL THEN RAISE EXCEPTION 'Invalid payment decision'; END IF;
 IF length(COALESCE(_note,''))>1000 THEN RAISE EXCEPTION 'Note must be 1000 characters or fewer'; END IF;
 SELECT * INTO r FROM public.payment_requests WHERE id=_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment request not found'; END IF;
 IF r.user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot review your own payment.' USING ERRCODE='42501'; END IF;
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