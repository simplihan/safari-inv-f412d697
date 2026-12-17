import { createFileRoute, Navigate, Outlet, redirect, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/login" });
  },
  component: SubscriptionLayout,
});

function SubscriptionLayout() {
  const { loading, profile, user, isAdmin } = useAuth();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const access = useQuery({
    queryKey: ["app-access", user?.id],
    enabled: !!user && !loading && profile?.status === "approved" && !isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("has_app_access");
      if (error) throw error;
      return data === true;
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  if (loading || !profile) return <p className="p-6 text-muted-foreground">Loading…</p>;
  if (profile.status !== "approved") return <p className="p-6 text-muted-foreground">Your account does not have access.</p>;
  if (!isAdmin && access.isPending) return <p className="p-6 text-muted-foreground">Checking subscription access…</p>;
  if (!isAdmin && access.isError) return <p className="p-6 text-destructive">Unable to verify access right now. Refresh the page or try again shortly.</p>;
  if (!isAdmin && access.data === false && path !== "/subscriptions") {
    return <Navigate to="/subscriptions" replace />;
  }
  return <AppShell><Outlet /></AppShell>;
}
