CREATE OR REPLACE FUNCTION public.admin_update_break_log(
  _break_id uuid,
  _out_time timestamptz,
  _in_time timestamptz,
  _reason public.break_reason DEFAULT NULL,
  _remarks text DEFAULT NULL
)
RETURNS public.break_logs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  updated_row public.break_logs;
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can edit break logs.' USING ERRCODE = '42501';
  END IF;

  IF _out_time IS NULL THEN
    RAISE EXCEPTION 'Out time is required.' USING ERRCODE = '22023';
  END IF;

  IF _in_time IS NOT NULL AND _in_time < _out_time THEN
    RAISE EXCEPTION 'In time must be at or after out time.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.break_logs
  SET out_time = _out_time,
      in_time = _in_time,
      reason = COALESCE(_reason, reason),
      remarks = _remarks,
      duration_minutes = CASE
        WHEN _in_time IS NOT NULL THEN GREATEST(
          0,
          ROUND(EXTRACT(EPOCH FROM (_in_time - _out_time)) / 60.0)::int
        )
        ELSE NULL
      END,
      status = CASE WHEN _in_time IS NOT NULL THEN 'in' ELSE 'out' END
  WHERE id = _break_id
  RETURNING * INTO updated_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Break log not found.' USING ERRCODE = 'P0002';
  END IF;

  RETURN updated_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_break_log(
  uuid, timestamptz, timestamptz, public.break_reason, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_break_log(
  uuid, timestamptz, timestamptz, public.break_reason, text
) TO authenticated, service_role;
