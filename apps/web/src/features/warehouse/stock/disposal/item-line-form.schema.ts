import { z } from "zod";
import { RMStockQuantitySchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { ItemStockLineSchema } from "@erp/shared/warehouse/stock/item-line.schema";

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

/** An RM quantity is text with at most 2 decimals, a comma or a dot (AC61, BR47). The server checks the unit again. */
export const rmQtyText = z.string().trim().superRefine((value, ctx) => {
    if (!/^\d+(?:[.,]\d+)?$/.test(value)) {
        ctx.addIssue({ code: "custom", message: "Jumlah harus berupa angka" });
        return;
    }
    if (qtyNumber(value) === 0) {
        ctx.addIssue({ code: "custom", message: "Jumlah harus lebih dari 0" });
        return;
    }
    const result = RMStockQuantitySchema.safeParse(qtyNumber(value));
    if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
});

/** The wire number of a quantity text: the comma is the decimal mark too. */
export function qtyNumber(text: string): number {
    return Number(text.trim().replace(",", "."));
}

export const rmItemFormLine = itemFormLine.extend({ qty: rmQtyText });
