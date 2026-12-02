import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
import { Copy } from "lucide-react";
import {
  type Plan, type PaymentSettings, featuresOf, planSchema, qar, paymentAdminOptions,
  paymentImageUrl, uploadPaymentImage, paymentError,
} from "@/lib/subscriptions";

export const Route = createFileRoute("/_authenticated/payments-admin")({
  head: () => ({ meta: [{ title: "Subscriptions & Payments — Pulse Safari" }, { name: "robots", content: "noindex" }] }),
  component: PaymentsAdmin,
});

function PaymentsAdmin() {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <p className="text-muted-foreground">Only admins can manage subscriptions and payments.</p>;
  return <div className="space-y-6">
    <div><h1 className="text-3xl font-bold">Subscriptions & Payments</h1><p className="text-muted-foreground mt-1">Plans, payment accounts and verification queue (QAR)</p></div>
    <Tabs defaultValue="queue">
      <TabsList><TabsTrigger value="queue">Verification queue</TabsTrigger><TabsTrigger value="plans">Plans</TabsTrigger><TabsTrigger value="accounts">QR & accounts</TabsTrigger></TabsList>
      <TabsContent value="queue"><Queue /></TabsContent>
      <TabsContent value="plans"><Plans /></TabsContent>
      <TabsContent value="accounts"><Accounts /></TabsContent>
    </Tabs>
  </div>;
}

function Plans() {
  const { data, refetch } = useQuery({ queryKey: ["subscriptions", "admin-plans"], queryFn: async () => {
    const { data, error } = await supabase.from("subscription_plans").select("*").order("duration_days");
    if (error) throw error; return data;
  } });
  return <div className="grid gap-4 md:grid-cols-2 mt-4">{data?.map((p) => <PlanEditor key={p.id} plan={p} onSaved={refetch} />)}</div>;
}

function PlanEditor({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: plan.name, description: plan.description, price_qar: String(plan.price_qar), duration_days: String(plan.duration_days), badge_text: plan.badge_text ?? "", features: featuresOf(plan).join("\n"), is_active: plan.is_active });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const parsed = planSchema.safeParse({ ...f, badge_text: f.badge_text.trim() || null, features: f.features.split("\n").map((s) => s.trim()).filter(Boolean) });
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? "Check the plan fields.");
    setSaving(true);
    const { error } = await supabase.from("subscription_plans").update(parsed.data).eq("id", plan.id);
    setSaving(false);
    if (error) return toast.error("Unable to save plan.");
    toast.success("Plan saved"); onSaved(); qc.invalidateQueries({ queryKey: ["subscriptions"] });
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return <div className="rounded-xl border border-border p-5 space-y-3">
    <div className="flex items-center justify-between"><h3 className="font-semibold capitalize">{plan.id} plan</h3><div className="flex items-center gap-2 text-sm">Active <Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: v })} /></div></div>
    <div><Label>Plan name</Label><Input value={f.name} onChange={set("name")} /></div>
    <div className="grid grid-cols-2 gap-3"><div><Label>Price (QAR)</Label><Input type="number" step="0.01" value={f.price_qar} onChange={set("price_qar")} /></div><div><Label>Duration (days)</Label><Input type="number" value={f.duration_days} onChange={set("duration_days")} /></div></div>
    <div><Label>Badge text</Label><Input value={f.badge_text} onChange={set("badge_text")} placeholder="e.g. Best Value" /></div>
    <div><Label>Description</Label><Textarea value={f.description} onChange={set("description")} rows={2} /></div>
    <div><Label>Features (one per line)</Label><Textarea value={f.features} onChange={set("features")} rows={4} /></div>
    <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save plan"}</Button>
  </div>;
}

function Accounts() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data, refetch } = useQuery({ queryKey: ["subscriptions", "admin-settings"], queryFn: async () => {
    const { data, error } = await supabase.from("payment_settings").select("*").single();
    if (error) throw error;
    const [o, u] = await Promise.all([paymentImageUrl("payment-qr", data.ooredoo_qr_url), paymentImageUrl("payment-qr", data.upi_qr_url)]);
    return { s: data, o, u };
  } });
  const [f, setF] = useState<PaymentSettings | null>(null);
  useEffect(() => { if (data) setF(data.s); }, [data]);
  if (!f || !data) return <p className="mt-4 text-muted-foreground">Loading…</p>;
  const save = async (patch: Partial<PaymentSettings>) => {
    const { error } = await supabase.from("payment_settings").update(patch).eq("id", f.id);
    if (error) return toast.error("Unable to save settings.");
    toast.success("Saved"); refetch(); qc.invalidateQueries({ queryKey: ["subscriptions"] });
  };
  const upload = async (key: "ooredoo_qr_url" | "upi_qr_url", file?: File) => {
    if (!file || !user) return;
    try { const path = await uploadPaymentImage("payment-qr", file, user.id); await save({ [key]: path }); }
    catch (e) { toast.error((e as Error).message); }
  };
  return <div className="grid gap-4 md:grid-cols-2 mt-4">
    {([["Ooredoo Money (Qatar)", "ooredoo_qr_url", "ooredoo_number", data.o, "Ooredoo number / wallet"], ["UPI (India)", "upi_qr_url", "upi_id", data.u, "UPI ID"]] as const).map(([title, img, acc, url, label]) =>
      <div key={img} className="rounded-xl border border-border p-5 space-y-3">
        <h3 className="font-semibold">{title}</h3>
        {url && <img src={url} alt={`${title} QR code`} className="w-48 h-48 object-contain rounded-lg bg-white p-2" />}
        <div><Label>Replace QR image</Label><Input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => upload(img, e.target.files?.[0])} /></div>
        <div><Label>{label}</Label><Input value={f[acc]} onChange={(e) => setF({ ...f, [acc]: e.target.value })} /></div>
        {acc === "upi_id" && <div><Label>UPI note (optional)</Label><Input value={f.upi_note ?? ""} onChange={(e) => setF({ ...f, upi_note: e.target.value })} placeholder="e.g. 1 QAR ≈ 23 INR" /></div>}
        <Button onClick={() => save(acc === "upi_id" ? { upi_id: f.upi_id.trim(), upi_note: f.upi_note?.trim() || null } : { ooredoo_number: f.ooredoo_number.trim() })}>Save</Button>
      </div>)}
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
    {data?.requests.length ? <ul className="divide-y divide-border rounded-xl border border-border">{data.requests.map((r) => <li key={r.id} className="p-4 grid gap-3 sm:flex sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="font-medium break-all">{r.user_email}</p>
        <p className="text-sm">{r.plan_name} · {qar(r.amount_qar)} · {r.payment_method === "upi" ? "UPI" : "Ooredoo"}</p>
        <p className="text-sm text-muted-foreground break-all flex items-center gap-1">Txn: {r.transaction_id}<button aria-label="Copy transaction ID" onClick={() => { navigator.clipboard.writeText(r.transaction_id); toast.success("Copied"); }}><Copy className="h-3.5 w-3.5" /></button></p>
        <p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}{r.admin_note ? ` · ${r.admin_note}` : ""}</p>
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {r.screenshot_url && <Button size="sm" variant="outline" onClick={() => view(r.screenshot_url!)}>Screenshot</Button>}
        {r.status === "pending" && <><Button size="sm" disabled={busy === r.id} onClick={() => review(r.id, "approved")}>Approve</Button><Button size="sm" variant="destructive" disabled={busy === r.id} onClick={() => review(r.id, "rejected")}>Reject</Button></>}
      </div>
    </li>)}</ul> : <p className="text-sm text-muted-foreground">No {status} payments.</p>}
  </div>;
}
