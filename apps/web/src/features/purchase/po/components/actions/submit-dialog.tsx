import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Circle, Send } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrder, useDecisionIdempotencyKey, usePurchaseApprovalPolicy } from "../../use.po";
import { isApprovalPolicyConflict } from "../../po-approval-policy";
import { poPermission } from "../../po-permissions";
import { buildSubmitChecklist, incompleteKeyMessage, parseIncompleteKeys } from "../../po-incomplete";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";

/**
 * "Ajukan Approval" with the approval flag on, "Terbitkan PO" with it off (BR3). The checklist reads
 * `completeness_missing` of the PO detail and is UX only: the server gate decides at submit (BR5), and a 422
 * `PO_INCOMPLETE` replaces the checklist with the keys it returned.
 */
export function SubmitDialog({ open, onOpenChange, po }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { submit: submitPurchaseOrder, refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const decisionKey = useDecisionIdempotencyKey(open);
    const { has } = usePermissions();
    const canPublish = has(poPermission(po.category, "publish"));
    // Submit or publish depends on the saved policy. The buyer confirms one policy revision: the one on screen when the dialog
    // opened. If the mode changes meanwhile, the server rejects that confirmation (BR19); the dialog then shows the
    // refreshed action and the buyer confirms it again, so an old confirmation never has an effect.
    const policyQuery = usePurchaseApprovalPolicy(open);
    const current = policyQuery.policy;
    const [confirmed, setConfirmed] = useState<{ enabled: boolean; revision: string } | null>(null);
    const [rejectedRevision, setRejectedRevision] = useState<string | null>(null);
    const [modeChanged, setModeChanged] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [serverMissing, setServerMissing] = useState<string[] | null>(null);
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
    const publishing = confirmed !== null && !confirmed.enabled;
    const missing = serverMissing ?? po.completeness_missing ?? [];
    const checklist = buildSubmitChecklist(missing);
    const complete = missing.length === 0;
    // Hotfix 2026-11-04 (user decision): an unset destination warehouse no longer blocks submit.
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

    const submit = () => {
        if (confirmed === null) return;
        submitPurchaseOrder.mutate(
            {
                slug: po.slug,
                body: {
                    expected_version: currentVersion,
                    idempotency_key: decisionKey.keyFor(`${po.slug}:${currentVersion}:${confirmed.revision}`),
                    expected_policy_revision: confirmed.revision,
                },
            },
            {
                onSuccess: () => {
                    decisionKey.reset();
                    onOpenChange(false);
                },
                onError: (error) => {
                    const keys = parseIncompleteKeys(error);
                    if (keys !== null) {
                        // Refetch the detail so the editor opens with the server's `completeness_missing`, not a stale list (s1-F3).
                        void refreshAfterConflict(po.slug).catch(() => undefined);
                        setServerMissing(keys);
                        setErrorMessage(keys.length > 0 ? null : error.message);
                    } else if (isApprovalPolicyConflict(error)) {
                        setRejectedRevision(confirmed.revision);
                        setConfirmed(null);
                        setModeChanged(true);
                    } else if (error.status === 409) markStale();
                    else setErrorMessage(error.message);
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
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
                                : "Ajukan draft PO ini ke Kepala Purchasing. Nomor PO terbit setelah approval."}
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {modeChanged && confirmed !== null && (
                    <Alert role="status" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">
                            Pengaturan persetujuan PO berubah. Aksi sekarang: {actionLabel}.{blockedByPublishKey ? "" : " Konfirmasi lagi untuk melanjutkan."}
                        </AlertDescription>
                    </Alert>
                )}
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                <section aria-label="Kelengkapan PO" className="flex flex-col gap-1.5 rounded-md border border-border p-3">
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
                </section>
                {publishing && canPublish && (
                    <p className="text-[11px] text-muted-foreground">Setelah terbit, PO hanya dapat diubah oleh pengguna dengan akses "Ubah PO".</p>
                )}
                {blockedByPublishKey && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Anda tidak punya akses menerbitkan PO</AlertDescription>
                    </Alert>
                )}
                {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
                {policyReloadFailed && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Pengaturan terbaru belum berhasil dimuat. Konfirmasi ditahan sampai pengaturan yang baru berhasil dimuat.</AlertDescription>
                    </Alert>
                )}
                {policyLoadFailed && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Pengaturan PO gagal dimuat. Aksi belum bisa dijalankan.</AlertDescription>
                    </Alert>
                )}
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    {(policyLoadFailed || policyReloadFailed) && (
                        <Button size="sm" disabled={policyQuery.isFetching} onClick={() => void policyQuery.refetch()}>{policyQuery.isFetching ? "Memuat ulang..." : "Coba lagi"}</Button>
                    )}
                    {!blockedByPublishKey && !policyLoadFailed && !policyReloadFailed && (
                        <Button size="sm" disabled={!policyReady || submitPurchaseOrder.isPending || isReloading || !complete} onClick={submit}>
                            {!policyReady ? "Memuat pengaturan..." : submitPurchaseOrder.isPending ? "Memproses..." : actionLabel}
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
