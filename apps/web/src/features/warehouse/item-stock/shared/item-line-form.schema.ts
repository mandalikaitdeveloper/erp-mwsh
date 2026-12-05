import { z } from "zod";
import { ItemStockLineSchema } from "@erp/shared/warehouse/item-stock/item-line.schema";

/** The quantity of a line is text in the form and a number on the wire. The messages match the condition panel. */
export const qtyText = z.string().trim().superRefine((value, ctx) => {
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

/**
 * One line of an item document (outlet return, disposal). `sku`, `name`, and `sisa` only label the line in the table;
 * the converters drop them. `sisa` is the Sisa shown under the quantity, when the screen knows it.
 */
export const itemFormLine = z.strictObject({
    item_id: z.string().trim().min(1, "Pilih barang."),
    sku: z.string(),
    name: z.string(),
    qty: qtyText,
    sisa: z.number().optional(),
});
export type ItemFormLine = z.input<typeof itemFormLine>;
export interface ItemLinesFormValues { lines: ItemFormLine[] }
