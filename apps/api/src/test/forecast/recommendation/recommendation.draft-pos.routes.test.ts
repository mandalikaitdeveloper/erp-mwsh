import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationDraftPoListSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationDraftPoListDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { traceStatements } from "../../fixtures/statements.js";
import { UNKNOWN_ID, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { discontinueUnit, signLegacyUnit } from "../sign-off/recommendation-flow.fixtures.js";
import {
  BASE, KEY, cleanupT27, codeOf, countByStatement, dataOf, get, legacyFingerprintOf, setPriority, tokenWith, unitUrl,
} from "./recommendation.fixtures.js";

// T28 (be-core): GET /api/app/forecast/recommendation/unit/draft-pos (BR22, AC57, AC15c, PF3, S05, D09). One row per
// allocation of the unit's APPROVER row. The rows come from direct fixtures: the approve writer is in be-approve.
// Every unit of this file sits in 2055, far from the periods of the other files, because a unit covers the whole month.
const YEAR = 2055;
const ffo = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });

let token: string;
beforeAll(async () => {
  await cleanupT27();
  token = await tokenWith([KEY.read]);
});
beforeEach(cleanupT27);
afterAll(cleanupT27);

// The 503 case is in recommendation-guard.routes.test.ts: it runs with the release off.
useApprovalRelease();

const draftPosUrl = (unit: SignOffUnit, extra: Record<string, string> = {}): string => {
  const key = unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE";
  return `${BASE}/unit/draft-pos?${new URLSearchParams({ kind: unit.scope, key, month: String(unit.month), year: String(unit.year), ...extra }).toString()}`;
};

const readDraftPos = async (unit: SignOffUnit, extra: Record<string, string> = {}, bearer = token): Promise<ResponseRecommendationDraftPoListDTO> => {
  const res = await get(draftPosUrl(unit, extra), bearer);
  expect(res.status).toBe(200);
  return ResponseRecommendationDraftPoListSchema.parse(await dataOf(res));
};

type PoSource = "LOCAL" | "IMPORT";

/**
 * An FFO unit with one WO per quantity and one Draft PO line per WO, then the unit in stage APPROVED. The allocation rows
 * carry the APPROVER row and the Priority snapshot, as the approve writes them (BR11, BR12). Returns the unit, the items,
 * the WOs, the PO rows, and the suppliers.
 */
async function approvedUnit(month: number, prefix: string, lines: Array<{ quantity: number; source: PoSource; priority?: "PRIORITY" | "NON_PRIORITY" }>) {
  const unit = ffo(month);
  const items = [];
  const orders = [];
  const pos = [];
  const suppliers = [];
  for (const [index, line] of lines.entries()) {
    const item = await createItemRm(`${prefix}${index}`, "FFO");
    const order = await createWorkOrder(item.id, line.quantity, { period: { month, year: YEAR } });
    const supplier = await createSupplier(`${prefix.toLowerCase()}${index}`, line.source);
    const created = await createPoLine({
      key: `${prefix.toLowerCase()}${index}`, supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: order.id, qty: line.quantity }],
    });
    items.push(item);
    orders.push(order);
    pos.push(created);
    suppliers.push(supplier);
    if (line.priority) await setPriority([order.id], line.priority);
  }
  const { approver } = await setRecommendationStage(unit, "APPROVED");
  for (const [index, created] of pos.entries()) {
    await prisma.pOWorkOrderAllocation.updateMany({
      where: { po_item_id: created.item.id },
      data: { recommendation_sign_off_id: approver!.id, work_order_priority: lines[index]!.priority ?? "NON_PRIORITY" },
    });
  }
  return { unit, items, orders, pos, suppliers, approver: approver! };
}

describe("GET unit/draft-pos: the rows of an APPROVED unit (BR22, AC57)", () => {
  test("AC57 Given an APPROVED unit with 2 Draft POs, then each row shows the WO, the item, the quantity, the Priority snapshot, allocated_qty, the PO fields, and the paged envelope holds the total", async () => {
    const { unit, items, orders, pos, suppliers } = await approvedUnit(1, "T28A", [{ quantity: 10, source: "LOCAL", priority: "PRIORITY" }, { quantity: 20, source: "IMPORT" }]);

    const data = await readDraftPos(unit);

    expect(data).toMatchObject({ total: 2, page: 1, take: 20 });
    expect(data.items).toEqual([
      {
        work_order_id: orders[0]!.id, item_id: items[0]!.id, sku: items[0]!.sku, name: expect.any(String), quantity: 10, work_order_priority: "PRIORITY",
        allocated_qty: 10, po_slug: pos[0]!.po.slug, po_number: null, po_category: "LOCAL", supplier_name: suppliers[0]!.name, po_status: "DRAFT",
      },
      {
        work_order_id: orders[1]!.id, item_id: items[1]!.id, sku: items[1]!.sku, name: expect.any(String), quantity: 20, work_order_priority: "NON_PRIORITY",
        allocated_qty: 20, po_slug: pos[1]!.po.slug, po_number: null, po_category: "IMPORT", supplier_name: suppliers[1]!.name, po_status: "DRAFT",
      },
    ]);
  });

  test("Given take 1, then page 1 and page 2 hold one row each and the total stays 2", async () => {
    const { unit, orders } = await approvedUnit(2, "T28B", [{ quantity: 10, source: "LOCAL" }, { quantity: 20, source: "LOCAL" }]);

    const first = await readDraftPos(unit, { page: "1", take: "1" });
    const second = await readDraftPos(unit, { page: "2", take: "1" });

    expect([first.total, first.page, first.take, second.page]).toEqual([2, 1, 1, 2]);
    expect(first.items.map((row) => row.work_order_id)).toEqual([orders[0]!.id]);
    expect(second.items.map((row) => row.work_order_id)).toEqual([orders[1]!.id]);
  });

  test("Given an ordered PO with a number, then po_number and po_status show it", async () => {
    const { unit, pos } = await approvedUnit(3, "T28C", [{ quantity: 10, source: "LOCAL" }]);
    await prisma.purchaseOrder.update({ where: { id: pos[0]!.po.id }, data: { status: "ORDERED", po_number: "PO-T28-0003" } });

    const data = await readDraftPos(unit);

    expect(data.items[0]).toMatchObject({ po_number: "PO-T28-0003", po_status: "ORDERED" });
  });

  test("AC15c Given a WO that PPIC sets to NON_PRIORITY after the approve, then the row still shows the PRIORITY snapshot of the allocation", async () => {
    const { unit, orders } = await approvedUnit(4, "T28D", [{ quantity: 10, source: "LOCAL", priority: "PRIORITY" }]);
    await setPriority([orders[0]!.id], "NON_PRIORITY");

    const data = await readDraftPos(unit);

    expect(data.items[0]).toMatchObject({ work_order_id: orders[0]!.id, work_order_priority: "PRIORITY" });
  });

  test("Given a unit that PPIC revised (REVISION_REQUIRED), then the allocations of the ended APPROVER row stay in the list", async () => {
    const unit = ffo(5);
    const item = await createItemRm("T28E", "FFO");
    const order = await createWorkOrder(item.id, 10, { period: { month: 5, year: YEAR } });
    const supplier = await createSupplier("t28e", "LOCAL");
    const { item: line, po } = await createPoLine({ key: "t28e", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [], orderedQty: 10 });
    await setRecommendationStage(unit, "REVISION_REQUIRED", { allocations: [{ workOrderId: order.id, poItemId: line.id, allocatedQty: 10, cancelledQty: 10 }] });

    const data = await readDraftPos(unit);

    expect(data.total).toBe(1);
    expect(data.items[0]).toMatchObject({ work_order_id: order.id, allocated_qty: 10, po_slug: po.slug });
  });

  test("Given a PO that was cancelled, then its allocation row still shows with the status CANCELLED", async () => {
    const { unit, pos } = await approvedUnit(6, "T28F", [{ quantity: 10, source: "LOCAL" }]);
    await prisma.purchaseOrder.update({ where: { id: pos[0]!.po.id }, data: { status: "CANCELLED" } });

    const data = await readDraftPos(unit);

    expect(data.items[0]).toMatchObject({ po_status: "CANCELLED" });
  });

  test("Given a DRAFT unit and a CONFIRMED_EMPTY unit, then the list is empty with total 0", async () => {
    const empty = await readDraftPos(ffo(7));
    expect(empty).toMatchObject({ items: [], total: 0 });

    const confirmed = ffo(8);
    await setRecommendationStage(confirmed, "CONFIRMED_EMPTY");
    expect(await readDraftPos(confirmed)).toMatchObject({ items: [], total: 0 });
  });

  test("Given an allocation of another unit in the same month, then it stays out of this list", async () => {
    const { unit } = await approvedUnit(9, "T28G", [{ quantity: 10, source: "LOCAL" }]);
    const other = discontinueUnit(9, YEAR);
    const item = await createItemRm("T28G-OTHER", "NONE");
    const order = await createWorkOrder(item.id, 5, { period: { month: 9, year: YEAR }, source: "DISCONTINUE" });
    const supplier = await createSupplier("t28g-other", "LOCAL");
    await createPoLine({ key: "t28g-other", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: order.id, qty: 5 }] });
    const { approver } = await setRecommendationStage(other, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({ where: { work_order_id: order.id }, data: { recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" } });

    expect((await readDraftPos(unit)).total).toBe(1);
    expect((await readDraftPos(other)).total).toBe(1);
  });
});

describe("GET unit/draft-pos: a legacy unit (PF3, BR20)", () => {
  test("PF3 Given an unfinished legacy unit, then the read answers 200 with no rows", async () => {
    const unit = ffo(10);
    const item = await createItemRm("T28H", "FFO");
    const order = await createWorkOrder(item.id, 30, { period: { month: 10, year: YEAR } });
    await signLegacyUnit(unit, legacyFingerprintOf([{ id: order.id, itemId: item.id, quantity: 30 }]), "DIAJUKAN");

    expect(await readDraftPos(unit)).toMatchObject({ items: [], total: 0 });
  });
});

describe("GET unit/draft-pos: keys, scope, and the 503 guard (S05, AC50, AB10, N9)", () => {
  const LAUNCH_YEAR = 2031;

  test("Given no token, then the answer is 401", async () => {
    expect((await get(draftPosUrl(ffo(1)))).status).toBe(401);
  });

  test("api.md:291 Given a token with none of the read keys, then the answer is 403", async () => {
    expect((await get(draftPosUrl(ffo(1)), await tokenWith([]))).status).toBe(403);
    expect((await get(draftPosUrl(ffo(1)), await tokenWith(["forecast:rm:update"]))).status).toBe(403);
  });

  test("AC50 AB10 Given a token with forecast:rm:read only, then a Prodev Projection that exists and one that does not both answer 403", async () => {
    const rm = await createRmItem("T28P");
    const seeded = await seedProjection("T28 projection", [{ key: "T28PM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: LAUNCH_YEAR });
    const known: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: LAUNCH_YEAR };
    const unknown: SignOffUnit = { scope: "PRODEV", projectionId: UNKNOWN_ID, month: 6, year: LAUNCH_YEAR };

    const knownRes = await get(draftPosUrl(known), token);
    const unknownRes = await get(draftPosUrl(unknown), token);

    expect([knownRes.status, unknownRes.status]).toEqual([403, 403]);
    expect([await codeOf(knownRes), await codeOf(unknownRes)]).toEqual(["FORBIDDEN", "FORBIDDEN"]);
  });

  test("Given a token with prodev:read, then a Projection with a WO answers 200 and an unknown Projection answers 404", async () => {
    const rm = await createRmItem("T28Q");
    const seeded = await seedProjection("T28 projection 2", [{ key: "T28QM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: LAUNCH_YEAR });
    const prodev = await tokenWith([KEY.prodevRead]);

    expect((await get(draftPosUrl({ scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: LAUNCH_YEAR }), prodev)).status).toBe(200);
    expect((await get(draftPosUrl({ scope: "PRODEV", projectionId: UNKNOWN_ID, month: 6, year: LAUNCH_YEAR }), prodev)).status).toBe(404);
    expect((await get(draftPosUrl(ffo(1)), prodev)).status).toBe(403);
  });

  test("Given a bad key for the kind, a bad page, or an unknown field value, then the answer is 400", async () => {
    expect((await get(`${BASE}/unit/draft-pos?kind=RM_GROUP&key=NOPE&month=1&year=${YEAR}`, token)).status).toBe(400);
    expect((await get(draftPosUrl(ffo(1), { page: "0" }), token)).status).toBe(400);
    expect((await get(draftPosUrl(ffo(1), { take: "101" }), token)).status).toBe(400);
  });

  test("Given the draft-pos path, then the route is not shadowed by GET unit or by /:item_id", async () => {
    const res = await get(draftPosUrl(ffo(1)), token);
    expect(res.status).toBe(200);
    expect(await dataOf(res)).toHaveProperty("items");
    expect((await get(unitUrl(ffo(1)), token)).status).toBe(200);
  });
});

describe("C2-R1-F2: the rows of every approval cycle of the unit (BR11, BR16, BR22, AC23, AC23d)", () => {
  /** An FFO unit approved twice. The first approval stamps a Draft PO of 60 kg; the second one stamps `second` (a PO of 20 kg) or nothing. */
  async function twoApprovals(month: number, prefix: string, second: boolean) {
    const unit = ffo(month);
    const first = await createItemRm(`${prefix}A`, "FFO");
    const firstOrder = await createWorkOrder(first.id, 60, { period: { month, year: YEAR } });
    const firstSupplier = await createSupplier(`${prefix.toLowerCase()}a`, "LOCAL");
    const firstPo = await createPoLine({
      key: `${prefix.toLowerCase()}a`, supplierId: firstSupplier.id, currency: "IDR", itemId: first.id, allocations: [{ workOrderId: firstOrder.id, qty: 60 }],
    });
    const cycle1 = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({
      where: { po_item_id: firstPo.item.id }, data: { recommendation_sign_off_id: cycle1.approver!.id, work_order_priority: "PRIORITY" },
    });
    let secondPo: Awaited<ReturnType<typeof createPoLine>> | null = null;
    let secondOrder: Awaited<ReturnType<typeof createWorkOrder>> | null = null;
    if (second) {
      const item = await createItemRm(`${prefix}B`, "FFO");
      secondOrder = await createWorkOrder(item.id, 20, { period: { month, year: YEAR } });
      const supplier = await createSupplier(`${prefix.toLowerCase()}b`, "IMPORT");
      secondPo = await createPoLine({
        key: `${prefix.toLowerCase()}b`, supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: secondOrder.id, qty: 20 }],
      });
    }
    // The second approval ends the rows of the first one (the stage fixture revokes them) and signs again.
    const cycle2 = await setRecommendationStage(unit, "APPROVED");
    if (secondPo) {
      await prisma.pOWorkOrderAllocation.updateMany({
        where: { po_item_id: secondPo.item.id }, data: { recommendation_sign_off_id: cycle2.approver!.id, work_order_priority: "NON_PRIORITY" },
      });
    }
    return { unit, firstOrder, firstPo, secondOrder, secondPo, cycle1, cycle2 };
  }

  test("AC23 Given a second approval that made a new PO of 20 kg while the first PO still holds 60 kg, then the tab lists both POs, each with the Priority of its own allocation", async () => {
    const { unit, firstOrder, firstPo, secondOrder, secondPo } = await twoApprovals(6, "T34F2", true);

    const data = await readDraftPos(unit);

    expect(data.total).toBe(2);
    expect(data.items.map((row) => [row.work_order_id, row.po_slug, row.allocated_qty, row.work_order_priority])).toEqual([
      [firstOrder.id, firstPo.po.slug, 60, "PRIORITY"],
      [secondOrder!.id, secondPo!.po.slug, 20, "NON_PRIORITY"],
    ]);
  });

  test("AC23d Given a second approval with no new PO, then the tab still lists the allocation of the first approval", async () => {
    const { unit, firstOrder, firstPo, cycle1, cycle2 } = await twoApprovals(7, "T34F2D", false);

    const data = await readDraftPos(unit);

    expect(cycle1.approver!.id).not.toBe(cycle2.approver!.id);
    expect(data.items.map((row) => [row.work_order_id, row.po_slug, row.allocated_qty])).toEqual([[firstOrder.id, firstPo.po.slug, 60]]);
  });
});

describe("GET unit/draft-pos: the number of statements does not depend on the rows (D09, R18)", () => {
  test("Given one allocation and then 30 allocations in one unit, then each statement runs the same number of times", async () => {
    const small = await approvedUnit(11, "T28S", [{ quantity: 5, source: "LOCAL" }]);
    const smallTrace = await traceStatements(() => get(draftPosUrl(small.unit), token));
    expect(smallTrace.result.status).toBe(200);

    const big = await approvedUnit(12, "T28T", Array.from({ length: 30 }, (_, index) => ({ quantity: 5 + index, source: index % 2 === 0 ? "LOCAL" as const : "IMPORT" as const })));
    const bigTrace = await traceStatements(() => get(draftPosUrl(big.unit), token));

    expect(bigTrace.result.status).toBe(200);
    expect((await dataOf<ResponseRecommendationDraftPoListDTO>(bigTrace.result)).total).toBe(30);
    expect(countByStatement(bigTrace.statements)).toEqual(countByStatement(smallTrace.statements));
  });
});
