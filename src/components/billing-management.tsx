import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmationCard } from "@/components/confirmation-card";
import { paymentImageUrl, uploadPaymentImage, type Coupon, type PaymentMethod, type Plan } from "@/lib/subscriptions";

export function PaymentMethodsAdmin() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["subscriptions", "admin-methods"], queryFn: async () => {
    const { data, error } = await supabase.from("payment_methods").select("*").order("created_at");
    if (error) throw error;
    return Promise.all(data.map(async (m) => ({ ...m, image: await paymentImageUrl("payment-qr", m.qr_path) })));
  } });
  const [adding, setAdding] = useState(false);
  const saved = async () => { setAdding(false); await qc.invalidateQueries({ queryKey: ["subscriptions"] }); };
  const blank: PaymentMethod = { id: "", name: "", account: "", payee_name: "", qr_path: "", note: "", active: true, created_at: "" };
  return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold tracking-tight">Payment accounts</h2><p className="text-sm text-muted-foreground">Manage the account details and QR codes shown at checkout.</p></div><Button variant="outline" onClick={() => setAdding(true)} disabled={adding}><Plus className="h-4 w-4 mr-2" />Add payment method</Button></div>
    {query.isError && <Button variant="outline" onClick={() => query.refetch()}>Retry payment methods</Button>}
    <div className="grid gap-4 md:grid-cols-2">{adding && <MethodEditor method={blank} image="" onSaved={saved} onCancel={() => setAdding(false)} />}{query.data?.map((m) => <MethodEditor key={`${m.id}-${m.created_at}-${m.qr_path}-${m.name}-${m.account}-${m.payee_name}-${m.note}-${m.active}`} method={m} image={m.image} onSaved={saved} />)}</div>
  </div>;
}
function MethodEditor({ method, image, onSaved, onCancel }: { method: PaymentMethod; image: string; onSaved: () => Promise<void>; onCancel?: () => void }) {
  const { user } = useAuth();
  const [f, setF] = useState(method);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const save = async () => {
    if (!f.name.trim() || !f.account.trim() || !f.payee_name.trim() || (!f.qr_path && !file)) return toast.error("Enter a method name, payee, account and QR image.");
    if (!user || busy) return;
    setBusy(true); let uploaded: string | null = null;
    try {
      if (file) uploaded = await uploadPaymentImage("payment-qr", file, user.id);
      const qrUrl = uploaded ? supabase.storage.from("payment-qr").getPublicUrl(uploaded).data.publicUrl : f.qr_path;
      const payload = { name: f.name.trim(), payee_name: f.payee_name.trim(), account: f.account.trim(), note: f.note.trim(), active: f.active, qr_path: qrUrl };
      const result = method.id ? await supabase.from("payment_methods").update(payload).eq("id", method.id) : await supabase.from("payment_methods").insert(payload);
      if (result.error) throw new Error("Unable to save payment method.");
      toast.success("Payment method saved"); await onSaved();
    } catch (e) { if (uploaded) await supabase.storage.from("payment-qr").remove([uploaded]); toast.error(e instanceof Error ? e.message : "Save failed."); }
    finally { setBusy(false); }
  };
  return <article className="glass rounded-2xl p-5 md:p-6 space-y-4 transition-shadow hover:shadow-elevated min-w-0">
    <div className="flex flex-wrap justify-between gap-3 items-center border-b border-border pb-4"><div><h3 className="font-semibold tracking-tight">{method.name || "New payment method"}</h3><p className="text-sm text-muted-foreground">Checkout payment option</p></div><div className="flex items-center gap-2"><Badge variant={f.active ? "default" : "secondary"} className="rounded-full">{f.active ? "Active" : "Inactive"}</Badge><Switch aria-label="Payment method active" checked={f.active} onCheckedChange={(active) => setF({ ...f, active })} /></div></div>
    <Label className="block">Method name<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={100} /></Label>
    <Label className="block">Payee name<Input value={f.payee_name} onChange={(e) => setF({ ...f, payee_name: e.target.value })} maxLength={150} /></Label>
    <Label className="block">VPA / Number<Input value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })} maxLength={200} /></Label>
    {image && <img src={image} alt={`${method.name} QR`} className="w-36 h-36 object-contain bg-qr-surface p-2 rounded-md" />}
    <Label className="block">QR code<Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Label>
    <Label className="block">Payment note<Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} /></Label>
    <div className="flex flex-wrap gap-2 border-t border-border pt-4"><Button disabled={busy} onClick={save} className="gradient-primary border-0 text-primary-foreground"><Save className="h-4 w-4 mr-2" />{busy ? "Saving…" : "Save method"}</Button>{onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}{method.id && <Button size="icon" variant="outline" aria-label={`Delete ${method.name}`} title="Delete payment method" onClick={() => setDeleting(true)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</div>
    <ConfirmationCard open={deleting} title={`Delete ${method.name}?`} description="This payment method will no longer appear at checkout. Existing payment requests are preserved." destructive label="Delete method" onCancel={() => setDeleting(false)} onConfirm={async () => {
      const { error } = await supabase.from("payment_methods").delete().eq("id", method.id);
      if (error) { toast.error("Unable to delete method."); return; } setDeleting(false); await onSaved();
    }} />
  </article>;
}

export function CouponsAdmin() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["subscriptions", "admin-coupons"], queryFn: async () => {
    const [coupons, plans] = await Promise.all([supabase.from("coupons").select("*").order("created_at"), supabase.from("subscription_plans").select("*").order("duration_days")]);
    if (coupons.error || plans.error) throw new Error("Unable to load coupons."); return { coupons: coupons.data, plans: plans.data };
  } });
  const [adding, setAdding] = useState(false);
  const blank: Coupon = { id: "", code: "", discount_type: "percentage", value: 10, active: true, starts_at: null, ends_at: null, usage_limit: null, plan_ids: [], created_at: "", used_count: 0 };
  const saved = async () => { setAdding(false); await qc.invalidateQueries({ queryKey: ["subscriptions"] }); };
  return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold tracking-tight">Coupons</h2><p className="text-sm text-muted-foreground">Configure discount codes, availability and eligible plans.</p></div><Button variant="outline" onClick={() => setAdding(true)} disabled={adding}><Plus className="h-4 w-4 mr-2" />Create coupon</Button></div>
    {query.isError && <Button variant="outline" onClick={() => query.refetch()}>Retry coupons</Button>}
    <div className="grid gap-4 md:grid-cols-2">{adding && <CouponEditor coupon={blank} plans={query.data?.plans ?? []} onSaved={saved} onCancel={() => setAdding(false)} />}{query.data?.coupons.map((c) => <CouponEditor key={JSON.stringify(c)} coupon={c} plans={query.data.plans} onSaved={saved} />)}</div>
  </div>;
}
const localDate = (iso: string | null) => {
  if (!iso) return ""; const date = new Date(iso); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
};
function CouponEditor({ coupon, plans, onSaved, onCancel }: { coupon: Coupon; plans: Plan[]; onSaved: () => Promise<void>; onCancel?: () => void }) {
  const [f, setF] = useState({ ...coupon, starts_at: localDate(coupon.starts_at), ends_at: localDate(coupon.ends_at), usage_limit: coupon.usage_limit?.toString() ?? "", value: String(coupon.value) });
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const save = async () => {
    const value = Number(f.value), limit = f.usage_limit ? Number(f.usage_limit) : null;
    if (!/^[A-Z0-9_-]{2,40}$/.test(f.code.trim().toUpperCase()) || !Number.isFinite(value) || value <= 0 || (f.discount_type === "percentage" && value > 100) || (limit !== null && (!Number.isInteger(limit) || limit < 1)) || (f.starts_at && f.ends_at && f.ends_at <= f.starts_at)) return toast.error("Check coupon code, discount, dates and usage limit.");
    setBusy(true);
    const payload = { code: f.code.trim().toUpperCase(), discount_type: f.discount_type, value, active: f.active, starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null, ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null, usage_limit: limit, plan_ids: f.plan_ids };
    const { error } = coupon.id ? await supabase.from("coupons").update(payload).eq("id", coupon.id) : await supabase.from("coupons").insert(payload);
    setBusy(false); if (error) return toast.error("Unable to save coupon. The code may already exist."); toast.success("Coupon saved"); await onSaved();
  };
  return <article className="glass rounded-2xl p-5 md:p-6 space-y-4 transition-shadow hover:shadow-elevated min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4"><div><h3 className="font-semibold tracking-tight">{coupon.code || "New coupon"}</h3><p className="text-sm text-muted-foreground">Discount availability and limits{coupon.id && ` · Used ${coupon.used_count ?? 0}${coupon.usage_limit !== null ? ` / ${coupon.usage_limit}` : ""}`}</p></div><div className="flex items-center gap-2"><Badge variant={f.active ? "default" : "secondary"} className="rounded-full">{f.active ? "Active" : "Inactive"}</Badge><Switch aria-label="Coupon active" checked={f.active} onCheckedChange={(active) => setF({ ...f, active })} /></div></div>
    <Label className="block">Coupon code<Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} maxLength={40} /></Label>
    <div className="grid grid-cols-2 gap-3"><div><Label>Discount type</Label><Select value={f.discount_type} onValueChange={(discount_type) => setF({ ...f, discount_type })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="percentage">Percentage</SelectItem><SelectItem value="fixed">Fixed QAR</SelectItem></SelectContent></Select></div><Label>Discount value<Input type="number" step="0.01" min="0.01" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Label></div>
    <Label className="block">Valid from<Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Label>
    <Label className="block">Valid until<Input type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Label>
    <Label className="block">Usage limit (empty = unlimited)<Input type="number" min="1" step="1" value={f.usage_limit} onChange={(e) => setF({ ...f, usage_limit: e.target.value })} /></Label>
    <fieldset className="space-y-2"><legend className="text-sm font-medium mb-2">Allowed plans (none selected = all)</legend>{plans.map((p) => <Label key={p.id} className="flex gap-2 items-center"><Checkbox checked={f.plan_ids.includes(p.id)} onCheckedChange={(checked) => setF({ ...f, plan_ids: checked ? [...f.plan_ids, p.id] : f.plan_ids.filter((id) => id !== p.id) })} />{p.name}</Label>)}</fieldset>
    <div className="flex flex-wrap gap-2 border-t border-border pt-4"><Button disabled={busy} onClick={save} className="gradient-primary border-0 text-primary-foreground"><Save className="h-4 w-4 mr-2" />{busy ? "Saving…" : "Save coupon"}</Button>{onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}{coupon.id && <Button size="icon" variant="outline" aria-label={`Delete coupon ${coupon.code}`} title="Delete coupon" onClick={() => setDeleting(true)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</div>
    <ConfirmationCard open={deleting} title={`Delete coupon ${coupon.code}?`} description="This code will no longer be accepted. Existing payments retain their original discounts." destructive label="Delete coupon" onCancel={() => setDeleting(false)} onConfirm={async () => {
      const { error } = await supabase.from("coupons").delete().eq("id", coupon.id); if (error) { toast.error("Unable to delete coupon."); return; } setDeleting(false); await onSaved();
    }} />
  </article>;
}
