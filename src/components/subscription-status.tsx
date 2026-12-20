import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock, CreditCard, CheckCircle2, Infinity as InfinityIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { subscriptionOptions, evaluateSubscription, isUnlimitedSubscription, featuresOf, qar } from "@/lib/subscriptions";

export function SubscriptionStatus() {
  const { user, isAdmin } = useAuth();
  const query = useQuery({ ...subscriptionOptions(user?.id ?? ""), enabled: !!user && !isAdmin });
  if (!user || isAdmin) return null;
  const pending = query.data?.requests.find((r) => r.status === "pending");
  const subscription = query.data?.subscription ?? null;
  const evaluated = evaluateSubscription(subscription, {
    user: query.data?.profile,
    company: query.data?.company,
    trialEndsAt: query.data?.trial?.expires_at ?? null,
  });
  const unlimited = evaluated.status === "unlimited" || isUnlimitedSubscription(subscription);
  const active = evaluated.isActive;
  const latest = query.data?.requests[0];
  const savedPlan = query.data?.planSnapshot;
  const entitledPlan = subscription ? query.data?.plans.find((plan) => plan.id === subscription.plan_id) : undefined;
  const currentPlanName = savedPlan && savedPlan.plan_id === subscription?.plan_id
    ? savedPlan.plan_name
    : entitledPlan?.name ?? subscription?.plan_id;
  const currentFeatures = savedPlan && savedPlan.plan_id === subscription?.plan_id && Array.isArray(savedPlan.plan_features)
    ? savedPlan.plan_features.filter((feature): feature is string => typeof feature === "string")
    : entitledPlan ? featuresOf(entitledPlan) : [];
  return (
    <section aria-label="Subscription status" className="border border-border rounded-lg glass p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        {unlimited ? <InfinityIcon className="h-5 w-5 shrink-0 text-success mt-1" /> : pending ? <Clock className="h-5 w-5 shrink-0 text-warning mt-1" /> : active ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success mt-1" /> : <CreditCard className="h-5 w-5 shrink-0 text-primary mt-1" />}
        <div className="space-y-1 min-w-0">
          <h2 className="font-semibold">{unlimited ? "Unlimited access" : pending ? "Payment Pending Verification" : active ? "Subscription active" : "Subscription"}</h2>
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : query.isError ? <Button size="sm" variant="outline" onClick={() => query.refetch()}>Retry subscription status</Button> : unlimited ? <p className="text-sm text-muted-foreground">No payment or expiry date required.</p> : pending ? <>
            <p className="text-sm text-muted-foreground">Usually approved within 15–30 minutes</p>
            <p className="text-sm break-all">{pending.plan_name} · {qar(pending.amount_qar)} · Transaction ID: {pending.transaction_id}</p>
          </> : active && subscription?.expires_at ? <><p className="text-sm text-muted-foreground">{currentPlanName} · Valid until {new Date(subscription.expires_at).toLocaleString()}</p>{currentFeatures.length > 0 && <ul className="mt-2 list-inside list-disc text-xs text-muted-foreground">{currentFeatures.map((feature) => <li key={feature}>{feature}</li>)}</ul>}</> : evaluated.isTrial ? <p className="text-sm text-muted-foreground">3-day trial active · {query.data?.trial?.expires_at ? `Valid until ${new Date(query.data.trial.expires_at).toLocaleString()}` : ""}</p> : latest?.status === "rejected" ? <p className="text-sm text-destructive break-words">Payment rejected{latest.admin_note ? `: ${latest.admin_note}` : ". You can submit a new payment."}</p> : <p className="text-sm text-muted-foreground">{subscription ? "Subscription expired" : "No active subscription"}</p>}
        </div>
      </div>
      <Button asChild variant="outline"><Link to="/subscriptions"><CreditCard className="h-4 w-4 mr-2" />{pending ? "View payment" : "Plans & payments"}</Link></Button>
    </section>
  );
}
