// term-documents/term-document-panel.tsx
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { useForm, useWatch } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { PurchaseOrderTermDocumentTypeDTO } from "@erp/shared/enums";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { todayInJakarta } from "@/features/purchase/po/payment-form.schema";
import { TERM_DOCUMENT_TYPE_OPTIONS, defaultTermDocumentTitle, defaultTermDocumentType } from "@/features/purchase/po/term-document-files";
import { TermDocumentFormSchema, toTermDocumentRequest, type TermDocumentFormValues } from "@/features/purchase/po/term-document-form.schema";
import { usePayloadIdempotencyKey, termDocumentPayloadId } from "@/features/purchase/po/use-payload-idempotency-key";
import { useActionPurchaseOrderTermDocument } from "@/features/purchase/po/use.po";
import { TermDocumentDropzone } from "./term-document-dropzone";

const UNCERTAIN_DESCRIPTION = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
const CONFLICT_MESSAGE = "Unggahan berbeda sudah dikirim dengan kunci yang sama. Tutup panel lalu unggah lagi.";

/** N5: the side panel `Tambah Dokumen`. The body mounts per open: one open, one idempotency key (FS10). */
export type TermDocumentPanelProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    term: PurchaseOrderPaymentTermResponseDTO;
    index: number;
    /** Preselected type; the default follows the term status. */
    defaultType?: PurchaseOrderTermDocumentTypeDTO;
    /** Runs once after the server confirmed the upload. */
    onUploaded?: () => void;
};

export function TermDocumentPanel({ open, ...rest }: TermDocumentPanelProps) {
    return open ? <TermDocumentPanelBody {...rest} onOpenChange={rest.onOpenChange} /> : null;
}

type Attempt = { file: File; body: ReturnType<typeof toTermDocumentRequest> };

function TermDocumentPanelBody({ onOpenChange, poSlug, term, index, defaultType, onUploaded }: Omit<TermDocumentPanelProps, "open">) {
    const { upload } = useActionPurchaseOrderTermDocument();
    const notify = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const keyFor = usePayloadIdempotencyKey();
    const [file, setFile] = useState<File | null>(null);
    const [fileError, setFileError] = useState<string | undefined>();
    const [message, setMessage] = useState<string | null>(null);
    const [attempt, setAttempt] = useState<Attempt | null>(null);
    const [uncertain, setUncertain] = useState(false);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const form = useForm<TermDocumentFormValues>({
        resolver: zodResolver(TermDocumentFormSchema),
        defaultValues: { document_type: defaultType ?? defaultTermDocumentType(term.status), title: "", invoice_number: "", invoice_date: "" },
    });
    const documentType = useWatch({ control: form.control, name: "document_type" });
    const guard = usePanelGuard({ dirty: form.formState.isDirty || file !== null, onClose: () => onOpenChange(false) });
    const busy = upload.isPending;
    const readOnly = busy || uncertain;

    const fail = (error: unknown) => {
        if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "IDEMPOTENCY_CONFLICT") { setError({ message: CONFLICT_MESSAGE }); return; }
        // The proxy answers an oversize body with an HTML 413; the service already made the message readable.
        if (error instanceof ApiClientError && error.status === 413) { setFileError(error.message); return; }
        if (classifyMutationOutcome(error) === "uncertain") { setUncertain(true); return; }
        const handled = handleApiFormError<TermDocumentFormValues & { file: string }>(
            error,
            (name, issue) => {
                if (name === "file") setFileError(issue.message);
                else form.setError(name, { type: "server", message: issue.message });
            },
            { onUnmappedIssue: setMessage },
        );
        if (!handled) setMessage(error instanceof Error ? error.message : "Unggahan gagal. Coba lagi.");
    };
    const send = (next: Attempt) => {
        setMessage(null);
        upload.mutate({ slug: poSlug, termSlug: term.slug, file: next.file, ...next.body, idempotency_key: keyFor(termDocumentPayloadId(term.slug, next.file, next.body)) }, {
            onSuccess: () => {
                notify({ title: "Dokumen", message: "Dokumen diunggah" });
                onUploaded?.();
                guard.allowLeave();
                onOpenChange(false);
            },
            onError: fail,
        });
    };
    const submit = form.handleSubmit((values) => {
        if (file === null) { setFileError("Pilih file dokumen"); return; }
        const next = { file, body: toTermDocumentRequest(values) };
        setAttempt(next);
        send(next);
    });
    const chooseFile = (next: File | null) => {
        setFile(next);
        setFileError(undefined);
        if (next && !form.getValues("title")) form.setValue("title", defaultTermDocumentTitle(next.name), { shouldValidate: true });
    };
    const requestClose = () => {
        if (busy) return;
        if (uncertain) { setCloseConfirm(true); return; }
        guard.requestClose();
    };

    return <>
        <Sheet open onOpenChange={(next) => { if (!next) requestClose(); }}>
            <SheetContent className="sm:max-w-md">
                <SheetHeader>
                    <SheetTitle>Tambah Dokumen — Termin {index + 1}</SheetTitle>
                    <SheetDescription>Satu file per unggahan. Ulangi untuk dokumen berikutnya.</SheetDescription>
                </SheetHeader>
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-3 px-4">
                    {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={UNCERTAIN_DESCRIPTION} />}
                    <SelectForm name="document_type" control={form.control} label="Jenis dokumen" options={TERM_DOCUMENT_TYPE_OPTIONS} disabled={readOnly} />
                    {documentType === "SUPPLIER_INVOICE" && <>
                        <InputForm name="invoice_number" control={form.control} label="Nomor Invoice" maxLength={100} autoComplete="off" disabled={readOnly} error={form.formState.errors.invoice_number} />
                        <DatePickerForm name="invoice_date" control={form.control} label="Tanggal Invoice" disabled={readOnly} error={form.formState.errors.invoice_date} isDateDisabled={(date) => format(date, "yyyy-MM-dd") > todayInJakarta()} />
                    </>}
                    <InputForm name="title" control={form.control} label="Judul" maxLength={120} disabled={readOnly} error={form.formState.errors.title} />
                    <TermDocumentDropzone file={file} onFileChange={chooseFile} error={fileError} disabled={readOnly} />
                    {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
                    <SheetFooter className="px-0">
                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={requestClose}>{uncertain ? "Tutup" : "Batal"}</Button>
                        {uncertain
                            ? <Button type="button" variant="success" size="sm" disabled={busy || attempt === null} onClick={() => { if (attempt) { setUncertain(false); send(attempt); } }}>Kirim Ulang</Button>
                            : <Button type="submit" variant="success" size="sm" disabled={busy}>{busy ? "Mengunggah..." : "Unggah"}</Button>}
                    </SheetFooter>
                </Form>
            </SheetContent>
        </Sheet>
        <ConfirmDialog {...guard.discard} title="Buang perubahan?" description="Perubahan yang belum disimpan akan hilang." confirmLabel="Buang" variant="destructive" />
        <ConfirmDialog {...guard.leave} title="Buang perubahan?" description="Perubahan yang belum disimpan akan hilang." confirmLabel="Buang" variant="destructive" />
        <ConfirmDialog open={closeConfirm} onOpenChange={setCloseConfirm} title="Tutup tanpa memastikan status?" description="Periksa daftar dokumen termin sebelum mengunggah lagi agar tidak ganda." confirmLabel="Tutup" cancelLabel="Batal" onConfirm={() => onOpenChange(false)} />
    </>;
}
