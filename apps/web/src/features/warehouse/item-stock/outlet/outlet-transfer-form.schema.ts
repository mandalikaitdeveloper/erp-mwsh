import { z } from "zod";
import { StockNotesSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import {
    RequestStockTransferBaseSchema,
    StockTransferLineInputSchema,
    validateStockTransferLines,
    type RequestStockTransferDTO,
} from "@erp/shared/warehouse/transfer/transfer.schema";
import { outletReturnAboveSisaMessage } from "./outlet-messages";

// The Retur form (BR78): the source is an outlet, the destination a Gudang that supplies it, and every line is an FG item in
// RETURN. The line has no condition field: the converter sets it. The wire rules come from the shared request schema (FF02).
const ReturnLineSchema = StockTransferLineInputSchema.omit({ stock_condition: true });

const OutletReturnFormBaseSchema = RequestStockTransferBaseSchema.omit({
    idempotency_key: true,
    expected_version: true,
    entity_type: true,
    source_warehouse_slug: true,
    destination_outlet_slug: true,
}).extend({
    source_outlet_slug: z.string().trim().min(1, "Pilih outlet"),
    destination_warehouse_slug: z.string().trim().min(1, "Pilih gudang tujuan"),
    notes: StockNotesSchema.optional(),
    items: z.array(ReturnLineSchema).min(1, "Minimal 1 baris").max(100, "Maksimal 100 baris"),
});

export type OutletReturnFormValues = z.input<typeof OutletReturnFormBaseSchema>;

/**
 * The form schema. `sisaOf` gives Sisa of Penyimpanan Return for an item at the chosen outlet, or undefined while the
 * option is not loaded. The server checks the same bound under a lock (BR72); this gives the message before the submit.
 */
export function outletReturnFormSchema(sisaOf: (itemId: string) => number | undefined) {
    return OutletReturnFormBaseSchema.superRefine((value, ctx) => {
        validateStockTransferLines(value, ctx);
        value.items.forEach((line, index) => {
            if (!Number.isInteger(line.qty)) ctx.addIssue({ code: "custom", path: ["items", index, "qty"], message: "Jumlah Finish Good harus bilangan bulat" });
            const sisa = sisaOf(line.item_id);
            if (sisa !== undefined && line.qty > sisa) ctx.addIssue({ code: "custom", path: ["items", index, "qty"], message: outletReturnAboveSisaMessage(sisa) });
        });
    });
}

/** The wire body of a Retur draft: FG items, RETURN lines, an outlet source (BR78, FF02). */
export function toOutletReturnRequest(values: OutletReturnFormValues): Omit<RequestStockTransferDTO, "idempotency_key"> {
    const parsed = OutletReturnFormBaseSchema.parse(values);
    return {
        entity_type: "FG",
        source_outlet_slug: parsed.source_outlet_slug,
        destination_warehouse_slug: parsed.destination_warehouse_slug,
        ...(parsed.notes ? { notes: parsed.notes } : {}),
        items: parsed.items.map((line) => ({ item_id: line.item_id, qty: line.qty, stock_condition: "RETURN" as const })),
    };
}
