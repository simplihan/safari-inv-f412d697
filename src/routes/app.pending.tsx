import { friendlyError } from "@/lib/friendly-error";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, X, Mail, Phone, Copy } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { Navigate } from "@tanstack/react-router";
import { RegistrationSwitch } from "@/components/registration-switch";

export const Route = createFileRoute("/app/pending")({ component: Pending });

function Pending() {
  const { canManage, isAdmin, hasPermission } = useAuth();
  const allowed = canManage || hasPermission("view_pending");
  const canDecide = isAdmin;
  const [rows, setRows] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    const { data } = await supabase.from("profiles").select("*").eq("status", "pending").order("created_at", { ascending: false });
    setRows(data ?? []);
  };

  useEffect(() => {
    load();
    const ch = supabase.channel("pending").on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  if (!allowed) return <Navigate to="/app/dashboard" />;

  const decide = async (id: string, status: "approved" | "rejected") => {
    setBusyId(id);
    const { error } = await supabase.rpc("admin_review_access_request", { _user_id: id, _decision: status });
    setBusyId(null);
    if (error) return toast.error(friendlyError(error));
    toast.success(`User ${status}`);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Pending requests</h1>
        <p className="text-muted-foreground mt-1">{rows.length} awaiting your review</p>
      </div>
      <RegistrationSwitch />
      <div className="grid gap-3">
        {rows.map((r) => (
          <Card key={r.id} className="glass">
            <CardContent className="p-5 flex flex-col md:flex-row md:items-center gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold">{r.full_name}</h3>
                  <Badge variant="outline">Employee Number: {r.sgc_id ?? "—"}</Badge>
                  <Badge variant="secondary">{r.department ?? "—"}</Badge>
                  {(r.is_trial || r.requested_is_trial) && <Badge className="rounded-full gradient-primary border-0 text-primary-foreground">3-day trial requested</Badge>}
                  {!r.is_trial && !r.requested_is_trial && (r.selected_plan_id || r.requested_plan_id) && <Badge variant="outline" className="rounded-full">Plan requested: {r.selected_plan_name || r.selected_plan_id || r.requested_plan_id}</Badge>}
                </div>
                <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />{r.email}</span>
                  {r.mobile && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{r.mobile}</span>}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {(r.is_trial || r.requested_is_trial) ? <Badge variant="secondary">Amount: 0 QAR</Badge> : (r.selected_plan_id || r.requested_plan_id) ? <Badge variant="secondary">{new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(Number(r.payment_amount ?? 0))} QAR</Badge> : null}
                  {r.payment_method_name && <Badge variant="outline">Paid with: {r.payment_method_name}</Badge>}
                </div>
              </div>
              {canDecide && (
                <div className="flex flex-wrap items-center gap-2">
                  {!r.is_trial && !r.requested_is_trial && r.payment_transaction_id && <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">Transaction No. {r.payment_transaction_id}<Button type="button" size="icon" variant="ghost" className="h-6 w-6" aria-label="Copy payment transaction number" title="Copy payment transaction number" onClick={() => { void navigator.clipboard.writeText(r.payment_transaction_id).then(() => toast.success("Transaction number copied")).catch(() => toast.error("Unable to copy transaction number.")); }}><Copy className="h-3.5 w-3.5" /></Button></span>}
                  <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => decide(r.id, "rejected")}>
                    <X className="h-4 w-4 mr-1" /> Reject
                  </Button>
                  <Button size="sm" disabled={busyId === r.id} className="gradient-primary text-primary-foreground border-0" onClick={() => decide(r.id, "approved")}>
                    <Check className="h-4 w-4 mr-1" /> Approve
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground text-center py-12">No pending requests.</p>}
      </div>
    </div>
  );
}
