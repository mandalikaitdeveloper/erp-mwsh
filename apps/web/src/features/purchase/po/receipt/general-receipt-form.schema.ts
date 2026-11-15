import { z } from "zod";
import {
    RequestPurchaseOrderGeneralReceiptReverseSchema,
    RequestPurchaseOrderGeneralReceiptSchema,
    type RequestPurchaseOrderGeneralReceiptDTO,
} from "@erp/shared/purchase/po/po.schema";

// Form-only: the quantity is text in the form and a number on the wire (FF04). The server
// rechecks every rule, including the open quantity under the PO lock (IM25).
const QTY_TEXT = /^\d+([.,]\d+)?$/;

const GeneralReceiptLineFormSchema = z.object({
    po_item_slug: z.string().min(1),
    name: z.string(),
    uom: z.string().nullable(),
    open_qty: z.number(),
    qty: z.string().trim(),
});

export const GeneralReceiptFormSchema = RequestPurchaseOrderGeneralReceiptSchema
    .omit({ idempotency_key: true, receipt_date: true, items: true })
    .extend({
        notes: z.string().trim().max(2_000, "Catatan maksimal 2.000 karakter"),
        lines: z.array(GeneralReceiptLineFormSchema),
    })
    .superRefine((value, ctx) => {
        let filled = 0;
        value.lines.forEach((line, index) => {
            if (line.qty === "") return;
            filled += 1;
            const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["lines", index, "qty"], message });
            if (!QTY_TEXT.test(line.qty)) return issue("Jumlah tidak valid");
            const qty = Number(line.qty.replace(",", "."));
            if ((line.qty.split(/[.,]/)[1]?.length ?? 0) > 2) return issue("Maksimal 2 angka desimal");
            if (qty < 0.01) return issue("Jumlah minimal 0,01");
            if (qty > line.open_qty) issue(`Melebihi sisa pesanan (${[line.open_qty, line.uom].filter((part) => part !== null && part !== "").join(" ")})`);
        });
        if (filled === 0) ctx.addIssue({ code: "custom", path: ["lines"], message: "Isi jumlah terima minimal satu baris" });
    });
export type GeneralReceiptFormValues = z.input<typeof GeneralReceiptFormSchema>;

export const GeneralReasonFormSchema = RequestPurchaseOrderGeneralReceiptReverseSchema.pick({ reason: true });
export type GeneralReasonFormValues = z.input<typeof GeneralReasonFormSchema>;

// The key is added by the mutation hook: one key per dialog open (FS10).
export function toGeneralReceiptRequest(values: GeneralReceiptFormValues): Omit<RequestPurchaseOrderGeneralReceiptDTO, "idempotency_key"> {
    return {
        notes: values.notes.trim() === "" ? null : values.notes.trim(),
        items: values.lines
            .filter((line) => line.qty !== "")
            .map((line) => ({ po_item_slug: line.po_item_slug, qty: Number(line.qty.replace(",", ".")) })),
    };
}
