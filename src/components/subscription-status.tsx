import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock, CreditCard, CheckCircle2, Infinity as InfinityIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { subscriptionOptions, isSubscriptionActive, isUnlimitedSubscription, qar } from "@/lib/subscriptions";

export function SubscriptionStatus() {
  const { user, isAdmin } = useAuth();
  const query = useQuery({ ...subscriptionOptions(user?.id ?? ""), enabled: !!user && !isAdmin });
  if (!user || isAdmin) return null;
  const pending = query.data?.requests.find((r) => r.status === "pending");
  const subscription = query.data?.subscription ?? null;
  const unlimited = isUnlimitedSubscription(subscription);
  const active = isSubscriptionActive(subscription);
  const latest = query.data?.requests[0];
  return (
    <section aria-label="Subscription status" className="border border-border rounded-lg glass p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        {unlimited ? <InfinityIcon className="h-5 w-5 shrink-0 text-success mt-1" /> : pending ? <Clock className="h-5 w-5 shrink-0 text-warning mt-1" /> : active ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success mt-1" /> : <CreditCard className="h-5 w-5 shrink-0 text-primary mt-1" />}
        <div className="space-y-1 min-w-0">
          <h2 className="font-semibold">{unlimited ? "Unlimited access" : pending ? "Payment Pending Verification" : active ? "Subscription active" : "Subscription"}</h2>
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : query.isError ? <Button size="sm" variant="outline" onClick={() => query.refetch()}>Retry subscription status</Button> : unlimited ? <p className="text-sm text-muted-foreground">No payment or expiry date required.</p> : pending ? <>
            <p className="text-sm text-muted-foreground">Usually approved within 15–30 minutes</p>
            <p className="text-sm break-all">{pending.plan_name} · {qar(pending.amount_qar)} · Transaction ID: {pending.transaction_id}</p>
          </> : active && subscription?.expires_at ? <p className="text-sm text-muted-foreground">Valid until {new Date(subscription.expires_at).toLocaleString()}</p> : latest?.status === "rejected" ? <p className="text-sm text-destructive break-words">Payment rejected{latest.admin_note ? `: ${latest.admin_note}` : ". You can submit a new payment."}</p> : <p className="text-sm text-muted-foreground">{subscription ? "Subscription expired" : "No active subscription"}</p>}
        </div>
      </div>
      <Button asChild variant="outline"><Link to="/subscriptions"><CreditCard className="h-4 w-4 mr-2" />{pending ? "View payment" : "Plans & payments"}</Link></Button>
    </section>
  );
}
