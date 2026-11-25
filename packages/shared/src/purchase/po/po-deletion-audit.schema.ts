import { z } from "zod";
import { PurchaseOrderCategory } from "../../enums.js";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";

export const QueryPurchaseOrderDeletionAuditSchema = withListWindow(z.object({
    search: z.string().trim().max(100).optional(),
    category: z.enum(PurchaseOrderCategory).optional(),
    page: zQueryNumber.pipe(z.number().int().min(1).max(100000)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20),
}));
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
