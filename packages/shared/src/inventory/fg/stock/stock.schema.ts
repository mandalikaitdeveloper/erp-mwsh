import { z } from "zod";

// ─── Query ────────────────────────────────────────────────────────────
export const QueryFGStockSchema = z.object({
    search: z.string().trim().optional(),
    location_id: z.string().guid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(500).default(25),
    sortBy: z.enum(["code", "name", "updated_at"]).default("updated_at"),
    // "total" is not sortable at DB level (computed via JS pivot over FGStock rows across
    // locations, not a FinishGood column) — deferred to a future aggregate-query pass.
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGStockDTO = z.input<typeof QueryFGStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustFGStockSchema = z.object({
    fg_id: z.string().guid("FG ID tidak valid"),
    location_id: z.string().guid("Location ID tidak valid"),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().int().positive("Qty harus > 0"),
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustFGStockDTO = z.input<typeof RequestAdjustFGStockSchema>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseFGStockSchema = z.object({
    fg_id: z.string(),
    code: z.string(),
    name: z.string(),
    total: z.number().int(),
    locations: z.array(
        z.object({
            location_id: z.string(),
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number().int(),
        }),
    ),
    updated_at: z.coerce.date().nullable(),
});
export type ResponseFGStockDTO = z.infer<typeof ResponseFGStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
// SOP addendum — narrow exception to R005 "no ResponseListFeatureSchema": this wrapper
// is a shared BE↔FE contract (not a derived `z.array(Response)`). See design spec §2.4.
export const ResponseFGStockListSchema = z.object({
    items: z.array(ResponseFGStockSchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryFGStockSchema,
});
export type ResponseFGStockListDTO = z.infer<typeof ResponseFGStockListSchema>;

// ─── Response: Summary ─────────────────────────────────────────────────
export const ResponseFGStockSummarySchema = z.object({
    total_qty: z.number().int(),
    total_skus: z.number().int(),
    total_locations: z.number().int(),
});
export type ResponseFGStockSummaryDTO = z.infer<typeof ResponseFGStockSummarySchema>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseFGStockAdjustSchema = z.object({
    fg_id: z.string(),
    fg_code: z.string(),
    location_id: z.string(),
    location_code: z.string(),
    qty: z.number().int(),
    qty_before: z.number().int(),
    movement_id: z.number().int(),
});
export type ResponseFGStockAdjustDTO = z.infer<typeof ResponseFGStockAdjustSchema>;
