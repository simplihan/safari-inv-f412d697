-- Additive department columns for company binding and break-rule values.
ALTER TABLE public.departments
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;

ALTER TABLE public.company_departments
  ADD COLUMN IF NOT EXISTS max_concurrent_out integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS lunch_minutes integer,
  ADD COLUMN IF NOT EXISTS max_daily_break_minutes integer;
