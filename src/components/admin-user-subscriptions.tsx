import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Search, ShieldAlert, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { editUserPlanAndDate } from "@/lib/subscriptions";
import { isUnlimitedRecord } from "@/lib/unlimited";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { Database } from "@/integrations/supabase/types";

type Subscription = Database["public"]["Tables"]["user_subscriptions"]["Row"];
type Profile = Pick<Database["public"]["Tables"]["profiles"]["Row"], "id" | "full_name" | "email" | "sgc_id">;
type Plan = Pick<Database["public"]["Tables"]["subscription_plans"]["Row"], "id" | "name" | "duration_days" | "is_active">;
type PlanSnapshot = Database["public"]["Tables"]["user_subscription_plan_snapshots"]["Row"];

const localDateTime = (value: Date | string | null | undefined) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function AdminUserSubscriptions() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["admin-user-subscription-controls"],
    queryFn: async () => {
      const [profiles, subscriptions, plans, snapshots] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email, sgc_id").order("full_name"),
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

  const normalizedSearch = search.trim().toLowerCase();
  const filteredProfiles = query.data.profiles.filter((profile) =>
    !normalizedSearch
    || profile.full_name.toLowerCase().includes(normalizedSearch)
    || (profile.sgc_id ?? "").toLowerCase().includes(normalizedSearch)
  );

  return <section className="space-y-4">
    <div><h2 className="text-lg font-semibold tracking-tight">User subscription controls</h2><p className="text-sm text-muted-foreground">Choose the plan and exact validity date together. Existing active monthly and yearly plans cannot be shortened unless you explicitly switch plans.</p></div>
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by employee name or employee number..." aria-label="Search by employee name or employee number" className="pl-9 pr-10" />
        {search && <Button type="button" variant="ghost" size="icon" aria-label="Clear employee search" title="Clear search" onClick={() => setSearch("")} className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2"><X className="h-4 w-4" /></Button>}
      </div>
      {normalizedSearch && <Badge variant="secondary" className="w-fit shrink-0">{filteredProfiles.length} result{filteredProfiles.length === 1 ? "" : "s"}</Badge>}
    </div>
    {filteredProfiles.map((profile) => <UserSubscriptionCard
      key={profile.id}
      profile={profile}
      subscription={query.data.subscriptions.get(profile.id) ?? null}
      plans={query.data.plans}
      snapshot={query.data.snapshots.get(profile.id) ?? null}
      onChanged={refresh}
    />)}
    {filteredProfiles.length === 0 && <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{normalizedSearch ? "No matching employees found" : "No employees found."}</p>}
  </section>;
}

function UserSubscriptionCard({ profile, subscription, plans, snapshot, onChanged }: {
  profile: Profile; subscription: Subscription | null; plans: Plan[]; snapshot: PlanSnapshot | null; onChanged: () => Promise<void>;
}) {
  const [planId, setPlanId] = useState(subscription?.plan_id ?? plans[0]?.id ?? "trial");
  const initialExpiry = () => {
    if (isUnlimitedRecord(subscription) || subscription?.plan_id === "unlimited") return localDateTime("2099-12-31T23:59:59Z");
    if (subscription?.expires_at) return localDateTime(subscription.expires_at);
    const defaultDays = plans.find((plan) => plan.id === subscription?.plan_id)?.duration_days
      ?? (subscription?.plan_id === "trial" ? 3 : plans[0]?.duration_days);
    if (!defaultDays) return "";
    const date = new Date();
    date.setDate(date.getDate() + defaultDays);
    return localDateTime(date);
  };
  const [expiresAt, setExpiresAt] = useState(initialExpiry);
  const [busy, setBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  useEffect(() => {
    setPlanId(subscription?.plan_id ?? plans[0]?.id ?? "trial");
    setExpiresAt(initialExpiry());
  }, [subscription?.plan_id, subscription?.expires_at, subscription?.updated_at]);

  const currentPlan = plans.find((plan) => plan.id === subscription?.plan_id);
  const selectedPlan = plans.find((plan) => plan.id === planId);
  const selectedName = planId === "trial" ? "3-Day Trial"
    : snapshot?.plan_id === planId && subscription?.plan_id === planId ? snapshot.plan_name
    : selectedPlan?.name ?? planId;
  const expiry = subscription?.expires_at ? new Date(subscription.expires_at) : null;
  const isCurrent = subscription?.status === "active" && (isUnlimitedRecord(subscription) || (!!expiry && expiry.getTime() > Date.now()));
  const protectedActive = isCurrent && ["monthly", "yearly"].includes(subscription?.plan_id ?? "");
  const currentName = subscription?.plan_id === "unlimited" ? "Unlimited"
    : snapshot && snapshot.plan_id === subscription?.plan_id
    ? snapshot.plan_name
    : currentPlan?.name ?? subscription?.plan_id ?? "No plan";

  const selectPlan = (nextId: string) => {
    setPlanId(nextId);
    if (nextId === "unlimited") { setExpiresAt(localDateTime("2099-12-31T23:59:59Z")); return; }
    const days = nextId === "trial" ? 3 : plans.find((plan) => plan.id === nextId)?.duration_days;
    if (!days) return;
    const existing = subscription?.expires_at ? new Date(subscription.expires_at) : null;
    const base = existing && existing.getTime() > Date.now() ? existing : new Date();
    base.setDate(base.getDate() + days);
    setExpiresAt(localDateTime(base));
  };

  const save = async () => {
    if (!planId) return toast.error("Choose a plan.");
    if (planId === "unlimited") {
      setBusy(true);
      const { error } = await supabase.rpc("set_unlimited_subscription", { _user_id: profile.id, _enabled: true });
      setBusy(false);
      if (error) return toast.error(error.message || "Unable to grant unlimited access.");
      toast.success("Unlimited access granted through 2099.");
      setPlanId("unlimited");
      setExpiresAt(localDateTime("2099-12-31T23:59:59Z"));
      await onChanged();
      return;
    }
    if (!expiresAt) return toast.error("Set an expiry date and time.");
    if (planId === subscription?.plan_id && protectedActive && expiresAt && new Date(expiresAt).getTime() < (expiry?.getTime() ?? 0)) {
      return toast.error("This active plan cannot be shortened while keeping the same plan. Choose a different plan to explicitly change it.");
    }
    setBusy(true);
    const result = await editUserPlanAndDate({
      userId: profile.id,
      planId,
      planName: selectedName,
      expiresAt: planId === "unlimited" ? null : new Date(expiresAt).toISOString(),
    });
    setBusy(false);
    if (result.error) return toast.error(result.error);
    if (!result.data) return toast.error("The plan update returned no subscription record.");
    toast.success("Plan and validity date updated.");
    setPlanId(result.data.plan_id);
    setExpiresAt(localDateTime(result.data.expires_at));
    await onChanged();
  };

  const quickAdd = (days: number) => {
    const selectedDate = expiresAt ? new Date(expiresAt) : null;
    const currentDate = expiry && expiry.getTime() > Date.now() ? expiry : null;
    const base = selectedDate ?? currentDate ?? new Date();
    base.setDate(base.getDate() + days);
    setExpiresAt(localDateTime(base));
  };

  const revoke = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_manage_user_subscription", {
      _user_id: profile.id, _action: "revoke", _extend_days: null,
      _new_expires_at: null, _plan_id: null, _force_revoke: protectedActive,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Subscription revoked.");
    setConfirmRevoke(false);
    await onChanged();
  };

  return <article className="glass min-w-0 space-y-4 rounded-2xl p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></span><div className="min-w-0"><h3 className="break-words font-semibold">{profile.full_name || "Unnamed user"}</h3><p className="break-all text-sm text-muted-foreground">{profile.email}</p></div></div>
      <Badge variant={isCurrent ? "default" : "secondary"} className="rounded-full">{currentName}{subscription?.status === "active" && !isCurrent ? " · Expired" : ""}</Badge>
    </div>
    <p className="text-xs text-muted-foreground">{isUnlimitedRecord(subscription) ? "Unlimited access · Subscription expiry 2099-12-31 23:59:59 UTC" : expiry ? `Valid until ${expiry.toLocaleString()}` : "No expiry date set"}{snapshot?.plan_id === subscription?.plan_id && isCurrent ? " · Existing plan details preserved" : ""}</p>

    <div className="grid gap-4 border-t border-border pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.8fr)]">
      <div className="space-y-3">
        <div><Label>Plan</Label><Select value={planId} onValueChange={selectPlan}><SelectTrigger className="mt-1"><SelectValue placeholder="Choose a plan" /></SelectTrigger><SelectContent>
          {plans.map((plan) => <SelectItem key={plan.id} value={plan.id}>{plan.name}{!plan.is_active ? " · Inactive / grandfathered" : ""}</SelectItem>)}
          <SelectItem value="unlimited">Unlimited</SelectItem>
          <SelectItem value="trial">3-Day Trial</SelectItem>
          {!plans.some((plan) => plan.id === subscription?.plan_id) && subscription?.plan_id && subscription.plan_id !== "trial" && <SelectItem value={subscription.plan_id}>{snapshot?.plan_name ?? subscription.plan_id} · Existing plan</SelectItem>}
        </SelectContent></Select></div>
        <div><Label htmlFor={`expires-${profile.id}`}>Expires on / Valid until</Label><Input id={`expires-${profile.id}`} type="datetime-local" className="mt-1" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></div>
      </div>
      <div className="flex flex-col justify-end gap-3">
        <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => quickAdd(7)}>+7 days</Button><Button type="button" size="sm" variant="outline" onClick={() => quickAdd(30)}>+30 days</Button><Button type="button" size="sm" variant="outline" onClick={() => quickAdd(365)}>+365 days</Button></div>
        <Button onClick={() => void save()} disabled={busy || !planId} className="gradient-primary border-0 text-primary-foreground"><CalendarClock className="mr-2 h-4 w-4" />Save plan and validity</Button>
      </div>
    </div>
    <div className="flex justify-end border-t border-border pt-3">
      <Button size="sm" variant="destructive" onClick={() => setConfirmRevoke(true)} disabled={busy || !subscription}><ShieldAlert className="mr-1 h-4 w-4" />{protectedActive ? "Force Revoke Active Plan" : "Revoke plan"}</Button>
    </div>
    <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{protectedActive ? "Force revoke active plan?" : "Revoke this plan?"}</AlertDialogTitle>
          <AlertDialogDescription>{protectedActive
            ? `${profile.full_name || profile.email} has active ${currentName} validity until ${expiry?.toLocaleString()}. This override ends access immediately.`
            : `This will cancel ${currentName} for ${profile.full_name || profile.email}.`}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep plan</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void revoke(); }}>{protectedActive ? "Force revoke active plan" : "Confirm revoke"}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </article>;
}
