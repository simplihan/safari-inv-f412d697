-- Allow public checkout to read the active payment options, whether the
-- visitor has an anonymous session or an existing authenticated session.
GRANT SELECT ON public.payment_methods TO anon, authenticated;

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS methods_public_request_read ON public.payment_methods;
CREATE POLICY methods_public_request_read
  ON public.payment_methods
  FOR SELECT
  TO anon, authenticated
  USING (active IS TRUE);
