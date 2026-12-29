import { useState, type ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderRevisionDetailDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { isActAsAtom } from "@/features/auth/auth.store";
import { notificationAtom } from "@/shared/store";
import { formatCompareValue } from "../revision-compare-format";
import { useActionRevisionApprove, type PurchaseOrderRevisionCommand, type PurchaseOrderRevisionCommandSlot, type PurchaseOrderRevisionCommandTarget } from "../use.revision";
import { RevisionCloseConfirm, RevisionDialogFooter, RevisionDialogNotices } from "./revision-dialog-parts";
import { useRevisionDialogRun } from "./use-revision-dialog-run";

type Revision = ResponsePurchaseOrderRevisionDetailDTO;

interface RevisionApproveDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    /** The read of the waiting revision (`GET …/revisions/:revision_slug`): the type, the compare rows, and `viewer_can_decide`. */
    revision: Revision;
    slot?: PurchaseOrderRevisionCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
    /** "Muat Ulang" after a 409 not pending: the page reads the PO and the revision again. */
    onReload?: () => void;
}

const TOTAL_KEYS: readonly string[] = ["total_amount", "total"];

/** ui.md → Setujui Revisi: "<n> field berubah", and the totals before and after when the compare rows hold them (AC28). */
function summaryText(po: ResponsePurchaseOrderDTO, revision: Revision): string {
    const parts = [`${revision.changes.length} field berubah`];
    const total = revision.changes.find((change) => change.group === "HEADER" && TOTAL_KEYS.includes(change.key));
    if (total !== undefined) {
        parts.push(`Total ${formatCompareValue(total, total.before, po.currency)} → ${formatCompareValue(total, total.after, po.currency)}`);
    }
    return `Ringkasan perubahan: ${parts.join(" · ")}`;
}

function DocumentField({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div data-slot="revision-document-field" className="flex flex-col gap-1.5">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground"><span>{label}</span><span className="ml-1 text-destructive">*</span></p>
            {children}
        </div>
    );
}

/**
 * "Setujui Revisi" (BR21, BR23, BR25, ui.md → Setujui Revisi): an AMEND needs one signed document, a SPLIT needs one for PO A and one
 * for PO B, and a cancel of the open quantity needs none. The dialog is hidden when the viewer cannot decide or acts as another user (AB1).
 */
export function RevisionApproveDialog(props: RevisionApproveDialogProps) {
    const actAs = useAtomValue(isActAsAtom);
    if (!props.revision.viewer_can_decide || actAs) return null;
    return <ApproveBody {...props} />;
}

function ApproveBody({ open, onOpenChange, po, revision, slot: suppliedSlot, onRefreshResult, onReload }: RevisionApproveDialogProps) {
    const localSlot = useCommandAttemptSlot<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>();
    const slot = suppliedSlot ?? localSlot;
    const approve = useActionRevisionApprove({ slug: po.slug, slot, onRefreshResult });
    const notify = useSetAtom(notificationAtom);
    const [fileA, setFileA] = useState<File | null>(null);
    const [fileB, setFileB] = useState<File | null>(null);
    const isSplit = revision.type === "SPLIT";
    const needsDocument = revision.type !== "CANCEL_REMAINDER";
    const done = (response: ResponsePurchaseOrderDTO) => {
        // A split family lists A first and each child after it; the newest child (-B, then -C, ...) is the last row (BB56).
        const family = response.split?.family ?? [];
        const first = family[0];
        const child = family.length > 1 ? family[family.length - 1] : undefined;
        const text = isSplit && first?.po_number && child?.po_number
            ? { title: `PO dipisah menjadi ${first.po_number} dan ${child.po_number}`, message: "Kedua PO berlaku dengan dokumen TTD CSCO masing-masing." }
            : { title: "Revisi disetujui", message: "PO berjalan dengan revisi yang disetujui." };
        notify(text);
    };
    const run = useRevisionDialogRun({ kind: "approve", outcome: approve, slot, onOpenChange, onDone: done });
    const ready = !needsDocument || (fileA !== null && (!isSplit || fileB !== null));
    const documentError = run.failure?.field === "document" ? run.failure.message : undefined;
    const alertFailure = run.failure?.field === undefined ? run.failure : null;
    const pick = (setter: (file: File | null) => void) => (file: File | null) => {
        setter(file);
        run.clearFailure();
    };
    const submit = () => {
        if (!ready) return;
        void run.run({
            kind: "approve",
            revision_slug: revision.slug,
            body: needsDocument ? { document: fileA ?? undefined, ...(isSplit ? { document_b: fileB ?? undefined } : {}) } : {},
        });
    };
    const heading = po.po_number ? `Setujui revisi ${po.po_number}?` : "Setujui revisi?";

    return (
        <>
            <Dialog open={open} onOpenChange={run.requestClose}>
                <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold text-foreground">{heading}</DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">{summaryText(po, revision)}</DialogDescription>
                    </DialogHeader>
                    <RevisionDialogNotices outcome={approve} uncertain={run.uncertain} failure={alertFailure} onReload={onReload} />
                    {!run.uncertain && !needsDocument && <p className="text-sm text-muted-foreground">Tidak perlu dokumen baru</p>}
                    {!run.uncertain && needsDocument && (
                        <div className="flex flex-col gap-4">
                            <DocumentField label={isSplit ? "Dokumen PO TTD CSCO PO A" : "Dokumen PO TTD CSCO"}>
                                <FileDropzone file={fileA} onFileChange={pick(setFileA)} error={documentError} disabled={approve.isSaving} />
                            </DocumentField>
                            {isSplit && (
                                <DocumentField label="Dokumen PO TTD CSCO PO B">
                                    <FileDropzone file={fileB} onFileChange={pick(setFileB)} disabled={approve.isSaving} />
                                </DocumentField>
                            )}
                        </div>
                    )}
                    <RevisionDialogFooter
                        outcome={approve}
                        uncertain={run.uncertain}
                        confirmLabel="Setujui"
                        confirmVariant="success"
                        confirmDisabled={!ready}
                        onConfirm={submit}
                        onResend={() => void run.resend()}
                        onCancel={() => run.requestClose(false)}
                    />
                </DialogContent>
            </Dialog>
            <RevisionCloseConfirm open={run.closeConfirm} onOpenChange={run.setCloseConfirm} onConfirm={run.confirmClose} />
        </>
    );
}
