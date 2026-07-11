import { z } from "zod";

export const QueryRMStockSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().optional(),
    location_id: z.coerce.number().int().positive().optional(),
    sortBy: z.enum(["name", "barcode", "total", "updated_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryRMStockDTO = z.infer<typeof QueryRMStockSchema>;

export const RequestAdjustRMStockSchema = z.object({
    rm_id: z.number().int().positive(),
    location_id: z.number().int().positive("Pilih lokasi gudang"),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().positive("Jumlah harus lebih dari 0"),
    reason: z.string().trim().min(1, "Alasan tidak boleh kosong").max(255),
});
export type RequestAdjustRMStockDTO = z.infer<typeof RequestAdjustRMStockSchema>;

export const StockLocationSchema = z.object({
    location_id: z.number(),
    location_code: z.string(),
    location_name: z.string(),
    qty: z.number(),
});
export type StockLocationDTO = z.infer<typeof StockLocationSchema>;

export const ResponseRMStockSchema = z.object({
    rm_id: z.number(),
    barcode: z.string().nullable(),
    name: z.string(),
    unit: z.string(),
    category: z.string().nullable(),
    locations: z.array(StockLocationSchema),
    total: z.number(),
    updated_at: z.coerce.date().nullable(),
});
export type ResponseRMStockDTO = z.infer<typeof ResponseRMStockSchema>;

export const ResponseRMStockSummarySchema = z.object({
    total_qty: z.number(),
    total_skus: z.number(),
    total_locations: z.number(),
});
export type ResponseRMStockSummaryDTO = z.infer<typeof ResponseRMStockSummarySchema>;
