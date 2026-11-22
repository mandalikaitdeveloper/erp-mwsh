import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { OUTLET_TYPE, WAREHOUSE_TYPE } from "../../enums.js";
import { WAREHOUSE_SORT_KEYS } from "../../warehouse/warehouse.schema.js";

// Read-only warehouse reads for integration clients (DRP). No id, updated_by, or deleted_at on the wire.
const INT32_MAX = 2147483647;
export const INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE = 500;
export const INTEGRATION_WAREHOUSE_OUTLETS_MAX = 500;

// Own two-value role enum: the shared WarehouseStockRole also holds IN_TRANSIT (ADR 0009), a system
// Warehouse that the integration reads never return. A deployed client parses the old two values (H06).
export const INTEGRATION_WAREHOUSE_STOCK_ROLE = ["STANDARD", "QC_INCOMING"] as const;
export const IntegrationWarehouseStockRoleEnumSchema = z.enum(INTEGRATION_WAREHOUSE_STOCK_ROLE, { error: "Peran gudang tidak valid" });
export type IntegrationWarehouseStockRoleEnumDTO = z.infer<typeof IntegrationWarehouseStockRoleEnumSchema>;

const rejectUnknownKey = (issue: { code: string }): string | undefined =>
  issue.code === "unrecognized_keys" ? "Parameter tidak dikenal" : undefined;

// Strict: `trash`, `stock_role`, and `cursor` belong to other reads and are rejected here.
export const QueryIntegrationWarehousePageSchema = z.strictObject({
  page: zQueryNumber
    .pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1").max(INT32_MAX, "Halaman terlalu besar"))
    .default(1),
  take: zQueryNumber
    .pipe(z.number().int("Jumlah data harus bilangan bulat")
      .min(1, "Jumlah data minimal 1").max(INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE, `Jumlah data maksimal ${INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE}`))
    .default(25),
  search: z.string({ message: "Pencarian wajib berupa teks" }).trim()
    .max(100, "Pencarian maksimal 100 karakter")
    .transform((value) => (value === "" ? undefined : value))
    .optional(),
  type: z.enum(WAREHOUSE_TYPE, { message: "Tipe gudang tidak valid" }).optional(),
  sortBy: z.enum(WAREHOUSE_SORT_KEYS, { message: "Kolom urut tidak valid" }).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"], { message: "Arah urut tidak valid" }).default("desc"),
}, { error: rejectUnknownKey }).superRefine((query, ctx) => {
  if ((query.page - 1) * query.take > INT32_MAX) {
    ctx.addIssue({ code: "custom", path: ["page"], message: "Halaman melebihi batas data" });
  }
});
export type QueryIntegrationWarehousePageDTO = z.infer<typeof QueryIntegrationWarehousePageSchema>;

// The ERP slug format (normalize-slug): lowercase letters, digits, and hyphens.
export const ParamIntegrationWarehouseSchema = z.object({
  slug: z.string({ message: "Slug gudang tidak valid" }).regex(/^[a-z0-9-]{1,255}$/, "Slug gudang tidak valid"),
});
export type ParamIntegrationWarehouseDTO = z.infer<typeof ParamIntegrationWarehouseSchema>;

// Live rows only: the page read never returns trash.
export const ResponseIntegrationWarehousePageRowSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.array(z.enum(WAREHOUSE_TYPE)).min(1),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  updated_at: zDate,
}).strict();
export type ResponseIntegrationWarehousePageRowDTO = z.infer<typeof ResponseIntegrationWarehousePageRowSchema>;

export const ResponseIntegrationWarehousePageSchema = z.object({
  items: z.array(ResponseIntegrationWarehousePageRowSchema).max(INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE),
  total: z.number().int().min(0).max(INT32_MAX),
  page: z.number().int().min(1).max(INT32_MAX),
  take: z.number().int().min(1).max(INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE),
}).strict().superRefine((data, ctx) => {
  if (data.items.length > data.take) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed take" });
  }
  if (data.items.length > data.total) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed total" });
  }
});
export type ResponseIntegrationWarehousePageDTO = z.infer<typeof ResponseIntegrationWarehousePageSchema>;

export const ResponseIntegrationWarehouseOutletSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  priority: z.number().int(),
}).strict();
export type ResponseIntegrationWarehouseOutletDTO = z.infer<typeof ResponseIntegrationWarehouseOutletSchema>;

export const ResponseIntegrationWarehouseDetailSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.array(z.enum(WAREHOUSE_TYPE)).min(1),
  stock_role: IntegrationWarehouseStockRoleEnumSchema,
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  created_at: zDate,
  updated_at: zDate,
  outlets: z.array(ResponseIntegrationWarehouseOutletSchema).max(INTEGRATION_WAREHOUSE_OUTLETS_MAX),
}).strict();
export type ResponseIntegrationWarehouseDetailDTO = z.infer<typeof ResponseIntegrationWarehouseDetailSchema>;
