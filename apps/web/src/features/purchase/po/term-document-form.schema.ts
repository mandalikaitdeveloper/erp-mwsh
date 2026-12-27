import { z } from "zod";
import {
    PURCHASE_TERM_INVOICE_MIN_DATE,
    RequestPurchaseOrderTermDocumentSchema,
    type RequestPurchaseOrderTermDocumentDTO,
} from "@erp/shared/purchase/po/term-document/term-document.schema";
import { todayInJakarta } from "./payment-form.schema";

// Zod 4 refuses `.extend()` on a refined schema, and the shared request is refined (BR11) and carries the
// `idempotency_key` that the dialog owns (FS10). The form therefore reuses the shared field rules (`.shape`)
// and adds the form-only invoice fields as text. The server validates the same rules again (FA01).
const { document_type, title } = RequestPurchaseOrderTermDocumentSchema.shape;

export const TermDocumentFormSchema = z.object({
    document_type,
    title,
    invoice_number: z.string().trim().max(100, "Nomor invoice maksimal 100 karakter"),
    invoice_date: z.string(),
}).superRefine((value, ctx) => {
    if (value.document_type !== "SUPPLIER_INVOICE") return;
    if (value.invoice_number === "") ctx.addIssue({ code: "custom", path: ["invoice_number"], message: "Nomor invoice wajib diisi" });
    if (value.invoice_date === "") {
        ctx.addIssue({ code: "custom", path: ["invoice_date"], message: "Tanggal invoice wajib diisi" });
    } else if (value.invoice_date > todayInJakarta()) {
        ctx.addIssue({ code: "custom", path: ["invoice_date"], message: "Tanggal invoice tidak boleh setelah hari ini" });
    } else if (value.invoice_date < PURCHASE_TERM_INVOICE_MIN_DATE) {
        ctx.addIssue({ code: "custom", path: ["invoice_date"], message: "Tanggal invoice tidak boleh sebelum 2000-01-01" });
    }
});
export type TermDocumentFormValues = z.input<typeof TermDocumentFormSchema>;

/** The wire body without the key (the dialog adds it, FS10). A date picker value is already `YYYY-MM-DD`. */
export function toTermDocumentRequest(values: TermDocumentFormValues): Omit<RequestPurchaseOrderTermDocumentDTO, "idempotency_key"> {
    const base = { document_type: values.document_type, title: values.title.trim() };
    if (values.document_type !== "SUPPLIER_INVOICE") return base;
    return { ...base, invoice_number: values.invoice_number.trim(), invoice_date: values.invoice_date };
}
