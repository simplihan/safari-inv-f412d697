import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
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
  const { loading, profile } = useAuth();
  if (loading || !profile) return <p className="p-6 text-muted-foreground">Loading…</p>;
  if (profile.status !== "approved") return <p className="p-6 text-muted-foreground">Your account does not have access.</p>;
  return <AppShell><Outlet /></AppShell>;
}