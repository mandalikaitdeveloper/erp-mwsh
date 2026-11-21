import { z } from "zod";
import { RequestStockTransferSchema } from "@erp/shared/warehouse/transfer/transfer.schema";

export const TransferFormSchema = RequestStockTransferSchema.omit({ idempotency_key: true }).extend({
  entity_type: z.enum(["RM", "FG"], { error: "Jenis barang wajib dipilih" }),
  source_warehouse_slug: z.string().min(1, "Gudang asal wajib dipilih"),
  destination_warehouse_slug: z.string().min(1, "Gudang tujuan wajib dipilih"),
  notes: z.string().max(500, "Catatan maksimal 500 karakter").optional(),
  items: z.array(z.object({ item_slug: z.string().min(1, "Barang wajib dipilih"), stock_condition: z.enum(["GOOD", "REJECT"]), qty: z.number().positive("Jumlah harus lebih dari 0") })).min(1, "Minimal 1 baris"),
}).superRefine((value, ctx) => {
  if (value.source_warehouse_slug === value.destination_warehouse_slug) ctx.addIssue({ code: "custom", path: ["destination_warehouse_slug"], message: "Gudang asal dan tujuan harus berbeda" });
  if (value.entity_type === "FG") value.items.forEach((item, index) => { if (!Number.isInteger(item.qty)) ctx.addIssue({ code: "custom", path: ["items", index, "qty"], message: "Jumlah Finish Good harus bilangan bulat" }); });
});

export type TransferFormValues = z.input<typeof TransferFormSchema>;
