import { Prisma } from "@prisma/client";

export const MAX_CANDIDATES = 500; // ponytail: fixed capacity; add pagination when a single bucket can exceed one selection view.

/**
 * Ids of the Work Orders that the candidates list of a bucket and month shows (before its row-level filters):
 * DRAFT or APPROVED, preferred supplier in the bucket, quantity left after the PO allocations, capped at MAX_CANDIDATES.
 * The list and the approvers read share it, so the approver boxes always match the shown rows (BR15).
 */
export const findOpenWorkOrderIds = (
  db: Prisma.TransactionClient,
  bucket: { isFragrance: boolean; source: "LOCAL" | "IMPORT" | null },
  month: number,
  year: number,
  offset = 0,
): Promise<Array<{ id: number }>> => db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT wo.id FROM "rm_work_orders" wo
    JOIN "raw_materials" rm ON rm.id = wo.rm_id AND rm.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year} AND wo.status IN ('DRAFT', 'APPROVED') AND wo.item_id IS NULL
      AND EXISTS (
        SELECT 1 FROM "supplier_materials" sm JOIN "suppliers" s ON s.id = sm.supplier_id
        WHERE sm.raw_material_id = wo.rm_id AND sm.is_preferred = true AND s.deleted_at IS NULL
          AND s.is_fragrance = ${bucket.isFragrance} ${bucket.source === null ? Prisma.empty : Prisma.sql`AND s.source = ${bucket.source}::"SupplierSource"`}
      )
      AND wo.quantity > COALESCE((
        SELECT SUM(a.allocated_qty - a.cancelled_qty)
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = wo.id AND po.status <> 'CANCELLED'
      ), 0)
    ORDER BY rm.name ASC, rm.slug ASC, wo.id ASC
    LIMIT ${MAX_CANDIDATES} OFFSET ${offset}
  `);
