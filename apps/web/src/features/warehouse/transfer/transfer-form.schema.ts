import { z } from "zod";
import { MovementEntityTypeEnumSchema } from "@erp/shared/enums";
import type { RequestStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { RequestStockTransferSchema, StockTransferLineInputSchema, validateStockTransferLines } from "@erp/shared/warehouse/transfer/transfer.schema";
import { StockNotesSchema, StockSlugSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";

export const TransferFormSchema = RequestStockTransferSchema.omit({ idempotency_key: true }).extend({
  entity_type: MovementEntityTypeEnumSchema,
  source_warehouse_slug: z.string().trim().min(1, "Pilih gudang asal").pipe(StockSlugSchema),
  destination_warehouse_slug: z.string().trim().min(1, "Pilih gudang tujuan").pipe(StockSlugSchema),
  notes: StockNotesSchema.optional(),
  items: z.array(StockTransferLineInputSchema).min(1, "Minimal 1 baris").max(100, "Maksimal 100 baris"),
}).superRefine((value, ctx) => {
  validateStockTransferLines(value, ctx);
  if (value.source_warehouse_slug === value.destination_warehouse_slug) {
    ctx.addIssue({ code: "custom", path: ["destination_warehouse_slug"], message: "Gudang asal dan tujuan harus berbeda" });
  }
  if (value.entity_type === "FG") {
    value.items.forEach((item, index) => {
      if (!Number.isInteger(item.qty)) ctx.addIssue({ code: "custom", path: ["items", index, "qty"], message: "Jumlah Finish Good harus bilangan bulat" });
    });
  }
});

export type TransferFormValues = z.input<typeof TransferFormSchema>;

export function toTransferRequest(values: TransferFormValues): Omit<RequestStockTransferDTO, "idempotency_key"> {
  return TransferFormSchema.parse(values);
}
