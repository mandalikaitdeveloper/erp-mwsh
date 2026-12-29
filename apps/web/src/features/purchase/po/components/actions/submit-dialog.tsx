import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Circle, Send } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrder, usePurchaseApprovalPolicy } from "@/features/purchase/po/use.po";
import { useQueryClient } from "@tanstack/react-query";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useActionPurchaseOrderCommand, type PurchaseOrderCommand, type PurchaseOrderCommandSlot, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { apiErrorCode } from "@/lib/api";
import { poOutcomeDescription, poFailureMessage } from "@/features/purchase/po/po-command-outcome";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import { isApprovalPolicyConflict } from "@/features/purchase/po/po-approval-policy";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { buildSubmitChecklist, incompleteKeyMessage, parseIncompleteKeys } from "@/features/purchase/po/po-incomplete";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { SubmitFinancialsRecap } from "./submit-financials-recap";
import { SIGNED_DOCUMENT_REQUIRED_HINT, SignedDocumentField, isSignedDocumentRefusal } from "./signed-document-field";

/**
 * "Ajukan Approval" with the approval flag on, "Terbitkan PO" with it off (BR3). The checklist reads
 * `completeness_missing` of the PO detail and is UX only: the server gate decides at submit (BR5), and a 422
 * `PO_INCOMPLETE` replaces the checklist with the keys it returned.
 */
export function SubmitDialog({ open, onOpenChange, po, slot: suppliedSlot, onRefreshResult }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    slot?: PurchaseOrderCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
}) {
    const localSlot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const queryClient = useQueryClient();
    const slot = suppliedSlot ?? localSlot;
    const submitPurchaseOrder = useActionPurchaseOrderCommand({ slug: po.slug, kind: "submit", slot, onRefreshResult });
    const restoredKey = useRef(submitPurchaseOrder.attempt?.key ?? null);
    useEffect(() => {
        if (restoredKey.current !== null && slot.committedKey === restoredKey.current) {
            restoredKey.current = null;
            onOpenChange(false);
        }
    }, [slot.committedKey, onOpenChange]);
    const uncertain = submitPurchaseOrder.status === "uncertain" || submitPurchaseOrder.resending;
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const notify = useSetAtom(notificationAtom);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const { has } = usePermissions();
    const canPublish = has(poPermission(po.category, "publish"));
    // Submit or publish depends on the saved policy. The buyer confirms one policy revision: the one on screen when the dialog
    // opened. If the mode changes meanwhile, the server rejects that confirmation (BR19); the dialog then shows the
    // refreshed action and the buyer confirms it again, so an old confirmation never has an effect.
    const policyQuery = usePurchaseApprovalPolicy(open && !uncertain);
    const current = policyQuery.policy;
    const [confirmed, setConfirmed] = useState<{ enabled: boolean; revision: string } | null>(null);
    const [rejectedRevision, setRejectedRevision] = useState<string | null>(null);
    const [modeChanged, setModeChanged] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [serverMissing, setServerMissing] = useState<string[] | null>(null);
    // With the approval setting off the publish holds the signed document (BR6). With it on, no file is sent.
    const [file, setFile] = useState<File | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    useEffect(() => {
        setFile(null);
        setFileError(null);
    }, [open, po.slug]);
    useEffect(() => {
        if (!open) {
            setConfirmed(null);
            setRejectedRevision(null);
            setModeChanged(false);
            return;
        }
        setErrorMessage(null);
        setServerMissing(null);
    }, [open, po.slug, po.version]);
    useEffect(() => {
        // A failed refetch leaves an old revision in the cache; the buyer must not confirm it.
        if (!open || confirmed !== null || current === undefined || policyQuery.isFetching || policyQuery.isError) return;
        if (rejectedRevision !== null && current.revision === rejectedRevision) return;
        setConfirmed({ enabled: current.po_approval_enabled, revision: current.revision });
        setRejectedRevision(null);
    }, [open, confirmed, current, policyQuery.isFetching, policyQuery.isError, rejectedRevision]);

    const policyReady = confirmed !== null;
    const heldPayload = submitPurchaseOrder.attempt?.payload;
    const heldPolicy = heldPayload?.kind === "submit" && "policyEnabled" in heldPayload && typeof heldPayload.policyEnabled === "boolean" ? heldPayload.policyEnabled : undefined;
    const publishing = heldPolicy !== undefined ? !heldPolicy : confirmed !== null && !confirmed.enabled;
    const missing = serverMissing ?? po.completeness_missing ?? [];
    const checklist = buildSubmitChecklist(missing);
    const complete = missing.length === 0;
    // Publishing needs the category publish key (BR16). The server answers 403 either way.
    const blockedByPublishKey = publishing && !canPublish;
    const actionLabel = publishing ? "Terbitkan PO" : "Ajukan approval";
    const policyLoadFailed = policyQuery.isError && current === undefined;
    // After a stale-revision conflict the rejected revision stays unconfirmable until a different revision loads. A failed or
    // unchanged reload leaves the old revision in the cache, so it is never labelled as the current mode.
    const waitingForNewRevision = rejectedRevision !== null && (current === undefined || current.revision === rejectedRevision);
    // An errored query keeps the action hidden during its retry too: the cached revision stays unconfirmable until a refetch succeeds.
    const policyErrored = policyQuery.isError && current !== undefined;
    const policyReloadFailed = (waitingForNewRevision && !policyQuery.isFetching) || policyErrored;

    const rejection = submitPurchaseOrder.postReplayRejection ?? submitPurchaseOrder.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        const keys = parseIncompleteKeys(error);
        if (keys !== null) {
            void refreshAfterConflict(po.slug).catch(() => undefined);
            setServerMissing(keys);
            setErrorMessage(keys.length > 0 ? null : error.message);
        } else if (isSignedDocumentRefusal(error)) {
            setFileError(error.message);
        } else if (isApprovalPolicyConflict(error)) {
            const payload = rejection.attempt.payload;
            if (payload.kind === "submit") setRejectedRevision(payload.body.expected_policy_revision ?? null);
            setConfirmed(null);
            setModeChanged(true);
            void policyQuery.refetch();
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.settings() });
        } else if (apiErrorCode(error) === "STALE_PURCHASE_ORDER_VERSION") markStale();
        else setErrorMessage(error.message);
        submitPurchaseOrder.acknowledge(rejection.key);
    }, [rejection?.key]);
    const finish = (data: ResponsePurchaseOrderDTO) => { onOpenChange(false); notify({ title: "Purchase Order", message: publishing ? `PO ${data.po_number ?? ""} diterbitkan.`.replace("  ", " ") : "PO diajukan untuk persetujuan." }); };
    const changeFile = (next: File | null) => {
        setFile(next);
        setFileError(null);
    };
    // Only the publish branch holds a file; a mode that changed to "on" leaves a picked file unsent.
    const needsDocument = publishing;
    const documentMissing = needsDocument && (file === null || fileError !== null);
    const submit = async () => {
        if (confirmed === null || (!confirmed.enabled && file === null)) return;
        setErrorMessage(null);
        const document = confirmed.enabled || file === null ? {} : { document: file };
        const command = { kind: "submit" as const, body: { expected_version: currentVersion, expected_policy_revision: confirmed.revision, ...document } };
        // The slot keeps the displayed mode without changing the wire-body key fingerprint.
        Object.defineProperty(command, "policyEnabled", { value: confirmed.enabled, enumerable: false });
        try { const result = await submitPurchaseOrder.submit(command); if (result.sent) finish(result.response); } catch { /* The slot holds the outcome. */ }
    };
    const resend = async () => {
        try { const result = await submitPurchaseOrder.resend(); if (result.sent) finish(result.response); } catch { /* The slot holds the outcome. */ }
    };
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (submitPurchaseOrder.isSaving) return;
        if (uncertain) return setCloseConfirm(true);
        submitPurchaseOrder.discard();
        changeFile(null);
        onOpenChange(false);
    };
    const description = poOutcomeDescription(submitPurchaseOrder.reloadError, submitPurchaseOrder.error);
    const failureMessage = submitPurchaseOrder.status === "failure" ? poFailureMessage(submitPurchaseOrder.error) : null;

    return (
        <><Dialog open={open} onOpenChange={requestClose}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Send className="size-5 text-primary" aria-hidden />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {publishing ? "Terbitkan PO" : "Ajukan Approval"}
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {publishing
                                ? "Nomor PO terbit setelah PO lengkap. Approval Work Order sudah menjadi persetujuan kuantitas."
                                : "Ajukan draft PO ini untuk persetujuan. Nomor PO terbit setelah PO disetujui."}
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={description} actionLabel="Periksa Data" onAction={() => void submitPurchaseOrder.checkData()} disabled={submitPurchaseOrder.isSaving} />}
                {!uncertain && modeChanged && confirmed !== null && (
                    <Alert role="status" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">
                            Pengaturan persetujuan PO berubah. Aksi sekarang: {actionLabel}.{blockedByPublishKey ? "" : " Konfirmasi lagi untuk melanjutkan."}
                        </AlertDescription>
                    </Alert>
                )}
                {!uncertain && isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                {!uncertain && <section aria-label="Kelengkapan PO" className="flex flex-col gap-1.5 rounded-md border border-border p-3">
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Kelengkapan PO</p>
                    <ul className="flex flex-col gap-1">
                        {checklist.map((row) => (
                            <li key={row.label} data-testid={`checklist-${row.label}`} data-done={row.done} className={cn("flex items-center gap-2 text-xs", row.done ? "text-foreground" : "font-semibold text-destructive")}>
                                {row.done ? <CheckCircle2 className="size-3.5 text-success" aria-hidden /> : <Circle className="size-3.5" aria-hidden />}
                                <span>{row.label}</span>
                                <span className="sr-only">{row.done ? "lengkap" : "belum lengkap"}</span>
                            </li>
                        ))}
                    </ul>
                    {missing.length > 0 && (
                        <ul className="mt-1 flex flex-col gap-0.5 border-t border-border pt-2 text-[11px] text-destructive">
                            {[...new Set(missing.map((key) => incompleteKeyMessage(key)))].map((message) => <li key={message}>{message}</li>)}
                        </ul>
                    )}
                </section>}
                {!uncertain && <SubmitFinancialsRecap po={po} />}
                {!uncertain && publishing && canPublish && (
                    <p className="text-[11px] text-muted-foreground">Setelah terbit, PO hanya dapat diubah oleh pengguna dengan akses "Ubah PO".</p>
                )}
                {!uncertain && blockedByPublishKey && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Anda tidak punya akses menerbitkan PO</AlertDescription>
                    </Alert>
                )}
                {!uncertain && publishing && canPublish && <SignedDocumentField file={file} onFileChange={changeFile} error={fileError ?? undefined} disabled={submitPurchaseOrder.isSaving} />}
                {!uncertain && (errorMessage || failureMessage) && <Alert variant="destructive"><AlertDescription>{errorMessage ?? failureMessage}</AlertDescription></Alert>}
                {!uncertain && policyReloadFailed && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Pengaturan terbaru belum berhasil dimuat. Konfirmasi ditahan sampai pengaturan yang baru berhasil dimuat.</AlertDescription>
                    </Alert>
                )}
                {!uncertain && policyLoadFailed && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Pengaturan PO gagal dimuat. Aksi belum bisa dijalankan.</AlertDescription>
                    </Alert>
                )}
                <div className="flex items-center justify-end gap-2">
                    {!uncertain && publishing && canPublish && file === null && !policyLoadFailed && !policyReloadFailed && (
                        <p className="mr-auto text-[11px] text-muted-foreground">{SIGNED_DOCUMENT_REQUIRED_HINT}</p>
                    )}
                    <Button variant="outline" size="sm" disabled={submitPurchaseOrder.isSaving} onClick={() => requestClose(false)}>
                        {uncertain ? "Tutup" : "Batal"}
                    </Button>
                    {uncertain && submitPurchaseOrder.canResend && <Button size="sm" disabled={submitPurchaseOrder.isSaving} onClick={() => void resend()}>Kirim Ulang</Button>}
                    {!uncertain && (policyLoadFailed || policyReloadFailed) && (
                        <Button size="sm" disabled={policyQuery.isFetching} onClick={() => void policyQuery.refetch()}>{policyQuery.isFetching ? "Memuat ulang..." : "Coba lagi"}</Button>
                    )}
                    {!uncertain && !blockedByPublishKey && !policyLoadFailed && !policyReloadFailed && (
                        <Button size="sm" disabled={!policyReady || submitPurchaseOrder.isSaving || isReloading || isStale || !complete || documentMissing} onClick={() => void submit()}>
                            {!policyReady ? "Memuat pengaturan..." : submitPurchaseOrder.isSaving ? (publishing ? "Menerbitkan..." : "Memproses...") : actionLabel}
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog><ConfirmDialog open={closeConfirm} onOpenChange={setCloseConfirm} title="Tutup tanpa memastikan status?" description="Status penyimpanan belum pasti." confirmLabel="Tutup" onConfirm={() => { if (submitPurchaseOrder.discard()) onOpenChange(false); }} /></>
    );
}
