import { Prisma } from "@prisma/client";

export const MAX_CANDIDATES = 500; // ponytail: fixed capacity; add pagination when a single bucket can exceed one selection view.

export type CandidateBucket = { isFragrance: boolean; source: "LOCAL" | "IMPORT" | null };

/** The item of `itemRef` has a preferred active supplier in the bucket (BR5). The list scans and the totals scan share it. */
export const preferredSupplierInBucket = (itemRef: Prisma.Sql, bucket: CandidateBucket): Prisma.Sql => Prisma.sql`
      EXISTS (
        SELECT 1 FROM "item_suppliers" sm JOIN "suppliers" s ON s.id = sm.supplier_id
        WHERE sm.item_id = ${itemRef} AND sm.is_preferred = true AND s.deleted_at IS NULL
          AND s.is_fragrance = ${bucket.isFragrance} ${bucket.source === null ? Prisma.empty : Prisma.sql`AND s.source = ${bucket.source}::"SupplierSource"`}
      )`;

/**
 * Ids of the Work Orders that the candidates list of a bucket and month shows (before its row-level filters):
 * open item Work Orders (BR4: `item_id` set, any source: General, Prodev (S9a BR12), or Discontinue (S9b BR11); the join to
 * `items` leaves out every old `rm_id` Work Order, so those are never candidates), DRAFT or APPROVED, preferred item supplier in the bucket (BR5), quantity left after the PO allocations,
 * capped at MAX_CANDIDATES. The list and the approvers read share it, so the approver boxes always match the shown rows (BR15).
 */
export const findOpenWorkOrderIds = (
  db: Prisma.TransactionClient,
  bucket: CandidateBucket,
  month: number,
  year: number,
  offset = 0,
  excludeIds: readonly number[] = [],
): Promise<Array<{ id: number }>> => db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT wo.id FROM "rm_work_orders" wo
    JOIN "items" item ON item.id = wo.item_id AND item.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year} AND wo.status IN ('DRAFT', 'APPROVED')
      AND ${preferredSupplierInBucket(Prisma.sql`wo.item_id`, bucket)}
      AND wo.quantity > COALESCE((
        SELECT SUM(a.allocated_qty - a.cancelled_qty)
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = wo.id AND po.status <> 'CANCELLED'
      ), 0)
      ${excludeIds.length === 0 ? Prisma.empty : Prisma.sql`AND wo.id <> ALL(${[...excludeIds]}::int[])`}
    ORDER BY item.name ASC, item.sku ASC, wo.id ASC
    LIMIT ${MAX_CANDIDATES} OFFSET ${offset}
  `);
