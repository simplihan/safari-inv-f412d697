import { Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export function SubscriptionGate({ children }: { children: ReactNode }) {
  const { user, isAdmin } = useAuth();
  const query = useQuery({ queryKey: ["subscriptions", "access", user?.id], enabled: !!user && !isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("has_app_access");
      if (error) throw new Error("Unable to check plan access.");
      return data === true;
    }, staleTime: 0, refetchInterval: 1000, refetchOnWindowFocus: true,
  });
  if (isAdmin) return children;
  if (query.isPending) return <p className="p-6 text-muted-foreground">Checking access…</p>;
  if (query.isError) return <div className="p-6 space-y-3"><p>Unable to check your plan.</p><Button variant="outline" onClick={() => query.refetch()}>Retry</Button></div>;
  if (!query.data) return <Navigate to="/subscriptions" replace />;
  return children;
}