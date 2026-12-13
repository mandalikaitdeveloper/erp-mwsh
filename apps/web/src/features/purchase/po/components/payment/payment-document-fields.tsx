import { Can } from "@/components/auth/can";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PurchaseOrderTermDocumentTypeDTO } from "@erp/shared/enums";
import type { PermissionKey } from "@/shared/permissions";
import { defaultTermDocumentTitle } from "@/features/purchase/po/term-document-files";
import { TermDocumentDropzone } from "../term-documents/term-document-dropzone";
import { TERM_DOCUMENT_TYPE_OPTIONS } from "../term-documents/term-document-upload-dialog";

export type PaymentDocumentDraft = { file: File | null; documentType: PurchaseOrderTermDocumentTypeDTO; title: string };
export const EMPTY_PAYMENT_DOCUMENT: PaymentDocumentDraft = { file: null, documentType: "PAYMENT_PROOF", title: "" };

/** Optional document of a payment. Shown only to a payer who also holds the category `document` key (the server checks it again). */
type Props = { draft: PaymentDocumentDraft; onChange: (next: PaymentDocumentDraft) => void; disabled: boolean; documentPermission: PermissionKey };

export function PaymentDocumentFields({ draft, onChange, disabled, documentPermission }: Props) {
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
            <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="payment-doc-title">Judul</Label>
                <Input id="payment-doc-title" value={draft.title} maxLength={120} disabled={disabled} onChange={(event) => onChange({ ...draft, title: event.target.value })} className="h-9 text-xs" />
            </div>
            <TermDocumentDropzone file={draft.file} disabled={disabled} onFileChange={(file) => onChange({ ...draft, file, title: file !== null && draft.title === "" ? defaultTermDocumentTitle(file.name) : draft.title })} />
        </section>
    </Can>;
}
