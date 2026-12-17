import { useState } from "react";
import { Copy, Expand } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PaymentMethod } from "@/lib/subscriptions";

export type CheckoutPaymentMethod = PaymentMethod & { image?: string };

export function CheckoutPaymentSelector({
  methods,
  selectedMethodId,
  onMethodChange,
}: {
  methods: CheckoutPaymentMethod[];
  selectedMethodId: string;
  onMethodChange: (methodId: string) => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const activeMethods = methods.filter((method) => method.active);
  const selected = activeMethods.find((method) => method.id === selectedMethodId) ?? activeMethods[0];

  const copyAccount = async () => {
    if (!selected?.account) return;
    try {
      await navigator.clipboard.writeText(selected.account);
      toast.success("Copied!");
    } catch {
      toast.error("Copy unavailable. Please copy the displayed account.");
    }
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
