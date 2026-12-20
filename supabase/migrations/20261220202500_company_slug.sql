-- Additive slug column for auto-generated company identifiers.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS slug text;
