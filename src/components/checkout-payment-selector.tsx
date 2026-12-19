import { useState, useEffect } from "react";
import { Copy, Expand } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PaymentMethod } from "@/lib/subscriptions";
import { validateCoupon, type CouponQuote } from "@/lib/subscriptions";

export type CheckoutPaymentMethod = PaymentMethod & { image?: string };

export function CheckoutPaymentSelector({
  methods,
  selectedMethodId,
  onMethodChange,
  planAmount,
  onAmountChange,
  onCouponChange,
}: {
  methods: CheckoutPaymentMethod[];
  selectedMethodId: string;
  onMethodChange: (methodId: string) => void;
  planAmount?: number;
  onAmountChange?: (amount: number) => void;
  onCouponChange?: (code: string | null) => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [code, setCode] = useState("");
  const [quote, setQuote] = useState<CouponQuote | null>(null);
  const [applying, setApplying] = useState(false);
  const [couponError, setCouponError] = useState("");

  const activeMethods = methods.filter((method) => method.active);
  const selected = activeMethods.find((method) => method.id === selectedMethodId) ?? activeMethods[0];
  const finalAmount = quote?.total ?? planAmount ?? 0;

  useEffect(() => {
    if (quote && onAmountChange) onAmountChange(quote.total);
    if (onCouponChange) onCouponChange(quote?.code ?? null);
  }, [quote, onAmountChange, onCouponChange]);

  const copyAccount = async () => {
    if (!selected?.account) return;
    try {
      await navigator.clipboard.writeText(selected.account);
      toast.success("Copied!");
    } catch {
      toast.error("Copy unavailable. Please copy the displayed account.");
    }
  };

  const applyCoupon = async () => {
    if (!code.trim() || !planAmount || applying) return;
    setApplying(true);
    setCouponError("");
    try {
      const next = await validateCoupon(code.trim(), planAmount);
      setQuote(next);
      setCode(next.code ?? "");
    } catch (error) {
      setQuote(null);
      setCouponError(error instanceof Error ? error.message : "Coupon unavailable.");
    } finally {
      setApplying(false);
    }
  };

  const removeCoupon = () => {
    setCode("");
    setQuote(null);
    setCouponError("");
    if (planAmount && onAmountChange) onAmountChange(planAmount);
    if (onCouponChange) onCouponChange(null);
  };

  if (!activeMethods.length) return <p role="status" className="text-sm text-muted-foreground">No active payment methods are available.</p>;

  return <div className="space-y-3">
    <div role="tablist" aria-label="Payment method" className="flex flex-wrap gap-2">
      {activeMethods.map((method) => <button
        key={method.id}
        type="button"
        role="tab"
        aria-selected={selected?.id === method.id}
        onClick={() => onMethodChange(method.id)}
        className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${selected?.id === method.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background/50 text-muted-foreground hover:bg-accent hover:text-foreground"}`}
      >{method.name}</button>)}
    </div>

    {planAmount && (
      <div className="border border-border/60 bg-card/70 backdrop-blur-sm rounded-xl p-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground shrink-0">Have a coupon code?</span>
        <Input
          value={code}
          onChange={(e) => { setCode(e.target.value); setQuote(null); setCouponError(""); }}
          placeholder="Coupon code"
          maxLength={40}
          className="text-xs h-7 w-48 sm:w-auto flex-1 min-w-0"
          disabled={applying}
        />
        <Button variant="outline" size="sm" disabled={applying || !code.trim()} onClick={applyCoupon}>
          {applying ? "Applying…" : "Apply"}
        </Button>
        {quote && (
          <Button variant="destructive" size="sm" onClick={removeCoupon} className="text-xs h-7">
            Remove
          </Button>
        )}
      </div>
    )}

    {couponError && <p role="alert" className="text-destructive text-xs">{couponError}</p>}

    {quote && planAmount && quote.discount > 0 && (
      <div className="text-xs text-muted-foreground flex items-center gap-2">
        <span className="line-through">{qarDisplay(planAmount)}</span>
        <span>− {qarDisplay(quote.discount)}</span>
        <span className="font-medium">Final: {qarDisplay(quote.total)}</span>
      </div>
    )}

    {selected && <Card className="border-border bg-background/40">
      <CardContent className="grid gap-3 p-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        {selected.image ? <div className="flex flex-col items-center gap-1.5">
          <button type="button" onClick={() => setPreviewOpen(true)} className="rounded-xl bg-white p-2 shadow-sm ring-1 ring-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={`Tap to enlarge ${selected.name} QR code`}>
            <img src={selected.image} alt={`${selected.name} payment QR code`} className="h-36 w-36 object-contain sm:h-40 sm:w-40" />
          </button>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setPreviewOpen(true)}><Expand className="mr-1.5 h-3.5 w-3.5" />Tap to Enlarge QR</Button>
        </div> : <div className="grid h-36 w-36 place-items-center rounded-xl border border-dashed border-border text-center text-xs text-muted-foreground sm:h-40 sm:w-40">QR code unavailable</div>}

        <div className="min-w-0 space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{selected.name}</h3><Badge variant="secondary">Payment method</Badge></div>
          {selected.payee_name && <p className="text-xs text-muted-foreground">Payee: {selected.payee_name}</p>}
          <div>
            <p className="text-xs text-muted-foreground">Account / UPI ID / mobile number</p>
            <div className="flex min-w-0 items-center gap-1"><p className="min-w-0 flex-1 break-all font-medium">{selected.account || "Account details unavailable"}</p>{selected.account && <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Copy payment account" title="Copy payment account" onClick={() => void copyAccount()}><Copy className="h-4 w-4" /></Button>}</div>
          </div>
          {selected.note && <p className="break-words text-xs leading-relaxed text-muted-foreground">{selected.note}</p>}
        </div>
      </CardContent>
    </Card>}

    <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{selected?.name ?? "Payment"} QR code</DialogTitle></DialogHeader>
        {selected?.image && <img src={selected.image} alt={`${selected.name} large payment QR code`} className="mx-auto max-h-[75vh] max-w-full rounded-xl bg-white p-3 object-contain" />}
      </DialogContent>
    </Dialog>
  </div>;
}

function qarDisplay(amount: number) {
  return `${new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(amount)} QAR`;
}
