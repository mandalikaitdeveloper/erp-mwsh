import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import type { RevisionFailureView } from "../revision-dialog-failure";
import type { useActionRevisionApprove } from "../use.revision";

type RevisionOutcome = ReturnType<typeof useActionRevisionApprove>;

interface NoticesProps {
    outcome: RevisionOutcome;
    uncertain: boolean;
    failure: RevisionFailureView | null;
    onReload?: () => void;
}

/** The uncertain-outcome notice (DS-M07) and the refusal Alert of a revision dialog (ui.md → Messages). */
export function RevisionDialogNotices({ outcome, uncertain, failure, onReload }: NoticesProps) {
    return (
        <>
            {uncertain && (
                <MutationOutcomeNotice
                    title="Status penyimpanan belum pasti"
                    description={poOutcomeDescription(outcome.reloadError, outcome.error)}
                    actionLabel="Periksa Data"
                    onAction={() => void outcome.checkData()}
                    disabled={outcome.isSaving}
                />
            )}
            {!uncertain && failure !== null && (
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-col items-start gap-2">
                        <span>{failure.message}</span>
                        {failure.note !== undefined && <span>{failure.note}</span>}
                        {failure.reload && onReload !== undefined && (
                            <Button type="button" variant="outline" size="sm" onClick={onReload}>Muat Ulang</Button>
                        )}
                    </AlertDescription>
                </Alert>
            )}
        </>
    );
}

interface FooterProps {
    outcome: RevisionOutcome;
    uncertain: boolean;
    confirmLabel: string;
    confirmVariant: "success" | "destructive";
    confirmDisabled?: boolean;
    /** The footer sits inside a form: the finishing action submits it. A plain dialog passes `onConfirm`. */
    submit?: boolean;
    onConfirm?: () => void;
    onResend: () => void;
    onCancel: () => void;
}

/** One finishing action per dialog, right-aligned after "Batal" (DS-B01, DS-B02). A lost answer swaps it for "Kirim Ulang". */
export function RevisionDialogFooter({ outcome, uncertain, confirmLabel, confirmVariant, confirmDisabled = false, submit = false, onConfirm, onResend, onCancel }: FooterProps) {
    return (
        <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={outcome.isSaving} onClick={onCancel}>{uncertain ? "Tutup" : "Batal"}</Button>
            {uncertain
                ? outcome.canResend && <Button type="button" size="sm" disabled={outcome.isSaving} onClick={onResend}>Kirim Ulang</Button>
                : (
                    <Button type={submit ? "submit" : "button"} size="sm" variant={confirmVariant} disabled={outcome.isSaving || confirmDisabled} onClick={onConfirm}>
                        {outcome.isSaving ? "Memproses..." : confirmLabel}
                    </Button>
                )}
        </div>
    );
}

export function RevisionCloseConfirm({ open, onOpenChange, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; onConfirm: () => void }) {
    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title="Tutup tanpa memastikan status?"
            description="Status penyimpanan belum pasti."
            confirmLabel="Tutup"
            onConfirm={onConfirm}
        />
    );
}
