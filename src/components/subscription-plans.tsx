import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, CreditCard } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { SubscriptionCheckout } from "@/components/subscription-checkout";
import { subscriptionOptions, featuresOf, qar } from "@/lib/subscriptions";

export function SubscriptionPlans() {
  const { user } = useAuth();
  const query = useQuery({ ...subscriptionOptions(user?.id ?? ""), enabled: !!user });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const plans = query.data?.plans.filter((plan) => plan.is_active) ?? [];
  const selected = plans.find((plan) => plan.id === selectedId);
  const pending = !!query.data?.requests.some((r) => r.status === "pending");
  if (query.isPending) return <p className="text-muted-foreground py-6">Loading plans…</p>;
  if (query.isError) return <div role="alert" className="space-y-3"><p>Unable to load plans.</p><Button variant="outline" onClick={() => query.refetch()}>Retry</Button></div>;
  return <>
    <div className="grid md:grid-cols-2 gap-5">
      {plans.map((plan) => <article key={plan.id} className="rounded-lg border border-border bg-popover text-popover-foreground shadow-sm p-6 flex flex-col gap-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold break-words">{plan.name}</h2>{plan.badge_text && <Badge className="shrink-0">{plan.badge_text}</Badge>}</div>
        <div><p className="text-3xl font-bold tabular-nums">{qar(plan.price_qar)}</p><p className="text-sm text-muted-foreground mt-1">{plan.duration_days} days</p></div>
        {plan.description && <p className="text-sm text-muted-foreground break-words">{plan.description}</p>}
        <ul className="space-y-3 flex-1">{featuresOf(plan).map((feature, i) => <li key={i} className="flex items-start gap-2 text-sm"><Check className="h-4 w-4 text-success shrink-0 mt-0.5" /><span className="break-words min-w-0">{feature}</span></li>)}</ul>
        <Button disabled={pending} onClick={() => setSelectedId(plan.id)}><CreditCard className="h-4 w-4 mr-2" />{pending ? "Payment pending" : "Subscribe"}</Button>
      </article>)}
    </div>
    {plans.length === 0 && <p className="text-muted-foreground">No subscription plans are currently available.</p>}
    {selected && query.data && <SubscriptionCheckout key={selected.id} plan={selected} plans={plans} methods={query.data.paymentMethods} onPlanChange={setSelectedId} pending={pending} onClose={() => setSelectedId(null)} />}
  </>;
}

export function UpgradeDialog() {
  const [open, setOpen] = useState(false);
  return <><Button variant="outline" size="sm" onClick={() => setOpen(true)}><CreditCard className="h-4 w-4 mr-2" />Upgrade</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-3xl w-[calc(100%-2rem)] max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Subscription plans</DialogTitle><DialogDescription>Plans priced in Qatar Riyal (QAR).</DialogDescription></DialogHeader>
      <SubscriptionPlans />
    </DialogContent></Dialog>
  </>;
}