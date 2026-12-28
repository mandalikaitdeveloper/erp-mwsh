import prisma from "../../../../config/prisma.js";
import { createItemRm } from "../../../forecast/sign-off/sign-off.fixtures.js";

// Bulk rows for the tests of the legacy read (L1-R2-F4, T51 r3). Every row carries the "WOSG-" SKU prefix, so `cleanupSignOff` removes it.

/**
 * `count` Work Orders of `count` new items (all with the preferred supplier of the template item, so they sit in one bucket) in one
 * period and source, by chunked bulk inserts. The names are "WOSG <sku>", so they sort before every item that a test names "ZZZ ...".
 * Returns the ids of the Work Orders in SKU order.
 */
export async function bulkWorkOrders(options: {
  count: number; prefix: string; period: { month: number; year: number }; source: "GENERAL" | "DISCONTINUE"; email: string;
}): Promise<number[]> {
  const template = await createItemRm(`${options.prefix}T`, "FP_LOCAL");
  const source = await prisma.item.findUniqueOrThrow({ where: { id: template.id } });
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: template.id, is_preferred: true } });
  const CHUNK = 2000;
  const ids: number[] = [];
  for (let from = 0; from < options.count; from += CHUNK) {
    const skus = Array.from({ length: Math.min(CHUNK, options.count - from) }, (_, index) => `WOSG-${options.prefix}-${String(from + index).padStart(5, "0")}`);
    await prisma.item.createMany({ data: skus.map((sku) => ({ sku, name: `WOSG ${sku}`, type: "RM" as const, category_id: source.category_id, unit_id: source.unit_id, updated_by: source.updated_by })) });
    const created = await prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true, sku: true }, orderBy: { sku: "asc" } });
    await prisma.itemSupplier.createMany({ data: created.map((item) => ({ item_id: item.id, supplier_id: link.supplier_id, currency: link.currency, unit_price: link.unit_price, lead_time: link.lead_time, is_preferred: true })) });
    await prisma.rMWorkOrder.createMany({ data: created.map((item) => ({ item_id: item.id, item_type: "RM" as const, ...options.period, source: options.source, quantity: 10, status: "DRAFT" as const, created_by: options.email, updated_by: options.email })) });
    ids.push(...(await prisma.rMWorkOrder.findMany({ where: { item_id: { in: created.map((item) => item.id) }, ...options.period }, select: { id: true }, orderBy: { item: { sku: "asc" } } })).map((row) => row.id));
  }
  return ids;
}

/** Removes the dead tuples of the bulk inserts, so later files of a serial run read fast tables (as autovacuum does a little later). */
export async function vacuumBulkTables(): Promise<void> {
  await prisma.$executeRaw`VACUUM (ANALYZE) "item_suppliers"`;
  await prisma.$executeRaw`VACUUM (ANALYZE) "rm_work_orders"`;
  await prisma.$executeRaw`VACUUM (ANALYZE) "items"`;
}

/**
 * How many times the unit readers of the be-basis track ran in `statements` (the SQL texts of `traceStatements`). A test counts statements
 * instead of spying on the functions (T04: `spyOn` is for external I/O).
 * - stage reads: `computeRecommendationStates` runs one `DISTINCT ON` read of the latest sign-off rows per call;
 * - closing reads: `resolveUnitFlows` runs one allocation read with `COALESCE(p.placed, 0)` per call that has a legacy WO.
 */
export function countUnitReads(statements: readonly string[]): { stages: number; closings: number } {
  return {
    stages: statements.filter((text) => /DISTINCT ON \(s\.scope/.test(text)).length,
    closings: statements.filter((text) => text.includes("COALESCE(p.placed, 0)")).length,
  };
}
