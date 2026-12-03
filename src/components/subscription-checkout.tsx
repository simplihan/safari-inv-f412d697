import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Upload, Send, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { paymentError, paymentReady, qar, referenceSchema, uploadPaymentImage, validatePaymentImage, type Plan, type PaymentSettings } from "@/lib/subscriptions";

export function CopyPaymentValue({ value, label }: { value: string; label: string }) {
  return <Button type="button" size="icon" variant="ghost" aria-label={`Copy ${label}`} title={`Copy ${label}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); toast.success(`${label} copied`); } catch { toast.error("Copy unavailable. Please copy the displayed value."); }
  }}><Copy className="h-4 w-4" /></Button>;
}

export function SubscriptionCheckout({ plan, settings, ooredooImage, upiImage, pending, onClose }: {
  plan: Plan; settings: PaymentSettings | null; ooredooImage: string; upiImage: string; pending: boolean; onClose: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<"ooredoo" | "upi">("ooredoo");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const ready = paymentReady(settings);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || busy || pending || !ready || !plan.is_active) return;
    const parsed = referenceSchema.safeParse(reference);
    if (!parsed.success) { setErrorText(parsed.error.issues[0]?.message ?? "Enter a transaction reference."); return; }
    setBusy(true); setErrorText("");
    let path: string | null = null;
    try {
      if (file) path = await uploadPaymentImage("payment-proofs", file, user.id);
      const { error } = await supabase.from("payment_requests").insert({
        user_id: user.id, plan_id: plan.id, amount_qar: plan.price_qar,
        payment_method: method, transaction_id: parsed.data, screenshot_url: path,
      });
      if (error) {
        if (path) await supabase.storage.from("payment-proofs").remove([path]);
        setErrorText(paymentError(error));
        await queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      toast.success("Payment submitted for verification"); onClose();
    } catch (error) { setErrorText(error instanceof Error ? error.message : "Payment submission failed."); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-xl w-[calc(100%-2rem)] max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{plan.name}</DialogTitle>
        <DialogDescription>{plan.duration_days} days · Exact payable amount <span className="font-semibold text-foreground">{qar(plan.price_qar)}</span></DialogDescription>
      </DialogHeader>
      {!ready && <p role="status" className="text-sm text-warning">Payments are not available yet. The administrator needs to configure both QR codes and payment accounts.</p>}
      <div className="space-y-2">
        <Label>Choose payment method</Label>
        <RadioGroup value={method} onValueChange={(v) => setMethod(v === "upi" ? "upi" : "ooredoo")} className="grid grid-cols-2 gap-3" disabled={busy || pending || !ready}>
          <Label htmlFor="method-ooredoo" className="flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-3 cursor-pointer has-checked:border-primary has-checked:bg-accent/40">
            <RadioGroupItem value="ooredoo" id="method-ooredoo" />Ooredoo Money
          </Label>
          <Label htmlFor="method-upi" className="flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-3 cursor-pointer has-checked:border-primary has-checked:bg-accent/40">
            <RadioGroupItem value="upi" id="method-upi" />UPI
          </Label>
        </RadioGroup>
      </div>
      {method === "ooredoo" ? <section className="min-w-0 space-y-3">
        <h3 className="font-semibold text-center">Qatar · Ooredoo Money PayCard</h3>
        <div className="mx-auto w-full max-w-sm aspect-square rounded-lg border border-border bg-card flex items-center justify-center p-3">
          {ooredooImage ? <img src={ooredooImage} alt="Ooredoo Request Money QR code" className="w-full h-full object-contain" /> : <p className="text-sm text-muted-foreground">QR code not configured</p>}
        </div>
        <div className="flex items-center justify-center gap-2"><span className="text-sm break-all">{settings?.ooredoo_number || "Number not configured"}</span>{settings?.ooredoo_number && <CopyPaymentValue value={settings.ooredoo_number} label="Ooredoo number" />}</div>
        <p className="text-sm text-muted-foreground text-center">Scan & pay exact {qar(plan.price_qar)} via Ooredoo Money</p>
      </section> : <section className="min-w-0 space-y-3">
        <h3 className="font-semibold text-center">India · UPI Payment</h3>
        <div className="mx-auto w-full max-w-sm aspect-square rounded-lg border border-border bg-card flex items-center justify-center p-3">
          {upiImage ? <img src={upiImage} alt="UPI payment QR code" className="w-full h-full object-contain" /> : <p className="text-sm text-muted-foreground">QR code not configured</p>}
        </div>
        <div className="flex items-center justify-center gap-2"><span className="text-sm break-all">{settings?.upi_id || "UPI ID not configured"}</span>{settings?.upi_id && <CopyPaymentValue value={settings.upi_id} label="UPI ID" />}</div>
        <p className="text-sm text-muted-foreground text-center">Scan & pay equivalent amount via UPI (INR)</p>
        {settings?.upi_note && <p className="text-sm text-muted-foreground break-words text-center">{settings.upi_note}</p>}
      </section>}
      <form onSubmit={submit} className="border-t border-border pt-4 space-y-4">
        <fieldset disabled={busy || pending || !ready} className="space-y-4">
          <legend className="font-medium mb-3">Payment proof</legend>
          <div className="space-y-2"><Label htmlFor="transaction-reference">Transaction / Reference / UTR Number *</Label><Input id="transaction-reference" required minLength={3} maxLength={150} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="payment-proof" className="flex items-center gap-2"><Upload className="h-4 w-4" />Payment screenshot (optional)</Label><Input id="payment-proof" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
            const next = e.target.files?.[0] ?? null;
            try { if (next) validatePaymentImage(next); setFile(next); setErrorText(""); }
            catch (error) { e.target.value = ""; setFile(null); setErrorText(error instanceof Error ? error.message : "Invalid image."); }
          }} /></div>
        </fieldset>
        {pending && <p className="text-warning text-sm">You already have a payment pending verification.</p>}
        {errorText && <p role="alert" className="text-destructive text-sm">{errorText}</p>}
        <Button type="submit" className="w-full" disabled={busy || pending || !ready || !plan.is_active}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}{busy ? "Submitting…" : "Submit for Verification"}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
