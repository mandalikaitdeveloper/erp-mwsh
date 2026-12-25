import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { legacyRm } from "../../../fixtures/legacy-rows.js";
import { approveWorkOrdersBulk, listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { lockWorkOrders } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import { createItem } from "../../../../modules/application/item/item.service.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import type { RequestUser } from "../../../../types/index.js";

// S3b-1 BR21, N4: Purchase keeps the old RM key until S4. A Work Order of an item (item_id set, rm_id empty)
// is not a candidate, cannot be approved from Purchase, and cannot take a PO allocation.
const PREFIX = "RM-ITEM-WO-";
const ACTOR = "candidates-item-wo@test.local";
const MONTH = 4;
const YEAR = 2032;
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };

async function cleanup(): Promise<void> {
  await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
  await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
  await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

async function itemWorkOrder() {
  const item = await createItem(
    { type: "RM", data: { sku: `${PREFIX}1`, name: "Item WO RM", category: `${PREFIX}CAT`, unit: `${PREFIX}UNIT` } },
    ACTOR,
  );
  return prisma.rMWorkOrder.create({
    data: { item_id: item.id, item_type: "RM", month: MONTH, year: YEAR, quantity: 50, created_by: ACTOR },
  });
}

// T48: the totals read answers 503 before the release (N9).
useApprovalRelease();
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

// S4-1 BR4: the candidate list, the bulk approval, and the allocation of Kandidat WO take item Work Orders (see
// candidates.item-candidates.test.ts). An item without a preferred supplier row is no candidate (BR5, AC6).
describe("an item Work Order of an item without a preferred supplier (BR5)", () => {
  test("bulk approve fails as NOT_FOUND and changes nothing", async () => {
    const order = await itemWorkOrder();

    const result = await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: order.id, expected_version: order.version }] }, system, ACTOR);

    expect(result).toMatchObject({ approved_count: 0, failed_count: 1 });
    expect(result.results[0]).toMatchObject({ work_order_id: order.id, status: "FAILED", code: "NOT_FOUND" });
    const stored = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored).toMatchObject({ status: "DRAFT", version: 1 });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: order.id } })).toBe(0);
  });

  test("the candidate list does not show it", async () => {
    await itemWorkOrder();

    const buckets = await listCandidates("LOCAL", { month: MONTH, year: YEAR }, system);

    expect(buckets).toEqual([]);
  });

  test("a PO allocation lock refuses an item Work Order as not found", async () => {
    const order = await itemWorkOrder();

    await expect(prisma.$transaction((tx) => lockWorkOrders(tx, [order.id]))).rejects.toThrow("Work Order tidak ditemukan");
  });

  test("an old Work Order locks as before beside an item Work Order of the same month; the pair is refused", async () => {
    const order = await itemWorkOrder();
    // OLD-ROW guard (legacy-rows.ts, BR4): an old `rm_id` Work Order still locks; the mixed pair is refused.
    const rm = await legacyRm.create({ data: { id: `${PREFIX}OLD`, slug: `${PREFIX}old`.toLowerCase(), barcode: `${PREFIX}OLD`, name: "Old RM" } });
    const old = await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: MONTH, year: YEAR, quantity: 5, created_by: ACTOR } });
    try {
      const locked = await prisma.$transaction((tx) => lockWorkOrders(tx, [old.id]));
      expect(locked.map((row) => row.id)).toEqual([old.id]);
      await expect(prisma.$transaction((tx) => lockWorkOrders(tx, [old.id, order.id]))).rejects.toThrow("Work Order tidak ditemukan");
    } finally {
      await prisma.rMWorkOrder.deleteMany({ where: { rm_id: rm.id } });
      await legacyRm.delete({ where: { id: rm.id } });
    }
  });
});
