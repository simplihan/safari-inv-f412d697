import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useRegistrationStatus } from "@/hooks/use-registration-status";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export function RegistrationSwitch() {
  const { isAdmin } = useAuth();
  const query = useRegistrationStatus();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (!isAdmin) return null;
  return <section className="flex flex-wrap items-center justify-between gap-4 border-y border-border py-4">
    <Label htmlFor="registration-enabled" className="font-semibold">New access requests</Label>
    {query.isError ? <Button variant="outline" onClick={() => query.refetch()}>Retry</Button> : <div className="flex items-center gap-3">
      <Badge variant={query.data ? "default" : "secondary"}>{query.isPending ? "Loading…" : query.data ? "ON" : "OFF"}</Badge>
      <Switch id="registration-enabled" aria-label="Allow new access requests" checked={query.data ?? false} disabled={busy || query.isPending} onCheckedChange={async (enabled) => {
        setBusy(true);
        const { error } = await supabase.rpc("set_registration_enabled", { _enabled: enabled });
        setBusy(false);
        if (error) toast.error("Unable to change registration status.");
        else { await qc.invalidateQueries({ queryKey: ["registration-status"] }); toast.success(enabled ? "Access requests resumed" : "Access requests paused"); }
      }} />
    </div>}
  </section>;
}