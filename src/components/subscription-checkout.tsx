import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Copy, Send, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { paymentError, previewCoupon, qar, referenceSchema, uploadPaymentImage, validatePaymentImage, type Plan, type PaymentMethod, type CouponQuote } from "@/lib/subscriptions";

export function CopyPaymentValue({ value, label }: { value: string; label: string }) {
  return <Button type="button" size="icon" variant="ghost" aria-label={`Copy ${label}`} title={`Copy ${label}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); toast.success(`${label} copied`); } catch { toast.error("Copy unavailable. Please copy the displayed value."); }
  }}><Copy className="h-4 w-4" /></Button>;
}

export function SubscriptionCheckout({ plan, plans, methods, onPlanChange, pending, onClose }: {
  plan: Plan; plans: Plan[]; methods: (PaymentMethod & { image: string })[]; onPlanChange: (id: string) => void; pending: boolean; onClose: () => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const available = methods.filter((m) => m.active && m.account && m.qr_path);
  const [methodId, setMethodId] = useState(available[0]?.id ?? "");
  const [step, setStep] = useState<"selection" | "payment" | "proof">("selection");
  const [reference, setReference] = useState("");
  const [code, setCode] = useState("");
  const [quote, setQuote] = useState<CouponQuote | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [couponBusy, setCouponBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const method = available.find((m) => m.id === methodId);
  const total = quote?.total ?? plan.price_qar;
  const ready = !!method && !pending && plan.is_active;
  const apply = async () => {
    setCouponBusy(true); setErrorText("");
    try { setQuote(await previewCoupon(plan.id, code)); }
    catch (error) { setQuote(null); setErrorText(error instanceof Error ? error.message : "Coupon unavailable."); }
    finally { setCouponBusy(false); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || busy || !ready || !method) return;
    const parsed = referenceSchema.safeParse(reference);
    if (!parsed.success) { setErrorText(parsed.error.issues[0]?.message ?? "Enter a transaction reference."); return; }
    setBusy(true); setErrorText("");
    let path: string | null = null;
    try {
      if (file) path = await uploadPaymentImage("payment-proofs", file, user.id);
      const { error } = await supabase.from("payment_requests").insert({
        user_id: user.id, plan_id: plan.id, amount_qar: total, coupon_code: quote?.code ?? null,
        payment_method: method.id, transaction_id: parsed.data, screenshot_url: path,
      });
      if (error) throw new Error(paymentError(error));
      await qc.invalidateQueries({ queryKey: ["subscriptions"] });
      toast.success("Payment submitted for verification"); onClose();
    } catch (error) {
      if (path) await supabase.storage.from("payment-proofs").remove([path]);
      setErrorText(error instanceof Error ? error.message : "Payment submission failed.");
    } finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="checkout-fit w-[calc(100%-1rem)] max-w-lg rounded-lg bg-popover text-popover-foreground p-4 gap-3">
      <DialogHeader className="pr-6"><DialogTitle>Subscribe · {plan.name}</DialogTitle><DialogDescription>{plan.duration_days} days · Payment in QAR</DialogDescription></DialogHeader>
      {step === "selection" ? <>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 space-y-1"><Label htmlFor="checkout-plan">Plan</Label><Select value={plan.id} onValueChange={onPlanChange}><SelectTrigger id="checkout-plan" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{plans.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {qar(p.price_qar)}</SelectItem>)}</SelectContent></Select></div>
          <div className="min-w-0 space-y-1"><Label htmlFor="checkout-method">Payment method</Label><Select value={methodId} onValueChange={setMethodId}><SelectTrigger id="checkout-method" className="w-full"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{available.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <div className="flex gap-2 items-end"><div className="min-w-0 flex-1 space-y-1"><Label htmlFor="coupon-code">Coupon</Label><Input id="coupon-code" value={code} onChange={(e) => { setCode(e.target.value); setQuote(null); setErrorText(""); }} placeholder="Coupon code" /></div><Button variant="outline" disabled={couponBusy || !code.trim()} onClick={apply}>{couponBusy ? "Checking…" : "Apply"}</Button></div>
      </> : step === "payment" ? <>
        <Button type="button" variant="ghost" size="sm" className="justify-start" onClick={() => { setStep("selection"); setErrorText(""); }}><ArrowLeft className="h-4 w-4 mr-2" />Change plan or payment method</Button>
        {method ? <div className="flex items-center gap-4 min-w-0">
          <div className="checkout-qr shrink-0 bg-qr-surface rounded-md p-2">{method.image && <img src={method.image} alt={`${method.name} payment QR code`} className="w-full h-full object-contain" />}</div>
          <div className="min-w-0 flex-1 space-y-1"><p className="font-semibold break-words">{method.payee_name}</p><div className="flex items-center gap-1"><p className="text-sm break-all min-w-0">{method.account}</p><CopyPaymentValue value={method.account} label="payment account" /></div><p className="text-xs text-muted-foreground break-words">{method.note}</p></div>
        </div> : <p role="status" className="text-warning text-sm">No payment methods are available.</p>}
      </> : <form id="payment-proof-form" onSubmit={submit} className="space-y-3">
        <Button type="button" variant="ghost" size="sm" onClick={() => { setStep("payment"); setErrorText(""); }}><ArrowLeft className="h-4 w-4 mr-2" />{method?.name} · {quote?.code ? `Coupon ${quote.code}` : plan.name}</Button>
        <div className="space-y-1"><Label htmlFor="transaction-reference">Transaction / Reference / UTR Number *</Label><Input id="transaction-reference" required minLength={3} maxLength={150} value={reference} onChange={(e) => setReference(e.target.value)} disabled={busy} /></div>
        <div className="space-y-1"><Label htmlFor="payment-proof">Payment screenshot (optional)</Label><Input id="payment-proof" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => {
          const next = e.target.files?.[0] ?? null;
          try { if (next) validatePaymentImage(next); setFile(next); setErrorText(""); }
          catch (error) { e.target.value = ""; setFile(null); setErrorText(error instanceof Error ? error.message : "Invalid image."); }
        }} /></div>
      </form>}
      <div className="checkout-summary border-t border-border pt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-muted-foreground">Final payable{quote && quote.discount > 0 && <span className="block text-xs">{qar(quote.original)} − {qar(quote.discount)}</span>}</span><strong className="text-2xl tabular-nums">{qar(total)}</strong></div>
      {pending && <p className="text-warning text-sm">A payment is already pending verification.</p>}
      {errorText && <p role="alert" className="text-destructive text-sm break-words">{errorText}</p>}
      {step === "selection" ? <Button disabled={!ready || couponBusy} onClick={() => { setStep("payment"); setErrorText(""); }}>Continue to payment<ArrowRight className="h-4 w-4 ml-2" /></Button> : step === "payment" ? <Button disabled={!ready} onClick={() => { setStep("proof"); setErrorText(""); }}>I have paid · Continue<ArrowRight className="h-4 w-4 ml-2" /></Button> : <Button type="submit" form="payment-proof-form" disabled={busy || !ready}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}{busy ? "Submitting…" : "Submit for verification"}</Button>}
    </DialogContent>
  </Dialog>;
}
