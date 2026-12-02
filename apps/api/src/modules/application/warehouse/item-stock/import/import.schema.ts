import { z } from "zod";
import {
    ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT,
    ITEM_STOCK_IMPORT_STATE,
    ResponseItemStockImportStatusRowSchema,
} from "@erp/shared/warehouse/item-stock/import/import.schema";

// Item stock import contract: the wire schemas live in @erp/shared (H01). This file re-exports them and adds the
// internal schemas of the backend: the stored preview (docs/modules/warehouse/item-stock/data.md → Import state).
export * from "@erp/shared/warehouse/item-stock/import/import.schema";
export * from "@erp/shared/warehouse/item-stock/import/import-qty";

// One data row of the preview as Redis holds it. `item_id` is set for a row with a live item of the type. The
// stored preview has no month and no date: the movement time is the posting time of the worker (BR44, A21).
export const ItemStockImportCachedEntrySchema = z.object({
    row_number: z.number().int().min(2),
    sku: z.string(),
    qty: z.number().finite().nullable(),
    item_id: z.string().min(1).nullable(),
    result: z.enum(ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT),
    message: z.string().nullable(),
}).strict();
export type ItemStockImportCachedEntryDTO = z.input<typeof ItemStockImportCachedEntrySchema>;

export const ItemStockImportPreviewCacheSchema = z.object({
    type: z.enum(["FG", "RM"]),
    import_id: z.guid(),
    warehouse: z.object({ id: z.string().min(1), slug: z.string().min(1), name: z.string().min(1) }).strict(),
    entries: z.array(ItemStockImportCachedEntrySchema),
    // The SHA-256 hex text of the VALID rows (flow.md → Request hash). The worker rebuilds it at each attempt.
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();
export type ItemStockImportPreviewCacheDTO = z.input<typeof ItemStockImportPreviewCacheSchema>;

// The job payload: ids and the actor email only. The rows stay in the stored preview (J04). The worker parses it first (J06).
export const ItemStockImportJobPayloadSchema = z.object({
    import_id: z.guid(),
    type: z.enum(["FG", "RM"]),
    actor_email: z.string().min(1),
}).strict();
export type ItemStockImportJobPayloadDTO = z.infer<typeof ItemStockImportJobPayloadSchema>;

// The stored status as Redis holds it (data.md → Import state): the type, the state, the counts, the fixed
// `failed_reason`, and the rows that did not post. The type lets a route of the other type read it as missing (S09).
export const ItemStockImportStatusCacheSchema = z.object({
    type: z.enum(["FG", "RM"]),
    state: z.enum(ITEM_STOCK_IMPORT_STATE),
    total: z.number().int().min(0),
    processed: z.number().int().min(0),
    posted: z.number().int().min(0),
    skipped: z.number().int().min(0),
    failed: z.number().int().min(0),
    failed_reason: z.string().min(1).nullable(),
    rows: z.array(ResponseItemStockImportStatusRowSchema),
}).strict();
export type ItemStockImportStatusCacheDTO = z.infer<typeof ItemStockImportStatusCacheSchema>;
