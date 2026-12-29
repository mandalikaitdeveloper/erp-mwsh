import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";

interface MergeConfirmDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The label of the main draft, e.g. "DPO-001". */
    mainLabel: string;
    /** The labels of the drafts that the merge removes (at least one). */
    removedLabels: readonly string[];
    /** The request is running: "Menggabungkan...", and the dialog cannot close. */
    saving: boolean;
    /** The answer was lost (DS-M07): the strip and "Kirim Ulang" replace "Gabungkan". */
    uncertain: boolean;
    /** The text of the strip, from the outcome layer. */
    uncertainText: string;
    canResend: boolean;
    onConfirm: () => void;
    onResend: () => void;
    onCheckData: () => void;
    /** Drops the lost attempt. `false`: a request still runs, so nothing is dropped. */
    onDiscard: () => boolean;
}

/** "DPO-002", "DPO-002 dan DPO-003", "DPO-002, DPO-003, dan DPO-004". */
const labelsText = (labels: readonly string[]): string =>
    labels.length <= 2 ? labels.join(" dan ") : `${labels.slice(0, -1).join(", ")}, dan ${labels[labels.length - 1]}`;

/**
 * "Gabungkan <n> draft ke <draft utama>?" (ui.md U8, DS-M03): the merge removes saved drafts, so it asks. The dialog shows
 * "Menggabungkan..." while the request runs and the DS-M07 strip with "Kirim Ulang" after a lost answer. The page owns the
 * request and its key (FS10, FS12).
 */
export function MergeConfirmDialog({
    open, onOpenChange, mainLabel, removedLabels, saving, uncertain, uncertainText, canResend, onConfirm, onResend, onCheckData, onDiscard,
}: MergeConfirmDialogProps) {
    const [closeConfirm, setCloseConfirm] = useState(false);
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (saving) return;
        if (uncertain) return setCloseConfirm(true);
        onOpenChange(false);
    };
    return (
        <>
            <Dialog open={open} onOpenChange={requestClose}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>{`Gabungkan ${removedLabels.length + 1} draft ke ${mainLabel}?`}</DialogTitle>
                        <DialogDescription>
                            {`${labelsText(removedLabels)} dihapus dan tercatat di Draft Logs dengan catatan "Digabung ke ${mainLabel}". Semua baris pindah ke ${mainLabel}.`}
                        </DialogDescription>
                    </DialogHeader>
                    {uncertain && (
                        <MutationOutcomeNotice
                            title="Status penyimpanan belum pasti"
                            description={uncertainText}
                            actionLabel="Periksa Data"
                            onAction={onCheckData}
                            disabled={saving}
                        />
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => requestClose(false)}>
                            {uncertain ? "Tutup" : "Batal"}
                        </Button>
                        {uncertain && canResend && (
                            <Button type="button" size="sm" disabled={saving} onClick={onResend}>
                                {saving ? "Menggabungkan..." : "Kirim Ulang"}
                            </Button>
                        )}
                        {!uncertain && (
                            <Button type="button" size="sm" disabled={saving} onClick={onConfirm}>
                                {saving ? "Menggabungkan..." : "Gabungkan"}
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={closeConfirm}
                onOpenChange={setCloseConfirm}
                title="Tutup tanpa memastikan status?"
                description="Status penyimpanan belum pasti. Draft mungkin sudah digabung."
                confirmLabel="Tutup"
                onConfirm={() => { if (onDiscard()) onOpenChange(false); }}
            />
        </>
    );
}
