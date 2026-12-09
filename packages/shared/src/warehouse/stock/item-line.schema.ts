import { z } from "zod";
import { FGStockQuantitySchema } from "../../inventory/stock-condition/stock-condition.schema.js";

// The lines of an item document with several items: outlet return and disposal (ADR 0027).
// A document has 1 to 100 lines and one line per item.
export const ITEM_STOCK_DOCUMENT_MAX_LINES = 100;

export const ItemStockLineSchema = z.strictObject({
  item_id: z.string().trim().min(1, "Item tidak valid").max(64, "Item tidak valid"),
  qty: FGStockQuantitySchema,
});
export type ItemStockLineDTO = z.input<typeof ItemStockLineSchema>;

export const ItemStockLinesSchema = z
  .array(ItemStockLineSchema)
  .min(1, "Isi minimal satu barang")
  .max(ITEM_STOCK_DOCUMENT_MAX_LINES, "Maksimal 100 barang");
export type ItemStockLinesDTO = z.input<typeof ItemStockLinesSchema>;

// Adds an issue to each line whose item_id repeats an earlier line. The path names the repeated line.
export function refuseDuplicateItemLines(lines: ReadonlyArray<{ item_id: string }>, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  lines.forEach((line, index) => {
    if (seen.has(line.item_id)) {
      ctx.addIssue({ code: "custom", path: ["lines", index, "item_id"], message: "Barang tidak boleh ganda" });
    }
    seen.add(line.item_id);
  });
}
