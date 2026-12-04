import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ConfirmationCard({ open, title, description, label = "Confirm", destructive = false, onCancel, onConfirm }: {
  open: boolean; title: string; description: string; label?: string; destructive?: boolean;
  onCancel: () => void; onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onCancel(); }}>
    <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-lg bg-popover text-popover-foreground">
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
      <DialogFooter className="gap-2">
        <Button variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button variant={destructive ? "destructive" : "default"} disabled={busy} onClick={async () => {
          setBusy(true); try { await onConfirm(); } finally { setBusy(false); }
        }}>{busy ? "Please wait…" : label}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}