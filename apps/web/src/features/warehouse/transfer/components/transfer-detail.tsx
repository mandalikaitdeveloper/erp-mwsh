import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { printFailureMessage, printHtmlInHost } from "@/lib/utils/print-host";
import { formatWib } from "@/lib/utils";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { transferQueries } from "../transfer.queries";
import { renderTransferPrintHtml } from "../transfer-print";
import { transferEntityLabels, transferPrintLabels, transferStatusLabels } from "../transfer.labels";
import { useActionTransferApproveSend, useActionTransferCancel, useTransferDetail, useActionTransferRejectSend, useActionTransferRequestSend, useActionTransferResolveDifference, useActionTransferSend, useActionTransferSubmit } from "../use.transfer";
import { TransferDecisionDialog } from "./transfer-decision-dialog";
import { TransferDetailSections } from "./transfer-detail-sections";
import { TransferResolutionDialog } from "./transfer-resolution-dialog";
import type { StockTransferPrintKindEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";

interface TransferDetailProps { slug: string }

export function TransferDetail({ slug }: TransferDetailProps) {
  const [dialog, setDialog] = useState<"reject" | "cancel" | "send" | null>(null);
  const [resolution, setResolution] = useState<{ lineId: string; maximum: number } | null>(null);
  const [insufficientStockMessage, setInsufficientStockMessage] = useState<string | null>(null);
  const transferQuery = useTransferDetail(slug);
  const transfer = transferQuery.data;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setError = useSetAtom(errorAtom);
  const submit = useActionTransferSubmit(slug);
  const requestSend = useActionTransferRequestSend(slug);
  const approve = useActionTransferApproveSend(slug);
  const reject = useActionTransferRejectSend(slug, dialog === "reject");
  const send = useActionTransferSend(slug, dialog === "send");
  const cancel = useActionTransferCancel(slug, dialog === "cancel");
  const resolveDifference = useActionTransferResolveDifference(slug, resolution !== null);
  if (transferQuery.isPending) return <div aria-label="Memuat transfer" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
  if (transferQuery.isError || !transfer) return <Alert variant="destructive"><AlertDescription>Gagal memuat transfer. <Button variant="outline" onClick={() => void transferQuery.refetch()}>Coba lagi</Button></AlertDescription></Alert>;
  const runPrint = async (kind: StockTransferPrintKindEnumDTO, receipt?: string) => {
    try {
      if (kind === "RECEIPT_PROOF" && !receipt) return;
      const query = kind === "RECEIPT_PROOF" ? { kind, receipt: receipt! } : { kind };
      await printHtmlInHost(async () => {
        const data = await queryClient.query({ ...transferQueries.print(slug, query), staleTime: 0 });
        return renderTransferPrintHtml(data);
      });
    } catch (error) { setError({ message: printFailureMessage(error) }); }
  };
  const decide = async (kind: "reject" | "cancel", body: { reason?: string }) => {
    if (kind === "reject") await reject.mutateAsync({ ...body, expected_version: transfer.version });
    else await cancel.mutateAsync({ ...body, expected_version: transfer.version });
    setDialog(null);
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><Link to="/warehouse/transfer" className="text-xs text-muted-foreground">Kembali ke daftar</Link><h1 className="mt-2 text-2xl font-bold">Transfer Stok: {transfer.document_number}</h1><p className="text-sm text-muted-foreground">{transferStatusLabels[transfer.status]}</p></div>
      <div className="flex flex-wrap gap-2"><Can perm={PERMISSIONS.warehouse.transferRead}><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline">Cetak</Button></DropdownMenuTrigger><DropdownMenuContent align="end">{!["DRAFT", "CANCELLED"].includes(transfer.status) && <DropdownMenuItem onSelect={() => void runPrint("PACKING_LIST")}>{transferPrintLabels.PACKING_LIST}</DropdownMenuItem>}{["IN_TRANSIT", "COMPLETED"].includes(transfer.status) && <DropdownMenuItem onSelect={() => void runPrint("DELIVERY_NOTE")}>{transferPrintLabels.DELIVERY_NOTE}</DropdownMenuItem>}{(transfer.items ?? []).some((item) => item.free_qty > 0) || (transfer.resolutions?.length ?? 0) > 0 ? <DropdownMenuItem onSelect={() => void runPrint("DIFFERENCE_REPORT")}>{transferPrintLabels.DIFFERENCE_REPORT}</DropdownMenuItem> : null}{transfer.receipts?.filter((receipt) => receipt.status === "ACCEPTED").map((receipt) => <DropdownMenuItem key={receipt.id} onSelect={() => void runPrint("RECEIPT_PROOF", receipt.id)}>Cetak Bukti Penerimaan #{receipt.sequence}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></Can>
      {transfer.status === "DRAFT" && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button variant="outline" asChild><Link to="/warehouse/transfer/$slug/edit" params={{ slug }}>Ubah</Link></Button><Button variant="outline" disabled={submit.isPending} onClick={() => void submit.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Ajukan</Button></Can>}
      {transfer.status === "PACKING_LIST" && <Can perm={PERMISSIONS.warehouse.transferPrepare}><Button asChild><Link to="/warehouse/transfer/$slug/prepare" params={{ slug }}>Siapkan</Link></Button></Can>}
      {transfer.status === "PREPARED" && <Can perm={PERMISSIONS.warehouse.transferPrepare}><Button variant="outline" onClick={() => void navigate({ to: "/warehouse/transfer/$slug/prepare", params: { slug } })}>Ubah Persiapan</Button><Button disabled={requestSend.isPending} onClick={() => void requestSend.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Ajukan Persetujuan</Button></Can>}
      {transfer.status === "PENDING_SEND_APPROVAL" && <Can perm={PERMISSIONS.warehouse.transferApproveSend}><Button disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Setujui</Button><Button variant="outline" onClick={() => setDialog("reject")}>Tolak</Button></Can>}
      {transfer.status === "READY_TO_SEND" && <Can perm={PERMISSIONS.warehouse.transferSend}><Button onClick={() => { setInsufficientStockMessage(null); setDialog("send"); }}>Kirim</Button></Can>}
      {transfer.status === "IN_TRANSIT" && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button asChild><Link to="/warehouse/transfer/$slug/receive" params={{ slug }}>Catat Penerimaan</Link></Button></Can>}
      {["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"].includes(transfer.status) && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button variant="outline" onClick={() => setDialog("cancel")}>Batalkan</Button></Can>}</div></div>
    <Card><CardHeader><h2 className="font-bold">Informasi Transfer</h2></CardHeader><CardContent className="grid gap-3 text-sm md:grid-cols-3"><p>Gudang asal: {transfer.source_warehouse.name}</p><p>Gudang tujuan: {transfer.destination_warehouse.name}</p><p>Jenis: {transferEntityLabels[transfer.entity_type]}</p><p>Dibuat oleh: {transfer.created_by}</p><p>Tanggal: {formatWib(transfer.created_at)}</p><p>Dikirim: {transfer.sent_by?.name ?? "—"}</p></CardContent></Card>
    {insufficientStockMessage && <Alert variant="destructive"><AlertDescription>{insufficientStockMessage}</AlertDescription></Alert>}
    <TransferDetailSections transfer={transfer} onResolve={(lineId, maximum) => setResolution({ lineId, maximum })} onPrintReceipt={(receiptId) => void runPrint("RECEIPT_PROOF", receiptId)} />
    <TransferDecisionDialog open={dialog !== null} title={dialog === "reject" ? "Tolak Transfer Stok" : dialog === "send" ? "Kirim Transfer Stok" : "Batalkan Transfer Stok"} requiresReason={dialog === "reject" || dialog === "cancel"} confirmLabel={dialog === "send" ? "Kirim" : "Simpan"} summary={`${transfer.document_number} · ${transfer.items?.reduce((sum, item) => sum + item.prepared_qty, 0) ?? 0} barang disiapkan`} pending={reject.isPending || cancel.isPending || send.isPending} onOpenChange={(open) => !open && setDialog(null)} onConfirm={async (body) => { if (dialog === "send") { try { await send.mutateAsync({ expected_version: transfer.version }); } catch (error) { if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_INSUFFICIENT") setInsufficientStockMessage(error.message); throw error; } } else await decide(dialog ?? "cancel", body); }} />
    {resolution && <TransferResolutionDialog open lineId={resolution.lineId} itemName={transfer.items?.find((item) => item.id === resolution.lineId)?.item.name ?? "Barang"} entityType={transfer.entity_type} maximum={resolution.maximum} pending={resolveDifference.isPending} onOpenChange={(open) => !open && setResolution(null)} onSave={(body) => resolveDifference.mutateAsync({ ...body, expected_version: transfer.version })} />}
  </div>;
}
