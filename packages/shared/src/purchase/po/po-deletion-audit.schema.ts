import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { z } from "zod";
import { PurchaseOrderCategory } from "../../enums.js";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

export const QueryPurchaseOrderDeletionAuditSchema = z.object({
    search: z.string().trim().max(100).optional(),
    category: z.enum(PurchaseOrderCategory).optional(),
    page: zQueryNumber.pipe(z.number().int().min(1).max(100000)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20),
});
export type QueryPurchaseOrderDeletionAuditDTO = z.infer<typeof QueryPurchaseOrderDeletionAuditSchema>;

export const ParamPurchaseOrderDeletionAuditSchema = z.object({ id: z.guid() });
export type ParamPurchaseOrderDeletionAuditDTO = z.infer<typeof ParamPurchaseOrderDeletionAuditSchema>;

export const ResponsePurchaseOrderDeletionAuditSchema = z.object({
    id: z.guid(),
    po_slug: z.string(),
    po_number: z.string().nullable(),
    po_version: z.number().int().positive(),
    actor_email: z.string(),
    reason: z.string().nullable(),
    created_at: zDate,
    category: z.enum(PurchaseOrderCategory).nullable(),
    supplier_name: z.string().nullable(),
    snapshot: z.json().optional(),
});
export type ResponsePurchaseOrderDeletionAuditDTO = z.infer<typeof ResponsePurchaseOrderDeletionAuditSchema>;

const purchaseOrderDeletionAuditReportQuery = z.object({
  search: QueryPurchaseOrderDeletionAuditSchema.shape.search,
  category: QueryPurchaseOrderDeletionAuditSchema.shape.category,
}).strict();

export const PURCHASE_ORDER_DELETION_AUDIT_REPORT_COLUMN_KEYS = ["id", "po", "po_slug", "po_number", "po_version", "supplier", "supplier_name", "category", "actor", "actor_email", "date", "created_at", "reason"] as const;
const purchaseOrderDeletionAuditReportColumns = z.enum(PURCHASE_ORDER_DELETION_AUDIT_REPORT_COLUMN_KEYS);
export const RequestPurchaseOrderDeletionAuditReportSchema = createReportRequestSchema(z.guid(), purchaseOrderDeletionAuditReportQuery, purchaseOrderDeletionAuditReportColumns);
export type RequestPurchaseOrderDeletionAuditReportDTO = z.input<typeof RequestPurchaseOrderDeletionAuditReportSchema>;
export const ResponsePurchaseOrderDeletionAuditReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: purchaseOrderDeletionAuditReportColumns, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponsePurchaseOrderDeletionAuditReportDTO = z.infer<typeof ResponsePurchaseOrderDeletionAuditReportSchema>;
