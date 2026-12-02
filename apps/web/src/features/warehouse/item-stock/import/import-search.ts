import { ParamItemStockImportSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
export function validateItemStockImportSearch(raw: Record<string, unknown>): { import_id?: string | undefined } {
  const parsed = ParamItemStockImportSchema.safeParse({ import_id: raw.import_id });
  return { import_id: parsed.success ? parsed.data.import_id : undefined };
}
export type ItemStockImportSearch = ReturnType<typeof validateItemStockImportSearch>;
