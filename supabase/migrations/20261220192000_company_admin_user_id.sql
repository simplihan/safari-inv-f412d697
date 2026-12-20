-- Additive column for Company Team Portal Corporate Admin assignment.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS admin_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

UPDATE public.companies
SET admin_user_id = manager_user_id
WHERE admin_user_id IS NULL AND manager_user_id IS NOT NULL;
