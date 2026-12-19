import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check, Copy, CreditCard, Plus } from "lucide-react";
import { CouponsAdmin, PaymentMethodsAdmin } from "@/components/billing-management";
import { CorporateInquiriesAdmin } from "@/components/corporate-inquiries-admin";
import { AdminUserSubscriptions } from "@/components/admin-user-subscriptions";
import {
  type Plan, featuresOf, planSchema, qar, paymentAdminOptions,
  paymentImageUrl, paymentError,
} from "@/lib/subscriptions";

export const Route = createFileRoute("/_authenticated/payments-admin")({
  head: () => ({ meta: [
    { title: "Subscriptions & Payments — Break Pulse" },
    { name: "description", content: "Manage Break Pulse subscription plans, coupons, payment accounts and payment verification." },
    { property: "og:title", content: "Subscriptions & Payments — Break Pulse" },
    { property: "og:description", content: "Manage Break Pulse plans, coupons and manual payments in QAR." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: PaymentsAdmin,
});

function PaymentsAdmin() {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <p className="rounded-xl border border-border bg-card/70 p-4 text-muted-foreground">Only admins can manage subscriptions and payments.</p>;
  return <div className="space-y-6">
    <header className="glass-strong flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
      <div><h1 className="text-2xl font-bold tracking-tight md:text-3xl">Subscriptions & Payments</h1><p className="mt-1 text-sm text-muted-foreground">Plans, payment accounts and verification queue (QAR)</p></div>
      <Badge variant="secondary" className="w-fit gap-2 rounded-full px-3 py-1"><CreditCard className="h-3.5 w-3.5" /> Admin billing</Badge>
    </header>
    <Tabs defaultValue="queue">
      <TabsList className="glass h-auto w-full flex-wrap justify-start gap-1 rounded-xl p-1 sm:w-fit"><TabsTrigger value="queue">Verification queue</TabsTrigger><TabsTrigger value="plans">Plans</TabsTrigger><TabsTrigger value="users">User plans</TabsTrigger><TabsTrigger value="accounts">QR & accounts</TabsTrigger><TabsTrigger value="coupons">Coupons</TabsTrigger><TabsTrigger value="corporate">Corporate inquiries</TabsTrigger></TabsList>
      <TabsContent value="queue" className="mt-5"><Queue /></TabsContent>
      <TabsContent value="plans" className="mt-5"><Plans /></TabsContent>
      <TabsContent value="users" className="mt-5"><AdminUserSubscriptions /></TabsContent>
      <TabsContent value="accounts" className="mt-5"><PaymentMethodsAdmin /></TabsContent>
      <TabsContent value="coupons" className="mt-5"><CouponsAdmin /></TabsContent>
      <TabsContent value="corporate" className="mt-5"><CorporateInquiriesAdmin /></TabsContent>
    </Tabs>
  </div>;
}

function Plans() {
  const [adding, setAdding] = useState(false);
  const { data, refetch } = useQuery({ queryKey: ["subscriptions", "admin-plans"], queryFn: async () => {
    const { data, error } = await supabase.from("subscription_plans").select("*").order("duration_days");
    if (error) throw error; return data;
  } });
  const saved = () => { setAdding(false); void refetch(); };
  const blank: Plan = { id: "", name: "", description: "", price_qar: 1, duration_days: 30, badge_text: null, features: [], is_active: true, updated_at: "" };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold tracking-tight">Subscription plans</h2><p className="text-sm text-muted-foreground">Set pricing, duration and included features.</p></div><Button variant="outline" onClick={() => setAdding(true)} disabled={adding}><Plus className="h-4 w-4 mr-2" />Add new plan</Button></div>
    <div className="grid gap-4 md:grid-cols-2">{adding && <PlanEditor plan={blank} onSaved={saved} onCancel={() => setAdding(false)} />}{data?.map((p) => <PlanEditor key={JSON.stringify(p)} plan={p} onSaved={saved} />)}</div>
  </div>;
}

function PlanEditor({ plan, onSaved, onCancel }: { plan: Plan; onSaved: () => void; onCancel?: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: plan.name, description: plan.description, price_qar: String(plan.price_qar), duration_days: String(plan.duration_days), badge_text: plan.badge_text ?? "", features: featuresOf(plan).join("\n"), is_active: plan.is_active });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const parsed = planSchema.safeParse({ ...f, badge_text: f.badge_text.trim() || null, features: f.features.split("\n").map((s) => s.trim()).filter(Boolean) });
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? "Check the plan fields.");
    setSaving(true);
    const { error } = plan.id
      ? await supabase.from("subscription_plans").update(parsed.data).eq("id", plan.id)
      : await supabase.from("subscription_plans").insert({ ...parsed.data, id: crypto.randomUUID() });
    setSaving(false);
    if (error) return toast.error("Unable to save plan.");
    toast.success("Plan saved"); onSaved(); qc.invalidateQueries({ queryKey: ["subscriptions"] });
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return <article className="glass min-w-0 space-y-5 rounded-2xl p-5 transition-shadow hover:shadow-elevated md:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4"><div><h3 className="font-semibold tracking-tight">{f.name.trim() || "New plan"}</h3><p className="text-sm text-muted-foreground">Plan details and customer-facing preview</p></div><div className="flex items-center gap-2"><Badge variant={f.is_active ? "default" : "secondary"} className="rounded-full">{f.is_active ? "Active" : "Inactive"}</Badge><Switch aria-label="Plan active" checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: v })} /></div></div>
    <div className="grid gap-4 sm:grid-cols-2"><div><Label>Plan name</Label><Input className="mt-1" value={f.name} onChange={set("name")} /></div><div className="grid grid-cols-2 gap-3"><div><Label>Price (QAR)</Label><Input className="mt-1" type="number" min="0" step="0.01" value={f.price_qar} onChange={set("price_qar")} /></div><div><Label>Duration (days)</Label><Input className="mt-1" type="number" min="1" value={f.duration_days} onChange={set("duration_days")} /></div></div></div>
    <div className="grid gap-4 md:grid-cols-2"><div><Label>Badge text</Label><Input className="mt-1" value={f.badge_text} onChange={set("badge_text")} placeholder="e.g. Best Value" />{f.badge_text.trim() && <div className="mt-2"><Badge variant="secondary" className="rounded-full border border-primary/20 bg-primary/10 px-3 text-primary">{f.badge_text.trim()}</Badge></div>}</div><div><Label>Description</Label><Textarea className="mt-1" value={f.description} onChange={set("description")} rows={2} /></div></div>
    <div className="grid gap-4 md:grid-cols-2"><div><Label>Features (one per line)</Label><Textarea className="mt-1" value={f.features} onChange={set("features")} rows={4} /><p className="mt-1 text-xs text-muted-foreground">Each non-empty line is shown as a feature.</p></div><div className="rounded-xl border border-border bg-background/40 p-4"><p className="mb-3 text-sm font-medium">Feature preview</p>{f.features.split("\n").map((feature) => feature.trim()).filter(Boolean).length ? <ul className="space-y-2">{f.features.split("\n").map((feature) => feature.trim()).filter(Boolean).map((feature, index) => <li key={`${index}-${feature}`} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{feature}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Add a feature to preview it here.</p>}</div></div>
    <div className="flex flex-wrap gap-2 border-t border-border pt-4"><Button onClick={save} disabled={saving} className="gradient-primary border-0 text-primary-foreground">{saving ? "Saving..." : "Save plan"}</Button>{onCancel && <Button variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>}</div>
  </article>;
}

function Queue() {
  const [status, setStatus] = useState("pending");
  const qc = useQueryClient();
  const { data } = useQuery(paymentAdminOptions(status, 0));
  const [busy, setBusy] = useState<string | null>(null);
  const review = async (id: string, decision: "approved" | "rejected") => {
    let note: string | null = null;
    if (decision === "rejected") { note = window.prompt("Rejection note (optional)") ; if (note === null) return; }
    setBusy(id);
    const { error } = await supabase.rpc("review_payment_request", { _request_id: id, _decision: decision, _note: note ?? undefined });
    setBusy(null);
    if (error) return toast.error(paymentError(error));
    toast.success(decision === "approved" ? "Payment approved — subscription extended" : "Payment rejected");
    qc.invalidateQueries({ queryKey: ["subscriptions"] });
  };
  const view = async (path: string) => { try { window.open(await paymentImageUrl("payment-proofs", path), "_blank", "noopener"); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold tracking-tight">Payment verification</h2><p className="text-sm text-muted-foreground">Review submitted payments and confirm subscription access.</p></div>
    <div className="flex flex-wrap gap-2">{["pending", "approved", "rejected"].map((s) => <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)} className={`rounded-full capitalize ${status === s ? "gradient-primary border-0 text-primary-foreground" : ""}`}>{s}{s === "pending" && !!data?.pending && <Badge variant="secondary" className="ml-2 rounded-full">{data.pending}</Badge>}</Button>)}</div>
    {data?.requests.length ? <ul className="space-y-3">{data.requests.map((r) => <li key={r.id} className="glass grid gap-3 rounded-2xl p-4 sm:flex sm:items-center sm:justify-between sm:p-5">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2"><p className="font-medium break-all">{r.user_email}</p><Badge variant={r.status === "approved" ? "default" : r.status === "pending" ? "secondary" : "destructive"} className="rounded-full capitalize">{r.status}</Badge>{r.coupon_code && <Badge variant="secondary" className="rounded-full ml-2">Coupon {r.coupon_code} · −{qar(r.discount_qar)} QAR</Badge>}</div>
        <p className="text-sm">{r.plan_name} · {qar(r.amount_qar)} · {r.payment_method_name || r.payment_method}</p>
        <p className="text-sm text-muted-foreground break-all flex items-center gap-1">Txn: {r.transaction_id}<Button size="icon" variant="ghost" aria-label="Copy transaction ID" title="Copy transaction ID" onClick={() => { navigator.clipboard.writeText(r.transaction_id); toast.success("Copied"); }}><Copy className="h-3.5 w-3.5" /></Button></p>
        <p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}{r.admin_note ? ` · ${r.admin_note}` : ""}</p>
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {r.screenshot_url && <Button size="sm" variant="outline" onClick={() => { if (r.screenshot_url) void view(r.screenshot_url); }}>Screenshot</Button>}
        {r.status === "pending" && <><Button size="sm" disabled={busy === r.id} onClick={() => review(r.id, "approved")}>Approve</Button><Button size="sm" variant="destructive" disabled={busy === r.id} onClick={() => review(r.id, "rejected")}>Reject</Button></>}
      </div>
    </li>)}</ul> : <p className="text-sm text-muted-foreground">No {status} payments.</p>}
  </div>;
}
