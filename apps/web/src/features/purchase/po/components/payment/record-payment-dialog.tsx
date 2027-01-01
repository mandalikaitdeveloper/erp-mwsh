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
import { poFailureMessage, poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import { createPaymentFormSchema, parsePaymentAmount, poCreatedDayInJakarta, toPaymentRequest, todayInJakarta, type PaymentFormValues } from "@/features/purchase/po/payment-form.schema";
import { buildPaymentPreview, needsNewTerm, needsRemainderChoice, paymentTargetTerm, paymentUnallocatedAmount } from "@/features/purchase/po/payment-preview";
import { PaymentRemainderChoice } from "./payment-remainder-choice";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { defaultTermDocumentTitle } from "@/features/purchase/po/term-document-files";
import { usePayloadIdempotencyKey, termDocumentPayloadId } from "@/features/purchase/po/use-payload-idempotency-key";
import { useActionPurchaseOrderTermDocument, useFormPurchaseOrderPayment } from "@/features/purchase/po/use.po";
import { TermDocumentFormSchema, toTermDocumentRequest, type TermDocumentFormValues } from "@/features/purchase/po/term-document-form.schema";
import { EMPTY_PAYMENT_DOCUMENT, PaymentDocumentFields, type PaymentDocumentDraft, type PaymentDocumentErrors } from "./payment-document-fields";

const STALE_MESSAGE = "PO sudah berubah. Muat ulang lalu catat lagi.";
const NO_DUPLICATE = "Pembayaran tidak akan tercatat dua kali.";
const formatRemaining = (value: number): string => value.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toInputText = (value: number): string => value.toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** The form values of the document step, in the shape of `TermDocumentFormSchema`; an empty title falls back to the file name. */
const documentFormValues = (draft: PaymentDocumentDraft, file: File): TermDocumentFormValues => ({
    document_type: draft.documentType,
    title: draft.title.trim() || defaultTermDocumentTitle(file.name),
    invoice_number: draft.invoiceNumber,
    invoice_date: draft.invoiceDate,
});
const documentRequest = (draft: PaymentDocumentDraft, file: File) => toTermDocumentRequest(documentFormValues(draft, file));

/** `Catat Pembayaran`: one amount, the server allocates it over the terms. The body mounts per open: one attempt, one key (AB2). */
type BodyProps = {
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    onRefreshResult?: (fresh: boolean) => void;
    /** Runs once after the server confirmed the payment (BR29: the page shows the PO Tracking banner). */
    onRecorded?: () => void;
};
type Props = BodyProps & { open: boolean };

export function RecordPaymentDialog({ open, onOpenChange, po, onRefreshResult, onRecorded }: Props) {
    return open ? <RecordPaymentDialogBody onOpenChange={onOpenChange} po={po} onRefreshResult={onRefreshResult} onRecorded={onRecorded} /> : null;
}

function RecordPaymentDialogBody({ onOpenChange, po, onRefreshResult, onRecorded }: BodyProps) {
    const outcome = useFormPurchaseOrderPayment(po.slug, onRefreshResult);
    const { upload } = useActionPurchaseOrderTermDocument();
    const notify = useSetAtom(notificationAtom);
    // A12: a payment is not dated before the day the PO was created (Asia/Jakarta); today is always valid then.
    const createdDay = useMemo(() => poCreatedDayInJakarta(po.created_at), [po.created_at]);
    // BR1, BR2: the earliest open term of the loaded PO; the server refuses any other target.
    const target = useMemo(() => paymentTargetTerm(po), [po]);
    const schema = useMemo(() => createPaymentFormSchema(createdDay, (values) => {
        const amount = parsePaymentAmount(values.amount);
        return amount !== null && values.remainder_choice === "MOVE" && needsRemainderChoice(amount, target) && needsNewTerm(po, amount, values.paid_on);
    }), [createdDay, po, target]);
    const form = useForm<PaymentFormValues>({ resolver: zodResolver(schema), defaultValues: { amount: "", paid_on: todayInJakarta(), note: "", remainder_choice: "KEEP" } });
    const [draft, setDraft] = useState<PaymentDocumentDraft>(EMPTY_PAYMENT_DOCUMENT);
    const [docErrors, setDocErrors] = useState<PaymentDocumentErrors>({});
    const [message, setMessage] = useState<string | null>(null);
    const [savedTerm, setSavedTerm] = useState<string | null | undefined>(undefined);
    const [closeConfirm, setCloseConfirm] = useState(false);
    // One key per dialog open (FS10): "Coba unggah lagi" replays the same upload; an edited draft gets a new key.
    const keyFor = usePayloadIdempotencyKey();

    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const saved = savedTerm !== undefined;
    const remaining = po.payment_summary?.remaining_amount;
    const amountText = useWatch({ control: form.control, name: "amount" });
    const paidOn = useWatch({ control: form.control, name: "paid_on" });
    const choice = useWatch({ control: form.control, name: "remainder_choice" });
    const dueDate = useWatch({ control: form.control, name: "new_term_due_date" });
    const decimalAmount = parsePaymentAmount(amountText ?? "");
    const asksChoice = decimalAmount !== null && needsRemainderChoice(decimalAmount, target);
    const newTerm = useMemo(
        () => asksChoice && decimalAmount !== null && paidOn !== "" && needsNewTerm(po, decimalAmount, paidOn),
        [asksChoice, po, decimalAmount, paidOn],
    );
    const preview = useMemo(
        () => (decimalAmount === null || !paidOn ? null : buildPaymentPreview(po, decimalAmount, paidOn, { choice: asksChoice ? choice : "KEEP", dueDate: newTerm ? dueDate : undefined })),
        [po, decimalAmount, paidOn, asksChoice, choice, newTerm, dueDate],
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
        const body = documentRequest(draft, draft.file);
        upload.mutate({ slug: po.slug, termSlug, file: draft.file, ...body, idempotency_key: keyFor(termDocumentPayloadId(termSlug, draft.file, body)) }, {
            onSuccess: finish,
            onError: (error) => setMessage(`Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: ${error.message}`),
        });
    };
    const afterSave = (response: ResponsePurchaseOrderDTO) => {
        notify({ title: "Purchase Order", message: "Pembayaran dicatat" });
        onRecorded?.();
        // The server names the term that received the payment (F3); a response without it leaves nothing to upload to.
        const termSlug = response.recorded_payment?.first_term_slug ?? null;
        setSavedTerm(termSlug);
        uploadDocument(termSlug);
    };

    // BR10: no file, no document check. BR11: a file is checked before the payment is sent, so the payment never saves with an upload that must fail.
    const checkDocument = (): boolean => {
        if (draft.file === null) return true;
        const result = TermDocumentFormSchema.safeParse(documentFormValues(draft, draft.file));
        const next: PaymentDocumentErrors = {};
        if (!result.success) {
            for (const issue of result.error.issues) {
                if (issue.path[0] === "invoice_number") next.invoiceNumber ??= issue.message;
                else if (issue.path[0] === "invoice_date") next.invoiceDate ??= issue.message;
                else setMessage(issue.message);
            }
        }
        setDocErrors(next);
        return result.success;
    };

    const save = form.handleSubmit(async (values) => {
        setMessage(null);
        if (!checkDocument()) return;
        const amount = parsePaymentAmount(values.amount);
        // The shared allocation (decimal strings) tells whether money stays above the remaining payable; the 422 stays the authority.
        const unallocated = amount === null ? null : paymentUnallocatedAmount(po, amount, values.paid_on);
        if (remaining !== undefined && unallocated !== null && /[1-9]/.test(unallocated)) {
            form.setError("amount", { type: "validate", message: `Nominal melebihi sisa pembayaran PO (${formatRemaining(remaining)})` });
            return;
        }
        if (amount === null || target === null) return;
        const body = toPaymentRequest(values, po.version, { termSlug: target.slug, asksChoice: needsRemainderChoice(amount, target), needsDueDate: needsNewTerm(po, amount, values.paid_on) });
        try {
            const result = await outcome.submit({ body });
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
    const noPayment = remaining === undefined || remaining <= 0 || target === null;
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
                        {target !== null && <p className="text-xs font-bold tabular-nums">{`Untuk: Termin ${target.number} · sisa ${formatCurrencyAmount(Number(target.remaining), po.currency)}`}</p>}
                        <div className="flex items-end gap-2">
                            <InputForm name="amount" control={form.control} label="Nominal" inputMode="decimal" autoComplete="off" disabled={readOnly} error={form.formState.errors.amount} />
                            <Button type="button" variant="outline" size="sm" disabled={readOnly || noPayment} onClick={() => form.setValue("amount", toInputText(remaining ?? 0), { shouldValidate: true })}>Bayar Lunas</Button>
                        </div>
                        <DatePickerForm name="paid_on" control={form.control} label="Tanggal Bayar" disabled={readOnly} error={form.formState.errors.paid_on} isDateDisabled={(date) => { const day = format(date, "yyyy-MM-dd"); return day > todayInJakarta() || day < createdDay; }} />
                        {asksChoice && target !== null && decimalAmount !== null && <PaymentRemainderChoice form={form} po={po} target={target} amount={decimalAmount} paidOn={paidOn} needsNewTerm={newTerm} disabled={readOnly} />}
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
                    <PaymentDocumentFields draft={draft} onChange={setDraft} disabled={readOnly && !saved} documentPermission={poPermission(po.category, "document")} errors={docErrors} />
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
