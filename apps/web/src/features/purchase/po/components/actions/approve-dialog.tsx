import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionPurchaseOrder, usePurchaseOrderApprovalPreview } from "@/features/purchase/po/use.po";
import { useActionPurchaseOrderCommand, type PurchaseOrderCommand, type PurchaseOrderCommandSlot, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { AccessRefusedError, poOutcomeDescription, poFailureMessage } from "@/features/purchase/po/po-command-outcome";
import { SIGNED_DOCUMENT_REQUIRED_HINT, SignedDocumentField, isSignedDocumentRefusal } from "./signed-document-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { incompleteKeyMessage, parseIncompleteKeys } from "@/features/purchase/po/po-incomplete";
import { getPreviousOutcomes } from "@/features/purchase/po/po-corrections";
import { PoCorrectionOutcomes } from "../po-correction-outcomes";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatCurrencyAmount, formatIdr, formatExchangeRate } from "@/lib/utils";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";


const FORBIDDEN_MESSAGE = "Anda tidak dapat menyetujui PO ini";

export function ApproveDialog({
    open,
    onOpenChange,
    po,
    slot: suppliedSlot,
    onRefreshResult,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    slot?: PurchaseOrderCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
}) {
    const localSlot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const slot = suppliedSlot ?? localSlot;
    const approve = useActionPurchaseOrderCommand({ slug: po.slug, kind: "approve", slot, onRefreshResult });
    const restoredKey = useRef(approve.attempt?.key ?? null);
    useEffect(() => {
        if (restoredKey.current !== null && slot.committedKey === restoredKey.current) {
            restoredKey.current = null;
            onOpenChange(false);
        }
    }, [slot.committedKey, onOpenChange]);
    const uncertain = approve.status === "uncertain" || approve.resending;
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    // BB13: the keys of a 422 PO_INCOMPLETE (`details.missing[]`); the Alert lists them under the message.
    const [missingKeys, setMissingKeys] = useState<string[]>([]);
    // The signed document is part of the approve (BR2): it lives with the dialog open, never on the PO before the approve (BR3).
    const [file, setFile] = useState<File | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const notify = useSetAtom(notificationAtom);
    const preview = usePurchaseOrderApprovalPreview(po.slug, currentVersion, open && !uncertain);
    // Approve only what is on screen: a settled preview computed for the version being confirmed.
    const previewMatchesVersion = preview.data?.version === currentVersion;
    const canApprove = preview.isSuccess && !preview.isFetching && previewMatchesVersion;
    // The server already moved past the version this tab holds (e.g. corrected and resubmitted):
    // offer the same reload as a version conflict so the dialog can catch up.
    const serverVersionAhead = preview.data !== undefined && !previewMatchesVersion && !preview.isFetching;
    // Approve locks the negotiated draft rate; the master (BI) rate is shown only for comparison (2026-10-23).
    const { rates, isLoading: ratesLoading } = useExchangeRates();
    const foreign = preview.data !== undefined && preview.data.currency !== "IDR" ? preview.data : undefined;
    const masterCandidate = foreign && foreign.currency !== "IDR" ? rates?.rates[foreign.currency] : undefined;
    const masterRate = typeof masterCandidate === "number" && masterCandidate > 0 ? masterCandidate : undefined;
    const masterDiffIdr = foreign && masterRate !== undefined
        ? Math.round(foreign.total_amount * (foreign.exchange_rate - masterRate))
        : undefined;
    
    useEffect(() => {
        if (open) { setErrorMessage(null); setMissingKeys([]); }
    }, [open, po.slug, po.version]);
    useEffect(() => {
        setFile(null);
        setFileError(null);
    }, [open, po.slug]);

    const rejection = approve.postReplayRejection ?? approve.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        if (isSignedDocumentRefusal(error)) setFileError(error.message);
        else if (error instanceof ApiClientError && error.status === 403 && !(error instanceof AccessRefusedError)) setErrorMessage(FORBIDDEN_MESSAGE);
        else {
            setErrorMessage(error.message);
            setMissingKeys(parseIncompleteKeys(error) ?? []);
        }
        if (apiErrorCode(error) === "STALE_PURCHASE_ORDER_VERSION") markStale();
        approve.acknowledge(rejection.key);
    }, [rejection?.key]);
    const changeFile = (next: File | null) => {
        setFile(next);
        setFileError(null);
    };
    const finish = (data: ResponsePurchaseOrderDTO) => {
        onOpenChange(false);
        notify({ title: "PO disetujui", message: `PO disetujui. Nomor PO ${data.po_number} terbit.` });
    };
    const submit = async () => {
        if (file === null) return;
        setErrorMessage(null);
        setMissingKeys([]);
        try { const result = await approve.submit({ kind: "approve", body: { expected_version: currentVersion, document: file } }); if (result.sent) finish(result.response); } catch { /* The slot holds the outcome. */ }
    };
    const resend = async () => {
        try { const result = await approve.resend(); if (result.sent) finish(result.response); } catch { /* The slot holds the outcome. */ }
    };
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (approve.isSaving) return;
        if (uncertain) return setCloseConfirm(true);
        approve.discard();
        changeFile(null);
        onOpenChange(false);
    };
    const description = poOutcomeDescription(approve.reloadError, approve.error);
    const failureMessage = approve.status === "failure" ? poFailureMessage(approve.error) : null;

    return (
        <><Dialog open={open} onOpenChange={requestClose}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-success/10 p-2.5">
                        <CheckCircle2 className="size-5 text-success" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Setujui PO
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Setujui draft PO ini. Nomor PO resmi akan diterbitkan.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={description} actionLabel="Periksa Data" onAction={() => void approve.checkData()} disabled={approve.isSaving} />}
                {!uncertain && (isStale || serverVersionAhead) && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                
                <div className="rounded-md border border-border p-3 text-sm">
                    <div className="grid grid-cols-2 gap-2">
                        <span className="text-muted-foreground">Supplier:</span>
                        <span className="font-medium">{po.supplier.name}</span>
                        <span className="text-muted-foreground">Total ({po.currency}):</span>
                        <span className="font-medium tabular-nums">{formatCurrencyAmount(preview.data?.total_amount ?? po.total_amount, po.currency)}</span>
                        <span className="text-muted-foreground">Tagihan supplier:</span>
                        <span className="font-medium tabular-nums">{formatCurrencyAmount(preview.data?.supplier_payable_amount ?? po.supplier_payable_amount, po.currency)}</span>
                        {(preview.data?.third_party_amount ?? 0) > 0 && <><span className="text-muted-foreground">Pihak ketiga:</span><span className="font-medium tabular-nums">{formatCurrencyAmount(preview.data?.third_party_amount ?? 0, po.currency)}</span></>}
                        <span className="text-muted-foreground">Item:</span>
                        <span className="font-medium">{po.item_count} baris</span>
                    </div>
                </div>

                {!uncertain && <div className="flex flex-col gap-1.5 rounded-md border border-primary/25 bg-primary/5 p-3 text-sm">
                    <p className="text-[10px] font-black uppercase tracking-widest text-primary">Kurs yang akan dikunci</p>
                    {preview.isPending && <p className="text-xs text-muted-foreground">Memuat kurs…</p>}
                    {preview.isError && (
                        <div className="flex flex-wrap items-center gap-2">
                            <p role="alert" className="text-xs text-destructive">{preview.error.message}</p>
                            <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void preview.refetch()}>Coba lagi</Button>
                        </div>
                    )}
                    {serverVersionAhead && (
                        <p role="alert" className="text-xs font-semibold text-warning">Pratinjau dibuat untuk versi PO lain. Muat ulang data PO sebelum menyetujui.</p>
                    )}
                    {preview.data && (
                        <>
                            {preview.data.currency === "IDR" ? (
                                <p className="font-bold tabular-nums text-foreground">IDR · kurs 1</p>
                            ) : (
                                <div className="grid grid-cols-2 gap-x-2 gap-y-1 tabular-nums">
                                    <span className="text-muted-foreground">Kurs kesepakatan:</span>
                                    <span className="font-bold text-foreground">{`${preview.data.currency} ${formatExchangeRate(preview.data.exchange_rate)}`}</span>
                                    {masterRate !== undefined && <>
                                        <span className="text-muted-foreground">Kurs master:</span>
                                        <span className="text-foreground">{`${preview.data.currency} ${formatExchangeRate(masterRate)}`}</span>
                                    </>}
                                    {masterDiffIdr !== undefined && masterDiffIdr !== 0 && <>
                                        <span className="text-muted-foreground">Selisih vs master:</span>
                                        <span className="font-semibold text-warning">{`${masterDiffIdr > 0 ? "+" : "-"}${formatIdr(Math.abs(masterDiffIdr))}`}</span>
                                    </>}
                                </div>
                            )}
                            {preview.data.currency !== "IDR" && masterRate === undefined && !ratesLoading && (
                                <p className="text-xs text-muted-foreground">Kurs master {preview.data.currency} tidak tersedia untuk pembanding.</p>
                            )}
                            {preview.data.stale && preview.data.fetched_at && (
                                <p className="text-xs font-semibold text-warning">Kurs master per {preview.data.fetched_at.toLocaleDateString("id-ID")}, belum diperbarui.</p>
                            )}
                            <p className="tabular-nums text-foreground">
                                Total IDR: <span className="font-bold">{formatIdr(preview.data.total_amount_idr)}</span>
                            </p>
                        </>
                    )}
                </div>}
                {!uncertain && <PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />}

                {!uncertain && <SignedDocumentField file={file} onFileChange={changeFile} error={fileError ?? undefined} disabled={approve.isSaving} />}
                {!uncertain && (errorMessage || failureMessage) && <Alert variant="destructive">
                    <AlertDescription>
                        {errorMessage ?? failureMessage}
                        {missingKeys.length > 0 && (
                            <ul className="mt-1 list-disc pl-4">
                                {[...new Set(missingKeys.map((key) => incompleteKeyMessage(key)))].map((message) => <li key={message}>{message}</li>)}
                            </ul>
                        )}
                    </AlertDescription>
                </Alert>}
                <div className="flex items-center justify-end gap-2">
                    {!uncertain && file === null && <p className="mr-auto text-[11px] text-muted-foreground">{SIGNED_DOCUMENT_REQUIRED_HINT}</p>}
                    <Button variant="outline" size="sm" disabled={approve.isSaving} onClick={() => requestClose(false)}>
                        {uncertain ? "Tutup" : "Batal"}
                    </Button>
                    {uncertain ? approve.canResend && <Button size="sm" disabled={approve.isSaving} onClick={() => void resend()}>Kirim Ulang</Button> :
                        <Button size="sm" variant="default" disabled={approve.isSaving || isReloading || isStale || !canApprove || file === null || fileError !== null} onClick={() => void submit()}>
                            {approve.isSaving ? "Menyetujui..." : "Setujui"}
                        </Button>}
                </div>
            </DialogContent>
        </Dialog><ConfirmDialog open={closeConfirm} onOpenChange={setCloseConfirm} title="Tutup tanpa memastikan status?" description="Status penyimpanan belum pasti." confirmLabel="Tutup" onConfirm={() => { if (approve.discard()) onOpenChange(false); }} /></>
    );
}
