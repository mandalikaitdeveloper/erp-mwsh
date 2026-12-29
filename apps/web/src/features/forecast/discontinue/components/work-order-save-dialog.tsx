import { useEffect, useState } from "react";
import { useSetAtom } from "jotai";
import type { QueryDiscontinuePeriodDTO, ResponseDiscontinueWorkOrderSaveDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { workOrderLinkedMessage } from "@/features/forecast/recommendation/recommendation.errors";
import { notificationAtom } from "@/shared/store";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { DISCONTINUE_SKIP_LABELS } from "../discontinue.labels";
import { describeSave, useActionDiscontinueWorkOrderSave, type WorkOrderSaveSlot } from "../use.discontinue-material";

interface Props {
    period: QueryDiscontinuePeriodDTO;
    /** The attempt slot of the component that stays mounted while the dialog opens and closes (FS12). */
    slot?: WorkOrderSaveSlot;
    onClose: () => void;
    /** Called when a send or a resend starts, so the caller keeps the dialog open after a commit clears the slot. */
    onSendStart?: () => void;
}

const UNCERTAIN_MESSAGE = "Permintaan simpan terkirim, tetapi jawabannya belum diterima. Periksa data, atau kirim ulang permintaan yang sama.";
const IDENTITY_MESSAGE = "Sesi berubah saat menyimpan. Periksa data sebelum menyimpan lagi.";
const FAILED_MESSAGE = "Work Order Discontinue belum tersimpan. Coba lagi.";

/**
 * Confirms the save of the Discontinue Work Orders of one month (BR9), then lists the result. The caller owns the
 * attempt slot, so a send or an uncertain attempt outlives this dialog (FS10, FS12). While the outcome is uncertain
 * the dialog is read-only: only "Kirim Ulang" with the same key and payload may send (DS-M07). No close and no
 * confirm while a send runs. A confirmed close discards the attempt first; when it cannot, the dialog stays open.
 */
export function WorkOrderSaveDialog({ period: pagePeriod, slot, onClose, onSendStart }: Props) {
    const save = useActionDiscontinueWorkOrderSave(slot);
    const setNotification = useSetAtom(notificationAtom);
    // The period of the open: a month change on the page while the dialog is open must not move the save.
    // A dialog that mounts over a held attempt shows the period of that attempt.
    const [period] = useState(() => save.attempt?.payload ?? pagePeriod);
    const [result, setResult] = useState<ResponseDiscontinueWorkOrderSaveDTO | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [confirmClose, setConfirmClose] = useState(false);
    const [checking, setChecking] = useState(false);
    const uncertain = save.status === "uncertain" || save.resending;
    const rejection = save.firstSendFailure ?? save.postReplayRejection;
    const periodLabel = formatForecastPeriod(period.month, period.year);

    useEffect(() => {
        if (!rejection) return;
        // A confirmed failure: show it, and let the slot go. The unchanged retry keeps its key (BR11).
        setMessage(workOrderLinkedMessage(rejection.error)
            ?? (rejection.error instanceof ApiClientError && rejection.error.message ? rejection.error.message : FAILED_MESSAGE));
        save.acknowledge(rejection.key);
    }, [rejection?.key]);

    const finish = (response: ResponseDiscontinueWorkOrderSaveDTO) => {
        setResult(response);
        setNotification({ title: "Work Order Discontinue", message: describeSave(response) });
    };
    const send = async () => {
        setMessage(null);
        onSendStart?.();
        try {
            const answer = uncertain ? await save.resend() : await save.submit(period);
            if (answer.sent) finish(answer.response);
        } catch {
            // The outcome layer holds the state: a confirmed failure shows in `rejection`, a lost answer in `uncertain`.
        }
    };
    const check = async () => {
        setChecking(true);
        try {
            await save.checkData();
        } finally {
            setChecking(false);
        }
    };
    const close = () => {
        if (save.isSaving || checking) return;
        if (uncertain) setConfirmClose(true);
        else onClose();
    };
    const uncertainText = save.reloadError instanceof Error
        ? save.reloadError.message
        : save.error instanceof ApiOutcomeUnknownError && save.error.reason === "identity" ? IDENTITY_MESSAGE : UNCERTAIN_MESSAGE;

    return (
        <>
            <Dialog open onOpenChange={(open) => !open && close()}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{result ? "Work Order Discontinue Tersimpan" : "Simpan Work Order Discontinue?"}</DialogTitle>
                        <DialogDescription>{periodLabel}</DialogDescription>
                    </DialogHeader>
                    {result ? (
                        <div className="flex flex-col gap-3 text-sm">
                            {result.replayed && (
                                <p role="status" className="rounded border border-info/25 bg-info/10 px-3 py-2 text-xs font-medium text-info">
                                    Permintaan ini sudah tersimpan sebelumnya. Hasil di bawah adalah hasil pertama.
                                </p>
                            )}
                            <p>{`${result.created} dibuat, ${result.updated} diperbarui, ${result.deleted} dihapus, ${result.skipped.length} dilewati.`}</p>
                            {result.skipped.length > 0 && (
                                <ul aria-label="Material yang dilewati" className="max-h-48 list-disc overflow-auto pl-5 text-xs text-muted-foreground">
                                    {result.skipped.map((item) => (
                                        <li key={item.item_id}>{`${item.sku}: ${DISCONTINUE_SKIP_LABELS[item.code]}`}</li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ) : (
                        <>
                            {uncertain && (
                                <MutationOutcomeNotice
                                    title="Status penyimpanan belum pasti"
                                    description={uncertainText}
                                    actionLabel="Periksa Data"
                                    disabled={checking || save.isSaving}
                                    onAction={() => void check()}
                                />
                            )}
                            {message && !uncertain && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
                            <p className="text-sm text-muted-foreground">
                                {`Draft Work Order dibuat atau diperbarui untuk setiap material sesuai rekomendasi ${periodLabel}. Draft dengan rekomendasi 0 dihapus. Work Order yang sudah disetujui atau dialokasikan ke PO tidak diubah.`}
                            </p>
                        </>
                    )}
                    <DialogFooter>
                        {result ? (
                            <Button type="button" size="sm" onClick={onClose}>Tutup</Button>
                        ) : (
                            <>
                                <Button type="button" variant="outline" size="sm" disabled={save.isSaving} onClick={close}>Batal</Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="success"
                                    disabled={save.isSaving || checking || (uncertain && !save.canResend)}
                                    onClick={() => void send()}
                                >
                                    {save.isSaving ? "Menyimpan..." : uncertain ? "Kirim Ulang" : "Simpan"}
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={confirmClose}
                onOpenChange={setConfirmClose}
                title="Tutup tanpa memastikan status?"
                description="Periksa data Work Order sebelum menyimpan lagi agar tidak ganda."
                confirmLabel="Tutup"
                cancelLabel="Kembali"
                onConfirm={() => {
                    // A send that runs cannot be discarded: the dialog stays open until the answer arrives.
                    if (!save.discard()) return;
                    setConfirmClose(false);
                    onClose();
                }}
            />
        </>
    );
}
