import { z } from "zod";
import { FG_STATUS, GENDER } from "../../enums.js";

export const FG_CODE_SCHEMA = z.string()
  .min(1, "CODE wajib diisi")
  .max(100, "Maksimal 100 karakter")
  .refine((v) => !/^['=+\-@\t\r]/.test(v), "CODE tidak boleh diawali ', =, +, -, @, tab, atau CR");

const emptyToNull = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? null : v;

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

export const RequestFGSchema = z.object({
  code: FG_CODE_SCHEMA,
  name: z.string().trim().min(1).max(100),
  size: z.coerce.number().int().min(1),
  gender: z.enum(GENDER).default("UNISEX"),
  status: z.enum(FG_STATUS).default("ACTIVE"),
  category: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  unit: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  description: z.string().optional(),
  is_others: z.boolean().optional().transform((value) => value ?? false),
  z_value: z.coerce.number().positive().nullable().optional(),
  lead_time: z.coerce.number().int().min(0).nullable().optional(),
  distribution_percentage: z.coerce.number().min(0).max(200).nullable().optional(),
  safety_percentage: z.coerce.number().min(0).max(200).nullable().optional(),
});
export type RequestFGDTO = {
  code: string;
  name: string;
  size: number;
  gender?: "WOMEN" | "MEN" | "UNISEX";
  status?: "PENDING" | "ACTIVE" | "FAVOURITE";
  category?: string | null;
  unit?: string | null;
  description?: string;
  is_others?: boolean;
  z_value?: number | null;
  lead_time?: number | null;
  distribution_percentage?: number | null;
  safety_percentage?: number | null;
};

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
  is_others: z.boolean(),
  updated_by: z.string().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  deleted_at: z.coerce.date().nullable(),
  forecast_param: z.object({
    z_value: z.number(),
    lead_time: z.number(),
    distribution_percentage: z.number(),
    safety_percentage: z.number(),
  }).nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

export const QueryFGSchema = z.object({
  category_id: z.coerce.number().int().positive().optional(),
  size_id: z.coerce.number().int().positive().optional(),
  unit_id: z.coerce.number().int().positive().optional(),
  gender: z.enum(GENDER).optional(),
  status: z.enum(FG_STATUS).optional(),
  is_others: queryBool.optional(),
  trash: queryBool.default(false).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  take: z.coerce.number().int().min(1).max(500).default(25).optional(),
  search: z.string().optional(),
  sortBy: z.enum(["code", "name", "created_at", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  visibleColumns: z.string().optional(),
});
export type QueryFGDTO = {
  category_id?: number;
  size_id?: number;
  unit_id?: number;
  gender?: "WOMEN" | "MEN" | "UNISEX";
  status?: "PENDING" | "ACTIVE" | "FAVOURITE";
  is_others?: boolean;
  trash?: boolean;
  page?: number;
  take?: number;
  search?: string;
  sortBy?: "code" | "name" | "created_at" | "updated_at";
  sortOrder?: "asc" | "desc";
  visibleColumns?: string;
};

export const ParamFGSchema = z.object({
  slug: z.string().min(1),
});
export type ParamFGDTO = z.infer<typeof ParamFGSchema>;

export const RequestFGBulkForecastSchema = z.object({
  slugs: z.array(z.string().trim().min(1, "Slug FG tidak valid")).min(1).max(500),
  is_others: z.boolean(),
}).strict();
export type RequestFGBulkForecastDTO = z.input<typeof RequestFGBulkForecastSchema>;

export const ExportColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
});
export type ExportColumnDTO = z.infer<typeof ExportColumnSchema>;

export const ExportRowSchema = z.record(z.string(), z.union([z.string(), z.number()]));
export type ExportRowDTO = z.infer<typeof ExportRowSchema>;

export const ResponseFGExportRowsSchema = z.object({
  columns: z.array(ExportColumnSchema),
  rows: z.array(ExportRowSchema),
});
export type ResponseFGExportRowsDTO = z.infer<typeof ResponseFGExportRowsSchema>;
