import { Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { evaluateSubscription } from "@/lib/unlimited";

export function SubscriptionGate({ children }: { children: ReactNode }) {
  const { user, isAdmin } = useAuth();
  const query = useQuery({ queryKey: ["subscriptions", "access", user?.id], enabled: !!user && !isAdmin,
    queryFn: async () => {
      const [profileResult, subscriptionResult, trialResult] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user!.id).maybeSingle(),
        supabase.from("user_subscriptions").select("*").eq("user_id", user!.id).maybeSingle(),
        supabase.from("subscription_trials").select("expires_at").eq("user_id", user!.id).maybeSingle(),
      ]);
      if (profileResult.error || subscriptionResult.error || trialResult.error) throw new Error("Unable to check plan access.");
      const profileRow = profileResult.data as (Record<string, unknown> & { company_id?: string | null }) | null;
      const companyRow = profileRow?.company_id
        ? (await supabase.from("companies").select("*").eq("id", profileRow.company_id).maybeSingle()).data
        : null;
      return evaluateSubscription(subscriptionResult.data, {
        user: profileRow,
        company: companyRow,
        trialEndsAt: trialResult.data?.expires_at ?? null,
      }).isActive;
    }, staleTime: 0, refetchInterval: 1000, refetchOnWindowFocus: true,
  });
  if (isAdmin) return children;
  if (query.isPending) return <p className="p-6 text-muted-foreground">Checking access…</p>;
  if (query.isError) return <div className="p-6 space-y-3"><p>Unable to check your plan.</p><Button variant="outline" onClick={() => query.refetch()}>Retry</Button></div>;
  if (!query.data) return <Navigate to="/subscriptions" replace />;
  return children;
}