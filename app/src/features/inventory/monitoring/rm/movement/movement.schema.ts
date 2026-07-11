import { z } from "zod";

export const QueryRMMovementSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(50).optional(),
    rm_id: z.coerce.number().int().positive().optional(),
    location_id: z.coerce.number().int().positive().optional(),
    type: z.enum(["IN", "OUT", "CORRECTION"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryRMMovementDTO = z.infer<typeof QueryRMMovementSchema>;

export const RequestCorrectRMMovementSchema = z.object({
    reason: z.string().trim().min(1, "Alasan tidak boleh kosong").max(255),
});
export type RequestCorrectRMMovementDTO = z.infer<typeof RequestCorrectRMMovementSchema>;

export const ResponseRMMovementSchema = z.object({
    id: z.number(),
    rm_id: z.number(),
    rm_name: z.string(),
    rm_barcode: z.string().nullable(),
    location_id: z.number(),
    location_code: z.string(),
    type: z.enum(["IN", "OUT", "CORRECTION"]),
    qty: z.number(),
    qty_before: z.number(),
    qty_after: z.number(),
    reason: z.string(),
    correction_of_id: z.number().nullable(),
    created_by: z.string(),
    created_at: z.coerce.date(),
});
export type ResponseRMMovementDTO = z.infer<typeof ResponseRMMovementSchema>;
