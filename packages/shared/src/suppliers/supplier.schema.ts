import { createReportRequestSchema, ResponseTableReportSchema } from "../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../lib/boundary.js";
import { SupplierSource, SupplierCurrency } from "../enums.js";

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

export const RequestSupplierSchema = z.object({
  code: z.string()
    .trim()
    .max(15)
    .refine((value) => value === "" || /^[A-Za-z0-9-]+$/.test(value), {
      message: "Code hanya boleh huruf, angka, dan tanda hubung",
    })
    .transform((value) => value === "" ? undefined : value)
    .optional(),
  name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
  addresses: z.string().trim().transform((value) => value === "" ? null : value).nullable().optional(),
  country: z.string().trim().max(100).transform((value) => value === "" ? null : value).nullable().optional(),
  phone: z.string().trim().max(20).transform((value) => value === "" ? null : value).nullable().optional(),
  source: z.enum(SupplierSource).default("LOCAL"),
  currency: z.enum(SupplierCurrency).default("IDR"),
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

export const ResponseSupplierSchema = z.object({
  code: z.string(),
  name: z.string(),
  slug: z.string(),
  addresses: z.string().nullable(),
  country: z.string().nullable(),
  phone: z.string().nullable(),
  source: z.enum(SupplierSource),
  currency: z.enum(SupplierCurrency),
  updated_by: z.string().nullable(),
  deleted_at: zDate.nullable(),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

export const SUPPLIER_SORT_KEYS = ["name", "country", "updated_at", "created_at"] as const;

// Unrefined fields: derive `.pick`, `.omit`, or `.partial` from this object (ADR 0013).
export const QuerySupplierFieldsSchema = z.object({
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  search: z.string().trim().optional(),
  source: z.enum(SupplierSource).optional(),
  sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  trash: queryBool.optional(),
  visibleColumns: z.string().optional(),
});
export type QuerySupplierFieldsDTO = z.infer<typeof QuerySupplierFieldsSchema>;
export const QuerySupplierSchema = withListWindow(QuerySupplierFieldsSchema);
export type QuerySupplierDTO = z.infer<typeof QuerySupplierSchema>;

export const ExportColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
});
export type ExportColumnDTO = z.infer<typeof ExportColumnSchema>;

export const ExportRowSchema = z.record(z.string(), z.union([z.string(), z.number()]));
export type ExportRowDTO = z.infer<typeof ExportRowSchema>;

export const ResponseSupplierExportRowsSchema = z.object({
  columns: z.array(ExportColumnSchema),
  rows: z.array(ExportRowSchema),
});
export type ResponseSupplierExportRowsDTO = z.infer<typeof ResponseSupplierExportRowsSchema>;

export const ParamSupplierSchema = z.object({
  slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierDTO = z.infer<typeof ParamSupplierSchema>;

export const SUPPLIER_REPORT_COLUMN_KEYS = ["slug", "code", "name", "country", "phone", "currency", "source", "addresses", "updated_by", "created_at", "updated_at"] as const;
const supplierReportColumns = z.enum(SUPPLIER_REPORT_COLUMN_KEYS);
const supplierReportQuery = z.object({
  search: QuerySupplierSchema.shape.search,
  source: QuerySupplierSchema.shape.source,
  sortBy: QuerySupplierSchema.shape.sortBy,
  sortOrder: QuerySupplierSchema.shape.sortOrder,
  trash: z.boolean().and(QuerySupplierSchema.shape.trash).optional(),
}).strict();

export const RequestSupplierReportSchema = createReportRequestSchema(
  z.string().trim().min(1), supplierReportQuery, supplierReportColumns,
);
export type RequestSupplierReportDTO = z.input<typeof RequestSupplierReportSchema>;

export const ResponseSupplierReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
  report.columns.forEach((column, index) => {
    if (!supplierReportColumns.safeParse(column.key).success) {
      context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown Supplier report column" });
    }
  });
});
export type ResponseSupplierReportDTO = z.infer<typeof ResponseSupplierReportSchema>;
