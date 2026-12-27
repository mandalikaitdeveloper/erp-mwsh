import { z } from "zod";
import {
    PURCHASE_TERM_INVOICE_MIN_DATE,
    RequestPurchaseOrderTermDocumentBaseSchema,
    type RequestPurchaseOrderTermDocumentDTO,
} from "@erp/shared/purchase/po/term-document/term-document.schema";
import { todayInJakarta } from "./payment-form.schema";

// The form extends the unrefined shared base. The dialog owns the `idempotency_key` (FS10), so the form omits it,
// and the invoice fields become required text with the BR11 check below. The server validates again (FA01).
export const TermDocumentFormSchema = RequestPurchaseOrderTermDocumentBaseSchema.omit({ idempotency_key: true }).extend({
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
