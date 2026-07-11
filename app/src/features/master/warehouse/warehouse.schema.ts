import { z } from "zod";
import { WAREHOUSE_TYPE } from "@/shared/types";

export const ResponseWarehouseSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    type: z.enum(WAREHOUSE_TYPE),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

export const QueryWarehouseSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    type: z.enum(WAREHOUSE_TYPE).optional(),
});
export type QueryWarehouseDTO = z.infer<typeof QueryWarehouseSchema>;

export type ListWarehouseData = { data: ResponseWarehouseDTO[]; len: number };
