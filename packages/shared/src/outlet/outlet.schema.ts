import { createReportRequestSchema, ResponseTableReportSchema } from "../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber } from "../lib/boundary.js";
import { OUTLET_TYPE, type OutletTypeDTO } from "../enums.js";

const emptyToNull = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? null : v;

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

export const RequestOutletSchema = z.object({
  code: z.preprocess(emptyToNull, z.string().trim().max(50, "Kode outlet maksimal 50 karakter").regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi").nullable().optional()),
  name: z.string().trim().min(2, "Nama outlet minimal 2 karakter").max(100, "Nama outlet maksimal 100 karakter"),
  type: z.enum(OUTLET_TYPE).default("RETAIL"),
  phone: z.preprocess(emptyToNull, z.string().trim().max(20, "Nomor telepon maksimal 20 karakter").nullable().optional()),
  address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  supply_warehouse_slugs: z.array(z.string().trim().min(1)).min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG").max(20, "Maksimal 20 warehouse pemasok per outlet").refine((a) => new Set(a).size === a.length, "Warehouse pemasok tidak boleh duplikat"),
});
export type RequestOutletDTO = {
  code?: string | null;
  name: string;
  type?: OutletTypeDTO;
  phone?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  supply_warehouse_slugs: string[];
};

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
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
  supplies: z.array(z.object({
    warehouse_slug: z.string(),
    name: z.string(),
    priority: z.number(),
  })),
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;

export const OUTLET_SORT_KEYS = ["code", "name", "type", "created_at", "updated_at"] as const;

export const QueryOutletSchema = z.object({
  search: z.string().trim().optional(),
  type: z.enum(OUTLET_TYPE).optional(),
  trash: queryBool.optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryOutletDTO = z.infer<typeof QueryOutletSchema>;

export const ParamOutletSchema = z.object({
  slug: z.string().trim().min(1, "Slug outlet tidak valid"),
});
export type ParamOutletDTO = z.infer<typeof ParamOutletSchema>;

export const OUTLET_REPORT_COLUMN_KEYS = ["code", "name", "type", "supplies", "phone", "updated_at"] as const;
const outletReportColumns = z.enum(OUTLET_REPORT_COLUMN_KEYS);
const outletReportQuery = z.object({
  search: QueryOutletSchema.shape.search,
  type: QueryOutletSchema.shape.type,
  trash: z.boolean().and(QueryOutletSchema.shape.trash).optional(),
  sortBy: QueryOutletSchema.shape.sortBy,
  sortOrder: QueryOutletSchema.shape.sortOrder,
}).strict();

export const RequestOutletReportSchema = createReportRequestSchema(
  z.string().trim().min(1), outletReportQuery, outletReportColumns,
);
export type RequestOutletReportDTO = z.input<typeof RequestOutletReportSchema>;

export const ResponseOutletReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
  report.columns.forEach((column, index) => {
    if (!outletReportColumns.safeParse(column.key).success) {
      context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown Outlet report column" });
    }
  });
});
export type ResponseOutletReportDTO = z.infer<typeof ResponseOutletReportSchema>;
