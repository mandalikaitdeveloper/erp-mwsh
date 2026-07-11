import { z } from "zod";

// ── Enums (mirror BE prisma: AdjustmentEntityType / AdjustmentStatus / AdjustmentItemStatus) ──
export const ADJUSTMENT_ENTITY_TYPE = ["RM", "FG"] as const;
export const AdjustmentEntityTypeSchema = z.enum(ADJUSTMENT_ENTITY_TYPE);
export type AdjustmentEntityTypeDTO = z.infer<typeof AdjustmentEntityTypeSchema>;

export const ADJUSTMENT_STATUS = ["DRAFT", "PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
export const AdjustmentStatusSchema = z.enum(ADJUSTMENT_STATUS);
export type AdjustmentStatusDTO = z.infer<typeof AdjustmentStatusSchema>;

export const ADJUSTMENT_ITEM_STATUS = ["PENDING", "SUBMITTED", "APPROVED", "REJECTED"] as const;
export const AdjustmentItemStatusSchema = z.enum(ADJUSTMENT_ITEM_STATUS);
export type AdjustmentItemStatusDTO = z.infer<typeof AdjustmentItemStatusSchema>;

export const ADJUSTMENT_MODE = ["IN", "OUT"] as const;
export const AdjustmentModeSchema = z.enum(ADJUSTMENT_MODE);
export type AdjustmentModeDTO = z.infer<typeof AdjustmentModeSchema>;

// ── Requests ──────────────────────────────────────────────────────────────────
export const RequestAdjustmentSchema = z.object({
    location_id: z.number({ error: "Lokasi wajib diisi" }).int().positive("Lokasi wajib diisi"),
    reason: z.string().trim().min(1, "Alasan wajib diisi").max(255),
    notes: z.string().max(5000).optional(),
});
export type RequestAdjustmentDTO = z.infer<typeof RequestAdjustmentSchema>;

// entity_type injected server-side as "FG" — FE never sends it. Location is an OUTLET.
// qty_after: whole numbers only (BE 400 "Qty FG harus bilangan bulat") — guarded client-side.
export const RequestAdjustmentItemSchema = z.object({
    entity_id: z.number({ error: "Item wajib diisi" }).int().positive("Item wajib diisi"),
    qty_after: z
        .number({ error: "Qty harus >= 0" })
        .int("Qty FG harus bilangan bulat")
        .nonnegative("Qty harus >= 0"),
    item_reason: z.string().trim().max(255).optional(),
});
export type RequestAdjustmentItemDTO = z.infer<typeof RequestAdjustmentItemSchema>;

export const RequestUpdateAdjustmentItemSchema = z.object({
    qty_after: z
        .number({ error: "Qty harus >= 0" })
        .int("Qty FG harus bilangan bulat")
        .nonnegative("Qty harus >= 0"),
    item_reason: z.string().trim().max(255).optional(),
});
export type RequestUpdateAdjustmentItemDTO = z.infer<typeof RequestUpdateAdjustmentItemSchema>;

// reject / cancel — BE requires min 5 chars.
export const RequestReasonSchema = z.object({
    reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(255),
});
export type RequestReasonDTO = z.infer<typeof RequestReasonSchema>;

// ── Query ─────────────────────────────────────────────────────────────────────
export const ADJUSTMENT_SORT_KEYS = [
    "created_at",
    "updated_at",
    "approved_at",
    "code",
    "status",
] as const;

export const QueryAdjustmentSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    status: AdjustmentStatusSchema.optional(),
    location_id: z.coerce.number().int().positive().optional(),
    period: z
        .string()
        .regex(/^\d{4}-\d{2}$/, "Format YYYY-MM")
        .optional(),
    sortBy: z.enum(ADJUSTMENT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    // FE-only: drives ?id=N detail view (not sent to the list endpoint).
    id: z.coerce.number().int().positive().optional(),
});
export type QueryAdjustmentDTO = z.infer<typeof QueryAdjustmentSchema>;

// ── Response ──────────────────────────────────────────────────────────────────
export const InlineEntitySchema = z.object({
    id: z.number(),
    code: z.string().nullable(),
    name: z.string(),
    unit: z.string().nullable(),
});
export type InlineEntityDTO = z.infer<typeof InlineEntitySchema>;

export const ResponseAdjustmentItemSchema = z.object({
    id: z.number(),
    entity_type: AdjustmentEntityTypeSchema,
    entity_id: z.number(),
    entity: InlineEntitySchema,
    qty_before: z.coerce.number(),
    qty_after: z.coerce.number(),
    delta: z.coerce.number(),
    mode: AdjustmentModeSchema,
    item_reason: z.string().nullable(),
    status: AdjustmentItemStatusSchema,
    movement_id: z.number().nullable(),
});
export type ResponseAdjustmentItemDTO = z.infer<typeof ResponseAdjustmentItemSchema>;

export const ResponseAdjustmentListItemSchema = z.object({
    id: z.number(),
    code: z.string(),
    entity_type: AdjustmentEntityTypeSchema,
    location: z.object({ id: z.number(), code: z.string(), name: z.string() }),
    status: AdjustmentStatusSchema,
    reason: z.string(),
    items_count: z.number(),
    total_delta_in: z.coerce.number(),
    total_delta_out: z.coerce.number(),
    created_by: z.string(),
    created_at: z.coerce.date(),
    approved_at: z.coerce.date().nullable(),
    revision_count: z.number(),
});
export type ResponseAdjustmentListItemDTO = z.infer<typeof ResponseAdjustmentListItemSchema>;

export const ResponseAdjustmentSchema = ResponseAdjustmentListItemSchema.extend({
    notes: z.string().nullable(),
    items: z.array(ResponseAdjustmentItemSchema),
    submitted_at: z.coerce.date().nullable(),
    submitted_by: z.string().nullable(),
    approved_by: z.string().nullable(),
    rejected_at: z.coerce.date().nullable(),
    rejected_by: z.string().nullable(),
    reject_reason: z.string().nullable(),
    cancelled_at: z.coerce.date().nullable(),
    cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    updated_at: z.coerce.date(),
});
export type ResponseAdjustmentDTO = z.infer<typeof ResponseAdjustmentSchema>;
