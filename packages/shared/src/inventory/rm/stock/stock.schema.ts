import { z } from "zod";

// ─── Query ────────────────────────────────────────────────────────────
export const QueryRMStockSchema = z.object({
    search: z.string().trim().optional(),
    location_slug: z.string().optional(),
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(500).default(25),
    sortBy: z.enum(["barcode", "name", "updated_at"]).default("updated_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryRMStockDTO = z.input<typeof QueryRMStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustRMStockSchema = z.object({
    rm_slug: z.string().min(1, "RM slug wajib diisi"),
    location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().positive("Qty harus > 0"),
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustRMStockDTO = z.input<typeof RequestAdjustRMStockSchema>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseRMStockSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    total: z.number(),
    locations: z.array(
        z.object({
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number(),
        }),
    ),
    updated_at: z.coerce.date().nullable(),
});
export type ResponseRMStockDTO = z.infer<typeof ResponseRMStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
// SOP addendum — narrow exception to R005 "no ResponseListFeatureSchema": this wrapper
// is a shared BE↔FE contract (not a derived `z.array(Response)`). See design spec §2.4.
export const ResponseRMStockListSchema = z.object({
    items: z.array(ResponseRMStockSchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSchema,
});
export type ResponseRMStockListDTO = z.infer<typeof ResponseRMStockListSchema>;

// ─── Response: Summary ─────────────────────────────────────────────────
export const ResponseRMStockSummarySchema = z.object({
    total_qty: z.number(),
    total_skus: z.number().int(),
    total_locations: z.number().int(),
});
export type ResponseRMStockSummaryDTO = z.infer<typeof ResponseRMStockSummarySchema>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseRMStockAdjustSchema = z.object({
    rm_name: z.string(),
    location_code: z.string(),
    qty: z.number(),
    qty_before: z.number(),
    movement_id: z.number().int(),
});
export type ResponseRMStockAdjustDTO = z.infer<typeof ResponseRMStockAdjustSchema>;
