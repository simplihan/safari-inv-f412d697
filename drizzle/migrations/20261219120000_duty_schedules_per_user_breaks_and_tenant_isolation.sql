CREATE OR REPLACE FUNCTION public.get_effective_duty_schedule(_user_id uuid)
RETURNS TABLE(
  scope_type text,
  company_id uuid,
  department_id uuid,
  user_id uuid,
  shift_name text,
  duty_start time,
  duty_end time,
  grace_minutes int,
  off_days text[],
  auto_lunch_enabled boolean,
  lunch_window_start time,
  lunch_window_end time,
  lunch_duration_minutes int,
  max_daily_break_minutes int,
  max_daily_breaks int,
  max_concurrent_out int,
  updated_by uuid,
  updated_at timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- Priority: user override > department > company default > system fallback
  RETURN QUERY INTO TEMP TABLE temp_duty_sched AS
    SELECT 
      CASE 
        WHEN EXISTS (SELECT 1 FROM public.duty_schedules ds WHERE ds.user_id = _user_id AND ds.scope_type='user') THEN 'user'
        WHEN EXISTS (SELECT 1 FROM public.duty_schedules ds JOIN public.departments d ON d.id=ds.department_id WHERE d.id = _user_id.department_id) THEN 'department'
        ELSE 'company'
      END AS scope_type,
      COALESCE(ds.company_id, c.company_id) AS company_id,
      COALESCE(ds.department_id, d.department_id) AS department_id,
      COALESCE(ds.user_id, u.user_id) AS user_id,
      ds.shift_name,
      ds.duty_start,
      ds.duty_end,
      ds.grace_minutes,
      ds.off_days,
      ds.auto_lunch_enabled,
      ds.lunch_window_start,
      ds.lunch_window_end,
      ds.lunch_duration_minutes,
      ds.max_daily_break_minutes,
      ds.max_daily_breaks,
      ds.max_concurrent_out,
      ds.updated_by,
      NOW() AS updated_at
  FROM public.duty_schedules ds
  LEFT JOIN public.companies c ON c.id = ds.company_id
  LEFT JOIN public.departments d ON d.id = ds.department_id
  LEFT JOIN auth.users u ON u.id = ds.user_id
  WHERE ds.user_id = _user_id
  GROUP BY ds.scope_type, ds.company_id, ds.department_id, ds.user_id, ds.shift_name, ds.duty_start, ds.duty_end, ds.grace_minutes, ds.off_days, ds.auto_lunch_enabled, ds.lunch_window_start, ds.lunch_window_end, ds.lunch_duration_minutes, ds.max_daily_break_minutes, ds.max_daily_breaks, ds.max_concurrent_out, ds.updated_by
  ORDER BY ds.scope_type DESC, ds.user_id ASC;
END;

CREATE OR REPLACE FUNCTION public.upsert_duty_schedule(
  _scope_type text,
  _user_id uuid,
  _shift_name text,
  _start_time time,
  _end_time time,
  _grace_minutes int,
  _off_days text[],
  _auto_lunch_enabled boolean,
  _lunch_window_start time,
  _lunch_window_end time,
  _lunch_duration_minutes int,
  _max_daily_break_minutes int,
  _max_daily_breaks int,
  _max_concurrent_out int,
  _updated_by uuid,
  _updated_at timestamptz
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.duty_schedules WHERE scope_type=_scope_type AND user_id=_user_id) THEN
    INSERT INTO public.duty_schedules (_scope_type, company_id, department_id, user_id, shift_name, duty_start, duty_end, grace_minutes, off_days, auto_lunch_enabled, lunch_window_start, lunch_window_end, lunch_duration_minutes, max_daily_break_minutes, max_daily_breaks, max_concurrent_out, updated_by, updated_at) VALUES(_scope_type,'',NULL,_user_id,_shift_name,'$1','$2','$3','$4','$5','$6','$7','$8','$9','$10','$11','now()')
  ELSE
    UPDATE public.duty_schedules SET scope_type=EXCLUDED.scope_type, company_id=EXCLUDED.company_id, department_id=EXCLUDED.department_id, user_id=EXCLUDED.user_id, shift_name=EXCLUDED.shift_name, duty_start=EXCLUDED.duty_start, duty_end=EXCLUDED.duty_end, grace_minutes=EXCLUDED.grace_minutes, off_days=EXCLUDED.off_days, auto_lunch_enabled=EXCLUDED.auto_lunch_enabled, lunch_window_start=EXCLUDED.lunch_window_start, lunch_window_end=EXCLUDED.lunch_window_end, lunch_duration_minutes=EXCLUDED.lunch_duration_minutes, max_daily_break_minutes=EXCLUDED.max_daily_break_minutes, max_daily_breaks=EXCLUDED.max_daily_breaks, max_concurrent_out=EXCLUDED.max_concurrent_out, updated_by=EXCLUDED.updated_by, updated_at=EXCLUDED.updated_at WHERE scope_type=EXCLUDED.scope_type AND user_id=EXCLUDED.user_id
  END IF;
END;

CREATE OR REPLACE FUNCTION public.cancel_duty_schedule(_scope_type text, _user_id uuid, _shift_name text, _start_time time, _end_time time, _grace_minutes int, _off_days text[], _auto_lunch_enabled boolean, _lunch_window_start time, _lunch_window_end time, _lunch_duration_minutes int, _max_daily_break_minutes int, _max_daily_breaks int, _max_concurrent_out int, _updated_by uuid, _updated_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.duty_schedules SET scope_type=EXCLUDED.scope_type, company_id=EXCLUDED.company_id, department_id=EXCLUDED.department_id, user_id=EXCLUDED.user_id, shift_name=EXCLUDED.shift_name, duty_start=EXCLUDED.duty_start, duty_end=EXCLUDED.duty_end, grace_minutes=EXCLUDED.grace_minutes, off_days=EXCLUDED.off_days, auto_lunch_enabled=EXCLUDED.auto_lunch_enabled, lunch_window_start=EXCLUDED.lunch_window_start, lunch_window_end=EXCLUDED.lunch_window_end, lunch_duration_minutes=EXCLUDED.lunch_duration_minutes, max_daily_break_minutes=EXCLUDED.max_daily_break_minutes, max_daily_breaks=EXCLUDED.max_daily_breaks, max_concurrent_out=EXCLUDED.max_concurrent_out, updated_by=EXCLUDED.updated_by, updated_at=EXCLUDED.updated_at WHERE scope_type=EXCLUDED.scope_type AND user_id=EXCLUDED.user_id
  END IF;
END;

DROP TRIGGER IF EXISTS enforce_company_seat_limit ON public.profiles;
CREATE TRIGGER enforce_company_seat_limit BEFORE INSERT OR UPDATE OF company_id, status ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.enforce_company_seat_limit();
DROP TRIGGER IF EXISTS protect_company_membership ON public.profiles;
CREATE TRIGGER protect_company_membership BEFORE UPDATE OF company_id ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.protect_company_membership();

DROP TRIGGER IF EXISTS capture_profile_gender ON auth.users;
CREATE TRIGGER capture_profile_gender AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.capture_profile_gender();
