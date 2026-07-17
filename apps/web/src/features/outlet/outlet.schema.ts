import { z } from "zod";
import { OUTLET_TYPE, type OutletTypeDTO } from "@erp/shared";

import {
    OUTLET_SORT_KEYS,
    ParamOutletSchema,
    type ParamOutletDTO,
} from "@erp/shared/outlet/outlet.schema";

export { OUTLET_SORT_KEYS, ParamOutletSchema, type ParamOutletDTO };

export const OUTLET_TYPE_LABELS: Record<OutletTypeDTO, string> = {
    RETAIL: "Retail",
    ONLINE: "Online",
    POPUP: "Pop-up",
};

export const OUTLET_TYPE_STYLES: Record<OutletTypeDTO, string> = {
    RETAIL: "bg-primary/10 text-primary border-primary/20",
    ONLINE: "bg-blue-50 text-blue-700 border-blue-200",
    POPUP: "bg-violet-50 text-violet-700 border-violet-200",
};

const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

export const OutletSupplySchema = z.object({
    warehouse_slug: z.string(),
    name: z.string(),
    priority: z.number(),
});
export type OutletSupplyDTO = z.infer<typeof OutletSupplySchema>;

export const RequestOutletSchema = z.object({
    code: z.preprocess(
        emptyToNull,
        z
            .string()
            .trim()
            .max(50, "Kode outlet maksimal 50 karakter")
            .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi")
            .nullable()
            .optional(),
    ),
    name: z
        .string()
        .trim()
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OUTLET_TYPE).default("RETAIL"),
    phone: z.preprocess(
        emptyToNull,
        z.string().trim().max(20, "Nomor telepon maksimal 20 karakter").nullable().optional(),
    ),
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
    supply_warehouse_slugs: z
        .array(z.string().trim().min(1))
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet")
        .refine((a) => new Set(a).size === a.length, "Warehouse pemasok tidak boleh duplikat"),
});
export type RequestOutletDTO = z.input<typeof RequestOutletSchema>;

export const ResponseOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OUTLET_TYPE),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    supplies: z.array(OutletSupplySchema),
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;

const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

export const QueryOutletSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    type: z.enum(OUTLET_TYPE).optional(),
    sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: queryBool.default(false).optional(),
});
export type QueryOutletDTO = z.infer<typeof QueryOutletSchema>;
