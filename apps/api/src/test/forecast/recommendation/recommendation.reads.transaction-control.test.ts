import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  RECOMMENDATION_BLOCKER_CAUSE, RecommendationBlockerSchema, ResponseRecommendationPurchaseTotalsSchema, ResponseRecommendationUnitSchema,
  type RecommendationBlockerDTO, type ResponseRecommendationPurchaseTotalsDTO, type ResponseRecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { blockersOf, type BlockerFacts } from "../../../modules/application/forecast/recommendation/recommendation.blockers.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { traceStatements } from "../../fixtures/statements.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { KEY, cleanupT27, countByStatement, dataOf, get, tokenWith, unitUrl } from "./recommendation.fixtures.js";
import { approvedUnit, postRevise, reviseBody, seedWorkOrder, setPoState } from "./recommendation.revise.fixtures.js";

// T43 (be-return-revise): the Recommendation reads after BR11, BR12, and BR14. D17: the open-PO blockers of an APPROVED unit end.
// AC20b: `po_state` LINKED or DRAFT_ADJUST with the PO numbers. AC17: a returned WO is a row with its reason. `revise_impact` of
// GET unit. Every unit sits in 2073.
const YEAR = 2073;
const unitOf = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });
const totalsUrl = (unit: SignOffUnit): string => unitUrl(unit).replace("/unit?", "/unit/purchase-totals?");

let token: string;
const cleanup = async () => {
  await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: "WOSG-" } } } });
  await cleanupT27();
};
beforeAll(async () => {
  await cleanup();
  token = await tokenWith([KEY.read, KEY.submit]);
});
beforeEach(cleanup);
afterAll(cleanup);

const readUnit = async (unit: SignOffUnit): Promise<ResponseRecommendationUnitDTO> => {
  const res = await get(unitUrl(unit), token);
  expect(res.status).toBe(200);
  return ResponseRecommendationUnitSchema.parse(await dataOf(res));
};
const readTotals = async (unit: SignOffUnit): Promise<ResponseRecommendationPurchaseTotalsDTO> => {
  const res = await get(totalsUrl(unit), token);
  expect(res.status).toBe(200);
  return ResponseRecommendationPurchaseTotalsSchema.parse(await dataOf(res));
};
const causesOf = (blockers: readonly RecommendationBlockerDTO[]): string[] => blockers.map((blocker) => blocker.cause);

describe("D17: the open-PO blocker causes end for an APPROVED unit (BR12)", () => {
  useApprovalRelease();

  test("an APPROVED unit with a Draft PO, a PENDING_APPROVAL PO, and an Ordered PO with open quantity gets DRAFT_PO_CREATED only", async () => {
    const unit = unitOf(1);
    const { poLines } = await approvedUnit(unit, {
      quantities: [50, 50, 50], lines: [{ wo: 0, quantity: 50, settled: false }, { wo: 1, quantity: 50, settled: false }, { wo: 2, quantity: 50, settled: false }],
    });
    await setPoState(poLines[1]!.po.id, "PENDING_APPROVAL", "T43-PO-PEND");
    await setPoState(poLines[2]!.po.id, "ORDERED", "T43-PO-ORD");

    const read = await readUnit(unit);

    expect(causesOf(read.blockers)).toEqual(["DRAFT_PO_CREATED"]);
    expect(read.blockers[0]?.pos).toHaveLength(3);
  });

  const baseFacts: BlockerFacts = {
    flow: "RECOMMENDATION", stage: "REVISION_REQUIRED", empty: false, stale: false, legacyFinished: null,
    supplierRows: [{ item_id: "a", sku: "A", name: "A", cause: "NO_PREFERRED_SUPPLIER" }], rateRows: [], periodFinalized: false, pos: [],
  };

  test("a unit of another stage keeps its causes", () => {
    expect(causesOf(blockersOf(baseFacts)).sort()).toEqual(["REVISION_REQUIRED", "SUPPLIER_MISSING"]);
    const waiting = blockersOf({ ...baseFacts, stage: "WAITING_APPROVAL", stale: true });
    expect(causesOf(waiting).sort()).toEqual(["SIGN_OFF_STALE", "SUPPLIER_MISSING", "WAITING_APPROVAL"]);
  });

  test("the three values stay in the shared enum and a stored payload that holds them still parses", () => {
    for (const cause of ["DRAFT_PO_OPEN", "PO_PENDING_APPROVAL", "PO_OPEN_QTY"]) expect(RECOMMENDATION_BLOCKER_CAUSE as readonly string[]).toContain(cause);
    const po = { po_slug: "p", po_number: null, supplier_name: "S", status: "DRAFT", open_qty: 1, item_sku: null, unit_name: null };
    expect(RecommendationBlockerSchema.safeParse({ cause: "DRAFT_PO_OPEN", owners: ["PURCHASE"], action: "DELETE_DRAFT_WITH_REASON", pos: [po] }).success).toBe(true);
    expect(RecommendationBlockerSchema.safeParse({ cause: "PO_PENDING_APPROVAL", owners: ["PURCHASE"], action: "REQUEST_CORRECTION_THEN_DELETE", pos: [{ ...po, status: "PENDING_APPROVAL" }] }).success).toBe(true);
    expect(RecommendationBlockerSchema.safeParse({ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY", pos: [{ ...po, status: "ORDERED" }] }).success).toBe(true);
  });
});

describe("AC20b, BR14: po_state of the purchase-totals rows", () => {
  useApprovalRelease();

  test("WO-010 on an Ordered PO has po_state LINKED with its PO number; WO-011 on a Draft PO has DRAFT_ADJUST", async () => {
    const unit = unitOf(2);
    const { seeded, poLines } = await approvedUnit(unit, { quantities: [100, 100], lines: [{ wo: 0, quantity: 20, settled: false }, { wo: 1, quantity: 100, settled: false }] });
    await setPoState(poLines[0]!.po.id, "ORDERED", "T43-PO-010");

    const data = await readTotals(unit);

    const rowOf = (index: number) => data.items.find((row) => row.work_order_id === seeded[index]!.order.id);
    expect(rowOf(0)).toMatchObject({ po_state: "LINKED", linked_po_numbers: ["T43-PO-010"], returned: null });
    expect(rowOf(1)).toMatchObject({ po_state: "DRAFT_ADJUST", linked_po_numbers: [], returned: null });
  });

  test("a WO without any allocation or return has po_state null and no linked PO", async () => {
    const unit = unitOf(3);
    await approvedUnit(unit, { quantities: [40] });

    const data = await readTotals(unit);

    expect(data.items[0]).toMatchObject({ po_state: null, linked_po_numbers: [], returned: null });
  });
});

describe("AC17, BR11: a returned WO is a row with its reason", () => {
  useApprovalRelease();

  const accountEmail = async (): Promise<{ email: string; name: string }> => {
    const account = await prisma.account.findUniqueOrThrow({ where: { id: TEST_STAFF_ID }, select: { email: true, user: { select: { first_name: true, last_name: true } } } });
    return { email: account.email, name: account.user ? `${account.user.first_name} ${account.user.last_name ?? ""}`.trim() : account.email };
  };
  const changeRow = async (order: { id: number; item_id: string | null }, type: "PO_RETURNED" | "PO_ALLOCATED", createdAt: Date, createdBy: string) =>
    prisma.rMWorkOrderChange.create({
      data: {
        item_id: order.item_id, item_type: "RM", month: 4, year: YEAR, work_order_id: order.id, type, created_at: createdAt, created_by: createdBy,
        ...(type === "PO_RETURNED"
          ? { before: { po_slug: "t43-po", po_label: "PO-T43-001", quantity: "60" }, after: { quantity: "0" }, reason: "Qty berubah" }
          : { before: undefined, after: { po_slug: "t43-po", allocated_qty: 60 } }),
      },
    });

  test("a DRAFT WO with no allocation and a PO_RETURNED row is a row with RETURNED and the returned object", async () => {
    const unit = unitOf(4);
    const { order } = await seedWorkOrder(unit, 60);
    const actor = await accountEmail();
    const at = new Date(Date.now() + 60_000);
    await changeRow(order, "PO_RETURNED", at, actor.email);

    const data = await readTotals(unit);

    expect(data.items.map((row) => row.work_order_id)).toEqual([order.id]);
    expect(data.items[0]).toMatchObject({ status: "DRAFT", remaining_qty: 60, po_state: "RETURNED", linked_po_numbers: [] });
    expect(data.items[0]?.returned).toMatchObject({ reason: "Qty berubah", actor_name: actor.name, po_label: "PO-T43-001" });
    expect(data.items[0]?.returned?.at.getTime()).toBe(at.getTime());
    expect(data.summary.open_count).toBe(1);
  });

  test("a later PO_ALLOCATED row of the WO ends RETURNED", async () => {
    const unit = unitOf(5);
    const { order } = await seedWorkOrder(unit, 60);
    const actor = await accountEmail();
    await changeRow(order, "PO_RETURNED", new Date(Date.now() + 60_000), actor.email);
    await changeRow(order, "PO_ALLOCATED", new Date(Date.now() + 120_000), actor.email);

    const data = await readTotals(unit);

    expect(data.items.map((row) => row.work_order_id)).not.toContain(order.id);
  });

  test("a PO_ALLOCATED row with the same timestamp as the PO_RETURNED row ends RETURNED (a tie counts as allocated; the ids are uuids)", async () => {
    const unit = unitOf(11);
    const { order } = await seedWorkOrder(unit, 60);
    const actor = await accountEmail();
    const at = new Date(Date.now() + 60_000);
    await changeRow(order, "PO_RETURNED", at, actor.email);
    await changeRow(order, "PO_ALLOCATED", at, actor.email);

    const data = await readTotals(unit);

    expect(data.items.map((row) => row.work_order_id)).not.toContain(order.id);
  });

  test("a returned WO that holds another allocation is not RETURNED", async () => {
    const unit = unitOf(6);
    const { seeded, poLines } = await approvedUnit(unit, { quantities: [100], lines: [{ wo: 0, quantity: 40, settled: false }] });
    const actor = await accountEmail();
    await changeRow(seeded[0]!.order, "PO_RETURNED", new Date(Date.now() + 60_000), actor.email);

    const data = await readTotals(unit);

    expect(poLines).toHaveLength(1);
    expect(data.items[0]).toMatchObject({ po_state: "DRAFT_ADJUST", returned: null });
  });
});

describe("revise_impact of GET unit", () => {
  useApprovalRelease();

  test("an APPROVED unit counts its linked and Draft-PO WOs; the revised unit keeps the counts", async () => {
    const unit = unitOf(7);
    const { approver, poLines } = await approvedUnit(unit, { quantities: [100, 100], lines: [{ wo: 0, quantity: 20, settled: false }, { wo: 1, quantity: 100, settled: false }] });
    await setPoState(poLines[0]!.po.id, "ORDERED", "T43-PO-IMP");

    expect((await readUnit(unit)).revise_impact).toEqual({ linked_work_order_count: 1, draft_adjust_work_order_count: 1 });
    expect((await postRevise(reviseBody(unit, approver.id), token)).status).toBe(200);
    const revising = await readUnit(unit);

    expect(revising.stage).toBe("REVISION_REQUIRED");
    expect(revising.revise_impact).toEqual({ linked_work_order_count: 1, draft_adjust_work_order_count: 1 });
  });

  test("a unit of another stage has revise_impact null", async () => {
    const unit = unitOf(8);
    await seedWorkOrder(unit, 10);

    const read = await readUnit(unit);

    expect(read.stage).toBe("DRAFT");
    expect(read.revise_impact ?? null).toBeNull();
  });
});

describe("D09: one query set for a unit, whatever the number of WOs", () => {
  useApprovalRelease();

  test("GET unit and GET purchase-totals run each statement the same number of times for 1 and for 6 WOs", async () => {
    const one = unitOf(9);
    const many = unitOf(10);
    const lines = (count: number) => Array.from({ length: count }, (_, wo) => ({ wo, quantity: 10, settled: false }));
    const first = await approvedUnit(one, { quantities: [10], lines: lines(1) });
    const second = await approvedUnit(many, { quantities: Array<number>(6).fill(10), lines: lines(6) });
    await setPoState(first.poLines[0]!.po.id, "ORDERED", "T43-PO-D09A");
    await Promise.all(second.poLines.map((line, index) => setPoState(line.po.id, "ORDERED", `T43-PO-D09B${index}`)));

    for (const urlOf of [unitUrl, totalsUrl]) {
      const few = await traceStatements(() => get(urlOf(one), token));
      const lots = await traceStatements(() => get(urlOf(many), token));
      expect([few.result.status, lots.result.status]).toEqual([200, 200]);
      expect(countByStatement(lots.statements)).toEqual(countByStatement(few.statements));
    }
  });
});
