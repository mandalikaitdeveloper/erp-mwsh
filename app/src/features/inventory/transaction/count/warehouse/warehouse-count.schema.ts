import { z } from "zod";

export const WAREHOUSE_COUNT_ENTITY_TYPE = ["FG", "RM"] as const;
export const WarehouseCountEntityTypeSchema = z.enum(WAREHOUSE_COUNT_ENTITY_TYPE);
export type WarehouseCountEntityTypeDTO = z.infer<typeof WarehouseCountEntityTypeSchema>;

export const WAREHOUSE_COUNT_STATUS = ["DRAFT", "COUNTING", "REVIEW", "APPROVED", "CANCELLED"] as const;
export const WarehouseCountStatusSchema = z.enum(WAREHOUSE_COUNT_STATUS);
export type WarehouseCountStatusDTO = z.infer<typeof WarehouseCountStatusSchema>;

export const WAREHOUSE_COUNT_ITEM_STATUS = ["PENDING", "COUNTED", "APPROVED", "REJECTED"] as const;
export const WarehouseCountItemStatusSchema = z.enum(WAREHOUSE_COUNT_ITEM_STATUS);
export type WarehouseCountItemStatusDTO = z.infer<typeof WarehouseCountItemStatusSchema>;

export const RequestWarehouseCountSchema = z.object({
    location_id: z.number({ error: "Lokasi wajib diisi" }).int().positive("Lokasi wajib diisi"),
    entity_type: WarehouseCountEntityTypeSchema,
    pic_account_id: z.string({ error: "PIC wajib dipilih" }).uuid("PIC wajib dipilih"),
    scheduled_for: z.coerce.date().optional(),
    notes: z.string().max(1000).optional(),
});
export type RequestWarehouseCountDTO = z.input<typeof RequestWarehouseCountSchema>;

export const RequestSetItemQtySchema = z.object({
    qty_physical: z.number({ error: "Qty fisik harus >= 0" }).int().nonnegative("Qty fisik harus >= 0"),
});
export type RequestSetItemQtyDTO = z.input<typeof RequestSetItemQtySchema>;

export const RequestAddItemRowSchema = z.object({
    entity_id: z.number({ error: "Item wajib diisi" }).int().positive("Item wajib diisi"),
});
export type RequestAddItemRowDTO = z.input<typeof RequestAddItemRowSchema>;

export const RequestRejectItemSchema = z.object({
    note: z.string().min(1, "Alasan reject wajib diisi").max(255),
});
export type RequestRejectItemDTO = z.input<typeof RequestRejectItemSchema>;

export const RequestReasonSchema = z.object({
    reason: z.string().min(1, "Alasan wajib diisi").max(255),
});
export type RequestReasonDTO = z.input<typeof RequestReasonSchema>;

export const WAREHOUSE_COUNT_SORT_KEYS = [
    "created_at", "updated_at", "approved_at", "doc_number", "scheduled_for",
] as const;

export const QueryWarehouseCountSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    status: WarehouseCountStatusSchema.optional(),
    entity_type: WarehouseCountEntityTypeSchema.optional(),
    location_id: z.coerce.number().int().positive().optional(),
    pic_account_id: z.string().uuid().optional(),
    period: z.string().regex(/^\d{4}-\d{2}$/, "Format YYYY-MM").optional(),
    sortBy: z.enum(WAREHOUSE_COUNT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    id: z.coerce.number().int().positive().optional(),
});
export type QueryWarehouseCountDTO = z.infer<typeof QueryWarehouseCountSchema>;

const InlineEntitySchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    unit: z.object({ id: z.number(), name: z.string() }).nullable(),
});

export const InlinePICAccountSchema = z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
});
export type InlinePICAccountDTO = z.infer<typeof InlinePICAccountSchema>;

export const ResponseWarehouseCountItemSchema = z.object({
    id: z.number(),
    entity: InlineEntitySchema,
    qty_system: z.number(),
    qty_physical: z.number().nullable(),
    variance: z.number().nullable(),
    status: WarehouseCountItemStatusSchema,
    note: z.string().nullable(),
    counted_by: z.string().nullable(),
    counted_at: z.coerce.date().nullable(),
    approved_by: z.string().nullable(),
    approved_at: z.coerce.date().nullable(),
    movement_id: z.number().nullable(),
});
export type ResponseWarehouseCountItemDTO = z.infer<typeof ResponseWarehouseCountItemSchema>;

export const ResponseWarehouseCountListItemSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    entity_type: WarehouseCountEntityTypeSchema,
    location: z.object({ id: z.number(), code: z.string(), name: z.string() }),
    status: WarehouseCountStatusSchema,
    items_count: z.number(),
    counted_count: z.number(),
    variance_total: z.number(),
    scheduled_for: z.coerce.date().nullable(),
    pic_account: InlinePICAccountSchema.nullable(),
    revision_count: z.number(),
    accuracy_qty: z.number().nullable(),
    accuracy_item: z.number().nullable(),
    created_at: z.coerce.date(),
    approved_at: z.coerce.date().nullable(),
});
export type ResponseWarehouseCountListItemDTO = z.infer<typeof ResponseWarehouseCountListItemSchema>;

export const ResponseWarehouseCountSchema = ResponseWarehouseCountListItemSchema.extend({
    notes: z.string().nullable(),
    items: z.array(ResponseWarehouseCountItemSchema),
    counting_started_at: z.coerce.date().nullable(),
    counting_started_by: z.string().nullable(),
    submitted_at: z.coerce.date().nullable(),
    submitted_by: z.string().nullable(),
    cancelled_at: z.coerce.date().nullable(),
    cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    approved_by: z.string().nullable(),
    created_by: z.string(),
    updated_at: z.coerce.date(),
});
export type ResponseWarehouseCountDTO = z.infer<typeof ResponseWarehouseCountSchema>;
