import { Prisma } from "@prisma/client";
import type { RecommendationFlowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { unitKeyOf, unitsOfWorkOrders, type RecommendationUnitState } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { preferredSupplierInBucket, type CandidateBucket } from "./candidates.open-work-orders.shared.js";
import type { UnitStateReader } from "./candidates.units.shared.js";

/**
 * Scope of the Kandidat WO totals (flow.md → Kandidat WO totals, A19): every item Work Order of the period that is APPROVED or holds
 * an allocation, whatever its status or the status of its PO, with a preferred item supplier in the bucket (BR5). Nothing drops a
 * fully allocated Work Order and nothing caps the read, because a unit of the new flow shows all of its totals (BR21, AC49).
 * The existence of an allocation is its own check on the allocation rows of any PO status. It never reuses `fetchReservedByWorkOrder`,
 * which drops a CANCELLED PO.
 */
export const findTotalsScopeIds = async (db: Prisma.TransactionClient, bucket: CandidateBucket, month: number, year: number): Promise<number[]> => {
  const rows = await db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT wo.id FROM "rm_work_orders" wo
    JOIN "items" item ON item.id = wo.item_id AND item.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year}
      AND (wo.status = 'APPROVED' OR EXISTS (SELECT 1 FROM "po_work_order_allocations" a WHERE a.work_order_id = wo.id))
      AND ${preferredSupplierInBucket(Prisma.sql`wo.item_id`, bucket)}
    ORDER BY item.name ASC, item.sku ASC, wo.id ASC
  `);
  return rows.map((row) => row.id);
};

/** The sum of (allocated − cancelled) per Work Order over every allocation row, any PO status, in the item unit (A24). One query. */
export const loadAllocatedTotals = async (db: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<Map<number, Prisma.Decimal>> => {
  if (workOrderIds.length === 0) return new Map();
  const rows = await db.$queryRaw<Array<{ work_order_id: number; placed: Prisma.Decimal }>>(Prisma.sql`
    SELECT a.work_order_id, SUM(a.allocated_qty - a.cancelled_qty) AS placed
    FROM "po_work_order_allocations" a
    WHERE a.work_order_id = ANY(${[...workOrderIds]}::int[])
    GROUP BY a.work_order_id
  `);
  return new Map(rows.map((row) => [row.work_order_id, new Prisma.Decimal(row.placed)]));
};

/** The flow of the unit of each Work Order in the list; a Work Order in no unit has no flow (null). */
export const findWorkOrderFlows = async (
  db: Prisma.TransactionClient,
  workOrderIds: readonly number[],
  readStates: UnitStateReader,
): Promise<Map<number, RecommendationFlowDTO | null>> => {
  if (workOrderIds.length === 0) return new Map();
  const refs = await db.rMWorkOrder.findMany({
    where: { id: { in: [...workOrderIds] }, item_id: { not: null } },
    select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
  });
  const units = await unitsOfWorkOrders(db, refs);
  const distinct = new Map<string, SignOffUnit>();
  for (const unit of units) if (unit) distinct.set(unitKeyOf(unit), unit);
  const states: Map<string, RecommendationUnitState> = distinct.size === 0 ? new Map() : await readStates([...distinct.values()]);
  return new Map(refs.map((ref, index): [number, RecommendationFlowDTO | null] => {
    const unit = units[index];
    return [ref.id, unit ? states.get(unitKeyOf(unit))?.flow ?? null : null];
  }));
};
