import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { isActAsAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { notificationAtom } from "@/shared/store";
import { PurchaseOrderCategoryEnumSchema } from "@erp/shared";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { poFailureMessage, poOutcomeDescription } from "../po-command-outcome";
import { poPermission } from "../po-permissions";
import { purchasePoKeys } from "../po.queries";
import { useActionPoBulkSubmit } from "../use.po-bulk-submit";
import { usePurchaseApprovalPolicy } from "../use.po";
import { PurchaseOrderBulkResultDialog } from "./po-bulk-result-dialog";
import { PurchaseOrderBulkSubmitHint } from "./po-list-header";

/** The most drafts one request submits (AC29). The contract caps `items` at the same number. */
export const PO_BULK_SUBMIT_MAX = 100;

/** The selection without the drafts a bulk answer submitted or published. Failed drafts stay selected. */
export function withoutSubmitted(selection: Record<string, boolean>, response: ResponsePurchaseOrderBulkSubmitDTO): Record<string, boolean> {
    const submitted = new Set(response.results.filter((result) => result.outcome !== "FAILED").map((result) => result.slug));
    return Object.fromEntries(Object.entries(selection).filter(([slug]) => !submitted.has(slug)));
}

type BulkRow =Pick<ResponsePurchaseOrderDTO, "slug" | "version" | "category">;

/**
 * Dialog of "Ajukan Persetujuan": confirm, send once, and show the answer. It is mounted only while open, so the idempotency key
 * of the attempt lives as long as the dialog (FS10). A lost answer keeps the dialog on the DS-M07 strip until "Kirim Ulang" or close.
 */
function BulkSubmitDialog({ rows, onClose, onResolved }: {
    rows: readonly BulkRow[];
    onClose: () => void;
    onResolved: (response: ResponsePurchaseOrderBulkSubmitDTO) => void;
}) {
    const bulk = useActionPoBulkSubmit();
    const queryClient = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const uncertain = bulk.status === "uncertain" || bulk.resending;
    const policyQuery = usePurchaseApprovalPolicy(!uncertain);
    const policy = policyQuery.policy;
    const [closeConfirm, setCloseConfirm] = useState(false);
    const [result, setResult] = useState<ResponsePurchaseOrderBulkSubmitDTO | null>(null);
    const policyReady = policy !== undefined && !policyQuery.isError && !policyQuery.isFetching;

    const handle = (answer: { sent: boolean; response?: ResponsePurchaseOrderBulkSubmitDTO }) => {
        const response = answer.sent ? answer.response : undefined;
        if (!response) return;
        if (response.failed_count > 0) return setResult(response);
        const message = response.published_count > 0 ? `${response.published_count} PO terbit` : `${response.submitted_count} PO diajukan`;
        notify({ title: "Purchase Order", message });
        onResolved(response);
        onClose();
    };
    const submit = async () => {
        if (policy === undefined) return;
        // The revision on screen at the confirmation is the one the buyer accepts (BR19). The attempt holds it for a resend.
        const command = { body: { items: rows.map((row) => ({ slug: row.slug, expected_version: row.version })), expected_policy_revision: policy.revision } };
        try { handle(await bulk.submit(command)); } catch { /* The outcome layer holds the state. */ }
    };
    const resend = async () => {
        try { handle(await bulk.resend()); } catch { /* The outcome layer holds the state. */ }
    };
    const requestClose = () => {
        if (bulk.isSaving) return;
        if (uncertain) return setCloseConfirm(true);
        bulk.discard();
        onClose();
    };
    const closeResult = () => {
        if (result === null) return;
        void queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" });
        onResolved(result);
        onClose();
    };
    const failureMessage = bulk.status === "failure" ? poFailureMessage(bulk.error) : null;

    if (result !== null) return <PurchaseOrderBulkResultDialog open response={result} approvalEnabled={policy?.po_approval_enabled} onClose={closeResult} />;
    return (
        <>
            <Dialog open onOpenChange={(next) => { if (!next) requestClose(); }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{`Ajukan ${rows.length} PO untuk persetujuan?`}</DialogTitle>
                        <DialogDescription>Setiap PO dicek sendiri. PO yang belum lengkap tidak diajukan dan tampil di hasil.</DialogDescription>
                    </DialogHeader>
                    {uncertain && (
                        <MutationOutcomeNotice
                            title="Jawaban server tidak diterima"
                            description={poOutcomeDescription(bulk.reloadError, bulk.error)}
                        />
                    )}
                    {!uncertain && failureMessage && <Alert variant="destructive"><AlertDescription>{failureMessage}</AlertDescription></Alert>}
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={bulk.isSaving} onClick={requestClose}>{uncertain ? "Tutup" : "Batal"}</Button>
                        {uncertain && bulk.canResend && <Button type="button" disabled={bulk.isSaving} onClick={() => void resend()}>Kirim Ulang</Button>}
                        {!uncertain && (
                            <Button type="button" disabled={!policyReady || bulk.isSaving} onClick={() => void submit()}>
                                {!policyReady ? "Memuat pengaturan..." : bulk.isSaving ? "Mengajukan..." : "Ajukan"}
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={closeConfirm}
                onOpenChange={setCloseConfirm}
                title="Tutup tanpa memastikan status?"
                description="Status pengajuan belum pasti. PO bisa sudah diajukan."
                confirmLabel="Tutup"
                onConfirm={() => { if (bulk.discard()) onClose(); }}
            />
        </>
    );
}

/**
 * Toolbar action of the Draft and Revision tabs: "Ajukan Persetujuan (n)" for the selected rows (BR10). It is hidden under
 * act-as (AC30) and without the order key; above 100 rows it is disabled with its reason (AC29). The server stays the authority.
 */
export function PurchaseOrderBulkSubmitAction({ rows, onClear, onResolved }: {
    rows: readonly BulkRow[];
    onClear?: () => void;
    onResolved: (response: ResponsePurchaseOrderBulkSubmitDTO) => void;
}) {
    const actAs = useAtomValue(isActAsAtom);
    const { has } = usePermissions();
    const [open, setOpen] = useState(false);
    if (actAs || rows.length === 0) return null;
    // `:order` of any category shows the action; the server checks each draft and reports FORBIDDEN per row (ui.md).
    if (!PurchaseOrderCategoryEnumSchema.options.some((category) => has(poPermission(category, "order")))) return null;
    const tooMany = rows.length > PO_BULK_SUBMIT_MAX;
    return (
        <>
            <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" disabled={tooMany} onClick={() => setOpen(true)}>
                    <Send className="size-4" aria-hidden />
                    {`Ajukan Persetujuan (${rows.length})`}
                </Button>
                {tooMany && <span className="text-xs text-destructive">Pilih maksimal {PO_BULK_SUBMIT_MAX} PO</span>}
                <PurchaseOrderBulkSubmitHint />
                {onClear && <Button type="button" variant="ghost" size="sm" onClick={onClear}>Hapus pilihan</Button>}
            </div>
            {open && (
                <BulkSubmitDialog
                    rows={rows}
                    onClose={() => setOpen(false)}
                    onResolved={(response) => {
                        onResolved(response);
                        onClear?.();
                    }}
                />
            )}
        </>
    );
}
