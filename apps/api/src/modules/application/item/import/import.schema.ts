import { z } from "zod";
import { GENDER, ITEM_STATUS, ITEM_TYPE, SupplierCurrency } from "@erp/shared/enums";
import { ITEM_IMPORT_MODE, ITEM_IMPORT_ROW_RESULT } from "@erp/shared/item/import/import.schema";

export * from "@erp/shared/item/import/import.schema";

// BE-internal: the cached preview, the job payload, and the status snapshot.

// S2B: the supplier cells of a row with SUPPLIER (BR4, BR5). The worker writes one supplier row from them.
export const ItemImportPurchaseSchema = z.object({
    supplier_code: z.string(),
    unit_price: z.number(),
    currency: z.enum(SupplierCurrency).nullable(),
    min_buy: z.number().nullable(),
    lead_time: z.number().nullable(),
});
export type ItemImportPurchaseDTO = z.input<typeof ItemImportPurchaseSchema>;

// S8 BR12: the forecast cells of an FG row. `group_id` is filled by the preview from `group_name` and checked again by the worker.
export const ItemImportForecastSchema = z.object({
    group_name: z.string().nullable(),
    group_id: z.string().nullable(),
    z_value: z.number().nullable(),
    lead_time: z.number().int().nullable(),
    safety_percentage: z.number().nullable(),
});
export type ItemImportForecastDTO = z.input<typeof ItemImportForecastSchema>;

// A valid row after the shared row schema: the worker writes these values.
export const ItemImportRecordSchema = z.object({
    sku: z.string(),
    name: z.string(),
    category: z.string(),
    unit: z.string(),
    status: z.enum(ITEM_STATUS),
    size: z.number().int().nullable(),
    gender: z.enum(GENDER).nullable(),
    min_stock: z.number().nullable(),
    is_others: z.boolean().nullable(),
    // S2B (BR7): the setting cell of an FG row; null when blank. Absent on an RM row.
    plan_purchase: z.boolean().nullable().optional(),
    // qc special-test-required BR4: the flag cell (`Ya`/`Tidak`); null when blank (update keeps the stored value). Absent on a row of an older cache.
    special_test_required: z.boolean().nullable().optional(),
    // S2B: the supplier cells of the row; null when SUPPLIER is blank. Absent on a row of an older cache.
    purchase: ItemImportPurchaseSchema.nullable().optional(),
    // S8 BR12: the forecast cells of an FG row; null when none is filled. Absent on an RM row and on a row of an older cache.
    forecast: ItemImportForecastSchema.nullable().optional(),
});
export type ItemImportRecordDTO = z.input<typeof ItemImportRecordSchema>;
export type ItemImportRecord = ItemImportRecordDTO;

export const ItemImportCachedRowSchema = z.object({
    row: z.number().int().min(1),
    sku: z.string(),
    // S2B: the SUPPLIER cell as typed, shown in the preview column "Kode Supplier" (H06).
    supplier_code: z.string().max(15).nullable().optional(),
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
