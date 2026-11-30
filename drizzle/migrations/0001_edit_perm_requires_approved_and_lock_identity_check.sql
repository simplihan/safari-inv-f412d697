CREATE OR REPLACE FUNCTION public.has_edit_permission(_user_id uuid, _perm app_permission)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid() OR private.has_role(auth.uid(), 'admin'::app_role))
   AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id AND p.status = 'approved')
   AND EXISTS (SELECT 1 FROM public.user_permissions WHERE user_id = _user_id AND permission = _perm AND access_level = 'edit');
$function$;
REVOKE EXECUTE ON FUNCTION public.registration_identity_taken(text, text) FROM PUBLIC, anon, authenticated;