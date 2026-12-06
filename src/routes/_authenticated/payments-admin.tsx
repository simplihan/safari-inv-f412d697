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
import { Copy, Plus } from "lucide-react";
import { CouponsAdmin, PaymentMethodsAdmin } from "@/components/billing-management";
import {
  type Plan, featuresOf, planSchema, qar, paymentAdminOptions,
  paymentImageUrl, paymentError,
} from "@/lib/subscriptions";

export const Route = createFileRoute("/_authenticated/payments-admin")({
  head: () => ({ meta: [
    { title: "Subscriptions & Payments — Pulse Safari" },
    { name: "description", content: "Manage Safari subscription plans, coupons, payment accounts and payment verification." },
    { property: "og:title", content: "Subscriptions & Payments — Pulse Safari" },
    { property: "og:description", content: "Manage Safari plans, coupons and manual payments in QAR." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: PaymentsAdmin,
});

function PaymentsAdmin() {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <p className="text-muted-foreground">Only admins can manage subscriptions and payments.</p>;
  return <div className="space-y-6">
    <div><h1 className="text-3xl font-bold">Subscriptions & Payments</h1><p className="text-muted-foreground mt-1">Plans, payment accounts and verification queue (QAR)</p></div>
    <Tabs defaultValue="queue">
      <TabsList className="h-auto flex flex-wrap justify-start"><TabsTrigger value="queue">Verification queue</TabsTrigger><TabsTrigger value="plans">Plans</TabsTrigger><TabsTrigger value="accounts">QR & accounts</TabsTrigger><TabsTrigger value="coupons">Coupons</TabsTrigger></TabsList>
      <TabsContent value="queue"><Queue /></TabsContent>
      <TabsContent value="plans"><Plans /></TabsContent>
      <TabsContent value="accounts"><PaymentMethodsAdmin /></TabsContent>
      <TabsContent value="coupons"><CouponsAdmin /></TabsContent>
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
  return <div className="space-y-4 mt-4">
    <Button variant="outline" onClick={() => setAdding(true)} disabled={adding}><Plus className="h-4 w-4 mr-2" />Add new plan</Button>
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
  return <div className="rounded-lg border border-border bg-popover text-popover-foreground shadow-sm p-5 space-y-3 min-w-0">
    <div className="flex items-center justify-between"><h3 className="font-semibold capitalize">{plan.name || "New"} plan</h3><div className="flex items-center gap-2 text-sm">Active <Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: v })} /></div></div>
    <div><Label>Plan name</Label><Input value={f.name} onChange={set("name")} /></div>
    <div className="grid grid-cols-2 gap-3"><div><Label>Price (QAR)</Label><Input type="number" step="0.01" value={f.price_qar} onChange={set("price_qar")} /></div><div><Label>Duration (days)</Label><Input type="number" value={f.duration_days} onChange={set("duration_days")} /></div></div>
    <div><Label>Badge text</Label><Input value={f.badge_text} onChange={set("badge_text")} placeholder="e.g. Best Value" /></div>
    <div><Label>Description</Label><Textarea value={f.description} onChange={set("description")} rows={2} /></div>
    <div><Label>Features (one per line)</Label><Textarea value={f.features} onChange={set("features")} rows={4} /></div>
    <div className="flex flex-wrap gap-2"><Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save plan"}</Button>{onCancel && <Button variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>}</div>
  </div>;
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
  return <div className="mt-4 space-y-4">
    <div className="flex gap-2">{["pending", "approved", "rejected"].map((s) => <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)} className="capitalize">{s}{s === "pending" && !!data?.pending && <Badge variant="secondary" className="ml-2">{data.pending}</Badge>}</Button>)}</div>
    {data?.requests.length ? <ul className="divide-y divide-border rounded-lg border border-border bg-popover text-popover-foreground shadow-sm">{data.requests.map((r) => <li key={r.id} className="p-4 grid gap-3 sm:flex sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="font-medium break-all">{r.user_email}</p>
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
