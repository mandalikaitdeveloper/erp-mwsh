import { useState } from "react";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { transferConditionLabels } from "../transfer.labels";
import { useTransferApproveReceipt, useTransferRejectReceipt, useTransferApproveLoss, useTransferRejectLoss, useTransferConfirmReturn, useTransferCancelResolution } from "../use.transfer";
import { TransferDecisionDialog } from "./transfer-decision-dialog";

export function TransferDetailSections({ transfer, onResolve }: { transfer: ResponseStockTransferDTO; onResolve: (lineId: string, maximum: number) => void }) {
  return <div className="space-y-4">
    <Card><CardHeader><h2 className="font-bold">Barang</h2></CardHeader><CardContent><Table><TableHeader><TableRow>{["Barang", "Kondisi", "Diminta", "Disiapkan", "Dikirim", "Diterima", "Kembali", "Hilang", "Selisih"].map((label) => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>{(transfer.items ?? []).map((item) => <TableRow key={item.id}><TableCell>{item.item.name}</TableCell><TableCell>{transferConditionLabels[item.stock_condition]}</TableCell><TableCell>{item.requested_qty}</TableCell><TableCell>{item.prepared_qty}</TableCell><TableCell>{item.sent_qty}</TableCell><TableCell>{item.received_qty}</TableCell><TableCell>{item.returned_qty}</TableCell><TableCell>{item.lost_qty}</TableCell><TableCell>{item.free_qty}{item.free_qty > 0 && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button size="sm" variant="outline" onClick={() => onResolve(item.id, item.free_qty)}>Selesaikan Selisih</Button></Can>}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
    {(transfer.receipts?.length ?? 0) > 0 && <Card><CardHeader><h2 className="font-bold">Penerimaan</h2></CardHeader><CardContent className="space-y-3">{transfer.receipts?.map((receipt) => <ReceiptRow key={receipt.id} slug={transfer.slug} version={transfer.version} receipt={receipt} />)}</CardContent></Card>}
    {(transfer.resolutions?.length ?? 0) > 0 && <Card><CardHeader><h2 className="font-bold">Selisih</h2></CardHeader><CardContent className="space-y-3">{transfer.resolutions?.map((resolution) => <ResolutionRow key={resolution.id} slug={transfer.slug} version={transfer.version} resolution={resolution} />)}</CardContent></Card>}
    <Card><CardHeader><h2 className="font-bold">Riwayat</h2></CardHeader><CardContent className="space-y-3">{(transfer.timeline ?? []).map((event, index) => <div key={`${event.action}-${index}`} className="border-l-2 border-border pl-3 text-sm"><p className="font-bold">{event.action}</p><p className="text-muted-foreground">{event.actor.name} · {formatWib(event.created_at)}{event.reason ? ` · ${event.reason}` : ""}</p></div>)}</CardContent></Card>
  </div>;
}

function ReceiptRow({ slug, version, receipt }: { slug: string; version: number; receipt: NonNullable<ResponseStockTransferDTO["receipts"]>[number] }) {
  const approve = useTransferApproveReceipt(slug, receipt.id);
  const reject = useTransferRejectReceipt(slug, receipt.id);
  const [rejectOpen, setRejectOpen] = useState(false);
  return <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-sm"><span>Penerimaan #{receipt.sequence} · {receipt.checked_by.name} · {formatWib(receipt.created_at)}</span><StatusPill>{receipt.status}</StatusPill><span>{receipt.reject_reason}</span>
    {receipt.status === "PENDING_APPROVAL" && <Can perm={PERMISSIONS.warehouse.transferApproveReceive}><Button size="sm" disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: version })}>Setujui</Button><Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>Tolak</Button></Can>}
    <TransferDecisionDialog open={rejectOpen} title="Tolak Penerimaan" requiresReason pending={reject.isPending} onOpenChange={setRejectOpen} onConfirm={(body) => reject.mutateAsync({ ...body, expected_version: version })} />
  </div>;
}

function ResolutionRow({ slug, version, resolution }: { slug: string; version: number; resolution: NonNullable<ResponseStockTransferDTO["resolutions"]>[number] }) {
  const approve = useTransferApproveLoss(slug, resolution.id);
  const reject = useTransferRejectLoss(slug, resolution.id);
  const confirm = useTransferConfirmReturn(slug, resolution.id);
  const cancel = useTransferCancelResolution(slug, resolution.id);
  const [rejectOpen, setRejectOpen] = useState(false);
  return <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2 text-sm"><span>{resolution.kind === "RETURN" ? "Retur" : "Kehilangan"} · {resolution.qty} · {resolution.reason}</span><StatusPill>{resolution.status}</StatusPill>
    {resolution.status === "PENDING" && resolution.kind === "RETURN" && <Can perm={PERMISSIONS.warehouse.transferSend}><Button size="sm" disabled={confirm.isPending} onClick={() => void confirm.mutateAsync({ expected_version: version })}>Konfirmasi Kembali</Button></Can>}
    {resolution.status === "PENDING" && resolution.kind === "LOSS" && <Can perm={PERMISSIONS.warehouse.transferApproveLoss}><Button size="sm" disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: version })}>Setujui</Button><Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>Tolak</Button></Can>}
    {resolution.status === "PENDING" && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => void cancel.mutateAsync({ expected_version: version })}>Batalkan</Button></Can>}
    <TransferDecisionDialog open={rejectOpen} title="Tolak Penyelesaian Selisih" requiresReason pending={reject.isPending} onOpenChange={setRejectOpen} onConfirm={(body) => reject.mutateAsync({ ...body, expected_version: version })} />
  </div>;
}
