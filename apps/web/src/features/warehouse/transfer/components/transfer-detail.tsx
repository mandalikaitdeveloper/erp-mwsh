import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { ReductionAttempt } from "../use.transfer";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { ObjectPageBackLink, ObjectPageHeader } from "@/components/layout/object-page";
import { StatusPill } from "@/components/ui/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Stepper } from "@/components/ui/stepper";
import { NextStepCard } from "@/features/warehouse/components/next-step-card";
import type { NextStepFinal } from "@/features/warehouse/next-step.labels";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { warehouseScopeOf } from "@erp/shared/rbac/warehouse-access";
import { usePageTitle } from "@/components/providers/page-title";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { printFailureMessage, printHtmlInHost } from "@/lib/utils/print-host";
import { formatQuantity, formatWib } from "@/lib/utils";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { transferQueries } from "../transfer.queries";
import { renderTransferPrintHtml } from "../transfer-print";
import { transferEndName, transferEntityLabels, transferHeldClasses, transferPrintLabels, transferStatusClasses, transferStatusLabels } from "../transfer.labels";
import { useActionTransferApproveSend, useActionTransferCancel, useTransferDetail, useActionTransferRejectSend, useActionTransferRequestSend, useActionTransferResolveDifference, useActionTransferSend, useActionTransferSubmit } from "../use.transfer";
import { TransferReduceDialog } from "./transfer-reduce-dialog";
import { TransferDecisionDialog } from "./transfer-decision-dialog";
import { TransferDetailSections, transferDetailSectionLinks } from "./transfer-detail-sections";
import { TransferResolutionDialog } from "./transfer-resolution-dialog";
import type { ResponseStockTransferDTO, StockTransferPrintKindEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";

interface TransferDetailProps { slug: string }

// Steps of the stepper (ui.md → Transfer detail). Index 3 is the send approval step (A4).
const TRANSFER_STEPS = [
  { id: "DRAFT", label: "Draf" },
  { id: "PACKING_LIST", label: "Packing List" },
  { id: "PREPARED", label: "Disiapkan" },
  { id: "PENDING_SEND_APPROVAL", label: "Persetujuan Kirim" },
  { id: "READY_TO_SEND", label: "Siap Kirim" },
  { id: "IN_TRANSIT", label: "Dalam Perjalanan" },
  { id: "COMPLETED", label: "Selesai" },
] as const;
const SEND_APPROVAL_STEP = 3;

// Current step, skipped steps, and the stop label. A cancelled transfer stops at the step it had reached.
function transferStepper(transfer: ResponseStockTransferDTO) {
  const skipped = transfer.send_approval_required === false ? [SEND_APPROVAL_STEP] : [];
  if (transfer.status !== "CANCELLED") return { current: TRANSFER_STEPS.findIndex((step) => step.id === transfer.status), skipped, stoppedLabel: undefined };
  const stopStatus = transfer.timeline?.find((event) => event.action === "CANCEL")?.status_before ?? "DRAFT";
  return { current: Math.max(TRANSFER_STEPS.findIndex((step) => step.id === stopStatus), 0), skipped, stoppedLabel: "Dibatalkan" };
}

// Final status of the card "Menunggu" for a closed transfer.
function transferFinal(transfer: ResponseStockTransferDTO): NextStepFinal | null {
  if (transfer.status === "COMPLETED") return { status: "COMPLETED" };
  if (transfer.status === "CANCELLED") return { status: "CANCELLED", kind: "TRANSFER", reason: transfer.cancel_reason };
  return null;
}

function KeyFact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt><dd className="break-words text-sm font-semibold text-foreground">{children}</dd></div>;
}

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
  const [reduceOpen, setReduceOpen] = useState(false);
  const [reductionRefreshFailed, setReductionRefreshFailed] = useState(false);
  const reductionSlot = useCommandAttemptSlot<ReductionAttempt, string | null, string>();
  const [nothingReserved, setNothingReserved] = useState(false);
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
  if (!transfer) return <Alert variant="destructive"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void transferQuery.refetch()}>Coba Lagi</Button></Alert>;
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
  const warehouseScope = warehouseScopeOf(permissions.perms, permissions.isSuperAdmin);
  // The Warehouse scope never covers an outlet end: the outlet screen owns it (BR77, BR78; permission matrix).
  const sourceInScope = transfer.source?.kind !== "OUTLET" && (warehouseScope.all || warehouseScope.slugs.includes(transfer.source_warehouse.slug));
  const destinationInScope = transfer.destination?.kind !== "OUTLET" && (warehouseScope.all || warehouseScope.slugs.includes(transfer.destination_warehouse.slug));
  const sourceName = transferEndName(transfer.source, transfer.source_warehouse);
  const destinationName = transferEndName(transfer.destination, transfer.destination_warehouse);
  // An opname freezes a side and a shortage holds the transfer (BR57, BR61): the server answers 409 to the actions below
  // while it lasts, so the screen hides them like the card hides its steps. "Kurangi reservasi" and "Batalkan" stay.
  const frozenSides = (transfer.frozen_sides ?? []).map((entry) => entry.side);
  const sourceFrozen = frozenSides.includes("SOURCE");
  const canPrintDeliveryNote = transfer.status === "IN_TRANSIT" || transfer.status === "COMPLETED";
  const hasAcceptedReceipt = transfer.receipts?.some((receipt) => receipt.status === "ACCEPTED") === true;
  const hasAcceptedReceiptDifference = hasAcceptedReceipt && transfer.items?.some((item) => item.sent_qty > item.received_qty) === true;
  const canPrintDifferenceReport = transfer.sent_at !== null && (hasAcceptedReceiptDifference || (transfer.resolutions?.length ?? 0) > 0);
  const acceptedReceipts = transfer.receipts?.filter((receipt) => receipt.status === "ACCEPTED") ?? [];
  const hasPrintOptions = canPrintPackingList || canPrintDeliveryNote || canPrintDifferenceReport || acceptedReceipts.length > 0;
  const keyFacts = <>
    <KeyFact label="Dibuat Oleh">{transfer.created_by}</KeyFact>
    <KeyFact label="Tanggal">{formatWib(transfer.created_at)}</KeyFact>
    <KeyFact label="Dikirim Oleh">{transfer.sent_by ? `${transfer.sent_by.name} · ${sourceName}` : "—"}</KeyFact>
    <KeyFact label="Catatan">{transfer.notes?.trim() ? transfer.notes : "—"}</KeyFact>
  </>;
  const detailSections = transferDetailSectionLinks(transfer);
  const stepper = transferStepper(transfer);
  const noReservation = transfer.stock_domain === "ITEM" && transfer.status === "DRAFT" && (transfer.items?.length ?? 0) > 0 && transfer.items?.every((item) => (item.reserved_qty ?? 0) === 0);
  const nextSteps = (transfer.next_steps ?? []).filter((step) => step.reason !== "WAREHOUSE_FROZEN" && step.reason !== "BOOKING_SHORTAGE" && !(noReservation && step.code === "SUBMIT"));
  // The card holds the step actions (N8). The server sets can_act; the UI shows or hides only (FS01).
  // Receipt, loss, and return decisions stay in their section; the card links to it.
  const renderStepAction = (step: WarehouseNextStepDTO) => {
    switch (step.code) {
      case "SUBMIT": return <Button size="sm" disabled={submit.isPending} onClick={() => void submit.mutateAsync({ expected_version: transfer.version }).catch((error: unknown) => { if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "STOCK_TRANSFER_NOTHING_RESERVED") setNothingReserved(true); })}>Ajukan</Button>;
      case "PREPARE": return <Button size="sm" asChild><Link to="/warehouse/transfer/$slug/prepare" params={{ slug }}>Siapkan</Link></Button>;
      case "REQUEST_SEND": return <Button size="sm" disabled={requestSend.isPending} onClick={() => void requestSend.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Ajukan Persetujuan</Button>;
      case "APPROVE_SEND": return <div role="group" aria-label="Aksi persetujuan kirim" className="flex flex-wrap items-center gap-2"><Button size="sm" disabled={approve.isPending} onClick={() => void approve.mutateAsync({ expected_version: transfer.version }).catch(() => undefined)}>Setujui</Button><Button size="sm" variant="outline" onClick={() => setDialog("reject")}>Tolak</Button></div>;
      case "SEND": return <Button size="sm" onClick={() => { setInsufficientStockMessage(null); setInsufficientStockLines([]); setDialog("send"); }}>Kirim</Button>;
      case "RECEIVE": return <Button size="sm" asChild><Link to="/warehouse/transfer/$slug/receive" params={{ slug }}>Catat Penerimaan</Link></Button>;
      case "APPROVE_RECEIPT": return <Button size="sm" variant="link" asChild><a href="#penerimaan">Lihat Penerimaan</a></Button>;
      case "APPROVE_LOSS":
      case "CONFIRM_RETURN": return <Button size="sm" variant="link" asChild><a href="#selisih">Lihat Selisih</a></Button>;
      default: return null;
    }
  };
  return <div className="flex w-full flex-col gap-5">
    {reductionRefreshFailed && <MutationOutcomeNotice description="Transfer tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={() => void transferQuery.refetch().then((result) => { if (!result.isError) setReductionRefreshFailed(false); })} />}
    <ObjectPageHeader
      navigationLabel="Bagian Transfer Stok"
      backLink={<Link to="/warehouse/transfer"><ObjectPageBackLink>Kembali ke Daftar Transfer</ObjectPageBackLink></Link>}
      title={transfer.document_number}
      statuses={<span className="inline-flex items-center gap-2"><StatusPill className={transferStatusClasses[transfer.status]}>{transferStatusLabels[transfer.status]}</StatusPill>{transfer.stock_domain === "LEGACY" && <StatusPill className="border-border bg-muted text-muted-foreground">Stok lama</StatusPill>}{transfer.held && <StatusPill className={transferHeldClasses}>Ditahan</StatusPill>}</span>}
      subtitle={`${sourceName} → ${destinationName} · ${transferEntityLabels[transfer.entity_type]}`}
      note={<dl className="mt-2 hidden grid-cols-2 gap-x-6 gap-y-2 md:grid">
        {keyFacts}
      </dl>}
      sections={detailSections}
      actions={<div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 md:w-auto"><Can perm={PERMISSIONS.warehouse.transferRead}>{hasPrintOptions && <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm"><Printer className="h-4 w-4" aria-hidden="true" />Cetak</Button></DropdownMenuTrigger><DropdownMenuContent align="end">{canPrintPackingList && <DropdownMenuItem onSelect={() => void runPrint("PACKING_LIST")}>{transferPrintLabels.PACKING_LIST}</DropdownMenuItem>}{canPrintDeliveryNote && <DropdownMenuItem onSelect={() => void runPrint("DELIVERY_NOTE")}>{transferPrintLabels.DELIVERY_NOTE}</DropdownMenuItem>}{canPrintDifferenceReport && <DropdownMenuItem onSelect={() => void runPrint("DIFFERENCE_REPORT")}>{transferPrintLabels.DIFFERENCE_REPORT}</DropdownMenuItem>}{acceptedReceipts.map((receipt) => <DropdownMenuItem key={receipt.id} onSelect={() => void runPrint("RECEIPT_PROOF", receipt.id)}>Cetak Bukti Penerimaan #{receipt.sequence}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}</Can>
      {sourceInScope && !sourceFrozen && transfer.stock_domain !== "LEGACY" && transfer.status === "DRAFT" && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button size="sm" variant="outline" asChild><Link to="/warehouse/transfer/$slug/edit" params={{ slug }}>Ubah</Link></Button></Can>}
      {sourceInScope && transfer.stock_domain === "ITEM" && transfer.items?.some((item) => (item.reserved_qty ?? 0) > item.prepared_qty) && ["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"].includes(transfer.status) && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button size="sm" variant="outline" onClick={() => setReduceOpen(true)}>Kurangi reservasi</Button></Can>}
      {sourceInScope && !sourceFrozen && !transfer.held && transfer.status === "PREPARED" && <Can perm={PERMISSIONS.warehouse.transferPrepare}><Button size="sm" variant="outline" onClick={() => void navigate({ to: "/warehouse/transfer/$slug/prepare", params: { slug } })}>Ubah Persiapan</Button></Can>}
      {sourceInScope && ["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"].includes(transfer.status) && <Can perm={PERMISSIONS.warehouse.transferWrite}><Button size="sm" variant="outline" onClick={() => setDialog("cancel")}>Batalkan</Button></Can>}</div>}
    />
    {transfer.held && <Alert variant="warning"><AlertDescription><p className="font-semibold">Stok kurang setelah stock opname</p>{transfer.items?.filter((item) => (item.shortage_qty ?? 0) > 0).map((item) => <p key={item.id}>{item.item.sku ?? item.item.code}: Kurang {formatQuantity(item.shortage_qty ?? 0)}</p>)}<p>Kurangi reservasi atau batalkan transfer ini.</p></AlertDescription></Alert>}
    {transfer.frozen_sides?.map((side) => <Alert key={side.side}><AlertDescription><p>{side.warehouse_name} sedang stock opname <Link className="text-primary underline" to="/warehouse/stock-opname/$slug" params={{ slug: side.opname_slug }}>{side.document_number}</Link>. Langkah transfer ditahan sampai opname selesai.</p></AlertDescription></Alert>)}
    {(noReservation || nothingReserved) && <Alert><AlertDescription>Tidak ada barang yang dipesan. Ubah draf atau batalkan.</AlertDescription></Alert>}
    <NextStepCard steps={nextSteps} final={transferFinal(transfer)} renderAction={renderStepAction} />
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 md:hidden">{keyFacts}</dl>
    <div className="overflow-x-auto">
      <Stepper aria-label="Langkah transfer" steps={TRANSFER_STEPS} current={stepper.current} skipped={stepper.skipped} stoppedLabel={stepper.stoppedLabel} />
    </div>
    {insufficientStockMessage && <Alert variant="destructive"><AlertDescription><p>{insufficientStockMessage}</p>{insufficientStockLines.length > 0 && <ul className="list-disc pl-5">{insufficientStockLines.map((line) => <li key={line}>{line}</li>)}</ul>}</AlertDescription></Alert>}
    <TransferDetailSections transfer={transfer} sourceInScope={sourceInScope} destinationInScope={destinationInScope} frozenSides={frozenSides}onResolve={(lineId, maximum) => setResolution({ lineId, maximum })} onPrintReceipt={(receiptId) => void runPrint("RECEIPT_PROOF", receiptId)} />
    {reduceOpen && <TransferReduceDialog onRefreshResult={(fresh) => setReductionRefreshFailed(!fresh)} slot={reductionSlot} open slug={slug} version={transfer.version} documentNumber={transfer.document_number} entityType={transfer.entity_type} items={transfer.items ?? []} onOpenChange={setReduceOpen} />}
    {dialog === "send" && <ConfirmDialog open title={`Kirim ${transfer.document_number} (${transfer.summary.total_prepared} barang)?`} description={`Kirim ${transfer.summary.total_prepared} barang dari ${transfer.document_number}?`} confirmLabel="Kirim" isPending={send.isPending} onOpenChange={(open) => !open && setDialog(null)} onConfirm={async () => { try { await send.mutateAsync({ expected_version: transfer.version }); setDialog(null); } catch (error) { if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_INSUFFICIENT") { setInsufficientStockMessage(error.message); setInsufficientStockLines(stockShortLines(error.body)); setDialog(null); return; } throw error; } }} />}
    <TransferDecisionDialog open={dialog === "reject" || dialog === "cancel"} title={dialog === "reject" ? `Tolak Transfer Stok ${transfer.document_number}?` : `Batalkan Transfer Stok ${transfer.document_number}?`} requiresReason confirmLabel={dialog === "reject" ? "Tolak" : "Batalkan Transfer Stok"} cancelLabel={dialog === "reject" ? "Batal" : "Kembali"} destructive={dialog === "cancel"} summary={`${transfer.document_number} · ${transfer.status === "DRAFT" || transfer.status === "PACKING_LIST" ? transfer.summary.total_requested : transfer.summary.total_prepared} barang`} pending={reject.isPending || cancel.isPending} onOpenChange={(open) => { if (!open) setDialog(null); }} onConfirm={(body) => decide(dialog === "reject" ? "reject" : "cancel", body)} />
    {resolution && <TransferResolutionDialog open lineId={resolution.lineId} itemName={transfer.items?.find((item) => item.id === resolution.lineId)?.item.name ?? "Barang"} entityType={transfer.entity_type} maximum={resolution.maximum} pending={resolveDifference.isPending} onOpenChange={(open) => !open && setResolution(null)} onSave={(body) => resolveDifference.mutateAsync({ ...body, expected_version: transfer.version })} />}
  </div>;
}
