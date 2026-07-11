import { z } from "zod";
import { GENDER } from "@/shared/types";

export const ResponseFGSchema = z.object({
    id: z.number(),
    gender: z.enum(GENDER).default("UNISEX"),
    size: z.string(),
    code: z.string(),
    name: z.string(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

export const QueryFGSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().default(25).optional(),
    search: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;

export type ListFGData = { data: ResponseFGDTO[]; len: number };
