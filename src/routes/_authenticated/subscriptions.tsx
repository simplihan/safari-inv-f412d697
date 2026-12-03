import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { subscriptionOptions, qar } from "@/lib/subscriptions";
import { useQuery } from "@tanstack/react-query";
import { SubscriptionPlans } from "@/components/subscription-plans";
import { SubscriptionStatus } from "@/components/subscription-status";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/subscriptions")({
  head: () => ({ meta: [
    { title: "Subscriptions — Pulse Safari" },
    { name: "description", content: "Choose a QAR subscription plan and track your manual payment verification." },
    { property: "og:title", content: "Subscriptions — Pulse Safari" },
    { property: "og:description", content: "Monthly and yearly QAR plans with Ooredoo Money and UPI payment options." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: Subscriptions,
});

function Subscriptions() {
  const { user, isAdmin } = useAuth();
  const { data } = useQuery({ ...subscriptionOptions(user?.id ?? ""), enabled: !!user && !isAdmin });
  if (isAdmin) return <Navigate to="/payments-admin" />;
  return <div className="space-y-8">
    <div><h1 className="text-3xl font-bold">Subscriptions</h1><p className="text-muted-foreground mt-1">Qatar Riyal · QAR</p></div>
    <SubscriptionStatus />
    <SubscriptionPlans />
    <section className="space-y-4"><h2 className="text-xl font-semibold">Payment history</h2>
      {data?.requests.length ? <ul className="divide-y divide-border">{data.requests.map((request) => <li key={request.id} className="py-4 flex flex-wrap justify-between gap-3">
        <div className="min-w-0 space-y-1"><p className="font-medium break-words">{request.plan_name} · {qar(request.amount_qar)}</p><p className="text-sm text-muted-foreground break-all">Transaction ID: {request.transaction_id}</p><p className="text-sm text-muted-foreground">{request.payment_method === "upi" ? "UPI" : "Ooredoo Money"} · {new Date(request.created_at).toLocaleString()}</p>{request.admin_note && <p className="text-sm break-words">{request.admin_note}</p>}</div>
        <Badge variant={request.status === "rejected" ? "destructive" : "secondary"} className="self-start capitalize">{request.status}</Badge>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">No payment requests yet.</p>}
    </section>
  </div>;
}