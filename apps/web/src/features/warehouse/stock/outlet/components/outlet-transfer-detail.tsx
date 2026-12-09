import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Can } from "@/components/auth/can";
import { ObjectPageBackLink, ObjectPageHeader } from "@/components/layout/object-page";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatQuantity, formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { transferStatusClasses, transferStatusLabels } from "@/features/warehouse/transfer/transfer.labels";
import {
    useActionTransferCancel,
    useActionTransferConfirmReturn,
    useActionTransferSend,
    useTransferDetail,
    type OutletReceiptAttempt,
    type ReductionAttempt,
} from "@/features/warehouse/transfer/use.transfer";
import { TransferDecisionDialog } from "@/features/warehouse/transfer/components/transfer-decision-dialog";
import { TransferDetailSections, transferDetailSectionLinks } from "@/features/warehouse/transfer/components/transfer-detail-sections";
import { TransferReduceDialog } from "@/features/warehouse/transfer/components/transfer-reduce-dialog";
import { OUTLET_TRANSFER_TAB_SEARCH } from "../outlet-state";
import { OUTLET_DIRECTION_LABELS, hasOpenReceiptQuantity, hasReducibleReservation, pendingReturnConfirmations, transferDirection, transferEnds } from "../outlet-transfer-view";
import { OutletReceiptDialog } from "./outlet-receipt-dialog";

type Dialog = "send" | "cancel" | "receive" | null;
type Resolution = NonNullable<ResponseStockTransferDTO["resolutions"]>[number];

function KeyFact({ label, children }: { label: string; children: ReactNode }) {
    return <div className="min-w-0"><dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt><dd className="break-words text-sm font-semibold text-foreground">{children}</dd></div>;
}

/** One difference that the Gudang sends back to the outlet. "Konfirmasi retur" puts the quantity back into Return (AC150). */
function ReturnConfirmRow({ transfer, resolution }: { transfer: ResponseStockTransferDTO; resolution: Resolution }) {
    const [open, setOpen] = useState(false);
    const confirm = useActionTransferConfirmReturn(transfer.slug, resolution.id, open);
    const line = transfer.items?.find((item) => item.id === resolution.line_id);
    const name = line?.item.name ?? "Barang";
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm">
            <p className="min-w-0"><span className="font-semibold">{name}</span> · <span className="tabular-nums">{formatQuantity(resolution.qty, 0)}</span> unit · {resolution.reason}</p>
            <Button size="sm" disabled={confirm.isPending} onClick={() => setOpen(true)}>Konfirmasi retur</Button>
            {open && (
                <ConfirmDialog
                    open
                    title={`Konfirmasi retur ${transfer.document_number} (${formatQuantity(resolution.qty, 0)} unit)?`}
                    description={`${name} kembali ke Penyimpanan Return di outlet.`}
                    confirmLabel="Konfirmasi retur"
                    isPending={confirm.isPending}
                    onOpenChange={(next) => !next && setOpen(false)}
                    onConfirm={async () => { await confirm.mutateAsync({ expected_version: transfer.version }); setOpen(false); }}
                />
            )}
        </div>
    );
}

/**
 * One transfer with an outlet end (ui.md S7f, "Transfer outlet"). The outlet side is short (design Q4):
 * a Retur draft has "Ubah", "Kurangi reservasi", "Batalkan", and "Kirim" with no prepare step and no approval;
 * a Kiriman in transit has "Terima" in one step; a Retur difference that the Gudang sends back has "Konfirmasi retur".
 * Differences and approvals stay on the Gudang page. The server decides each step; the buttons only follow the key (FS01).
 */
export function OutletTransferDetail({ slug }: { slug: string }) {
    const query = useTransferDetail(slug);
    const transfer = query.data;
    usePageTitle(transfer ? `Transfer Outlet: ${transfer.document_number}` : "Transfer Outlet");
    const [dialog, setDialog] = useState<Dialog>(null);
    const [reduceOpen, setReduceOpen] = useState(false);
    const [reductionRefreshFailed, setReductionRefreshFailed] = useState(false);
    const [sendRefusal, setSendRefusal] = useState<string | null>(null);
    const [receiptRefreshFailed, setReceiptRefreshFailed] = useState(false);
    const reductionSlot = useCommandAttemptSlot<ReductionAttempt, string | null, string>();
    // The page owns the receipt attempt, so closing the dialog does not drop an uncertain receipt (FS12).
    const receiptSlot = useCommandAttemptSlot<OutletReceiptAttempt, string | null, string>();
    const send = useActionTransferSend(slug, dialog === "send");
    const cancel = useActionTransferCancel(slug, dialog === "cancel");

    if (query.isPending) return <div aria-label="Memuat transfer" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
    if (!transfer) {
        return (
            <Alert variant="destructive">
                <AlertDescription>Data transfer gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
                <Button type="button" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button>
            </Alert>
        );
    }

    const direction = transferDirection(transfer);
    const ends = transferEnds(transfer);
    const isReturnDraft = direction === "RETURN" && transfer.status === "DRAFT";
    const canReceive = direction === "SHIPMENT" && transfer.status === "IN_TRANSIT" && hasOpenReceiptQuantity(transfer.items);
    const confirmations = pendingReturnConfirmations(transfer);
    const decide = async (body: { reason?: string }) => { await cancel.mutateAsync({ ...body, expected_version: transfer.version }); setDialog(null); };
    const sendNow = async () => {
        try {
            await send.mutateAsync({ expected_version: transfer.version });
            setSendRefusal(null);
            setDialog(null);
        } catch (error) {
            // A short Sisa stays on the page as an Alert: the dialog closes and the user sees the figures (BR72).
            if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_INSUFFICIENT") { setSendRefusal(error.message); setDialog(null); return; }
            throw error;
        }
    };
    const keyFacts = (
        <>
            <KeyFact label="Dibuat Oleh">{transfer.created_by}</KeyFact>
            <KeyFact label="Tanggal">{formatWib(transfer.created_at)}</KeyFact>
            <KeyFact label="Dikirim Oleh">{transfer.sent_by ? transfer.sent_by.name : "—"}</KeyFact>
            <KeyFact label="Catatan">{transfer.notes?.trim() ? transfer.notes : "—"}</KeyFact>
        </>
    );

    return (
        <div className="flex w-full flex-col gap-5">
            {(reductionRefreshFailed || receiptRefreshFailed) && <MutationOutcomeNotice description="Transfer tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={() => void query.refetch().then((result) => { if (!result.isError) { setReductionRefreshFailed(false); setReceiptRefreshFailed(false); } })} />}
            <ObjectPageHeader
                navigationLabel="Bagian Transfer Outlet"
                backLink={<Link to="/outlet/item-stock" search={OUTLET_TRANSFER_TAB_SEARCH}><ObjectPageBackLink>Kembali ke Stok Item Outlet</ObjectPageBackLink></Link>}
                title={transfer.document_number}
                statuses={<StatusPill className={transferStatusClasses[transfer.status]}>{transferStatusLabels[transfer.status]}</StatusPill>}
                subtitle={`${ends.source.name} → ${ends.destination.name}${direction ? ` · ${OUTLET_DIRECTION_LABELS[direction]}` : ""}`}
                note={<dl className="mt-2 hidden grid-cols-2 gap-x-6 gap-y-2 md:grid">{keyFacts}</dl>}
                sections={transferDetailSectionLinks(transfer)}
                actions={(
                    <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 md:w-auto">
                        <Can perm={PERMISSIONS.outlet.itemStockTransfer}>
                            {isReturnDraft && <Button size="sm" variant="outline" asChild><Link to="/outlet/item-stock/transfer/$slug/edit" params={{ slug }}>Ubah</Link></Button>}
                            {isReturnDraft && hasReducibleReservation(transfer.items) && <Button size="sm" variant="outline" onClick={() => setReduceOpen(true)}>Kurangi reservasi</Button>}
                            {isReturnDraft && <Button size="sm" variant="outline" onClick={() => setDialog("cancel")}>Batalkan</Button>}
                            {isReturnDraft && <Button size="sm" onClick={() => { setSendRefusal(null); setDialog("send"); }}>Kirim</Button>}
                            {canReceive && <Button size="sm" onClick={() => setDialog("receive")}>Terima</Button>}
                        </Can>
                    </div>
                )}
            />
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 md:hidden">{keyFacts}</dl>
            {sendRefusal && <Alert variant="destructive"><AlertDescription>{sendRefusal}</AlertDescription></Alert>}
            {confirmations.length > 0 && (
                <Can perm={PERMISSIONS.outlet.itemStockTransfer}>
                    <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                        <CardHeader className="border-b border-border p-4"><h2 className="text-sm font-semibold text-foreground">Retur dari Gudang</h2></CardHeader>
                        <CardContent className="flex flex-col gap-3 p-4">
                            <p className="text-sm text-muted-foreground">Gudang mengembalikan selisih ke outlet. Konfirmasi setelah barang sampai.</p>
                            {confirmations.map((resolution) => <ReturnConfirmRow key={resolution.id} transfer={transfer} resolution={resolution} />)}
                        </CardContent>
                    </Card>
                </Can>
            )}
            {/* The Gudang records differences and approvals on its own page: no scope is passed, so those actions stay hidden. */}
            <TransferDetailSections transfer={transfer} sourceInScope={false} destinationInScope={false} frozenSides={[]} onResolve={() => undefined} onPrintReceipt={() => undefined} />
            {reduceOpen && <TransferReduceDialog onRefreshResult={(fresh) => setReductionRefreshFailed(!fresh)} slot={reductionSlot} open slug={slug} version={transfer.version} documentNumber={transfer.document_number} entityType={transfer.entity_type} items={transfer.items ?? []} onOpenChange={setReduceOpen} />}
            {dialog === "send" && (
                <ConfirmDialog
                    open
                    title={`Kirim ${transfer.document_number} (${formatQuantity(transfer.summary.total_requested, 0)} barang)?`}
                    description={`Kirim ${formatQuantity(transfer.summary.total_requested, 0)} barang dari ${ends.source.name} ke ${ends.destination.name}?`}
                    confirmLabel="Kirim"
                    isPending={send.isPending}
                    onOpenChange={(open) => !open && setDialog(null)}
                    onConfirm={sendNow}
                />
            )}
            <TransferDecisionDialog
                open={dialog === "cancel"}
                title={`Batalkan Transfer Stok ${transfer.document_number}?`}
                requiresReason
                confirmLabel="Batalkan Transfer Stok"
                cancelLabel="Kembali"
                destructive
                summary={`${transfer.document_number} · ${formatQuantity(transfer.summary.total_requested, 0)} barang`}
                pending={cancel.isPending}
                onOpenChange={(open) => { if (!open) setDialog(null); }}
                onConfirm={decide}
            />
            {dialog === "receive" && <OutletReceiptDialog transfer={transfer} slot={receiptSlot} onRefreshResult={(fresh) => setReceiptRefreshFailed(!fresh)} onOpenChange={(open) => !open && setDialog(null)} />}
        </div>
    );
}
