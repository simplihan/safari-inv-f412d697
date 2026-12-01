CREATE TABLE public.subscription_plans (
 id text PRIMARY KEY CHECK (id IN ('monthly','yearly')),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
 description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
 price_qar numeric(12,2) NOT NULL CHECK (price_qar > 0),
 duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 36500),
 badge_text text CHECK (length(badge_text) <= 100),
 features jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(features) = 'array'),
 is_active boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.subscription_plans TO authenticated;
GRANT UPDATE (name,description,price_qar,duration_days,badge_text,features,is_active) ON public.subscription_plans TO authenticated;
GRANT ALL ON public.subscription_plans TO service_role;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY plans_read ON public.subscription_plans FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin') OR (is_active AND private.is_approved(auth.uid())));
CREATE POLICY plans_admin_edit ON public.subscription_plans FOR UPDATE TO authenticated USING (private.has_role(auth.uid(),'admin')) WITH CHECK (private.has_role(auth.uid(),'admin'));
INSERT INTO public.subscription_plans(id,name,description,price_qar,duration_days,badge_text,features) VALUES
 ('monthly','Monthly Plan','30 days of subscription validity.',25,30,NULL,'["30-day subscription","Manual payment verification"]'),
 ('yearly','Yearly Plan','365 days of subscription validity.',249,365,'Best Value','["365-day subscription","Manual payment verification"]');
CREATE TRIGGER subscription_plan_touch BEFORE UPDATE ON public.subscription_plans FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.payment_settings (
 id uuid PRIMARY KEY DEFAULT '00000000-0000-0000-0000-000000000001' CHECK (id = '00000000-0000-0000-0000-000000000001'),
 ooredoo_qr_url text NOT NULL DEFAULT '', ooredoo_number text NOT NULL DEFAULT '' CHECK (length(ooredoo_number)<=100),
 upi_qr_url text NOT NULL DEFAULT '', upi_id text NOT NULL DEFAULT '' CHECK (length(upi_id)<=200),
 upi_note text CHECK (length(upi_note)<=1000), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.payment_settings TO authenticated;
GRANT UPDATE (ooredoo_qr_url,ooredoo_number,upi_qr_url,upi_id,upi_note) ON public.payment_settings TO authenticated;
GRANT ALL ON public.payment_settings TO service_role;
ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_settings_read ON public.payment_settings FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin') OR private.is_approved(auth.uid()));
CREATE POLICY payment_settings_edit ON public.payment_settings FOR UPDATE TO authenticated USING (private.has_role(auth.uid(),'admin')) WITH CHECK (private.has_role(auth.uid(),'admin'));
INSERT INTO public.payment_settings(id) VALUES ('00000000-0000-0000-0000-000000000001');
CREATE TRIGGER payment_settings_touch BEFORE UPDATE ON public.payment_settings FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.payment_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 user_email text NOT NULL DEFAULT '', plan_id text NOT NULL REFERENCES public.subscription_plans(id),
 plan_name text NOT NULL DEFAULT '', duration_days integer NOT NULL DEFAULT 1,
 amount_qar numeric(12,2) NOT NULL DEFAULT 0,
 payment_method text NOT NULL CHECK (payment_method IN ('ooredoo','upi')),
 transaction_id text NOT NULL CHECK (length(btrim(transaction_id)) BETWEEN 3 AND 150),
 screenshot_url text, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
 admin_note text CHECK (length(admin_note)<=1000), created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz, reviewed_by uuid
);
GRANT SELECT, INSERT ON public.payment_requests TO authenticated;
GRANT ALL ON public.payment_requests TO service_role;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY requests_read ON public.payment_requests FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin') OR (user_id = auth.uid() AND private.is_approved(auth.uid())));
CREATE POLICY requests_own_insert ON public.payment_requests FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'pending' AND private.is_approved(auth.uid()));
CREATE UNIQUE INDEX payment_transaction_unique ON public.payment_requests (lower(btrim(transaction_id)));
CREATE UNIQUE INDEX payment_one_pending_per_user ON public.payment_requests (user_id) WHERE status = 'pending';
CREATE INDEX payment_requests_status_date ON public.payment_requests(status,created_at DESC);

CREATE TABLE public.user_subscriptions (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 plan_id text NOT NULL DEFAULT 'free', status text NOT NULL DEFAULT 'expired' CHECK (status IN ('active','expired')),
 expires_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.user_subscriptions TO authenticated;
GRANT ALL ON public.user_subscriptions TO service_role;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscriptions_read ON public.user_subscriptions FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin') OR (user_id = auth.uid() AND private.is_approved(auth.uid())));

CREATE FUNCTION public.validate_payment_request() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.subscription_plans; s public.payment_settings;
BEGIN
 IF auth.uid() IS NULL OR NEW.user_id <> auth.uid() OR NOT private.is_approved(auth.uid()) THEN RAISE EXCEPTION 'Payment access denied' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 18));
 IF EXISTS (SELECT 1 FROM public.payment_requests WHERE user_id=NEW.user_id AND status='pending') THEN RAISE EXCEPTION 'You already have a payment pending verification.' USING ERRCODE='23505'; END IF;
 SELECT * INTO p FROM public.subscription_plans WHERE id=NEW.plan_id AND is_active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'This plan is currently unavailable.'; END IF;
 SELECT * INTO s FROM public.payment_settings LIMIT 1;
 IF s.ooredoo_qr_url='' OR s.ooredoo_number='' OR s.upi_qr_url='' OR s.upi_id='' THEN RAISE EXCEPTION 'Payment accounts are not configured yet.'; END IF;
 NEW.transaction_id := btrim(NEW.transaction_id);
 IF EXISTS (SELECT 1 FROM public.payment_requests WHERE lower(btrim(transaction_id))=lower(NEW.transaction_id)) THEN RAISE EXCEPTION 'This transaction reference has already been submitted.' USING ERRCODE='23505'; END IF;
 IF NEW.screenshot_url IS NOT NULL AND (split_part(NEW.screenshot_url,'/',1) <> NEW.user_id::text OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='payment-proofs' AND name=NEW.screenshot_url)) THEN RAISE EXCEPTION 'Invalid payment screenshot.' USING ERRCODE='42501'; END IF;
 SELECT email INTO NEW.user_email FROM public.profiles WHERE id=NEW.user_id;
 NEW.amount_qar := p.price_qar; NEW.plan_name := p.name; NEW.duration_days := p.duration_days;
 NEW.status := 'pending'; NEW.admin_note := NULL; NEW.reviewed_at := NULL; NEW.reviewed_by := NULL; NEW.created_at := now();
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.validate_payment_request() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER payment_request_validate BEFORE INSERT ON public.payment_requests FOR EACH ROW EXECUTE FUNCTION public.validate_payment_request();

CREATE FUNCTION public.review_payment_request(_request_id uuid, _decision text, _note text DEFAULT NULL) RETURNS public.payment_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.payment_requests; expiry timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only admins can verify payments.' USING ERRCODE='42501'; END IF;
 IF _decision NOT IN ('approved','rejected') OR _decision IS NULL THEN RAISE EXCEPTION 'Invalid payment decision'; END IF;
 IF length(COALESCE(_note,''))>1000 THEN RAISE EXCEPTION 'Note must be 1000 characters or fewer'; END IF;
 SELECT * INTO r FROM public.payment_requests WHERE id=_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment request not found'; END IF;
 IF r.status<>'pending' THEN RAISE EXCEPTION 'This payment has already been reviewed.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(r.user_id::text, 18));
 IF _decision='approved' THEN
   SELECT expires_at INTO expiry FROM public.user_subscriptions WHERE user_id=r.user_id AND status='active' FOR UPDATE;
   expiry := GREATEST(now(), COALESCE(expiry,now())) + make_interval(days=>r.duration_days);
   INSERT INTO public.user_subscriptions(user_id,plan_id,status,expires_at) VALUES(r.user_id,r.plan_id,'active',expiry)
   ON CONFLICT(user_id) DO UPDATE SET plan_id=EXCLUDED.plan_id,status='active',expires_at=EXCLUDED.expires_at,updated_at=now();
 END IF;
 UPDATE public.payment_requests SET status=_decision,admin_note=NULLIF(btrim(_note),''),reviewed_at=now(),reviewed_by=auth.uid() WHERE id=r.id RETURNING * INTO r;
 RETURN r;
END; $$;
REVOKE ALL ON FUNCTION public.review_payment_request(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_payment_request(uuid,text,text) TO authenticated;

CREATE POLICY payment_proofs_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='payment-proofs' AND (storage.foldername(name))[1]=auth.uid()::text AND private.is_approved(auth.uid()));
CREATE POLICY payment_proofs_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='payment-proofs' AND (private.has_role(auth.uid(),'admin') OR ((storage.foldername(name))[1]=auth.uid()::text AND private.is_approved(auth.uid()))));
CREATE POLICY payment_proofs_cleanup ON storage.objects FOR DELETE TO authenticated USING (bucket_id='payment-proofs' AND (storage.foldername(name))[1]=auth.uid()::text AND NOT EXISTS (SELECT 1 FROM public.payment_requests WHERE screenshot_url=name));
CREATE POLICY payment_qr_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='payment-qr' AND (private.has_role(auth.uid(),'admin') OR private.is_approved(auth.uid())));
CREATE POLICY payment_qr_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='payment-qr' AND private.has_role(auth.uid(),'admin'));
CREATE POLICY payment_qr_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id='payment-qr' AND private.has_role(auth.uid(),'admin')) WITH CHECK (bucket_id='payment-qr' AND private.has_role(auth.uid(),'admin'));
