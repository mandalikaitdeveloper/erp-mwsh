import { z } from "zod";
import {
    ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT,
    ITEM_STOCK_IMPORT_MAX_LINE_NUMBER,
} from "@erp/shared/warehouse/stock/import/import.schema";
import { ItemStockSalesImportLineKindEnumSchema, ItemStockSalesImportStateEnumSchema } from "@erp/shared/enums";
import { ResponseItemStockSalesImportFailedRowSchema } from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";

// Item stock S7g sales import contract: the wire schemas live in @erp/shared (H01). This file re-exports them and adds the
// internal schemas of the backend: the stored preview (docs/modules/warehouse/item-stock/data.md → S7g).
export * from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";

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

// The job payload: the import id and the actor email only. The rows stay in the stored preview (J04). The worker parses it first (J06).
export const ItemStockSalesImportJobPayloadSchema = z.object({
    import_id: z.guid(),
    actor_email: z.string().min(1),
}).strict();
export type ItemStockSalesImportJobPayloadDTO = z.infer<typeof ItemStockSalesImportJobPayloadSchema>;

// The fixed `failed_reason` codes of the worker (E04: never the raw error). The first four are the codes of api.md → S7g → Error cases.
// IMPORT_PREVIEW_EXPIRED (the preview is gone) and IMPORT_FAILED (the last attempt of a transient error) are the two codes that the
// contract does not list; the web maps an unknown code to a generic text.
export const ITEM_STOCK_SALES_IMPORT_FAILED_REASON = {
    STOCK_INSUFFICIENT: "STOCK_INSUFFICIENT",
    SALES_IMPORT_DUPLICATE: "SALES_IMPORT_DUPLICATE",
    STOCK_LOCATION_INVALID: "STOCK_LOCATION_INVALID",
    ITEM_INVALID: "ITEM_INVALID",
    // S11 (BR16): an outlet was set on an integration client after the preview.
    STOCK_LOCATION_INTEGRATION_MANAGED: "STOCK_LOCATION_INTEGRATION_MANAGED",
    IMPORT_PREVIEW_EXPIRED: "IMPORT_PREVIEW_EXPIRED",
    IMPORT_FAILED: "IMPORT_FAILED",
} as const;
export type ItemStockSalesImportFailedReason = (typeof ITEM_STOCK_SALES_IMPORT_FAILED_REASON)[keyof typeof ITEM_STOCK_SALES_IMPORT_FAILED_REASON];

// The stored status as Redis holds it (data.md → S7g): the state, the fixed reason, the rows that failed, and the slug of the posted import.
export const ItemStockSalesImportStatusCacheSchema = z.object({
    state: ItemStockSalesImportStateEnumSchema,
    failed_reason: z.string().min(1).nullable(),
    failed_rows: z.array(ResponseItemStockSalesImportFailedRowSchema),
    slug: z.string().min(1).nullable(),
}).strict();
export type ItemStockSalesImportStatusCacheDTO = z.infer<typeof ItemStockSalesImportStatusCacheSchema>;
