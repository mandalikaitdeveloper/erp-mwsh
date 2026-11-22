import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import { usePageTitle } from "@/components/providers/page-title";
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

function stockShortLines(body: unknown): string[] {
  if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) return [];
  return body.details.flatMap((detail) => {
    if (typeof detail !== "object" || detail === null) return [];
    if ("message" in detail && typeof detail.message === "string") return [detail.message];
    if ("item_name" in detail && typeof detail.item_name === "string") {
      const available = "available_qty" in detail ? detail.available_qty : "?";
      const required = "required_qty" in detail ? detail.required_qty : "?";
      return [`${detail.item_name}: tersedia ${String(available)}, perlu ${String(required)}`];
    }
    return [];
  });
}

export function TransferDetail({ slug }: TransferDetailProps) {
  const [dialog, setDialog] = useState<"reject" | "cancel" | "send" | null>(null);
  const [resolution, setResolution] = useState<{ lineId: string; maximum: number } | null>(null);
  const [insufficientStockMessage, setInsufficientStockMessage] = useState<string | null>(null);
  const [insufficientStockLines, setInsufficientStockLines] = useState<string[]>([]);
  const transferQuery = useTransferDetail(slug);
  const transfer = transferQuery.data;
  usePageTitle(transfer ? `Transfer Stok: ${transfer.document_number}` : "Transfer Stok");
  const permissions = usePermissions();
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
  if (transferQuery.isError || !transfer) return <Alert variant="destructive"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void transferQuery.refetch()}>Coba Lagi</Button></Alert>;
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
  const canPrintPackingList = (transfer.status !== "DRAFT" && transfer.status !== "CANCELLED") || (transfer.status === "CANCELLED" && transfer.timeline?.some((event) => event.action === "SUBMIT") === true);
  const sourceInScope = permissions.has(PERMISSIONS.warehouse.read) || permissions.perms.includes(buildWarehouseReadKey(transfer.source_warehouse.slug));
  const destinationInScope = permissions.has(PERMISSIONS.warehouse.read) || permissions.perms.includes(buildWarehouseReadKey(transfer.destination_warehouse.slug));
  const canPrintDeliveryNote = transfer.status === "IN_TRANSIT" || transfer.status === "COMPLETED";
  const hasAcceptedReceipt = transfer.receipts?.some((receipt) => receipt.status === "ACCEPTED") === true;
  const hasAcceptedReceiptDifference = hasAcceptedReceipt && transfer.items?.some((item) => item.sent_qty > item.received_qty) === true;
  const canPrintDifferenceReport = transfer.sent_at !== null && (hasAcceptedReceiptDifference || (transfer.resolutions?.length ?? 0) > 0);
  const acceptedReceipts = transfer.receipts?.filter((receipt) => receipt.status === "ACCEPTED") ?? [];
  const hasPrintOptions = canPrintPackingList || canPrintDeliveryNote || canPrintDifferenceReport || acceptedReceipts.length > 0;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><Link to="/warehouse/transfer" className="text-xs text-muted-foreground">Kembali ke daftar</Link><h1 className="mt-2 text-2xl font-bold">Transfer Stok: {transfer.document_number}</h1><p className="text-sm text-muted-foreground">{transferStatusLabels[transfer.status]}</p></div>
      <div className="flex flex-wrap gap-2"><Can perm={PERMISSIONS.warehouse.transferRead}>{hasPrintOptions && <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline">Cetak</Button></DropdownMenuTrigger><DropdownMenuContent align="end">{canPrintPackingList && <DropdownMenuItem onSelect={() => void runPrint("PACKING_LIST")}>{transferPrintLabels.PACKING_LIST}</DropdownMenuItem>}{canPrintDeliveryNote && <DropdownMenuItem onSelect={() => void runPrint("DELIVERY_NOTE")}>{transferPrintLabels.DELIVERY_NOTE}</DropdownMenuItem>}{canPrintDifferenceReport && <DropdownMenuItem onSelect={() => void runPrint("DIFFERENCE_REPORT")}>{transferPrintLabels.DIFFERENCE_REPORT}</DropdownMenuItem>}{acceptedReceipts.map((receipt) => <DropdownMenuItem key={receipt.id} onSelect={() => void runPrint("RECEIPT_PROOF", receipt.id)}>Cetak Bukti Penerimaan #{receipt.sequence}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}</Can>
      {sourceInScope && <>
      {transfer.status === "DRAFT" && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button variant="outline" asChild><Link to="/warehouse/transfer/$slug/edit" params={{ slug }}>Ubah</Link></Button><Button variant="outline" disabled={submit.isPending} onClick={() => void submit.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Ajukan</Button></Can>}
      {transfer.status === "PACKING_LIST" && <Can perm={PERMISSIONS.warehouse.transferPrepare}><Button asChild><Link to="/warehouse/transfer/$slug/prepare" params={{ slug }}>Siapkan</Link></Button></Can>}
      {transfer.status === "PREPARED" && <Can perm={PERMISSIONS.warehouse.transferPrepare}><Button variant="outline" onClick={() => void navigate({ to: "/warehouse/transfer/$slug/prepare", params: { slug } })}>Ubah Persiapan</Button><Button disabled={requestSend.isPending} onClick={() => void requestSend.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Ajukan Persetujuan</Button></Can>}
      {transfer.status === "PENDING_SEND_APPROVAL" && <Can perm={PERMISSIONS.warehouse.transferApproveSend}><Button disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Setujui</Button><Button variant="outline" onClick={() => setDialog("reject")}>Tolak</Button></Can>}
      {transfer.status === "READY_TO_SEND" && <Can perm={PERMISSIONS.warehouse.transferSend}><Button onClick={() => { setInsufficientStockMessage(null); setInsufficientStockLines([]); setDialog("send"); }}>Kirim</Button></Can>}
      </>}
      {destinationInScope && transfer.status === "IN_TRANSIT" && <Can perm={PERMISSIONS.warehouse.transferReceive}><Button asChild><Link to="/warehouse/transfer/$slug/receive" params={{ slug }}>Catat Penerimaan</Link></Button></Can>}
      {sourceInScope && ["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"].includes(transfer.status) && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button variant="outline" onClick={() => setDialog("cancel")}>Batalkan</Button></Can>}</div></div>
    <Card><CardHeader><h2 className="font-bold">Informasi Transfer</h2></CardHeader><CardContent className="grid gap-3 text-sm md:grid-cols-3"><p>Gudang asal: {transfer.source_warehouse.name}</p><p>Gudang tujuan: {transfer.destination_warehouse.name}</p><p>Jenis: {transferEntityLabels[transfer.entity_type]}</p><p>Dibuat oleh: {transfer.created_by}</p><p>Tanggal: {formatWib(transfer.created_at)}</p><p>Dikirim: {transfer.sent_by?.name ?? "—"}</p></CardContent></Card>
    {insufficientStockMessage && <Alert variant="destructive"><AlertDescription><p>{insufficientStockMessage}</p>{insufficientStockLines.length > 0 && <ul className="list-disc pl-5">{insufficientStockLines.map((line) => <li key={line}>{line}</li>)}</ul>}</AlertDescription></Alert>}
    <TransferDetailSections transfer={transfer} sourceInScope={sourceInScope} destinationInScope={destinationInScope} onResolve={(lineId, maximum) => setResolution({ lineId, maximum })} onPrintReceipt={(receiptId) => void runPrint("RECEIPT_PROOF", receiptId)} />
    {dialog === "send" && <ConfirmDialog open title={`Kirim ${transfer.document_number} (${transfer.summary.total_prepared} barang)?`} description={`Kirim ${transfer.summary.total_prepared} barang dari ${transfer.document_number}?`} confirmLabel="Kirim" isPending={send.isPending} onOpenChange={(open) => !open && setDialog(null)} onConfirm={async () => { try { await send.mutateAsync({ expected_version: transfer.version }); setDialog(null); } catch (error) { if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_INSUFFICIENT") { setInsufficientStockMessage(error.message); setInsufficientStockLines(stockShortLines(error.body)); setDialog(null); return; } throw error; } }} />}
    <TransferDecisionDialog open={dialog === "reject" || dialog === "cancel"} title={dialog === "reject" ? `Tolak Transfer Stok ${transfer.document_number}?` : `Batalkan Transfer Stok ${transfer.document_number}?`} requiresReason confirmLabel={dialog === "reject" ? "Tolak" : "Batalkan Transfer Stok"} cancelLabel={dialog === "reject" ? "Batal" : "Kembali"} destructive={dialog === "cancel"} summary={`${transfer.document_number} · ${transfer.status === "DRAFT" || transfer.status === "PACKING_LIST" ? transfer.summary.total_requested : transfer.summary.total_prepared} barang`} pending={reject.isPending || cancel.isPending} onOpenChange={(open) => { if (!open) setDialog(null); }} onConfirm={(body) => decide(dialog === "reject" ? "reject" : "cancel", body)} />
    {resolution && <TransferResolutionDialog open lineId={resolution.lineId} itemName={transfer.items?.find((item) => item.id === resolution.lineId)?.item.name ?? "Barang"} entityType={transfer.entity_type} maximum={resolution.maximum} pending={resolveDifference.isPending} onOpenChange={(open) => !open && setResolution(null)} onSave={(body) => resolveDifference.mutateAsync({ ...body, expected_version: transfer.version })} />}
  </div>;
}
