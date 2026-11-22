import { useState } from "react";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { formatTransferEventAction, transferConditionLabels, transferReceiptStatusLabels, transferResolutionKindLabels, transferResolutionStatusLabels } from "../transfer.labels";
import { useActionTransferApproveReceipt, useActionTransferRejectReceipt, useActionTransferApproveLoss, useActionTransferRejectLoss, useActionTransferConfirmReturn, useActionTransferCancelResolution } from "../use.transfer";
import { TransferDecisionDialog } from "./transfer-decision-dialog";

interface TransferDetailSectionsProps { transfer: ResponseStockTransferDTO; sourceInScope: boolean; destinationInScope: boolean; onResolve: (lineId: string, maximum: number) => void; onPrintReceipt: (receiptId: string) => void }
interface ReceiptRowProps { slug: string; version: number; transferStatus: ResponseStockTransferDTO["status"]; destinationInScope: boolean; receipt: NonNullable<ResponseStockTransferDTO["receipts"]>[number]; items: NonNullable<ResponseStockTransferDTO["items"]>; onPrintReceipt: (receiptId: string) => void }
interface ResolutionRowProps { slug: string; documentNumber: string; version: number; transferStatus: ResponseStockTransferDTO["status"]; sourceInScope: boolean; destinationInScope: boolean; resolution: NonNullable<ResponseStockTransferDTO["resolutions"]>[number]; items: NonNullable<ResponseStockTransferDTO["items"]> }

export function TransferDetailSections({ transfer, sourceInScope, destinationInScope, onResolve, onPrintReceipt }: TransferDetailSectionsProps) {
  const numberClass = "text-right tabular-nums";
  return <div className="space-y-4">
    <Card>
      <CardHeader><h2 className="font-bold">Barang</h2></CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>{["Barang", "Kondisi", "Diminta", "Disiapkan", "Menunggu", "Dikirim", "Diterima", "Kembali", "Hilang", "Selisih"].map((label) => <TableHead key={label} className={label === "Barang" || label === "Kondisi" ? undefined : numberClass}>{label}</TableHead>)}</TableRow>
          </TableHeader>
          <TableBody>
            {(transfer.items ?? []).map((item) => <TableRow key={item.id}>
              <TableCell><span className="block font-medium">{item.item.name}</span><span className="text-xs text-muted-foreground">{item.item.code ?? "—"}</span></TableCell>
              <TableCell>{transferConditionLabels[item.stock_condition]}</TableCell>
              <TableCell className={numberClass}>{item.requested_qty}</TableCell>
              <TableCell className={numberClass}>{item.prepared_qty}</TableCell>
              <TableCell className={numberClass}>{item.pending_qty}</TableCell>
              <TableCell className={numberClass}>{item.sent_qty}</TableCell>
              <TableCell className={numberClass}>{item.received_qty}</TableCell>
              <TableCell className={numberClass}>{item.returned_qty}</TableCell>
              <TableCell className={numberClass}>{item.lost_qty}</TableCell>
              <TableCell className={numberClass}>
                <div className="flex items-center justify-end gap-2">
                  {formatQuantity(Number((item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty).toFixed(2)) || 0)}
                  {destinationInScope && transfer.status === "IN_TRANSIT" && item.free_qty > 0 && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button size="sm" variant="outline" onClick={() => onResolve(item.id, item.free_qty)}>Selesaikan Selisih</Button></Can>}
                </div>
              </TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
    {(transfer.receipts?.length ?? 0) > 0 && <Card><CardHeader><h2 className="font-bold">Penerimaan</h2></CardHeader><CardContent className="space-y-3">{transfer.receipts?.map((receipt) => <ReceiptRow key={receipt.id} slug={transfer.slug} version={transfer.version} transferStatus={transfer.status} destinationInScope={destinationInScope} receipt={receipt} items={transfer.items ?? []} onPrintReceipt={onPrintReceipt} />)}</CardContent></Card>}
    {(transfer.resolutions?.length ?? 0) > 0 && <Card><CardHeader><h2 className="font-bold">Selisih</h2></CardHeader><CardContent className="space-y-3">{transfer.resolutions?.map((resolution) => <ResolutionRow key={resolution.id} slug={transfer.slug} documentNumber={transfer.document_number} version={transfer.version} transferStatus={transfer.status} sourceInScope={sourceInScope} destinationInScope={destinationInScope} resolution={resolution} items={transfer.items ?? []} />)}</CardContent></Card>}
    <Card><CardHeader><h2 className="font-bold">Riwayat</h2></CardHeader><CardContent className="space-y-3">{(transfer.timeline ?? []).map((event) => <div key={`${event.action}-${event.created_at}`} className="border-l-2 border-border pl-3 text-sm"><p className="font-bold">{formatTransferEventAction(event.action)}</p><p className="text-muted-foreground">{event.actor.name} · {formatWib(event.created_at)}{event.reason ? ` · ${event.reason}` : ""}</p></div>)}</CardContent></Card>
  </div>;
}

function ReceiptRow({ slug, version, transferStatus, destinationInScope, receipt, items, onPrintReceipt }: ReceiptRowProps) {
  const [rejectOpen, setRejectOpen] = useState(false);
  const approve = useActionTransferApproveReceipt(slug, receipt.id);
  const reject = useActionTransferRejectReceipt(slug, receipt.id, rejectOpen);
  return <div className="space-y-2 border-b border-border pb-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span>Penerimaan #{receipt.sequence} · {receipt.checked_by.name} · {formatWib(receipt.created_at)}</span><StatusPill>{transferReceiptStatusLabels[receipt.status]}</StatusPill><span>{receipt.reject_reason}</span></div>
      <Table><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Barang</TableHead><TableHead className="text-right tabular-nums">Jumlah diterima</TableHead></TableRow></TableHeader><TableBody>{receipt.items.map((receiptItem) => { const item = items.find((line) => line.id === receiptItem.line_id); return <TableRow key={receiptItem.line_id}><TableCell>{item?.item.code ?? "—"}</TableCell><TableCell>{item?.item.name ?? "—"}</TableCell><TableCell className="text-right tabular-nums">{receiptItem.qty}</TableCell></TableRow>; })}</TableBody></Table>
    {destinationInScope && transferStatus === "IN_TRANSIT" && receipt.status === "PENDING_APPROVAL" && <Can perm={PERMISSIONS.warehouse.transferApproveReceive}><Button size="sm" disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: version }).catch(() => undefined)}>Setujui</Button><Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>Tolak</Button></Can>}
    {receipt.status === "ACCEPTED" && <Can perm={PERMISSIONS.warehouse.transferRead}><Button size="sm" variant="outline" onClick={() => onPrintReceipt(receipt.id)}>Cetak Bukti Penerimaan #{receipt.sequence}</Button></Can>}
    <TransferDecisionDialog open={rejectOpen} title="Tolak Penerimaan" requiresReason pending={reject.isPending} onOpenChange={setRejectOpen} onConfirm={(body) => reject.mutateAsync({ ...body, expected_version: version })} />
  </div>;
}

function ResolutionRow({ slug, documentNumber, version, transferStatus, sourceInScope, destinationInScope, resolution, items }: ResolutionRowProps) {
  const [approveOpen, setApproveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const approve = useActionTransferApproveLoss(slug, resolution.id, approveOpen);
  const reject = useActionTransferRejectLoss(slug, resolution.id, rejectOpen);
  const confirm = useActionTransferConfirmReturn(slug, resolution.id);
  const cancel = useActionTransferCancelResolution(slug, resolution.id, cancelOpen);
  const itemName = items.find((item) => item.id === resolution.line_id)?.item.name ?? "Barang";
  return <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2 text-sm"><span>{transferResolutionKindLabels[resolution.kind]} · {itemName} · {resolution.qty} · {resolution.reason}</span><StatusPill>{transferResolutionStatusLabels[resolution.status]}</StatusPill>
    {sourceInScope && transferStatus === "IN_TRANSIT" && resolution.status === "PENDING" && resolution.kind === "RETURN" && <Can perm={PERMISSIONS.warehouse.transferSend}><Button size="sm" disabled={confirm.isPending} onClick={() => void confirm.mutateAsync({ expected_version: version }).catch(() => undefined)}>Konfirmasi Kembali</Button></Can>}
    {destinationInScope && transferStatus === "IN_TRANSIT" && resolution.status === "PENDING" && resolution.kind === "LOSS" && <Can perm={PERMISSIONS.warehouse.transferApproveLoss}><Button size="sm" disabled={approve.isPending} onClick={() => setApproveOpen(true)}>Setujui</Button><Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>Tolak</Button></Can>}
    {destinationInScope && transferStatus === "IN_TRANSIT" && resolution.status === "PENDING" && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => setCancelOpen(true)}>Batalkan</Button></Can>}
    <TransferDecisionDialog open={rejectOpen} title={`Tolak Kehilangan ${documentNumber} (${resolution.qty} unit)?`} confirmLabel="Tolak" summary={`${documentNumber} · ${itemName} · ${resolution.qty} unit`} requiresReason pending={reject.isPending} onOpenChange={setRejectOpen} onConfirm={(body) => reject.mutateAsync({ ...body, expected_version: version })} />
    <ConfirmDialog open={approveOpen} title={`Setujui Kehilangan ${documentNumber} (${resolution.qty} unit)?`} description={`${itemName} · ${documentNumber} · ${resolution.qty} unit`} confirmLabel="Setujui" variant="destructive" isPending={approve.isPending} onOpenChange={setApproveOpen} onConfirm={async () => { await approve.mutateAsync({ expected_version: version }); }} />
    <ConfirmDialog open={cancelOpen} title={`Batalkan Penyelesaian ${documentNumber} (${resolution.qty} unit)?`} description={`${itemName} · ${documentNumber} · ${resolution.qty} unit`} confirmLabel="Batalkan Penyelesaian" cancelLabel="Kembali" variant="destructive" isPending={cancel.isPending} onOpenChange={setCancelOpen} onConfirm={async () => { await cancel.mutateAsync({ expected_version: version }); }} />
  </div>;
}
