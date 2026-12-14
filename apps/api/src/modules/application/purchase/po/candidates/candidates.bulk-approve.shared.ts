import { Prisma } from "@prisma/client";
import { workOrderPeriodKey } from "../../../forecast/rm/internal/rm-work-order.shared.js";

/**
 * Item form of `lockFinalizedWorkOrderPeriods` (rm-work-order.shared.ts) for the bulk approval of item Work Orders: locks
 * the forecast period rows of the items `FOR SHARE` in `item_id` order and returns the finalized ones, keyed like
 * `workOrderPeriodKey(itemId, month, year)`.
 */
export const lockFinalizedItemPeriods = async (
  tx: Prisma.TransactionClient,
  periods: ReadonlyArray<{ itemId: string; month: number; year: number }>,
): Promise<Set<string>> => {
  if (periods.length === 0) return new Set();
  const rows = await tx.$queryRaw<Array<{ item_id: string; month: number; year: number; status: string }>>(Prisma.sql`
    SELECT f.item_id, f.month, f.year, f.status FROM rm_forecasts f
    JOIN unnest(${periods.map((period) => period.itemId)}::text[], ${periods.map((period) => period.month)}::int[], ${periods.map((period) => period.year)}::int[])
      AS p(item_id, month, year) ON f.item_id = p.item_id AND f.month = p.month AND f.year = p.year
    ORDER BY f.item_id
    FOR SHARE OF f
  `);
  return new Set(rows.filter((row) => row.status === "FINALIZED").map((row) => workOrderPeriodKey(row.item_id, row.month, row.year)));
};
