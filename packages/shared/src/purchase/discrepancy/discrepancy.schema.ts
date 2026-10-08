import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { PurchaseOrderCategory } from "../../enums.js";

export const QueryPurchaseOrderDiscrepancySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.enum(PurchaseOrderCategory).optional(),
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  po_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  po_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).default(25).optional(),
  sort_by: z.enum(["missing_value_idr", "receipt_date", "po_date"]).default("missing_value_idr").optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict();
export type QueryPurchaseOrderDiscrepancyDTO = z.infer<typeof QueryPurchaseOrderDiscrepancySchema>;

export const ResponsePurchaseOrderDiscrepancySchema = z.object({
  po_item_slug: z.string(), po_slug: z.string(), po_number: z.string(), po_date: zDate,
  category: z.enum(PurchaseOrderCategory),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  rm: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string(), uom: z.string().nullable() }),
  destination_warehouse: z.object({ slug: z.string(), name: z.string() }).nullable(),
  ordered_qty: z.number().nonnegative(), net_received_qty: z.number().nonnegative(),
  missing_qty: z.number().positive(), missing_value_idr: z.number().nonnegative(), last_receipt_date: zDate,
}).strict();
export type ResponsePurchaseOrderDiscrepancyDTO = z.infer<typeof ResponsePurchaseOrderDiscrepancySchema>;

const purchaseOrderDiscrepancyReportQuery = z.object({
  search: QueryPurchaseOrderDiscrepancySchema.shape.search,
  category: QueryPurchaseOrderDiscrepancySchema.shape.category,
  supplier_slug: QueryPurchaseOrderDiscrepancySchema.shape.supplier_slug,
  po_month: z.number().and(QueryPurchaseOrderDiscrepancySchema.shape.po_month).optional(),
  po_year: z.number().and(QueryPurchaseOrderDiscrepancySchema.shape.po_year).optional(),
  sort_by: QueryPurchaseOrderDiscrepancySchema.shape.sort_by,
  sort_order: QueryPurchaseOrderDiscrepancySchema.shape.sort_order,
}).strict();

export const PURCHASE_ORDER_DISCREPANCY_REPORT_COLUMN_KEYS = ["po_item_slug", "po_slug", "po_number", "po_date", "category", "supplier", "supplier_code", "supplier_name", "rm", "rm_code", "rm_name", "uom", "warehouse", "warehouse_name", "ordered_qty", "net_received_qty", "missing_qty", "missing_value_idr", "last_receipt_date"] as const;
const purchaseOrderDiscrepancyReportColumns = z.enum(PURCHASE_ORDER_DISCREPANCY_REPORT_COLUMN_KEYS);
export const RequestPurchaseOrderDiscrepancyReportSchema = createReportRequestSchema(z.string().trim().min(1).max(255), purchaseOrderDiscrepancyReportQuery, purchaseOrderDiscrepancyReportColumns);
export type RequestPurchaseOrderDiscrepancyReportDTO = z.input<typeof RequestPurchaseOrderDiscrepancyReportSchema>;
export const ResponsePurchaseOrderDiscrepancyReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: purchaseOrderDiscrepancyReportColumns, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponsePurchaseOrderDiscrepancyReportDTO = z.infer<typeof ResponsePurchaseOrderDiscrepancyReportSchema>;
