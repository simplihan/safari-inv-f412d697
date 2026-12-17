import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pause, UserCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useRegistrationStatus } from "@/hooks/use-registration-status";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function RegistrationSwitch() {
  const { isAdmin } = useAuth();
  const query = useRegistrationStatus();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (!isAdmin) return null;

  const enabled = query.data === true;
  return (
    <section aria-labelledby="registration-enabled-title" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/15 bg-primary/5 px-4 py-3 shadow-sm sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          {enabled ? <UserCheck className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
        </div>
        <div className="min-w-0">
          <h2 id="registration-enabled-title" className="font-semibold text-foreground">New access requests</h2>
          <p className="text-sm text-muted-foreground">
            {query.isPending ? "Checking registration status?" : enabled ? "Allow new staff registration requests" : "New registrations paused"}
          </p>
        </div>
      </div>
      {query.isError ? (
        <Button variant="outline" onClick={() => query.refetch()}>Retry</Button>
      ) : (
        <div className="flex shrink-0 items-center gap-3">
          <Badge variant={enabled ? "default" : "secondary"} className="rounded-full px-3">
            {query.isPending ? "Loading" : enabled ? "Open" : "Paused"}
          </Badge>
          <Switch
            id="registration-enabled"
            aria-label="Allow new access requests"
            checked={enabled}
            disabled={busy || query.isPending}
            onCheckedChange={async (nextEnabled) => {
              setBusy(true);
              const { error } = await supabase.rpc("set_registration_enabled", { _enabled: nextEnabled });
              setBusy(false);
              if (error) toast.error("Unable to change registration status.");
              else {
                await qc.invalidateQueries({ queryKey: ["registration-status"] });
                toast.success(nextEnabled ? "Access requests resumed" : "Access requests paused");
              }
            }}
          />
        </div>
      )}
    </section>
  );
}
