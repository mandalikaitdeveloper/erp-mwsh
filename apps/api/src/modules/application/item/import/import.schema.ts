import { z } from "zod";
import { GENDER, ITEM_STATUS, ITEM_TYPE } from "@erp/shared/enums";
import { ITEM_IMPORT_MODE, ITEM_IMPORT_ROW_RESULT } from "@erp/shared/item/import/import.schema";

export * from "@erp/shared/item/import/import.schema";

// BE-internal: the cached preview, the job payload, and the status snapshot.

// A valid row after the shared row schema: the worker writes these values.
export const ItemImportRecordSchema = z.object({
    sku: z.string(),
    name: z.string(),
    category: z.string(),
    unit: z.string(),
    status: z.enum(ITEM_STATUS),
    description: z.string().nullable(),
    size: z.number().int().nullable(),
    gender: z.enum(GENDER).nullable(),
    min_stock: z.number().nullable(),
    is_others: z.boolean().nullable(),
});
export type ItemImportRecordDTO = z.input<typeof ItemImportRecordSchema>;
export type ItemImportRecord = ItemImportRecordDTO;

export const ItemImportCachedRowSchema = z.object({
    row: z.number().int().min(1),
    sku: z.string(),
    result: z.enum(ITEM_IMPORT_ROW_RESULT),
    errors: z.array(z.string()),
    record: ItemImportRecordSchema.nullable(),
});
export type ItemImportCachedRowDTO = z.input<typeof ItemImportCachedRowSchema>;
export type ItemImportCachedRow = ItemImportCachedRowDTO;

export const ItemImportCacheSchema = z.object({
    type: z.enum(ITEM_TYPE),
    import_id: z.guid(),
    total: z.number().int().min(0),
    create: z.number().int().min(0),
    update: z.number().int().min(0),
    restore: z.number().int().min(0),
    invalid: z.number().int().min(0),
    rows: z.array(ItemImportCachedRowSchema),
});
export type ItemImportCacheDTO = z.input<typeof ItemImportCacheSchema>;
export type ItemImportCache = ItemImportCacheDTO;

// J04: ids and the actor only. The rows stay in the Redis preview.
export const ItemImportJobPayloadSchema = z.object({
    import_id: z.guid(),
    type: z.enum(ITEM_TYPE),
    mode: z.enum(ITEM_IMPORT_MODE).default("update"),
    actorEmail: z.string().min(1),
});
export type ItemImportMode = (typeof ITEM_IMPORT_MODE)[number];
export type ItemImportJobPayloadDTO = z.input<typeof ItemImportJobPayloadSchema>;
export type ItemImportJobPayload = ItemImportJobPayloadDTO;
