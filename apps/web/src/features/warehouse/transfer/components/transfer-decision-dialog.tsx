import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { RequestStockTransferActionDTO } from "@erp/shared/warehouse/transfer/transfer.schema";

export function TransferDecisionDialog({ open, title, requiresReason = false, pending = false, onOpenChange, onConfirm }: {
  open: boolean; title: string; requiresReason?: boolean; pending?: boolean; onOpenChange: (open: boolean) => void;
  onConfirm: (body: Omit<RequestStockTransferActionDTO, "idempotency_key">) => Promise<unknown>;
}) {
  const [reason, setReason] = useState("");
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
    {requiresReason && <label className="text-xs font-bold">Alasan<Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} /></label>}
    <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button><Button disabled={pending || (requiresReason && !reason.trim())} onClick={() => void onConfirm({ reason: reason.trim() || undefined })}>Simpan</Button></DialogFooter>
  </DialogContent></Dialog>;
}
