import { format } from "date-fns";
import { Can } from "@/components/auth/can";
import { DatePickerField } from "@/components/ui/form/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PurchaseOrderTermDocumentTypeDTO } from "@erp/shared/enums";
import type { PermissionKey } from "@/shared/permissions";
import { todayInJakarta } from "@/features/purchase/po/payment-form.schema";
import { TERM_DOCUMENT_TYPE_OPTIONS, defaultTermDocumentTitle } from "@/features/purchase/po/term-document-files";
import { TermDocumentDropzone } from "../term-documents/term-document-dropzone";

export type PaymentDocumentDraft = {
    file: File | null; documentType: PurchaseOrderTermDocumentTypeDTO; title: string;
    /** BR11: only an `Invoice Supplier` carries a number and a date (`YYYY-MM-DD`). */
    invoiceNumber: string; invoiceDate: string;
};
export const EMPTY_PAYMENT_DOCUMENT: PaymentDocumentDraft = { file: null, documentType: "PAYMENT_PROOF", title: "", invoiceNumber: "", invoiceDate: "" };
/** Field messages of the invoice fields, set by the dialog before it sends the payment. */
export type PaymentDocumentErrors = { invoiceNumber?: string; invoiceDate?: string };

/** Optional document of a payment. Shown only to a payer who also holds the category `document` key (the server checks it again). */
type Props = { draft: PaymentDocumentDraft; onChange: (next: PaymentDocumentDraft) => void; disabled: boolean; documentPermission: PermissionKey; errors?: PaymentDocumentErrors };

export function PaymentDocumentFields({ draft, onChange, disabled, documentPermission, errors = {} }: Props) {
    const isInvoice = draft.documentType === "SUPPLIER_INVOICE";
    return <Can perm={documentPermission}>
        <section aria-label="Dokumen pembayaran" className="flex flex-col gap-3">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Dokumen (opsional)</p>
            <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="payment-doc-type">Jenis dokumen</Label>
                <Select value={draft.documentType} onValueChange={(value) => onChange({ ...draft, documentType: value as PurchaseOrderTermDocumentTypeDTO })} disabled={disabled}>
                    <SelectTrigger id="payment-doc-type" className="h-9 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>{TERM_DOCUMENT_TYPE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
                </Select>
            </div>
            {isInvoice && <>
                <div className="flex flex-col gap-1.5">
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="payment-doc-invoice-number">Nomor Invoice</Label>
                    <Input id="payment-doc-invoice-number" value={draft.invoiceNumber} maxLength={100} autoComplete="off" disabled={disabled} aria-invalid={errors.invoiceNumber ? true : undefined}
                        onChange={(event) => onChange({ ...draft, invoiceNumber: event.target.value })} className="h-9 text-xs" />
                    {errors.invoiceNumber && <p role="alert" className="text-xs text-destructive">{errors.invoiceNumber}</p>}
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Tanggal Invoice</Label>
                    <DatePickerField value={draft.invoiceDate} aria-label="Tanggal Invoice" disabled={disabled} invalid={Boolean(errors.invoiceDate)}
                        onChange={(date) => onChange({ ...draft, invoiceDate: date })} isDateDisabled={(date) => format(date, "yyyy-MM-dd") > todayInJakarta()} />
                    {errors.invoiceDate && <p role="alert" className="text-xs text-destructive">{errors.invoiceDate}</p>}
                </div>
            </>}
            <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="payment-doc-title">Judul</Label>
                <Input id="payment-doc-title" value={draft.title} maxLength={120} disabled={disabled} onChange={(event) => onChange({ ...draft, title: event.target.value })} className="h-9 text-xs" />
            </div>
            <TermDocumentDropzone file={draft.file} disabled={disabled} onFileChange={(file) => onChange({ ...draft, file, title: file !== null && draft.title === "" ? defaultTermDocumentTitle(file.name) : draft.title })} />
        </section>
    </Can>;
}
