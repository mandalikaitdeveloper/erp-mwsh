import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { RotateCcw } from "lucide-react";
import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { notificationAtom } from "@/shared/store";
import type { PurchaseOrderPaymentResponseDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { CancelPaymentFormSchema, type CancelPaymentFormValues } from "@/features/purchase/po/payment-form.schema";
import { poFailureMessage, poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import { useFormPurchaseOrderPaymentCancel } from "@/features/purchase/po/use.po";

const STALE_MESSAGE = "PO sudah berubah. Muat ulang lalu batalkan lagi.";
const NO_DUPLICATE = "Pembayaran tidak akan dibatalkan dua kali.";
const dmy = (value: Date | string): string => {
    const [year, month, day] = (typeof value === "string" ? value : value.toISOString()).slice(0, 10).split("-");
    return `${day}/${month}/${year}`;
};

/**
 * `Batalkan Pembayaran`: a required note; the server recomputes every term from the remaining payments. The body mounts per
 * open: one open, one cancel key. After a lost answer the key and the note stay for `Kirim Ulang` (AC8b, DS-M07).
 */
type BodyProps = { onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO; payment: PurchaseOrderPaymentResponseDTO; onRefreshResult?: (fresh: boolean) => void };
type Props = BodyProps & { open: boolean };

export function CancelPaymentDialog({ open, ...rest }: Props) {
    return open ? <CancelPaymentDialogBody {...rest} /> : null;
}

function CancelPaymentDialogBody({ onOpenChange, po, payment, onRefreshResult }: BodyProps) {
    const outcome = useFormPurchaseOrderPaymentCancel(po.slug, payment.slug, onRefreshResult);
    const notify = useSetAtom(notificationAtom);
    const form = useForm<CancelPaymentFormValues>({ resolver: zodResolver(CancelPaymentFormSchema), defaultValues: { note: "" } });
    const [message, setMessage] = useState<string | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const uncertain = outcome.status === "uncertain" || outcome.resending;

    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "STALE_PURCHASE_ORDER_VERSION") setMessage(STALE_MESSAGE);
        else if (error instanceof ApiClientError) {
            if (!handleApiFormError<CancelPaymentFormValues>(error, form.setError, { onUnmappedIssue: setMessage })) setMessage(error.message);
        }
        outcome.acknowledge(rejection.key);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reaction per rejected attempt (keyed)
    }, [rejection?.key]);

    const finish = () => onOpenChange(false);
    const afterCancel = () => { notify({ title: "Purchase Order", message: "Pembayaran dibatalkan" }); finish(); };
    const save = form.handleSubmit(async (values) => {
        setMessage(null);
        try {
            const result = await outcome.submit({ body: { note: values.note, expected_version: po.version } });
            if (result.sent) afterCancel();
        } catch { /* The outcome layer holds the result; the rejection effect shows it. */ }
    });
    const resend = async () => {
        try {
            const result = await outcome.resend();
            if (result.sent) afterCancel();
        } catch { /* The outcome layer holds the result. */ }
    };
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (outcome.isSaving) return;
        if (uncertain) return setCloseConfirm(true);
        outcome.discard();
        finish();
    };

    const failure = outcome.status === "failure" ? poFailureMessage(outcome.error) : null;
    const shownMessage = message ?? failure;
    // po-payment-term BR8: the cancel of the creating payment removes its term.
    const createdIndex = (po.payment_terms ?? []).findIndex((term) => term.created_by_payment_slug === payment.slug);

    return <>
        <Dialog open onOpenChange={requestClose}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-destructive/10 p-2.5"><RotateCcw className="size-5 text-destructive" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">{`Batalkan pembayaran ${formatCurrencyAmount(payment.amount, po.currency)} tanggal ${dmy(payment.paid_on)}?`}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Termin dihitung ulang dari pembayaran yang tersisa.
                            {createdIndex >= 0 && <span className="block">{`Termin ${createdIndex + 1} (tambahan) ikut dihapus.`}</span>}
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={poOutcomeDescription(outcome.reloadError, outcome.error, NO_DUPLICATE)} actionLabel="Periksa Data" onAction={() => void outcome.checkData()} disabled={outcome.isSaving} />}
                <Form methods={form} onSubmit={save} noValidate className="flex flex-col gap-3">
                    <TextareaForm name="note" control={form.control} label="Catatan" maxLength={500} required disabled={uncertain || outcome.isSaving} error={form.formState.errors.note} />
                    {shownMessage && <Alert variant="destructive"><AlertDescription className="text-xs">{shownMessage}</AlertDescription></Alert>}
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" disabled={outcome.isSaving} onClick={() => requestClose(false)}>{uncertain ? "Tutup" : "Kembali"}</Button>
                        {uncertain
                            ? outcome.canResend && <Button type="button" variant="destructive" size="sm" disabled={outcome.isSaving} onClick={() => void resend()}>Kirim Ulang</Button>
                            : <Button type="submit" variant="destructive" size="sm" disabled={outcome.isSaving}>{outcome.isSaving ? "Memproses..." : "Batalkan Pembayaran"}</Button>}
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
        <ConfirmDialog open={closeConfirm} onOpenChange={setCloseConfirm} title="Tutup tanpa memastikan status?" description="Periksa Riwayat Pembayaran sebelum membatalkan lagi agar tidak ganda." confirmLabel="Tutup" cancelLabel="Kembali" onConfirm={() => { if (outcome.discard()) finish(); }} />
    </>;
}
