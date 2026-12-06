ALTER TABLE public.subscription_plans DROP CONSTRAINT subscription_plans_id_check;
GRANT INSERT ON public.subscription_plans TO authenticated;
COMMENT ON TABLE public.subscription_plans IS 'Admin-managed QAR subscription plans; supports additional plans beyond monthly and yearly.';