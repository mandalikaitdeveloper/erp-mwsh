import { z } from "zod";

export const QueryFGStockSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().optional(),
    location_id: z.coerce.number().int().positive().optional(),
    sortBy: z.enum(["code", "name", "total", "updated_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGStockDTO = z.infer<typeof QueryFGStockSchema>;

export const RequestAdjustFGStockSchema = z.object({
    fg_id: z.number().int().positive(),
    location_id: z.number().int().positive("Pilih lokasi gudang"),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().positive("Jumlah harus lebih dari 0"),
    reason: z.string().trim().min(1, "Alasan tidak boleh kosong").max(255),
});
export type RequestAdjustFGStockDTO = z.infer<typeof RequestAdjustFGStockSchema>;

export const StockLocationSchema = z.object({
    location_id: z.number(),
    location_code: z.string(),
    location_name: z.string(),
    qty: z.number(),
});
export type StockLocationDTO = z.infer<typeof StockLocationSchema>;

export const ResponseFGStockSchema = z.object({
    fg_id: z.number(),
    code: z.string(),
    name: z.string(),
    locations: z.array(StockLocationSchema),
    total: z.number(),
    updated_at: z.coerce.date().nullable(),
});
export type ResponseFGStockDTO = z.infer<typeof ResponseFGStockSchema>;

export const ResponseFGStockSummarySchema = z.object({
    total_qty: z.number(),
    total_skus: z.number(),
    total_locations: z.number(),
});
export type ResponseFGStockSummaryDTO = z.infer<typeof ResponseFGStockSummarySchema>;
