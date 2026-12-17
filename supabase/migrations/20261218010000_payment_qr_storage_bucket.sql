-- Public payment QR images are displayed during unauthenticated checkout.
-- Keep the bucket and policies safe to apply more than once.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-qr',
  'payment-qr',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']::text[]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

GRANT SELECT ON storage.objects TO anon, authenticated;

DROP POLICY IF EXISTS payment_qr_anon_read ON storage.objects;
DROP POLICY IF EXISTS payment_qr_public_read ON storage.objects;
CREATE POLICY payment_qr_public_read
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'payment-qr');

DROP POLICY IF EXISTS payment_qr_insert ON storage.objects;
CREATE POLICY payment_qr_insert
  ON storage.objects FOR INSERT TO authenticated, service_role
  WITH CHECK (
    bucket_id = 'payment-qr'
    AND (
      auth.role() = 'service_role'
      OR private.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );

DROP POLICY IF EXISTS payment_qr_update ON storage.objects;
CREATE POLICY payment_qr_update
  ON storage.objects FOR UPDATE TO authenticated, service_role
  USING (
    bucket_id = 'payment-qr'
    AND (
      auth.role() = 'service_role'
      OR private.has_role(auth.uid(), 'admin'::public.app_role)
    )
  )
  WITH CHECK (
    bucket_id = 'payment-qr'
    AND (
      auth.role() = 'service_role'
      OR private.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );

DROP POLICY IF EXISTS payment_qr_delete ON storage.objects;
CREATE POLICY payment_qr_delete
  ON storage.objects FOR DELETE TO authenticated, service_role
  USING (
    bucket_id = 'payment-qr'
    AND (
      auth.role() = 'service_role'
      OR private.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );
