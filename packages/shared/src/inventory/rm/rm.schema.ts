import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { UnitPriceSchema } from "../../lib/unit-price.js";
import { ItemStatusEnumSchema, SupplierSource, SupplierCurrency } from "../../enums.js";
import { ItemRolesSchema, ItemSkuSchema } from "../item/item.fields.js";

export const DEFAULT_RM_Z_VALUE = 1.65;

const queryBool = z.preprocess((value) => {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}, z.boolean());

export const SupplierRefSchema = z.object({
  name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
  country: z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
  source: z.enum(SupplierSource).default("LOCAL"),
  currency: z.enum(SupplierCurrency).default("IDR"),
  addresses: z.string().trim().nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
});
export type SupplierRefDTO = z.input<typeof SupplierRefSchema>;

export const RequestSupplierMaterialSchema = z.object({
  supplier_slug: z.string().trim().min(1).max(255, "Slug supplier maksimal 255 karakter").optional(),
  supplier: SupplierRefSchema.optional(),
  unit_price: UnitPriceSchema,
  // Currency of unit_price (BR3). Required: a price is never written without its currency (H06).
  currency: z.enum(SupplierCurrency),
  // S06, S12: the ranges fit supplier_materials.min_buy Decimal(18,2) and lead_time Int, so an oversized value is a 422.
  min_buy: z.number().min(0).max(1_000_000_000_000, "Minimal beli terlalu besar").nullable().optional(),
  lead_time: z.number().int().positive().max(2_147_483_647, "Lead time terlalu besar").nullable().optional(),
  is_preferred: z.boolean().default(false),
}).refine((v) => v.supplier_slug != null || v.supplier != null, {
  message: "Tiap entry butuh `supplier_slug` (existing) atau objek `supplier` (inline-create)",
});
export type RequestSupplierMaterialDTO = z.input<typeof RequestSupplierMaterialSchema>;

// Supplier limits (rm-supplier-limit README BR1–BR5). The web imports them; it keeps no copy.
export const MAX_RM_SUPPLIERS = 5;
export const MAX_RM_UPDATE_SUPPLIER_ROWS = 50;
export const MAX_FG_BUILDER_SUPPLIER_ROWS = 100;
export const MAX_RM_SUPPLIERS_MESSAGE = `Maksimal ${MAX_RM_SUPPLIERS} supplier per bahan baku`;

const supplierMaterialsSchema = (max: number, message: string) => z.array(RequestSupplierMaterialSchema).max(max, message).refine(
  (suppliers) => suppliers.filter((supplier) => supplier.is_preferred).length <= 1,
  { message: "Hanya satu supplier yang boleh preferred" },
);

// The supplier rows of one item (IM26): the RM form, the FG-only and general item "Supplier & Harga".
export const RequestSupplierMaterialsSchema = supplierMaterialsSchema(MAX_RM_SUPPLIERS, MAX_RM_SUPPLIERS_MESSAGE);
export type RequestSupplierMaterialsDTO = z.input<typeof RequestSupplierMaterialsSchema>;

export const RequestRMSchema = z.object({
  // IM1b: sku replaces barcode. items.sku is NOT NULL, so create requires it (H06, breaking).
  sku: ItemSkuSchema,
  name: z.string().trim().min(1, "Nama material wajib diisi").max(255, "Nama material tidak boleh lebih dari 255 karakter"),
  min_stock: z.number().min(0).nullable().optional(),
  unit: z.string().trim().min(1, "Unit tidak boleh kosong"),
  raw_mat_category: z.string().trim().optional(),
  suppliers: RequestSupplierMaterialsSchema.optional(),
  is_others: z.boolean().optional().transform((value) => value ?? false),
  z_value: z.number().min(0).max(99.99).nullable().optional(),
});
export type RequestRMDTO = z.input<typeof RequestRMSchema>;

// The supplier rows of an RM update (rm-supplier-limit BR4). An RM that already has more than
// 5 links must stay editable, so the update holds only the request cap here and the service
// holds the link limit (BR5). The update route derives its body inline (H01):
// `RequestRMSchema.partial().extend({ suppliers: RequestRMSupplierRowsSchema.optional() })`.
export const RequestRMSupplierRowsSchema = supplierMaterialsSchema(
  MAX_RM_UPDATE_SUPPLIER_ROWS,
  `Maksimal ${MAX_RM_UPDATE_SUPPLIER_ROWS} supplier per permintaan`,
);
export type RequestRMSupplierRowsDTO = z.input<typeof RequestRMSupplierRowsSchema>;

export const ResponseSupplierMaterialSchema = z.object({
  supplier_slug: z.string(),
  supplier_name: z.string(),
  supplier_country: z.string().nullable(),
  supplier_source: z.enum(SupplierSource),
  supplier_currency: z.enum(SupplierCurrency),
  // Link currency of unit_price; supplier_currency stays the supplier default (H06).
  currency: z.enum(SupplierCurrency),
  unit_price: z.number(),
  min_buy: z.number().nullable(),
  lead_time: z.number().nullable(),
  is_preferred: z.boolean(),
});
export type ResponseSupplierMaterialDTO = z.infer<typeof ResponseSupplierMaterialSchema>;

export const ResponseRMSchema = z.object({
  slug: z.string(),
  sku: z.string(),
  name: z.string(),
  // IM3: RM items gain a status; IM2: the active roles ("FG + RM" badge).
  status: ItemStatusEnumSchema,
  roles: ItemRolesSchema,
  min_stock: z.number().nullable(),
  unit: z.string().nullable(),
  raw_mat_category: z.object({ slug: z.string(), name: z.string() }).nullable(),
  suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
  can_edit: z.boolean().optional(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate.nullable(),
  deleted_at: zDate.nullable(),
  is_others: z.boolean(),
  z_value: z.number().nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;

// PATCH /api/app/inventory/rm/status/:slug (plan PLAN review r1 F6). The service checks the write
// key of every active role after the item lock (IM5).
export const RequestRMStatusSchema = z.object({
  status: ItemStatusEnumSchema,
}).strict();
export type RequestRMStatusDTO = z.input<typeof RequestRMStatusSchema>;

export const RM_SORT_KEYS = ["sku", "name", "updated_at", "created_at", "category"] as const;

export const QueryRMSchema = z.object({
  category_slug: z.string().trim().optional(),
  unit_slug: z.string().trim().optional(),
  supplier_slug: z.string().trim().optional(),
  trash: queryBool.optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  search: z.string().trim().optional(),
  sortBy: z.enum(RM_SORT_KEYS).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  visibleColumns: z.string().trim().optional(),
  is_others: queryBool.optional(),
  status: ItemStatusEnumSchema.optional(),
  // Exact SKU match (not a part), also for an RM in Trash.
  sku: z.string().trim().min(1).max(100, "SKU maksimal 100 karakter").optional(),
});
export type QueryRMDTO = z.infer<typeof QueryRMSchema>;

export const ParamRMSchema = z.object({
  slug: z.string().trim().min(1, "Slug raw material tidak valid"),
});
export type ParamRMDTO = z.infer<typeof ParamRMSchema>;

export const RequestRMBulkForecastSchema = z.object({
  slugs: z.array(z.string().trim().min(1, "Slug raw material tidak valid")).min(1).max(500),
  is_others: z.boolean(),
}).strict();
export type RequestRMBulkForecastDTO = z.input<typeof RequestRMBulkForecastSchema>;

export const ExportColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
});
export type ExportColumnDTO = z.infer<typeof ExportColumnSchema>;

export const ExportRowSchema = z.record(z.string(), z.union([z.string(), z.number()]));
export type ExportRowDTO = z.infer<typeof ExportRowSchema>;

export const ResponseRMExportRowsSchema = z.object({
  columns: z.array(ExportColumnSchema),
  rows: z.array(ExportRowSchema),
});
export type ResponseRMExportRowsDTO = z.infer<typeof ResponseRMExportRowsSchema>;

export const RM_REPORT_COLUMN_KEYS = ["slug", "sku", "name", "status", "category", "unit", "moq", "minStock", "leadTime", "supplier", "price", "others", "zValue", "currency", "priceIdr", "updatedBy"] as const;
const rmReportColumns = z.enum(RM_REPORT_COLUMN_KEYS);
const rmReportQuery = z.object({
  category_slug: QueryRMSchema.shape.category_slug,
  unit_slug: QueryRMSchema.shape.unit_slug,
  supplier_slug: QueryRMSchema.shape.supplier_slug,
  trash: z.boolean().and(QueryRMSchema.shape.trash).optional(),
  search: QueryRMSchema.shape.search,
  sortBy: QueryRMSchema.shape.sortBy,
  sortOrder: QueryRMSchema.shape.sortOrder,
  is_others: z.boolean().and(QueryRMSchema.shape.is_others).optional(),
  status: QueryRMSchema.shape.status,
}).strict();

export const RequestRMReportSchema = createReportRequestSchema(
  z.string().trim().min(1), rmReportQuery, rmReportColumns,
);
export type RequestRMReportDTO = z.input<typeof RequestRMReportSchema>;

export const ResponseRMReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
  report.columns.forEach((column, index) => {
    if (!rmReportColumns.safeParse(column.key).success) {
      context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown RM report column" });
    }
  });
});
export type ResponseRMReportDTO = z.infer<typeof ResponseRMReportSchema>;
