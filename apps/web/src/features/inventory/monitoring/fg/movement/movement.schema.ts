import { z } from "zod";

export const QueryFGMovementSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(50).optional(),
    fg_id: z.coerce.number().int().positive().optional(),
    location_id: z.coerce.number().int().positive().optional(),
    type: z.enum(["IN", "OUT", "CORRECTION"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGMovementDTO = z.infer<typeof QueryFGMovementSchema>;

export const RequestCorrectFGMovementSchema = z.object({
    reason: z.string().trim().min(1, "Alasan tidak boleh kosong").max(255),
});
export type RequestCorrectFGMovementDTO = z.infer<typeof RequestCorrectFGMovementSchema>;

export const ResponseFGMovementSchema = z.object({
    id: z.number(),
    fg_id: z.number(),
    fg_code: z.string(),
    fg_name: z.string(),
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
export type ResponseFGMovementDTO = z.infer<typeof ResponseFGMovementSchema>;
