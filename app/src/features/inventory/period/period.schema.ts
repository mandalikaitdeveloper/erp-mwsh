import { z } from "zod";

// ── Request ──────────────────────────────────────────────────────────────────

export const RequestClosePeriodSchema = z.object({
    location_id: z.coerce.number().int().positive("Pilih lokasi"),
    year: z.coerce.number().int().min(2020).max(2100),
    month: z.coerce.number().int().min(1).max(12),
});
export type RequestClosePeriodDTO = z.infer<typeof RequestClosePeriodSchema>;

// ── Query ─────────────────────────────────────────────────────────────────────

export const QueryPeriodSnapshotSchema = z.object({
    year: z.coerce.number().int().min(2020).max(2100),
    month: z.coerce.number().int().min(1).max(12),
    entity_type: z.enum(["FG", "RM"]).optional(),
});
export type QueryPeriodSnapshotDTO = z.infer<typeof QueryPeriodSnapshotSchema>;

export const QueryPeriodMovementsSchema = z.object({
    year: z.coerce.number().int().min(2020).max(2100),
    month: z.coerce.number().int().min(1).max(12),
    entity_type: z.enum(["FG", "RM"]).optional(),
});
export type QueryPeriodMovementsDTO = z.infer<typeof QueryPeriodMovementsSchema>;

// ── Response ──────────────────────────────────────────────────────────────────

export const ResponsePeriodSchema = z.object({
    id: z.number().int(),
    location_id: z.number().int(),
    year: z.number().int(),
    month: z.number().int(),
    status: z.enum(["OPEN", "CLOSED"]),
    closed_at: z.coerce.date().nullable(),
    closed_by: z.string().nullable(),
    created_at: z.coerce.date(),
});
export type ResponsePeriodDTO = z.infer<typeof ResponsePeriodSchema>;

export const ResponseClosePeriodSchema = z.object({
    period_id: z.number().int(),
    location_id: z.number().int(),
    year: z.number().int(),
    month: z.number().int(),
    status: z.enum(["OPEN", "CLOSED"]),
    snapshot_count: z.number().int(),
    closed_at: z.coerce.date(),
    closed_by: z.string(),
});
export type ResponseClosePeriodDTO = z.infer<typeof ResponseClosePeriodSchema>;

export const ResponseSnapshotItemSchema = z.object({
    entity_type: z.enum(["FG", "RM"]),
    entity_id: z.number().int(),
    code: z.string(),
    name: z.string(),
    qty: z.number(),
});
export type ResponseSnapshotItemDTO = z.infer<typeof ResponseSnapshotItemSchema>;

export const ResponseSnapshotSchema = z.object({
    period: ResponsePeriodSchema,
    items: z.array(ResponseSnapshotItemSchema),
});
export type ResponseSnapshotDTO = z.infer<typeof ResponseSnapshotSchema>;

export const ResponseMovementItemSchema = z.object({
    id: z.number().int(),
    entity_type: z.enum(["FG", "RM"]),
    entity_id: z.number().int(),
    location_id: z.number().int(),
    type: z.enum(["IN", "OUT", "CORRECTION"]),
    qty: z.number(),
    qty_before: z.number(),
    qty_after: z.number(),
    reason: z.string(),
    ref_type: z.string().nullable(),
    ref_id: z.number().nullable(),
    created_by: z.string(),
    created_at: z.coerce.date(),
});
export type ResponseMovementItemDTO = z.infer<typeof ResponseMovementItemSchema>;
