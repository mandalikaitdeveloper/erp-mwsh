import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import type { ResponseItemStockSalesImportDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom, notificationAtom } from "@/shared/store";
import { IMPORT_RATE_LIMIT_MESSAGE } from "@/features/warehouse/item-stock/import/import-view";
import { adjustOutcomeDescription } from "@/features/warehouse/item-stock/stock/components/stock-adjust-form";
import { OutletSalesCancelFormSchema, toOutletSalesCancelCommand, type OutletSalesCancelFormValues } from "../outlet-sales-form.schema";
import {
    OUTLET_SALES_CANCEL_EXPLANATION,
    OUTLET_SALES_CANCEL_FAILED,
    OUTLET_SALES_CANCEL_MESSAGES,
    OUTLET_SALES_CANCEL_SAVED,
} from "../outlet-sales.labels";
import { outletSalesCancelRefusalText } from "../outlet-sales-view";
import type { useActionCancelOutletSalesImport } from "../use.outlet-sales";

type Outcome = ReturnType<typeof useActionCancelOutletSalesImport>;

interface OutletSalesCancelDialogProps {
    document: ResponseItemStockSalesImportDTO;
    outcome: Outcome;
    onClose: () => void;
    /** "Periksa Data": reads the import again; a cancel that the lost answer did commit shows as cancelled. */
    onCheck: () => Promise<void>;
    checking?: boolean;
    checkError?: boolean;
}

/**
 * The dialog "Batalkan Impor" (ui.md S7g; BR93): a required "Alasan" and the text of what the cancel gives back. The refusal of a
 * Return Sisa that a Retur draft reserved (AC173) stays in the dialog as an Alert with the ui.md text (Sisa from the error details). A lost answer keeps the
 * key: "Kirim Ulang" sends the same cancel again and never a second one (FS10, FS12).
 */
export function OutletSalesCancelDialog({ document, outcome, onClose, onCheck, checking = false, checkError = false }: OutletSalesCancelDialogProps) {
    const setErrorToast = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const form = useForm<OutletSalesCancelFormValues>({ resolver: zodResolver(OutletSalesCancelFormSchema), defaultValues: { reason: outcome.attempt?.payload.reason ?? "" } });
    const [message, setMessage] = useState<string | null>(null);
    const [confirmClose, setConfirmClose] = useState(false);
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const rejection = outcome.firstSendFailure ?? outcome.postReplayRejection;
    const initialError = useRef(outcome.error);

    useEffect(() => {
        if (outcome.error !== initialError.current && outcome.error instanceof ApiClientError && outcome.error.status === 429) {
            setErrorToast({ message: IMPORT_RATE_LIMIT_MESSAGE });
        }
    }, [outcome.error, setErrorToast]);

    // A rejection shows once: the text goes into the dialog, then the slot forgets it (acknowledge).
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        const code = apiErrorCode(error);
        if (error.status === 429) { outcome.acknowledge(rejection.key); return; }
        if (code && OUTLET_SALES_CANCEL_MESSAGES[code]) setMessage(OUTLET_SALES_CANCEL_MESSAGES[code]);
        else if (code === "STOCK_INSUFFICIENT") setMessage(outletSalesCancelRefusalText(error.body) ?? error.message);
        else if (!handleApiFormError(error, (path, issue) => { if (path === "reason") form.setError(path, issue); else setMessage(issue.message ?? OUTLET_SALES_CANCEL_FAILED); }, { mapPath: (path) => (Array.isArray(path) ? path.join(".") : path) === "reason" ? "reason" : null, onUnmappedIssue: setMessage })) setMessage(error.message || OUTLET_SALES_CANCEL_FAILED);
        outcome.acknowledge(rejection.key);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per rejected attempt, by its key
    }, [rejection?.key]);

    const done = () => { setNotification({ title: "Berhasil", message: OUTLET_SALES_CANCEL_SAVED }); onClose(); };
    const close = () => { if (uncertain) setConfirmClose(true); else onClose(); };
    // A throw keeps the dialog open (ConfirmDialog): a refused or unsent cancel leaves it for the user to read or retry.
    const confirm = async () => {
        if (uncertain) {
            const result = await outcome.resend();
            if (!result.sent) throw new Error("Not sent");
            done();
            return;
        }
        let valid = false;
        await form.handleSubmit(async (values) => {
            valid = true;
            setMessage(null);
            const result = await outcome.submit(toOutletSalesCancelCommand(values, document.version));
            if (!result.sent) throw new Error("Not sent");
            done();
        })();
        if (!valid) throw new Error("Invalid form");
    };

    return (
        <>
            <ConfirmDialog
                open
                variant="destructive"
                onOpenChange={(open) => { if (!open && !outcome.isSaving && !checking) close(); }}
                title={`Batalkan Impor ${document.document_number}?`}
                description={OUTLET_SALES_CANCEL_EXPLANATION}
                confirmLabel={uncertain ? "Kirim Ulang" : "Batalkan Impor"}
                cancelLabel="Kembali"
                isPending={outcome.isSaving}
                confirmDisabled={uncertain && !outcome.canResend}
                onConfirm={confirm}
            >
                {uncertain && (
                    <MutationOutcomeNotice
                        title="Status penyimpanan belum pasti"
                        description={adjustOutcomeDescription(null, outcome.error instanceof ApiClientError && outcome.error.status === 429 ? null : outcome.error)}
                        actionLabel="Periksa Data"
                        disabled={checking || outcome.isSaving}
                        onAction={() => void onCheck()}
                    />
                )}
                {outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError) && (
                    <Alert variant="destructive"><AlertDescription>{OUTLET_SALES_CANCEL_FAILED}</AlertDescription></Alert>
                )}
                {checkError && <Alert variant="destructive"><AlertDescription>Data terbaru gagal dimuat. Coba lagi.</AlertDescription></Alert>}
                {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
                <Form methods={form}>
                    <TextareaForm name="reason" label="Alasan" required maxLength={500} readOnly={uncertain || outcome.isSaving} error={form.formState.errors.reason} />
                </Form>
            </ConfirmDialog>
            <ConfirmDialog
                open={confirmClose}
                onOpenChange={setConfirmClose}
                title="Tutup tanpa memastikan status?"
                description="Periksa status impor sebelum membatalkan lagi agar tidak ganda."
                confirmLabel="Tutup"
                cancelLabel="Kembali"
                onConfirm={() => { setConfirmClose(false); onClose(); }}
            />
        </>
    );
}
