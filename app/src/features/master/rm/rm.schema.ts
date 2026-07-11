import { z } from "zod";

export const ResponseRMSchema = z.object({
    id: z.number(),
    barcode: z.string().nullable(),
    name: z.string(),
    unit_raw_material: z.object({ name: z.string() }),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;

export const QueryRMSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().optional(),
});
export type QueryRMDTO = z.infer<typeof QueryRMSchema>;

export type ListRMData = { data: ResponseRMDTO[]; len: number };
