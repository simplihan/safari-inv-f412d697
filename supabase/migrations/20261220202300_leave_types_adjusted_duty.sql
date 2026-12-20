-- Additive migration: extended leave types and adjusted duty minutes.
ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS adjusted_duty_minutes integer NOT NULL DEFAULT 0;

ALTER TABLE public.leave_requests DROP CONSTRAINT IF EXISTS leave_requests_request_type_check;
ALTER TABLE public.leave_requests ADD CONSTRAINT leave_requests_request_type_check
  CHECK (request_type IN ('leave', 'short_permission', 'sick_leave', 'annual_leave', 'medical_off', 'halfday_off', 'fullday_off', 'half_day_first', 'half_day_second'));
