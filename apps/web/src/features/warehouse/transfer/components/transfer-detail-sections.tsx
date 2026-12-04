import { useState, type ReactNode } from "react";
import type { ResponseStockTransferDTO, StockTransferFrozenSideEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Can } from "@/components/auth/can";
import { ObjectPageSection, type ObjectPageSectionLink } from "@/components/layout/object-page";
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

interface TransferDetailSectionsProps { transfer: ResponseStockTransferDTO; sourceInScope: boolean; destinationInScope: boolean; frozenSides: readonly StockTransferFrozenSideEnumDTO[]; onResolve: (lineId: string, maximum: number) => void; onPrintReceipt: (receiptId: string) => void }
interface ReceiptRowProps { destinationName: string; slug: string; version: number; transferStatus: ResponseStockTransferDTO["status"]; destinationInScope: boolean; destinationFrozen: boolean; receipt: NonNullable<ResponseStockTransferDTO["receipts"]>[number]; items: NonNullable<ResponseStockTransferDTO["items"]>; onPrintReceipt: (receiptId: string) => void }
interface ResolutionRowProps { slug: string; documentNumber: string; version: number; transferStatus: ResponseStockTransferDTO["status"]; sourceInScope: boolean; sourceFrozen: boolean; destinationInScope: boolean; resolution: NonNullable<ResponseStockTransferDTO["resolutions"]>[number]; items: NonNullable<ResponseStockTransferDTO["items"]> }

/** The anchors of the object page header; a section shows only when it has content. */
export function transferDetailSectionLinks(transfer: ResponseStockTransferDTO): ObjectPageSectionLink[] {
  return [
    { id: "barang", label: "Barang" },
    ...((transfer.receipts?.length ?? 0) > 0 ? [{ id: "penerimaan", label: "Penerimaan" }] : []),
    ...((transfer.resolutions?.length ?? 0) > 0 ? [{ id: "selisih", label: "Selisih" }] : []),
    { id: "riwayat", label: "Riwayat" },
  ];
}

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-0 rounded-md border-border py-0 shadow-none">
      <CardHeader className="border-b border-border p-4"><h2 className="text-sm font-semibold text-foreground">{title}</h2></CardHeader>
      <CardContent className="p-4">{children}</CardContent>
    </Card>
  );
}

// The item stays visible on the left and the difference with its action on the right while the middle scrolls.
const PIN_LEFT = "sticky left-0 z-10 border-r border-border";
const PIN_RIGHT = "sticky right-0 z-10 border-l border-border";
const QUANTITY_HEADS = ["Diminta", "Dipesan", "Disiapkan", "Menunggu", "Dikirim", "Diterima", "Kembali", "Hilang", "Selisih"];

export function TransferDetailSections({ transfer, sourceInScope, destinationInScope, frozenSides, onResolve, onPrintReceipt }: TransferDetailSectionsProps) {
  const numberClass = "text-right tabular-nums";
  // A frozen side answers 409 to the actions that post stock there (BR57); the loss approval and the reject stay (no Warehouse check).
  const sourceFrozen = frozenSides.includes("SOURCE");
  const destinationFrozen = frozenSides.includes("DESTINATION");
  return <div className="flex flex-col gap-5">
    <ObjectPageSection id="barang" label="Barang">
      <SectionCard title="Barang">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className={`${PIN_LEFT} bg-muted`}>Barang</TableHead>
              <TableHead>Kondisi</TableHead>
              {QUANTITY_HEADS.map((label) => <TableHead key={label} className={label === "Selisih" ? `${numberClass} ${PIN_RIGHT} bg-muted` : numberClass}>{label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(transfer.items ?? []).map((item) => <TableRow key={item.id}>
              <TableCell className={`${PIN_LEFT} bg-card`}><span className="block font-medium">{item.item.name}</span><span className="text-xs text-muted-foreground">{(item.item.sku ?? item.item.code) ? `SKU/Barcode: ${item.item.sku ?? item.item.code}` : "SKU/Barcode belum tersedia"}</span></TableCell>
              <TableCell><span className={item.stock_condition === "GOOD" ? "text-success" : "text-destructive"}>{transferConditionLabels[item.stock_condition]}</span></TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.requested_qty)}</TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.reserved_qty ?? 0)}</TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.prepared_qty)}</TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.pending_qty)}</TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.sent_qty)}</TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.received_qty)}</TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.returned_qty)}</TableCell>
              <TableCell className={numberClass}>{formatQuantity(item.lost_qty)}</TableCell>
              <TableCell className={`${numberClass} ${PIN_RIGHT} bg-card`}>
                <div className="flex items-center justify-end gap-2">
                  {formatQuantity(Number((item.sent_qty - item.received_qty - item.returned_qty - item.lost_qty).toFixed(2)) || 0)}
                  {destinationInScope && transfer.status === "IN_TRANSIT" && item.free_qty > 0 && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button size="sm" variant="outline" onClick={() => onResolve(item.id, item.free_qty)}>Selesaikan Selisih</Button></Can>}
                </div>
              </TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </SectionCard>
    </ObjectPageSection>
    {(transfer.receipts?.length ?? 0) > 0 && <ObjectPageSection id="penerimaan" label="Penerimaan"><SectionCard title="Penerimaan"><div className="flex flex-col gap-4">{transfer.receipts?.map((receipt) => <ReceiptRow key={receipt.id} destinationName={transfer.destination_warehouse.name} slug={transfer.slug} version={transfer.version} transferStatus={transfer.status} destinationInScope={destinationInScope} destinationFrozen={destinationFrozen} receipt={receipt} items={transfer.items ?? []} onPrintReceipt={onPrintReceipt} />)}</div></SectionCard></ObjectPageSection>}
    {(transfer.resolutions?.length ?? 0) > 0 && <ObjectPageSection id="selisih" label="Selisih"><SectionCard title="Selisih"><div className="flex flex-col gap-3">{transfer.resolutions?.map((resolution) => <ResolutionRow key={resolution.id} slug={transfer.slug} documentNumber={transfer.document_number} version={transfer.version} transferStatus={transfer.status} sourceInScope={sourceInScope} sourceFrozen={sourceFrozen} destinationInScope={destinationInScope} resolution={resolution} items={transfer.items ?? []} />)}</div></SectionCard></ObjectPageSection>}
    <ObjectPageSection id="riwayat" label="Riwayat">
      <SectionCard title="Riwayat"><div className="flex flex-col gap-3">{(transfer.timeline ?? []).map((event) => <div key={`${event.action}-${event.created_at}`} className="border-l-2 border-border pl-3 text-sm"><p className="font-semibold">{formatTransferEventAction(event.action)}</p><p className="text-muted-foreground">{event.actor.name} · {formatWib(event.created_at)}{event.reason ? ` · ${event.reason}` : ""}</p>{event.details?.map((detail) => <p key={detail.line_id}>{transfer.items?.find((item) => item.id === detail.line_id)?.item.name ?? detail.item_id}: {formatQuantity(detail.reserved_before)} → {formatQuantity(detail.reserved_after)}</p>)}</div>)}</div></SectionCard>
    </ObjectPageSection>
  </div>;
}

function ReceiptRow({ destinationName, slug, version, transferStatus, destinationInScope, destinationFrozen, receipt, items, onPrintReceipt }: ReceiptRowProps) {
  const [rejectOpen, setRejectOpen] = useState(false);
  const approve = useActionTransferApproveReceipt(slug, receipt.id);
  const reject = useActionTransferRejectReceipt(slug, receipt.id, rejectOpen);
  return <div className="flex flex-col gap-3 rounded-md border border-border p-3 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Penerimaan #{receipt.sequence}</h3><StatusPill>{transferReceiptStatusLabels[receipt.status]}</StatusPill></div>
        <p className="text-xs text-muted-foreground">Penerimaan dicatat oleh: {receipt.checked_by.name} · {formatWib(receipt.created_at)}</p>
        <p className="text-xs text-muted-foreground">Gudang tujuan: {destinationName}</p>
        {receipt.decided_by && <p className="text-xs text-muted-foreground">{receipt.status === "REJECTED" ? "Ditolak oleh" : "Disetujui oleh"}: {receipt.decided_by.name}{receipt.decided_at ? ` · ${formatWib(receipt.decided_at)}` : ""}</p>}
        {receipt.reject_reason && <p className="mt-1 text-xs text-destructive">Alasan penolakan: {receipt.reject_reason}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {destinationInScope && transferStatus === "IN_TRANSIT" && receipt.status === "PENDING_APPROVAL" && <Can perm={PERMISSIONS.warehouse.transferApproveReceive}>{!destinationFrozen && <Button size="sm" disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: version }).catch(() => undefined)}>Setujui</Button>}<Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>Tolak</Button></Can>}
        {receipt.status === "ACCEPTED" && <Can perm={PERMISSIONS.warehouse.transferRead}><Button size="sm" variant="outline" onClick={() => onPrintReceipt(receipt.id)}>Cetak Bukti Penerimaan #{receipt.sequence}</Button></Can>}
      </div>
    </div>
    <Table><TableHeader><TableRow><TableHead>SKU/Barcode</TableHead><TableHead>Barang</TableHead><TableHead className="text-right tabular-nums">Jumlah Diterima</TableHead></TableRow></TableHeader><TableBody>{receipt.items.map((receiptItem) => { const item = items.find((line) => line.id === receiptItem.line_id); return <TableRow key={receiptItem.line_id}><TableCell>{item ? item.item.code || "Belum tersedia" : "—"}</TableCell><TableCell>{item?.item.name ?? "—"}</TableCell><TableCell className="text-right tabular-nums">{formatQuantity(receiptItem.qty)}</TableCell></TableRow>; })}</TableBody></Table>
    <TransferDecisionDialog open={rejectOpen} title="Tolak Penerimaan" requiresReason pending={reject.isPending} onOpenChange={setRejectOpen} onConfirm={(body) => reject.mutateAsync({ ...body, expected_version: version })} />
  </div>;
}

function ResolutionRow({ slug, documentNumber, version, transferStatus, sourceInScope, sourceFrozen, destinationInScope, resolution, items }: ResolutionRowProps) {
  const [approveOpen, setApproveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const approve = useActionTransferApproveLoss(slug, resolution.id, approveOpen);
  const reject = useActionTransferRejectLoss(slug, resolution.id, rejectOpen);
  const confirm = useActionTransferConfirmReturn(slug, resolution.id);
  const cancel = useActionTransferCancelResolution(slug, resolution.id, cancelOpen);
  const itemName = items.find((item) => item.id === resolution.line_id)?.item.name ?? "Barang";
  return <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{transferResolutionKindLabels[resolution.kind]} · {itemName}</h3><StatusPill>{transferResolutionStatusLabels[resolution.status]}</StatusPill></div>
      <p className="text-xs text-muted-foreground"><span className="tabular-nums">{formatQuantity(resolution.qty)}</span> unit · {resolution.reason}</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
    {sourceInScope && !sourceFrozen && transferStatus === "IN_TRANSIT" && resolution.status === "PENDING" && resolution.kind === "RETURN" && <Can perm={PERMISSIONS.warehouse.transferSend}><Button size="sm" disabled={confirm.isPending} onClick={() => void confirm.mutateAsync({ expected_version: version }).catch(() => undefined)}>Konfirmasi Kembali</Button></Can>}
    {destinationInScope && transferStatus === "IN_TRANSIT" && resolution.status === "PENDING" && resolution.kind === "LOSS" && <Can perm={PERMISSIONS.warehouse.transferApproveLoss}><Button size="sm" disabled={approve.isPending} onClick={() => setApproveOpen(true)}>Setujui</Button><Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>Tolak</Button></Can>}
    {destinationInScope && transferStatus === "IN_TRANSIT" && resolution.status === "PENDING" && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => setCancelOpen(true)}>Batalkan</Button></Can>}
    </div>
    <TransferDecisionDialog open={rejectOpen} title={`Tolak Kehilangan ${documentNumber} (${resolution.qty} unit)?`} confirmLabel="Tolak" summary={`${documentNumber} · ${itemName} · ${resolution.qty} unit`} requiresReason pending={reject.isPending} onOpenChange={setRejectOpen} onConfirm={(body) => reject.mutateAsync({ ...body, expected_version: version })} />
    <ConfirmDialog open={approveOpen} title={`Setujui Kehilangan ${documentNumber} (${resolution.qty} unit)?`} description={`${itemName} · ${documentNumber} · ${resolution.qty} unit`} confirmLabel="Setujui" variant="destructive" isPending={approve.isPending} onOpenChange={setApproveOpen} onConfirm={async () => { await approve.mutateAsync({ expected_version: version }); }} />
    <ConfirmDialog open={cancelOpen} title={`Batalkan Penyelesaian ${documentNumber} (${resolution.qty} unit)?`} description={`${itemName} · ${documentNumber} · ${resolution.qty} unit`} confirmLabel="Batalkan Penyelesaian" cancelLabel="Kembali" variant="destructive" isPending={cancel.isPending} onOpenChange={setCancelOpen} onConfirm={async () => { await cancel.mutateAsync({ expected_version: version }); }} />
  </div>;
}
