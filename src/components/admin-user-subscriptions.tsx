import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ShieldAlert, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { Database } from "@/integrations/supabase/types";

type Subscription = Database["public"]["Tables"]["user_subscriptions"]["Row"];
type Profile = Pick<Database["public"]["Tables"]["profiles"]["Row"], "id" | "full_name" | "email">;
type Plan = Pick<Database["public"]["Tables"]["subscription_plans"]["Row"], "id" | "name" | "duration_days" | "is_active">;
type PlanSnapshot = Database["public"]["Tables"]["user_subscription_plan_snapshots"]["Row"];

export function AdminUserSubscriptions() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-user-subscription-controls"],
    queryFn: async () => {
      const [profiles, subscriptions, plans, snapshots] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email").order("full_name"),
        supabase.from("user_subscriptions").select("*"),
        supabase.from("subscription_plans").select("id, name, duration_days, is_active").order("duration_days"),
        supabase.from("user_subscription_plan_snapshots").select("*"),
      ]);
      for (const result of [profiles, subscriptions, plans, snapshots]) if (result.error) throw result.error;
      return {
        profiles: profiles.data ?? [],
        subscriptions: new Map((subscriptions.data ?? []).map((row) => [row.user_id, row])),
        plans: plans.data ?? [],
        snapshots: new Map((snapshots.data ?? []).map((row) => [row.user_id, row])),
      };
    },
    refetchInterval: 20_000,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-user-subscription-controls"] }),
      queryClient.invalidateQueries({ queryKey: ["staff-current-plans"] }),
      queryClient.invalidateQueries({ queryKey: ["subscriptions"] }),
    ]);
  };

  if (query.isPending) return <p className="py-8 text-center text-sm text-muted-foreground">Loading user subscriptions…</p>;
  if (query.isError) return <div className="glass rounded-xl p-5 text-sm text-destructive">Unable to load subscription controls. Confirm admin access and retry.<Button className="ml-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>;

  return <section className="space-y-4">
    <div><h2 className="text-lg font-semibold tracking-tight">User subscription controls</h2><p className="text-sm text-muted-foreground">Extend remaining validity, assign an active plan, or revoke access with active-plan protection.</p></div>
    {query.data.profiles.map((profile) => <UserSubscriptionCard
      key={profile.id}
      profile={profile}
      subscription={query.data.subscriptions.get(profile.id) ?? null}
      plans={query.data.plans}
      snapshot={query.data.snapshots.get(profile.id) ?? null}
      onChanged={refresh}
    />)}
  </section>;
}

function UserSubscriptionCard({ profile, subscription, plans, snapshot, onChanged }: {
  profile: Profile; subscription: Subscription | null; plans: Plan[]; snapshot: PlanSnapshot | null; onChanged: () => Promise<void>;
}) {
  const activePlans = plans.filter((plan) => plan.is_active);
  const [days, setDays] = useState("30");
  const [extendDate, setExtendDate] = useState("");
  const [planId, setPlanId] = useState(activePlans[0]?.id ?? "");
  const [assignDate, setAssignDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const expiry = subscription?.expires_at ? new Date(subscription.expires_at) : null;
  const isCurrent = subscription?.status === "active" && (subscription.plan_id === "unlimited" || (!!expiry && expiry.getTime() > Date.now()));
  const protectedActive = isCurrent && ["monthly", "yearly"].includes(subscription?.plan_id ?? "");
  const currentName = snapshot && snapshot.plan_id === subscription?.plan_id
    ? snapshot.plan_name
    : plans.find((plan) => plan.id === subscription?.plan_id)?.name ?? subscription?.plan_id ?? "No plan";

  const call = async (action: "extend" | "assign" | "revoke", options: { extendDays?: number; expiresAt?: string; planId?: string; force?: boolean } = {}) => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_manage_user_subscription", {
      _user_id: profile.id,
      _action: action,
      _extend_days: options.extendDays ?? null,
      _new_expires_at: options.expiresAt ?? null,
      _plan_id: options.planId ?? null,
      _force_revoke: options.force ?? false,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return false; }
    toast.success(action === "extend" ? "Validity extended" : action === "assign" ? "Plan assigned" : "Subscription revoked");
    await onChanged();
    return true;
  };

  const toIso = (value: string) => value ? new Date(value).toISOString() : undefined;
  const extend = async () => {
    if (!subscription) return toast.error("Assign a plan before extending validity.");
    if (!extendDate && (!Number.isInteger(Number(days)) || Number(days) < 1 || Number(days) > 36500)) return toast.error("Enter a number of days from 1 to 36500.");
    if (await call("extend", extendDate ? { expiresAt: toIso(extendDate) } : { extendDays: Number(days) })) setExtendDate("");
  };
  const assign = async () => {
    if (!planId) return toast.error("Choose an active plan.");
    if (await call("assign", { planId, expiresAt: toIso(assignDate) })) setAssignDate("");
  };
  const revoke = async () => {
    if (await call("revoke", { force: protectedActive })) setConfirmRevoke(false);
  };

  return <article className="glass min-w-0 space-y-4 rounded-2xl p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></span><div className="min-w-0"><h3 className="break-words font-semibold">{profile.full_name || "Unnamed user"}</h3><p className="break-all text-sm text-muted-foreground">{profile.email}</p></div></div>
      <Badge variant={isCurrent ? "default" : "secondary"} className="rounded-full">{currentName}{subscription?.status === "active" && !isCurrent ? " · Expired" : ""}</Badge>
    </div>
      <p className="text-xs text-muted-foreground">{subscription?.plan_id === "unlimited" && subscription.status === "active" ? "No expiry date set · Unlimited access" : expiry ? `Valid until ${expiry.toLocaleString()}` : "No expiry date set"}{snapshot?.plan_id === subscription?.plan_id && isCurrent ? " · Existing plan details preserved" : ""}</p>
    <div className="grid gap-4 border-t border-border pt-4 xl:grid-cols-2">
      <div className="space-y-2 rounded-xl border border-border bg-background/30 p-3">
        <Label>Extend validity</Label>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-28"><Label className="text-xs text-muted-foreground">Add days</Label><Input type="number" min="1" max="36500" value={days} onChange={(event) => setDays(event.target.value)} /></div>
          <span className="pb-2 text-xs text-muted-foreground">or set exact expiry</span>
          <Input aria-label="Exact extension expiry" type="datetime-local" className="min-w-44 flex-1" value={extendDate} onChange={(event) => setExtendDate(event.target.value)} />
          <Button size="sm" onClick={() => void extend()} disabled={busy || !subscription || subscription.plan_id === "unlimited"}><CalendarClock className="mr-1 h-4 w-4" />Extend</Button>
        </div>
        <p className="text-xs text-muted-foreground">Days extend from the later of today or their current expiry.</p>
      </div>
      <div className="space-y-2 rounded-xl border border-border bg-background/30 p-3">
        <Label>Assign or change plan</Label>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1"><Label className="text-xs text-muted-foreground">Active plan</Label><Select value={planId} onValueChange={setPlanId}><SelectTrigger><SelectValue placeholder="Choose a plan" /></SelectTrigger><SelectContent>{activePlans.map((plan) => <SelectItem key={plan.id} value={plan.id}>{plan.name} · {plan.duration_days} days</SelectItem>)}</SelectContent></Select></div>
          <Input aria-label="Custom plan expiry" type="datetime-local" className="min-w-44 flex-1" value={assignDate} onChange={(event) => setAssignDate(event.target.value)} />
          <Button size="sm" onClick={() => void assign()} disabled={busy || !activePlans.length}>Assign</Button>
        </div>
        <p className="text-xs text-muted-foreground">Leave custom expiry empty to use the plan duration. Remaining valid time is preserved.</p>
      </div>
    </div>
    <div className="flex justify-end border-t border-border pt-3">
      <Button size="sm" variant="destructive" onClick={() => setConfirmRevoke(true)} disabled={busy || !subscription}><ShieldAlert className="mr-1 h-4 w-4" />{protectedActive ? "Force Revoke Active Plan" : "Revoke plan"}</Button>
    </div>
    <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{protectedActive ? "Force revoke active plan?" : "Revoke this plan?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {protectedActive
              ? `${profile.full_name || profile.email} has active ${currentName} validity until ${expiry?.toLocaleString()}. This override ends access immediately.`
              : `This will cancel ${currentName} for ${profile.full_name || profile.email}.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep plan</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void revoke(); }}>{protectedActive ? "Force revoke active plan" : "Confirm revoke"}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </article>;
}
