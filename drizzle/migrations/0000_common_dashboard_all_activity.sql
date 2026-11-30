CREATE OR REPLACE FUNCTION public.list_common_activity(_since timestamptz)
RETURNS SETOF public.break_logs
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT b.* FROM public.break_logs b
  WHERE auth.uid() IS NOT NULL
    AND private.is_approved(auth.uid())
    AND b.out_time >= GREATEST(_since, now() - interval '31 days')
  ORDER BY b.out_time DESC;
$$;
REVOKE ALL ON FUNCTION public.list_common_activity(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_common_activity(timestamptz) TO authenticated;