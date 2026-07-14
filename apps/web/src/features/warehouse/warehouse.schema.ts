import { z } from "zod";
import { WAREHOUSE_TYPE, OUTLET_TYPE, type WarehouseTypeDTO } from "@erp/shared";

import {
    WAREHOUSE_SORT_KEYS,
    ParamWarehouseSchema,
    type ParamWarehouseDTO,
} from "@erp/shared/warehouse/warehouse.schema";

export { WAREHOUSE_SORT_KEYS, ParamWarehouseSchema, type ParamWarehouseDTO };

export const WAREHOUSE_TYPE_LABELS: Record<WarehouseTypeDTO, string> = {
    FINISH_GOODS: "Finished Goods",
    RAW_MATERIAL: "Raw Material",
};

const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

export const RequestWarehouseSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    type: z
        .array(z.enum(WAREHOUSE_TYPE))
        .min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    latitude: z.preprocess(
        emptyToNull,
        z.coerce
            .number()
            .min(-90, "Latitude harus antara -90 dan 90")
            .max(90, "Latitude harus antara -90 dan 90")
            .nullable()
            .optional(),
    ),
    longitude: z.preprocess(
        emptyToNull,
        z.coerce
            .number()
            .min(-180, "Longitude harus antara -180 dan 180")
            .max(180, "Longitude harus antara -180 dan 180")
            .nullable()
            .optional(),
    ),
});
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;

export const WarehouseSuppliedOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OUTLET_TYPE),
    priority: z.number(),
    deleted_at: z.coerce.date().nullable(),
});
export type WarehouseSuppliedOutletDTO = z.infer<typeof WarehouseSuppliedOutletSchema>;

export const ResponseWarehouseSchema = z.object({
    slug: z.string(),
    name: z.string(),
    type: z.array(z.enum(WAREHOUSE_TYPE)),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    outlets: z.array(WarehouseSuppliedOutletSchema).optional(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

export const QueryWarehouseSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    type: z.enum(WAREHOUSE_TYPE).optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: queryBool.default(false).optional(),
});
export type QueryWarehouseDTO = z.infer<typeof QueryWarehouseSchema>;
