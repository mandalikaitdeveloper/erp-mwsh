import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { transferQueries } from "../transfer.queries";
import { renderTransferPrintHtml } from "../transfer-print";
import { transferEntityLabels, transferPrintLabels, transferStatusLabels } from "../transfer.labels";
import { useTransferApproveSend, useTransferCancel, useTransferDetail, useTransferRejectSend, useTransferRequestSend, useTransferResolveDifference, useTransferSend, useTransferSubmit } from "../use.transfer";
import { TransferDecisionDialog } from "./transfer-decision-dialog";
import { TransferDetailSections } from "./transfer-detail-sections";
import { TransferResolutionDialog } from "./transfer-resolution-dialog";
import type { StockTransferPrintKindEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";

export function TransferDetail({ slug }: { slug: string }) {
  const transferQuery = useTransferDetail(slug);
  const transfer = transferQuery.data;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setError = useSetAtom(errorAtom);
  const submit = useTransferSubmit(slug);
  const requestSend = useTransferRequestSend(slug);
  const approve = useTransferApproveSend(slug);
  const reject = useTransferRejectSend(slug);
  const send = useTransferSend(slug);
  const cancel = useTransferCancel(slug);
  const [dialog, setDialog] = useState<"reject" | "cancel" | null>(null);
  const [resolution, setResolution] = useState<{ lineId: string; maximum: number } | null>(null);
  const resolveDifference = useTransferResolveDifference(slug);
  if (!transfer) return <p>Memuat transfer...</p>;
  const runPrint = async (kind: StockTransferPrintKindEnumDTO, receipt?: string) => {
    try {
      if (kind === "RECEIPT_PROOF" && !receipt) return;
      const query = kind === "RECEIPT_PROOF" ? { kind, receipt: receipt! } : { kind };
      await printHtmlInHost(async () => {
        const data = await queryClient.query({ ...transferQueries.print(slug, query), staleTime: 0 });
        return renderTransferPrintHtml(data);
      });
    } catch { setError({ message: "Gagal memuat dokumen cetak. Coba lagi." }); }
  };
  const decide = async (kind: "reject" | "cancel", body: { reason?: string }) => {
    if (kind === "reject") await reject.mutateAsync({ ...body, expected_version: transfer.version });
    else await cancel.mutateAsync({ ...body, expected_version: transfer.version });
    setDialog(null);
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><Link to="/warehouse/transfer" className="text-xs text-muted-foreground">Kembali ke daftar</Link><h1 className="mt-2 text-2xl font-bold">Transfer Stok: {transfer.document_number}</h1><p className="text-sm text-muted-foreground">{transferStatusLabels[transfer.status]}</p></div>
      <div className="flex flex-wrap gap-2"><Can perm={PERMISSIONS.warehouse.transferRead}><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline">Cetak</Button></DropdownMenuTrigger><DropdownMenuContent align="end">{(["PACKING_LIST", "DELIVERY_NOTE", "DIFFERENCE_REPORT"] as const).map((kind) => <DropdownMenuItem key={kind} onSelect={() => void runPrint(kind)}>{transferPrintLabels[kind]}</DropdownMenuItem>)}{transfer.receipts?.filter((receipt) => receipt.status === "ACCEPTED").map((receipt) => <Can key={receipt.id} perm={PERMISSIONS.warehouse.transferRead}><DropdownMenuItem onSelect={() => void runPrint("RECEIPT_PROOF", receipt.id)}>Cetak Bukti Penerimaan #{receipt.sequence}</DropdownMenuItem></Can>)}</DropdownMenuContent></DropdownMenu></Can>
      {transfer.status === "DRAFT" && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button variant="outline" asChild><Link to="/warehouse/transfer/$slug/edit" params={{ slug }}>Ubah</Link></Button><Button variant="outline" disabled={submit.isPending} onClick={() => void submit.mutateAsync({ expected_version: transfer.version })}>Ajukan</Button></Can>}
      {transfer.status === "PACKING_LIST" && <Can perm={PERMISSIONS.warehouse.transferPrepare}><Button asChild><Link to="/warehouse/transfer/$slug/prepare" params={{ slug }}>Siapkan</Link></Button></Can>}
      {transfer.status === "PREPARED" && <Can perm={PERMISSIONS.warehouse.transferPrepare}><Button onClick={() => void navigate({ to: "/warehouse/transfer/$slug/prepare", params: { slug } })}>Ubah Persiapan</Button><Button disabled={requestSend.isPending} onClick={() => void requestSend.mutateAsync({ expected_version: transfer.version })}>Ajukan Persetujuan</Button></Can>}
      {transfer.status === "PENDING_SEND_APPROVAL" && <Can perm={PERMISSIONS.warehouse.transferApproveSend}><Button disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: transfer.version })}>Setujui</Button><Button variant="outline" onClick={() => setDialog("reject")}>Tolak</Button></Can>}
      {transfer.status === "READY_TO_SEND" && <Can perm={PERMISSIONS.warehouse.transferSend}><Button disabled={send.isPending} onClick={() => void send.mutateAsync({ expected_version: transfer.version })}>Kirim</Button></Can>}
      {transfer.status === "IN_TRANSIT" && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button asChild><Link to="/warehouse/transfer/$slug/receive" params={{ slug }}>Catat Penerimaan</Link></Button></Can>}
      {["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"].includes(transfer.status) && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button variant="outline" onClick={() => setDialog("cancel")}>Batalkan</Button></Can>}</div></div>
    <Card><CardHeader><h2 className="font-bold">Informasi Transfer</h2></CardHeader><CardContent className="grid gap-3 text-sm md:grid-cols-3"><p>Gudang asal: {transfer.source_warehouse.name}</p><p>Gudang tujuan: {transfer.destination_warehouse.name}</p><p>Jenis: {transferEntityLabels[transfer.entity_type]}</p><p>Dibuat oleh: {transfer.created_by}</p><p>Tanggal: {transfer.created_at.toLocaleString("id-ID")}</p><p>Dikirim: {transfer.sent_by?.name ?? "—"}</p></CardContent></Card>
    <TransferDetailSections transfer={transfer} onResolve={(lineId, maximum) => setResolution({ lineId, maximum })} />
    <TransferDecisionDialog open={dialog !== null} title={dialog === "reject" ? "Tolak Transfer Stok" : "Batalkan Transfer Stok"} requiresReason pending={reject.isPending || cancel.isPending} onOpenChange={(open) => !open && setDialog(null)} onConfirm={(body) => decide(dialog ?? "cancel", body)} />
    {resolution && <TransferResolutionDialog open lineId={resolution.lineId} maximum={resolution.maximum} pending={resolveDifference.isPending} onOpenChange={(open) => !open && setResolution(null)} onSave={(body) => resolveDifference.mutateAsync({ ...body, expected_version: transfer.version })} />}
  </div>;
}
