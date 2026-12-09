// term-documents/term-document-upload-dialog.tsx
import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { PurchaseOrderTermDocumentType } from "@erp/shared/enums";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestPurchaseOrderTermDocumentSchema, type RequestPurchaseOrderTermDocumentDTO } from "@erp/shared/purchase/po/term-document/term-document.schema";
import { useActionPurchaseOrderTermDocument } from "@/features/purchase/po/use.po";
import { TERM_DOCUMENT_TYPE_LABELS, defaultTermDocumentTitle, defaultTermDocumentType } from "@/features/purchase/po/term-document-files";
import { TermDocumentDropzone } from "./term-document-dropzone";

export const TERM_DOCUMENT_TYPE_OPTIONS = PurchaseOrderTermDocumentType.map((value) => ({ value, label: TERM_DOCUMENT_TYPE_LABELS[value] }));

export function TermDocumentUploadDialog({ open, onOpenChange, poSlug, term, index }: {
    open: boolean; onOpenChange: (open: boolean) => void; poSlug: string; term: PurchaseOrderPaymentTermResponseDTO; index: number;
}) {
    const { upload } = useActionPurchaseOrderTermDocument();
    const [file, setFile] = useState<File | null>(null);
    const [fileError, setFileError] = useState<string | undefined>();
    const form = useForm<RequestPurchaseOrderTermDocumentDTO>({
        resolver: zodResolver(RequestPurchaseOrderTermDocumentSchema),
        defaultValues: { document_type: defaultTermDocumentType(term.status), title: "" },
    });
    useEffect(() => {
        if (open) { setFile(null); setFileError(undefined); form.reset({ document_type: defaultTermDocumentType(term.status), title: "" }); }
    }, [open, term.status, form]);

    const chooseFile = (next: File | null) => {
        setFile(next); setFileError(undefined);
        if (next && !form.getValues("title")) form.setValue("title", defaultTermDocumentTitle(next.name), { shouldValidate: true });
    };
    const submit = form.handleSubmit((values) => {
        if (!file) { setFileError("Pilih file dokumen"); return; }
        upload.mutate({ slug: poSlug, termSlug: term.slug, file, ...values }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => {
                // handleApiFormError falls back to the raw path when mapPath returns null, so route fields here instead.
                const handled = handleApiFormError<Record<string, string>>(
                    error,
                    (name, issue) => {
                        if (name === "title" || name === "document_type") form.setError(name, { type: "server", message: issue.message });
                        else setFileError(issue.message ?? error.message);
                    },
                    { onUnmappedIssue: (message) => setFileError(message) },
                );
                if (!handled) setFileError(error.message);
            },
        });
    });
    return <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
            <DialogHeader className="flex flex-row items-center gap-3">
                <div className="rounded-md bg-primary/10 p-2.5"><Paperclip className="size-5 text-primary" aria-hidden /></div>
                <div>
                    <DialogTitle className="text-base font-bold text-foreground">Tambah Dokumen — Termin {index + 1}</DialogTitle>
                    <DialogDescription className="text-[11px] text-muted-foreground">Satu file per unggahan. Ulangi untuk dokumen berikutnya.</DialogDescription>
                </div>
            </DialogHeader>
            <Form methods={form} onSubmit={submit} className="flex flex-col gap-3">
                <SelectForm name="document_type" control={form.control} label="Jenis dokumen" options={TERM_DOCUMENT_TYPE_OPTIONS} />
                <InputForm name="title" control={form.control} label="Judul" error={form.formState.errors.title} maxLength={120} />
                <TermDocumentDropzone file={file} onFileChange={chooseFile} error={fileError} />
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="submit" size="sm" disabled={upload.isPending}>{upload.isPending ? "Mengunggah..." : "Unggah"}</Button>
                </div>
            </Form>
        </DialogContent>
    </Dialog>;
}
