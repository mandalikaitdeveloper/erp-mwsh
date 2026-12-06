import { z } from "zod";
import {
    ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT,
    ITEM_STOCK_IMPORT_MAX_LINE_NUMBER,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { ItemStockSalesImportLineKindEnumSchema } from "@erp/shared/enums";

// Item stock S7g sales import contract: the wire schemas live in @erp/shared (H01). This file re-exports them and adds the
// internal schemas of the backend: the stored preview (docs/modules/warehouse/item-stock/data.md → S7g).
export * from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";

// One data row of the preview as Redis holds it. `outlet_id` and `item_id` are set for a VALID row only: the execute reads them.
export const ItemStockSalesImportCachedEntrySchema = z.object({
    row_number: z.number().int().min(2).max(ITEM_STOCK_IMPORT_MAX_LINE_NUMBER),
    outlet_code: z.string(),
    sku: z.string(),
    outlet_id: z.string().min(1).nullable(),
    item_id: z.string().min(1).nullable(),
    qty: z.number().finite().nullable(),
    kind: ItemStockSalesImportLineKindEnumSchema.nullable(),
    good_qty: z.number().int().nullable(),
    result: z.enum(ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT),
    message: z.string().nullable(),
}).strict();
export type ItemStockSalesImportCachedEntryDTO = z.input<typeof ItemStockSalesImportCachedEntrySchema>;

// The outlets of the VALID rows with their totals. The execute reads the ids; the response drops them.
export const ItemStockSalesImportCachedOutletSchema = z.object({
    id: z.string().min(1),
    slug: z.string().min(1),
    code: z.string().min(1),
    name: z.string().min(1),
    sales_qty: z.number().int().min(0),
    customer_return_qty: z.number().int().min(0),
}).strict();
export type ItemStockSalesImportCachedOutletDTO = z.input<typeof ItemStockSalesImportCachedOutletSchema>;

export const ItemStockSalesImportPreviewCacheSchema = z.object({
    import_id: z.guid(),
    // The sales date as `YYYY-MM-DD`. It is a document date only (BR88).
    sales_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    original_filename: z.string().min(1).max(255),
    outlets: z.array(ItemStockSalesImportCachedOutletSchema),
    entries: z.array(ItemStockSalesImportCachedEntrySchema),
}).strict();
export type ItemStockSalesImportPreviewCacheDTO = z.input<typeof ItemStockSalesImportPreviewCacheSchema>;
