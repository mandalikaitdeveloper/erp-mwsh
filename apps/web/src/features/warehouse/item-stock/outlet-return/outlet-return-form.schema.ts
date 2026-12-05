import { z } from "zod";
import { ITEM_STOCK_DOCUMENT_MAX_LINES, refuseDuplicateItemLines } from "@erp/shared/warehouse/item-stock/item-line.schema";
import { RequestItemStockOutletReturnBaseSchema, type RequestItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { itemFormLine } from "../shared/item-line-form.schema";

export const OutletReturnFormSchema = RequestItemStockOutletReturnBaseSchema.omit({ lines: true, idempotency_key: true }).extend({
    location_slug: z.string().trim().min(1, "Pilih gudang.").max(255),
    outlet_slug: z.string().trim().min(1, "Pilih outlet.").max(255),
    lines: z.array(itemFormLine).min(1, "Isi minimal satu barang").max(ITEM_STOCK_DOCUMENT_MAX_LINES, "Maksimal 100 barang"),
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
