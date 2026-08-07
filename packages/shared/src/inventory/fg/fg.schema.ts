import { z } from "zod";
import { FG_STATUS, GENDER } from "../../enums.js";

export const FG_CODE_SCHEMA = z.string()
  .min(1, "CODE wajib diisi")
  .max(100, "Maksimal 100 karakter")
  .refine((v) => !/^['=+\-@\t\r]/.test(v), "CODE tidak boleh diawali ', =, +, -, @, tab, atau CR");

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

export const RequestFGSchema = z.object({
  code: FG_CODE_SCHEMA,
  name: z.string({ message: "Nama FG wajib berupa teks" })
    .trim()
    .min(1, "Nama FG wajib diisi")
    .max(100, "Nama FG maksimal 100 karakter"),
  size: z.coerce.number<number>({ message: "Ukuran wajib berupa angka" })
    .int("Ukuran harus bilangan bulat")
    .min(1, "Ukuran minimal 1"),
  gender: z.enum(GENDER, { message: "Gender tidak valid" }).default("UNISEX"),
  status: z.enum(FG_STATUS, { message: "Status tidak valid" }).default("ACTIVE"),
  category: z.string({ message: "Kategori wajib berupa teks" }).trim().nullable().optional(),
  unit: z.string({ message: "Satuan wajib berupa teks" }).trim().nullable().optional(),
  description: z.string({ message: "Deskripsi wajib berupa teks" }).optional(),
  is_others: z.boolean({ message: "Penanda others wajib berupa boolean" }).optional().transform((value) => value ?? false),
  z_value: z.coerce.number<number>({ message: "Z value wajib berupa angka" })
    .positive("Z value harus lebih dari 0")
    .nullable()
    .optional(),
  lead_time: z.coerce.number<number>({ message: "Lead time wajib berupa angka" })
    .int("Lead time harus bilangan bulat")
    .min(0, "Lead time tidak boleh negatif")
    .nullable()
    .optional(),
  distribution_percentage: z.coerce.number<number>({ message: "Persentase distribusi wajib berupa angka" })
    .min(0, "Persentase distribusi tidak boleh negatif")
    .max(200, "Persentase distribusi maksimal 200")
    .nullable()
    .optional(),
  safety_percentage: z.coerce.number<number>({ message: "Persentase safety wajib berupa angka" })
    .min(0, "Persentase safety tidak boleh negatif")
    .max(200, "Persentase safety maksimal 200")
    .nullable()
    .optional(),
});
export type RequestFGDTO = z.input<typeof RequestFGSchema>;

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
