import { z } from "zod";
import { GENDER, FG_STATUS } from "@erp/shared";

const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

export const RequestFGSchema = z.object({
    code: z
        .string()
        .trim()
        .max(100, "Kode produk tidak boleh lebih dari 100 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z
        .string()
        .trim()
        .min(5, "Nama produk minimal 5 karakter")
        .max(100, "Nama produk tidak boleh melebihi 100 karakter"),
    size: z.coerce
        .number({ error: "Ukuran tidak boleh kosong" })
        .int()
        .min(1, "Ukuran minimal 1"),
    gender: z.enum(GENDER).default("UNISEX").optional(),
    status: z.enum(FG_STATUS).default("ACTIVE").optional(),
    category: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    unit: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    description: z.string().trim().optional(),
    z_value: z.coerce.number().default(1.65).optional(),
    lead_time: z.coerce
        .number()
        .int()
        .min(0, "Lead time minimal 0 hari")
        .default(14)
        .optional(),
    distribution_percentage: z.coerce.number().min(0).max(100).default(0).optional(),
    safety_percentage: z.coerce.number().min(0).max(100).default(0).optional(),
});
export type RequestFGDTO = z.input<typeof RequestFGSchema>;

export const ForecastParamSchema = z.object({
    z_value: z.number(),
    lead_time: z.number(),
    distribution_percentage: z.number(),
    safety_percentage: z.number(),
});
export type ForecastParamDTO = z.infer<typeof ForecastParamSchema>;

export const ResponseFGSchema = z.object({
    code: z.string(),
    slug: z.string(),
    name: z.string(),
    gender: z.enum(GENDER),
    status: z.enum(FG_STATUS),
    size: z.number().nullable(),
    category: z.string().nullable(),
    unit: z.string().nullable(),
    description: z.string().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    forecast_param: ForecastParamSchema.nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

const queryBool = z
    .preprocess((v) => (typeof v === "string" ? v === "true" : v), z.boolean());

export const QueryFGSchema = z.object({
    category_id: z.coerce.number().int().positive().optional(),
    size_id: z.coerce.number().int().positive().optional(),
    unit_id: z.coerce.number().int().positive().optional(),
    gender: z.enum(GENDER).optional(),
    status: z.enum(FG_STATUS).optional(),
    trash: queryBool.default(false).optional(),
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z
        .enum(["code", "name", "created_at", "updated_at"])
        .default("updated_at")
        .optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;

export const FG_EXPORT_COLUMN_KEYS = [
    "slug",
    "code",
    "safety",
    "name",
    "category",
    "gender",
    "size",
    "uom",
    "distribution",
    "zValue",
    "leadTime",
    "status",
    "updatedBy",
] as const;
export type FGExportColumnKey = (typeof FG_EXPORT_COLUMN_KEYS)[number];

export const FG_EXPORT_COLUMN_LABELS: Record<FGExportColumnKey, string> = {
    slug: "SLUG",
    code: "CODE",
    safety: "SAFETY",
    name: "NAME",
    category: "CATEGORY",
    gender: "GENDER",
    size: "SIZE",
    uom: "UOM",
    distribution: "DISTRIBUTION",
    zValue: "Z VALUE",
    leadTime: "LEAD TIME",
    status: "STATUS",
    updatedBy: "UPDATED BY",
};
