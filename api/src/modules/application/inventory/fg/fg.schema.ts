import { z } from "zod";
import { FGStatus, GENDER } from "@prisma/client";

export const RequestFGSchema = z.object({
    code: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    size: z.coerce.number().int().min(1),
    gender: z.enum(GENDER).default("UNISEX"),
    status: z.enum(FGStatus).default("ACTIVE"),
    category: z.string().min(1),
    unit: z.string().min(1).default("PCS"),
    description: z.string().optional(),
    z_value: z.coerce.number().positive().default(1.65),
    lead_time: z.coerce.number().int().min(0).default(14),
    distribution_percentage: z.coerce.number().min(0).max(100).default(0),
    safety_percentage: z.coerce.number().min(0).max(100).default(0),
});
export type RequestFGDTO = z.input<typeof RequestFGSchema>;

export const ResponseFGSchema = z.object({
    code: z.string(),
    slug: z.string(),
    name: z.string(),
    gender: z.enum(GENDER),
    status: z.enum(FGStatus),
    size: z.number().nullable(),
    category: z.string().nullable(),
    unit: z.string().nullable(),
    description: z.string().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.string().datetime(),
    updated_at: z.string().datetime(),
    deleted_at: z.string().datetime().nullable(),
    forecast_param: z
        .object({
            z_value: z.number(),
            lead_time: z.number(),
            distribution_percentage: z.number(),
            safety_percentage: z.number(),
        })
        .nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

export const QueryFGSchema = z.object({
    category_id:    z.coerce.number().int().positive().optional(),
    size_id:        z.coerce.number().int().positive().optional(),
    unit_id:        z.coerce.number().int().positive().optional(),
    gender:         z.enum(GENDER).optional(),
    status:         z.enum(FGStatus).optional(),
    trash:          z.coerce.boolean().optional(),
    page:           z.coerce.number().int().min(1).default(1),
    take:           z.coerce.number().int().min(1).max(100).default(20),
    search:         z.string().optional(),
    sortBy:         z.enum(["name", "code", "created_at", "updated_at"]).default("updated_at"),
    sortOrder:      z.enum(["asc", "desc"]).default("desc"),
    visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;

export const ParamFGSchema = z.object({
    slug: z.string().min(1),
});
export type ParamFGDTO = z.infer<typeof ParamFGSchema>;
