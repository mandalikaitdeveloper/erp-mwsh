import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { RequestStockTransferResolutionDTO } from "@erp/shared/warehouse/transfer/transfer.schema";

export function TransferResolutionDialog({ open, lineId, maximum, pending = false, onOpenChange, onSave }: {
  open: boolean; lineId: string; maximum: number; pending?: boolean; onOpenChange: (open: boolean) => void;
  onSave: (body: Omit<RequestStockTransferResolutionDTO, "idempotency_key" | "expected_version">) => Promise<unknown>;
}) {
  const [kind, setKind] = useState<"RETURN" | "LOSS">("RETURN");
  const [qty, setQty] = useState(maximum);
  const [reason, setReason] = useState("");
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Selesaikan Selisih</DialogTitle></DialogHeader>
    <div className="space-y-3"><p className="text-xs text-muted-foreground">Sisa selisih: {maximum}</p><div className="flex gap-2"><Button type="button" variant={kind === "RETURN" ? "default" : "outline"} onClick={() => setKind("RETURN")}>Kembali ke gudang asal</Button><Button type="button" variant={kind === "LOSS" ? "default" : "outline"} onClick={() => setKind("LOSS")}>Hilang</Button></div><label className="text-xs font-bold">Jumlah<Input type="number" min="0.01" max={maximum} step="0.01" value={qty} onChange={(event) => setQty(Number(event.target.value))} /></label><label className="text-xs font-bold">Alasan<Textarea value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></label></div>
    <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button><Button disabled={pending || qty <= 0 || qty > maximum || !reason.trim()} onClick={() => void onSave({ line_id: lineId, kind, qty, reason: reason.trim() })}>Simpan</Button></DialogFooter>
  </DialogContent></Dialog>;
}
