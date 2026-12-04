import { z } from "zod";
import { ITEM_TYPE } from "@erp/shared/enums";
import {
    ITEM_ISSUANCE_IMPORT_MODE,
    ITEM_ISSUANCE_IMPORT_ROW_RESULT,
    RequestPreviewItemIssuanceImportSchema,
    ResponseItemIssuanceImportStatusSchema,
} from "@erp/shared/item/issuance/import/import.schema";

export * from "@erp/shared/item/issuance/import/import.schema";

// BE-internal: the cached preview, the stored status, and the job payload. The wire schemas live in `@erp/shared`.

const count = z.number().int().min(0);

// One entry = one SKU on one channel. `item_id` is null for an entry that is a row error.
export const ItemIssuanceImportCachedEntrySchema = z.object({
    source_row: z.number().int().min(2),
    sku: z.string(),
    item_id: z.string().nullable(),
    channel_code: z.string(),
    qty: z.number().finite().nullable(),
    result: z.enum(ITEM_ISSUANCE_IMPORT_ROW_RESULT),
    errors: z.array(z.string()),
});
export type ItemIssuanceImportCachedEntryDTO = z.input<typeof ItemIssuanceImportCachedEntrySchema>;
export type ItemIssuanceImportCachedEntry = ItemIssuanceImportCachedEntryDTO;

// The period and the channel belong to the preview: execute takes only the id (api.md).
export const ItemIssuanceImportCacheSchema = z.object({
    type: z.enum(ITEM_TYPE),
    import_id: z.guid(),
    mode: z.enum(ITEM_ISSUANCE_IMPORT_MODE),
    year: z.number().int(),
    month: z.number().int().min(1).max(12),
    channel_code: z.string().nullable(),
    channels: z.array(z.object({ code: z.string(), name: z.string() })),
    source_rows: count,
    empty_cells: count,
    entries: z.array(ItemIssuanceImportCachedEntrySchema),
});
export type ItemIssuanceImportCacheDTO = z.input<typeof ItemIssuanceImportCacheSchema>;
export type ItemIssuanceImportCache = ItemIssuanceImportCacheDTO;

// The status keeps the type of its import, so a route of the other type answers 404.
export const StoredItemIssuanceImportStatusSchema = z.object({
    type: z.enum(ITEM_TYPE),
    status: ResponseItemIssuanceImportStatusSchema,
});
export type StoredItemIssuanceImportStatusDTO = z.input<typeof StoredItemIssuanceImportStatusSchema>;
export type StoredItemIssuanceImportStatus = StoredItemIssuanceImportStatusDTO;

// J04: ids and the actor only. The entries stay in the Redis preview.
export const ItemIssuanceImportJobPayloadSchema = z.object({
    import_id: z.guid(),
    type: z.enum(ITEM_TYPE),
    actorEmail: z.string().min(1),
});
export type ItemIssuanceImportJobPayloadDTO = z.input<typeof ItemIssuanceImportJobPayloadSchema>;
export type ItemIssuanceImportJobPayload = ItemIssuanceImportJobPayloadDTO;

// The preview form fields after `RequestPreviewItemIssuanceImportSchema` (numbers, not strings).
export type ItemIssuanceImportPreviewFields = z.output<typeof RequestPreviewItemIssuanceImportSchema>;
