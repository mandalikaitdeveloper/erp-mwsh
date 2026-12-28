import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  QueryRecommendationPurchaseTotalsSchema, ResponseRecommendationPurchaseTotalsSchema,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { listUnitPurchaseTotals } from "../../../modules/application/forecast/recommendation/recommendation.service.js";
import { listCandidates } from "../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../types/index.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { cleanupRecommendationStages, markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { cleanupSignOff, createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { createPoLine } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";

// T32 (be-totals): the read behind GET unit/purchase-totals (BR18, AC33, N9). One row per WO of the unit that is APPROVED or holds
// an allocation, also a DRAFT WO of a revision. The periods of this file are in 2057, far from the periods of the other files.
const EMAIL = "wosg.purchase-totals@wosg.test";
const YEAR = 2057;
const actor: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:submit", "forecast:rm:read"], email: EMAIL, is_system: false };
const unitOf = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR });

async function cleanup() {
  await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
  await cleanupRecommendationStages();
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

let sequence = 0;
const nextKey = () => `pt${(sequence += 1)}`;

/** A PO line (any PO status) that allocates `qty` of a WO; `cancelledQty` of it is cancelled. */
async function allocate(itemId: string, workOrderId: number, qty: number, cancelledQty = 0) {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  const { item } = await createPoLine({ key: nextKey(), supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty }] });
  return item.id;
}
/** An empty PO line that a stage fixture allocates into. */
async function emptyLine(itemId: string, orderedQty: number) {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  const { item } = await createPoLine({ key: nextKey(), supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [], orderedQty });
  return item.id;
}

const read = async (month: number, extra: Record<string, string> = {}) => {
  const query = QueryRecommendationPurchaseTotalsSchema.parse({ kind: "RM_GROUP", key: "FP_LOCAL", month: String(month), year: String(YEAR), ...extra });
  return ResponseRecommendationPurchaseTotalsSchema.parse(await listUnitPurchaseTotals(actor, query));
};

describe("listUnitPurchaseTotals: the WO set (BR18, AC33)", () => {
  test("AC33 Given unit FP_LOCAL December with 3 APPROVED WOs, then the read gives 3 rows", async () => {
    const orders = [];
    for (const [index, quantity] of [10, 20, 30].entries()) {
      const item = await createItemRm(`PT1${index}`, "FP_LOCAL");
      orders.push(await createWorkOrder(item.id, quantity, { period: { month: 12, year: YEAR }, status: "APPROVED" }));
    }

    const data = await read(12);

    expect(data.items.map((row) => row.work_order_id)).toEqual(orders.map((order) => order.id));
    expect(data).toMatchObject({ total: 3, page: 1, take: 20, summary: { wo_count: 3, fully_allocated_count: 0, open_count: 3 } });
    expect(data.items[0]).toMatchObject({ status: "APPROVED", quantity: 10, allocated_qty: 0, remaining_qty: 10 });
  });

  test("Given a DRAFT WO of a revision with an allocation, then it is listed; a DRAFT WO without allocation is not", async () => {
    const itemA = await createItemRm("PT2A", "FP_LOCAL");
    const itemB = await createItemRm("PT2B", "FP_LOCAL");
    const withAllocation = await createWorkOrder(itemA.id, 80, { period: { month: 1, year: YEAR } });
    const without = await createWorkOrder(itemB.id, 40, { period: { month: 1, year: YEAR } });
    await setRecommendationStage(unitOf(1), "REVISION_REQUIRED", { allocations: [{ workOrderId: withAllocation.id, poItemId: await emptyLine(itemA.id, 60), allocatedQty: 60 }] });

    const data = await read(1);

    expect(data.items.map((row) => row.work_order_id)).toEqual([withAllocation.id]);
    expect(data.items.map((row) => row.work_order_id)).not.toContain(without.id);
    expect(data.items[0]).toMatchObject({ status: "DRAFT", quantity: 80, allocated_qty: 60, remaining_qty: 20 });
  });

  test("Given a DRAFT WO whose only allocation is fully cancelled, then it is listed with allocated_qty 0", async () => {
    const item = await createItemRm("PT3", "FP_LOCAL");
    const wo = await createWorkOrder(item.id, 80, { period: { month: 2, year: YEAR } });
    await setRecommendationStage(unitOf(2), "REVISION_REQUIRED", { allocations: [{ workOrderId: wo.id, poItemId: await emptyLine(item.id, 60), allocatedQty: 60, cancelledQty: 60 }] });

    const data = await read(2);

    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({ work_order_id: wo.id, allocated_qty: 0, remaining_qty: 80 });
  });

  test("Given a unit with no WO in scope, then the read gives an empty page and a zero summary", async () => {
    const item = await createItemRm("PT4", "FP_LOCAL");
    await createWorkOrder(item.id, 10, { period: { month: 3, year: YEAR } });

    const data = await read(3);

    expect(data).toMatchObject({ items: [], total: 0, summary: { wo_count: 0, fully_allocated_count: 0, open_count: 0 } });
  });
});

describe("listUnitPurchaseTotals: the sums, the summary, and the order", () => {
  test("allocated_qty is the sum of (allocated − cancelled) over every allocation; remaining_qty is never below 0; the summary counts", async () => {
    const itemA = await createItemRm("PT5A", "FP_LOCAL");
    const itemB = await createItemRm("PT5B", "FP_LOCAL");
    const itemC = await createItemRm("PT5C", "FP_LOCAL");
    const period = { month: 4, year: YEAR };
    const partial = await createWorkOrder(itemA.id, 100, { period, status: "APPROVED" });
    const over = await createWorkOrder(itemB.id, 50, { period, status: "APPROVED" });
    const open = await createWorkOrder(itemC.id, 70, { period, status: "APPROVED" });
    await allocate(itemA.id, partial.id, 40, 10);
    await allocate(itemA.id, partial.id, 20);
    await allocate(itemB.id, over.id, 80);

    const data = await read(4);

    const byId = new Map(data.items.map((row) => [row.work_order_id, row]));
    expect(byId.get(partial.id)).toMatchObject({ quantity: 100, allocated_qty: 50, remaining_qty: 50 });
    expect(byId.get(over.id)).toMatchObject({ quantity: 50, allocated_qty: 80, remaining_qty: 0 });
    expect(byId.get(open.id)).toMatchObject({ quantity: 70, allocated_qty: 0, remaining_qty: 70 });
    expect(data.items.every((row) => row.unit_name.length > 0)).toBe(true);
    expect(data.summary).toEqual({ wo_count: 3, fully_allocated_count: 1, open_count: 2 });
  });

  test("order is sku asc then work_order_id asc; a page keeps the whole summary and the total", async () => {
    const itemB = await createItemRm("PT6B", "FP_LOCAL");
    const itemA1 = await createItemRm("PT6A1", "FP_LOCAL");
    const itemA2 = await createItemRm("PT6A2", "FP_LOCAL");
    const period = { month: 5, year: YEAR };
    // One General WO per item and period: the order is by SKU, so the three SKUs sort PT6A1 < PT6A2 < PT6B.
    const b = await createWorkOrder(itemB.id, 10, { period, status: "APPROVED" });
    const a2 = await createWorkOrder(itemA2.id, 20, { period, status: "APPROVED" });
    const a1 = await createWorkOrder(itemA1.id, 10, { period, status: "APPROVED" });

    const all = await read(5);
    const first = await read(5, { page: "1", take: "2" });
    const second = await read(5, { page: "2", take: "2" });

    expect(all.items.map((row) => row.work_order_id)).toEqual([a1.id, a2.id, b.id]);
    expect(first.items.map((row) => row.work_order_id)).toEqual([a1.id, a2.id]);
    expect(second.items.map((row) => row.work_order_id)).toEqual([b.id]);
    expect([first.total, second.total, second.summary.wo_count]).toEqual([3, 3, 3]);
  });

  test("a legacy unit gives the same rows as a unit of the new flow", async () => {
    const item = await createItemRm("PT7", "FP_LOCAL");
    const period = { month: 6, year: YEAR };
    const wo = await createWorkOrder(item.id, 10, { period, status: "APPROVED" });
    const before = await read(6);
    await markLegacyUnits([unitOf(6)]);

    const after = await read(6);

    expect(after.items.map((row) => row.work_order_id)).toEqual([wo.id]);
    expect(after).toEqual(before);
  });
});

describe("listUnitPurchaseTotals: the WO set equals the Kandidat WO read (N9)", () => {
  useApprovalRelease();

  test("Given APPROVED, allocated DRAFT, and plain DRAFT WOs of one unit, then both reads name the same WO ids", async () => {
    const period = { month: 7, year: YEAR };
    const itemA = await createItemRm("PT8A", "FP_LOCAL");
    const itemB = await createItemRm("PT8B", "FP_LOCAL");
    const itemC = await createItemRm("PT8C", "FP_LOCAL");
    await createWorkOrder(itemA.id, 10, { period, status: "APPROVED" });
    const allocated = await createWorkOrder(itemB.id, 80, { period });
    await createWorkOrder(itemC.id, 40, { period });
    await setRecommendationStage(unitOf(7), "REVISION_REQUIRED", { allocations: [{ workOrderId: allocated.id, poItemId: await emptyLine(itemB.id, 60), allocatedQty: 60 }] });

    const totals = await read(7);
    const candidates = await listCandidates("LOCAL", period, actor);

    expect(totals.items.length).toBe(2);
    expect(totals.items.map((row) => row.work_order_id).sort()).toEqual(candidates.map((row) => row.work_order_id).sort());
  });
});
