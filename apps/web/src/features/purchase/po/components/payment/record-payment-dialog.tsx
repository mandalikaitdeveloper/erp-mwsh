import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { useForm, useWatch } from "react-hook-form";
import { Wallet } from "lucide-react";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode, ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { notificationAtom } from "@/shared/store";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { poFailureMessage, poOutcomeDescription } from "../../po-command-outcome";
import { PaymentFormSchema, parsePaymentAmount, toPaymentRequest, todayInJakarta, type PaymentFormValues } from "../../payment-form.schema";
import { buildPaymentPreview, paymentUnallocatedAmount } from "../../payment-preview";
import { poPermission } from "../../po-permissions";
import { defaultTermDocumentTitle } from "../../term-document-files";
import { useActionPurchaseOrderTermDocument, useFormPurchaseOrderPayment } from "../../use.po";
import { EMPTY_PAYMENT_DOCUMENT, PaymentDocumentFields, type PaymentDocumentDraft } from "./payment-document-fields";

const STALE_MESSAGE = "PO sudah berubah. Muat ulang lalu catat lagi.";
const NO_DUPLICATE = "Pembayaran tidak akan tercatat dua kali.";
const formatRemaining = (value: number): string => value.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toInputText = (value: number): string => value.toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/**
 * The first term whose paid amount grew in the saved PO: the term that receives the optional document. The record call
 * sends `expected_version` of the snapshot the dialog opened with. Any other payment in between bumps the version and the
 * server answers 409, so a saved response differs from that snapshot only by this payment.
 */
function firstTouchedTerm(before: ResponsePurchaseOrderDTO, after: ResponsePurchaseOrderDTO): string | null {
    const prior = new Map((before.payment_terms ?? []).map((term) => [term.slug, term.paid_amount ?? 0]));
    return (after.payment_terms ?? []).find((term) => (term.paid_amount ?? 0) > (prior.get(term.slug) ?? 0))?.slug ?? null;
}

/** `Catat Pembayaran`: one amount, the server allocates it over the terms. The body mounts per open: one attempt, one key (AB2). */
export function RecordPaymentDialog({ open, onOpenChange, po, onRefreshResult }: { open: boolean; onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO; onRefreshResult?: (fresh: boolean) => void }) {
    return open ? <RecordPaymentDialogBody onOpenChange={onOpenChange} po={po} onRefreshResult={onRefreshResult} /> : null;
}

function RecordPaymentDialogBody({ onOpenChange, po, onRefreshResult }: { onOpenChange: (open: boolean) => void; po: ResponsePurchaseOrderDTO; onRefreshResult?: (fresh: boolean) => void }) {
    const outcome = useFormPurchaseOrderPayment(po.slug, onRefreshResult);
    const { upload } = useActionPurchaseOrderTermDocument();
    const notify = useSetAtom(notificationAtom);
    const form = useForm<PaymentFormValues>({ resolver: zodResolver(PaymentFormSchema), defaultValues: { amount: "", paid_on: todayInJakarta(), note: "" } });
    const [draft, setDraft] = useState<PaymentDocumentDraft>(EMPTY_PAYMENT_DOCUMENT);
    const [message, setMessage] = useState<string | null>(null);
    const [savedTerm, setSavedTerm] = useState<string | null | undefined>(undefined);
    const [closeConfirm, setCloseConfirm] = useState(false);

    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const saved = savedTerm !== undefined;
    const remaining = po.payment_summary?.remaining_amount;
    const amountText = useWatch({ control: form.control, name: "amount" });
    const paidOn = useWatch({ control: form.control, name: "paid_on" });
    const decimalAmount = parsePaymentAmount(amountText ?? "");
    const preview = useMemo(
        () => (decimalAmount === null || !paidOn ? null : buildPaymentPreview(po, decimalAmount, paidOn, new Date().toISOString())),
        [po, decimalAmount, paidOn],
    );

    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "STALE_PURCHASE_ORDER_VERSION") setMessage(STALE_MESSAGE);
        else if (error instanceof ApiClientError) {
            const handled = handleApiFormError<PaymentFormValues>(error, form.setError, { onUnmappedIssue: setMessage });
            if (!handled) setMessage(error.message);
        }
        outcome.acknowledge(rejection.key);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reaction per rejected attempt (keyed)
    }, [rejection?.key]);

    const finish = () => onOpenChange(false);
    const uploadDocument = (termSlug: string | null) => {
        if (draft.file === null) return finish();
        if (termSlug === null) return setMessage("Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: termin tujuan tidak ditemukan");
        upload.mutate({ slug: po.slug, termSlug, file: draft.file, document_type: draft.documentType, title: draft.title.trim() || defaultTermDocumentTitle(draft.file.name) }, {
            onSuccess: finish,
            onError: (error) => setMessage(`Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: ${error.message}`),
        });
    };
    const afterSave = (response: ResponsePurchaseOrderDTO) => {
        notify({ title: "Purchase Order", message: "Pembayaran dicatat" });
        const termSlug = firstTouchedTerm(po, response);
        setSavedTerm(termSlug);
        uploadDocument(termSlug);
    };

    const save = form.handleSubmit(async (values) => {
        setMessage(null);
        const amount = parsePaymentAmount(values.amount);
        // The shared allocation (decimal strings) tells whether money stays above the remaining payable; the 422 stays the authority.
        const unallocated = amount === null ? null : paymentUnallocatedAmount(po, amount, values.paid_on, new Date().toISOString());
        if (remaining !== undefined && unallocated !== null && /[1-9]/.test(unallocated)) {
            form.setError("amount", { type: "validate", message: `Nominal melebihi sisa pembayaran PO (${formatRemaining(remaining)})` });
            return;
        }
        try {
            const result = await outcome.submit({ body: toPaymentRequest(values, po.version) });
            if (result.sent) afterSave(result.response);
        } catch { /* The outcome layer holds the result; the rejection effect shows it. */ }
    });
    const resend = async () => {
        try {
            const result = await outcome.resend();
            if (result.sent) afterSave(result.response);
        } catch { /* The outcome layer holds the result. */ }
    };
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (outcome.isSaving || upload.isPending) return;
        if (uncertain) return setCloseConfirm(true);
        outcome.discard();
        finish();
    };

    const busy = outcome.isSaving || upload.isPending;
    const failure = outcome.status === "failure" ? poFailureMessage(outcome.error) : null;
    const readOnly = uncertain || busy;
    const noPayment = remaining === undefined || remaining <= 0;
    const shownMessage = message ?? failure;

    return <>
        <Dialog open onOpenChange={requestClose}>
            <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-success/10 p-2.5"><Wallet className="size-5 text-success" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Catat Pembayaran</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {remaining === undefined ? "Data pembayaran belum dimuat." : `Sisa pembayaran PO ${formatCurrencyAmount(remaining, po.currency)}`}
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={poOutcomeDescription(outcome.reloadError, outcome.error, NO_DUPLICATE)} actionLabel="Periksa Data" onAction={() => void outcome.checkData()} disabled={outcome.isSaving} />}
                {remaining === undefined && <Alert variant="destructive"><AlertDescription className="text-xs">Data pembayaran PO belum dimuat. Muat ulang halaman.</AlertDescription></Alert>}
                <Form methods={form} onSubmit={save} className="flex flex-col gap-3">
                    {!saved && <>
                        <div className="flex items-end gap-2">
                            <InputForm name="amount" control={form.control} label="Nominal" inputMode="decimal" autoComplete="off" disabled={readOnly} error={form.formState.errors.amount} />
                            <Button type="button" variant="outline" size="sm" disabled={readOnly || noPayment} onClick={() => form.setValue("amount", toInputText(remaining ?? 0), { shouldValidate: true })}>Bayar Lunas</Button>
                        </div>
                        <DatePickerForm name="paid_on" control={form.control} label="Tanggal Bayar" disabled={readOnly} error={form.formState.errors.paid_on} isDateDisabled={(date) => format(date, "yyyy-MM-dd") > todayInJakarta()} />
                        <TextareaForm name="note" control={form.control} label="Catatan" maxLength={500} disabled={readOnly} error={form.formState.errors.note} />
                        {preview !== null && preview.length > 0 && <section aria-label="Pratinjau alokasi" className="flex flex-col gap-1.5 rounded-md border border-border p-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Pratinjau alokasi</p>
                            <ul className="flex flex-col gap-1">
                                {preview.map((row) => <li key={row.key} className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                                    <span className="font-bold">{row.label}</span><span className="tabular-nums">{row.text}</span>
                                </li>)}
                            </ul>
                        </section>}
                    </>}
                    <PaymentDocumentFields draft={draft} onChange={setDraft} disabled={readOnly && !saved} documentPermission={poPermission(po.category, "document")} />
                    {shownMessage && <p role="alert" className="text-xs text-destructive">{shownMessage}</p>}
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => requestClose(false)}>{uncertain || saved ? "Tutup" : "Batal"}</Button>
                        {saved
                            ? <Button type="button" variant="success" size="sm" disabled={busy || draft.file === null} onClick={() => uploadDocument(savedTerm ?? null)}>{upload.isPending ? "Mengunggah..." : "Coba unggah lagi"}</Button>
                            : uncertain
                                ? outcome.canResend && <Button type="button" variant="success" size="sm" disabled={busy} onClick={() => void resend()}>Kirim Ulang</Button>
                                : <Button type="submit" variant="success" size="sm" disabled={busy || noPayment}>{busy ? "Menyimpan..." : "Catat Pembayaran"}</Button>}
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
        <ConfirmDialog open={closeConfirm} onOpenChange={setCloseConfirm} title="Tutup tanpa memastikan status?" description="Periksa Riwayat Pembayaran sebelum mencatat lagi agar tidak ganda." confirmLabel="Tutup" cancelLabel="Kembali" onConfirm={() => { if (outcome.discard()) finish(); }} />
    </>;
}
