-- Recognize company-level managers/admins for same-company staff visibility.
CREATE OR REPLACE FUNCTION public.is_company_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.companies c ON c.id = p.company_id
    WHERE p.id = _user_id
      AND c.status = 'active'
      AND (c.expires_at IS NULL OR c.expires_at > now())
      AND (
        c.admin_user_id = p.id
        OR c.manager_user_id = p.id
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = p.id AND ur.role::text IN ('company_admin', 'manager')
        )
      )
  );
$function$;

DROP POLICY IF EXISTS user_roles_company_admin_read ON public.user_roles;
CREATE POLICY user_roles_company_admin_read ON public.user_roles FOR SELECT TO authenticated
USING (
  public.is_company_admin(auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.profiles caller
    JOIN public.profiles target ON target.id = user_roles.user_id
    WHERE caller.id = auth.uid() AND caller.company_id = target.company_id
  )
);
