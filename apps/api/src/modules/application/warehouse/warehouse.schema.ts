import { z } from "zod";
import { WarehouseType, OutletType } from "@prisma/client";

export const RequestWarehouseSchema = z.object({
    name:      z.string().trim().min(2, "Nama gudang minimal 2 karakter").max(100, "Nama gudang maksimal 100 karakter"),
    type:      z.array(z.enum(WarehouseType)).min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address:   z.string().trim().nullable().optional(),
    latitude:  z.coerce.number().min(-90).max(90).nullable().optional(),
    longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
});
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;

export const ResponseWarehouseSchema = z.object({
    slug:       z.string(),
    name:       z.string(),
    type:       z.array(z.enum(WarehouseType)),
    address:    z.string().nullable(),
    latitude:   z.number().nullable(),
    longitude:  z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    outlets:    z.array(
        z.object({
            slug:     z.string(),
            code:     z.string(),
            name:     z.string(),
            type:     z.enum(OutletType),
            priority: z.number(),
        }),
    ), // supplied outlets (active only — trashed outlets excluded), sorted asc by name; list endpoint omits this field
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

export const WAREHOUSE_SORT_KEYS = ["name", "created_at", "updated_at"] as const;

export const QueryWarehouseSchema = z.object({
    search:    z.string().trim().optional(),
    type:      z.enum(WarehouseType).optional(),
    trash:     z.coerce.boolean().default(false).optional(),
    page:      z.coerce.number().int().positive().default(1).optional(),
    take:      z.coerce.number().int().positive().max(100).default(25).optional(),
    sortBy:    z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = z.input<typeof QueryWarehouseSchema>;

export const ParamWarehouseSchema = z.object({
    slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseDTO = z.input<typeof ParamWarehouseSchema>;
