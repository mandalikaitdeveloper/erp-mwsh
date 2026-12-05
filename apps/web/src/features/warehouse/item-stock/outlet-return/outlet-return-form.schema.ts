import { z } from "zod";
import { ItemStockLineSchema, ITEM_STOCK_DOCUMENT_MAX_LINES, refuseDuplicateItemLines } from "@erp/shared/warehouse/item-stock/item-line.schema";
import { RequestItemStockOutletReturnBaseSchema, type RequestItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";

// The quantity is text in the form and a number on the wire. The messages match the condition panel.
const qtyText = z.string().trim().superRefine((value, ctx) => {
    if (!/^\d+(?:[.,]\d+)?$/.test(value)) {
        ctx.addIssue({ code: "custom", message: "Jumlah harus berupa angka" });
        return;
    }
    if (/[.,]/.test(value)) {
        ctx.addIssue({ code: "custom", message: "Jumlah harus bilangan bulat" });
        return;
    }
    if (Number(value) === 0) {
        ctx.addIssue({ code: "custom", message: "Jumlah harus lebih dari 0" });
        return;
    }
    const result = ItemStockLineSchema.shape.qty.safeParse(Number(value));
    if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
});

// `sku` and `name` only label the line in the table; the converter drops them.
const formLine = z.strictObject({ item_id: z.string().trim().min(1, "Pilih barang."), sku: z.string(), name: z.string(), qty: qtyText });

export const OutletReturnFormSchema = RequestItemStockOutletReturnBaseSchema.omit({ lines: true, idempotency_key: true }).extend({
    location_slug: z.string().trim().min(1, "Pilih gudang.").max(255),
    outlet_slug: z.string().trim().min(1, "Pilih outlet.").max(255),
    lines: z.array(formLine).min(1, "Isi minimal satu barang").max(ITEM_STOCK_DOCUMENT_MAX_LINES, "Maksimal 100 barang"),
    file: z.instanceof(File).nullable(),
}).superRefine((value, ctx) => refuseDuplicateItemLines(value.lines, ctx));
export type OutletReturnFormValues = z.input<typeof OutletReturnFormSchema>;
export type OutletReturnFormLine = OutletReturnFormValues["lines"][number];

export function toOutletReturnRequest(values: OutletReturnFormValues): Omit<RequestItemStockOutletReturnDTO, "idempotency_key"> {
    const notes = values.notes?.trim();
    return {
        location_slug: values.location_slug,
        outlet_slug: values.outlet_slug,
        occurred_on: values.occurred_on,
        reason: values.reason,
        ...(notes ? { notes } : {}),
        lines: values.lines.map((line) => ({ item_id: line.item_id, qty: Number(line.qty) })),
    };
}
