import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { computeRecommendationState } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { APPROVAL_RELEASED_AT, useApprovalRelease } from "../../fixtures/recommendation-release.js";
import {
  cleanupLegacyUnits, cleanupRecommendationStages, markLegacyUnits, setRecommendationStage, unitShape,
} from "../../fixtures/recommendation-units.js";
import { cleanupPurchaseProdev, createCandidateItem, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { PERIOD, cleanupSignOff, cleanupUnitFixtures, createItemRm, createWorkOrder, markLegacyUnitsOf, submitUnitsOf } from "./sign-off.fixtures.js";
import { REVISION_ALLOCATION_QTY, cancelPoOfLine, discontinueUnit, openQtyOfPoLine, poStatusOfLine, revisionRequiredUnit } from "./recommendation-flow.fixtures.js";

// T10 (be-basis): the shared fixtures of the recommendation approval tracks. Before T11 no service reads the new rows,
// so these tests assert the stored rows of each fixture (N9, N17, N5, BR20).
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const IMPORT: SignOffUnit = { scope: "RM_GROUP", group: "FP_IMPORT", ...PERIOD };
const DISCONTINUE: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };
const WOSG_SIGNER = { accountId: "wosg-stage-maker", email: "stage.maker@wosg.test", name: "Stage Maker" };

async function cleanup() {
  await cleanupRecommendationStages();
  await cleanupUnitFixtures();
  await cleanupSignOff();
  await cleanupPurchaseProdev();
}
beforeEach(cleanup);
afterAll(cleanup);

/**
 * A PO line of an RM item and an APPROVED WO of that item. The line holds no allocation yet: its quantity is `orderedQty`
 * (no manual part), the quantity of the one allocation that the test adds (B1-R1-F4).
 */
async function poLineWithWorkOrder(key: string, orderedQty: number, priority: "PRIORITY" | "NON_PRIORITY" = "NON_PRIORITY") {
  const supplier = await createSupplier(key, "LOCAL");
  const item = await createCandidateItem(key.toUpperCase(), supplier.id);
  const approved = { item_id: item.id, item_type: "RM" as const, status: "APPROVED" as const, approved_by: "fx@test.local", approved_at: new Date(), created_by: "fx@test.local" };
  const wo = await prisma.rMWorkOrder.create({ data: { ...approved, ...PERIOD, quantity: 30, priority } });
  const { item: line } = await createPoLine({ key, supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [], orderedQty });
  return { wo, line };
}

/** A DRAFT WO above 0 in the unit of `unit` (a General WO of an item of the group, or a Discontinue WO): the submit of the unit is reachable. */
async function positiveWorkOrderIn(unit: SignOffUnit, key: string, quantity = 10) {
  const kind = unit.scope === "DISCONTINUE" ? "NONE" : unit.scope === "RM_GROUP" && unit.group !== "TESTER" ? unit.group : null;
  if (kind === null) throw new Error("positiveWorkOrderIn does not build this unit");
  const rm = await createItemRm(key, kind);
  return createWorkOrder(rm.id, quantity, { period: { month: unit.month, year: unit.year }, source: unit.scope === "DISCONTINUE" ? "DISCONTINUE" : "GENERAL" });
}

const releaseValue = async () => (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).approval_released_at;
const legacyRows = (unit: SignOffUnit) => prisma.recommendationLegacyUnit.findMany({ where: unitShape(unit) });
const signOffRows = (unit: SignOffUnit) => prisma.recommendationSignOff.findMany({ where: unitShape(unit), orderBy: { seq: "asc" } });

describe("release fixture (N9)", () => {
  describe("with useApprovalRelease", () => {
    useApprovalRelease();

    test("Given the helper, then approval_released_at holds the release time in the test", async () => {
      expect(await releaseValue()).toEqual(APPROVAL_RELEASED_AT);
    });
  });

  test("Given a test after the helper's describe, then approval_released_at is null again", async () => {
    expect(await releaseValue()).toBeNull();
  });
});

describe("legacy unit fixture (BR20)", () => {
  test("Given two units marked twice, then each has one legacy row, and the cleanup removes them", async () => {
    await markLegacyUnits([LOCAL, DISCONTINUE]);
    await markLegacyUnits([LOCAL]);

    expect(await legacyRows(LOCAL)).toHaveLength(1);
    expect(await legacyRows(DISCONTINUE)).toHaveLength(1);

    await cleanupLegacyUnits();
    expect(await legacyRows(LOCAL)).toHaveLength(0);
    expect(await legacyRows(DISCONTINUE)).toHaveLength(0);
  });

  test("B1-R1-F6: Given a legacy row that exists before markLegacyUnits, then the cleanup keeps it and removes only the rows that the helper created", async () => {
    await prisma.recommendationLegacyUnit.create({ data: unitShape(LOCAL) });
    await markLegacyUnits([LOCAL, DISCONTINUE]);

    await cleanupLegacyUnits();

    expect(await legacyRows(LOCAL)).toHaveLength(1);
    expect(await legacyRows(DISCONTINUE)).toHaveLength(0);
    await prisma.recommendationLegacyUnit.deleteMany({ where: unitShape(LOCAL) });
  });

  test("Given submitUnitsOf, then the unit holds the legacy row and the old MAKER row (the old stage DIAJUKAN)", async () => {
    const rm = await createItemRm("FXL1", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);

    await submitUnitsOf([wo.id]);

    expect(await legacyRows(LOCAL)).toHaveLength(1);
    expect((await signOffRows(LOCAL)).map((row) => [row.role, row.ended_at])).toEqual([["MAKER", null]]);
  });

  test("Given markLegacyUnitsOf on a DRAFT WO, then the unit holds the legacy row and no sign-off row", async () => {
    const rm = await createItemRm("FXL2", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10);

    await markLegacyUnitsOf([wo.id]);

    expect(await legacyRows(LOCAL)).toHaveLength(1);
    expect(await signOffRows(LOCAL)).toHaveLength(0);
  });
});

describe("stage fixtures of a new-flow unit (N17)", () => {
  test("Given a legacy unit with no sign-off row, when the fixture sets DRAFT, then the unit has no legacy row and no sign-off row", async () => {
    await markLegacyUnits([LOCAL]);

    await setRecommendationStage(LOCAL, "DRAFT");

    expect(await legacyRows(LOCAL)).toHaveLength(0);
    expect(await signOffRows(LOCAL)).toHaveLength(0);
  });

  test("B1-R3-F2: Given a legacy unit with an APPROVED WO and no sign-off row, then the DRAFT fixture refuses before it removes the legacy marker", async () => {
    const wo = await positiveWorkOrderIn(LOCAL, "FXS5", 5);
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { status: "APPROVED", approved_by: "fx@test.local", approved_at: new Date() } });
    await markLegacyUnits([LOCAL]);

    await expect(setRecommendationStage(LOCAL, "DRAFT")).rejects.toThrow("DRAFT is not reachable");

    expect(await legacyRows(LOCAL)).toHaveLength(1);
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).toMatchObject({ status: "APPROVED" });
  });

  test("B1-R2-F5: Given an APPROVED unit, then the DRAFT fixture refuses before any write: the rows, the legacy row, and the WO stay", async () => {
    const wo = await positiveWorkOrderIn(LOCAL, "FXS0", 5);
    await setRecommendationStage(LOCAL, "APPROVED");
    const rowsBefore = await signOffRows(LOCAL);

    await expect(setRecommendationStage(LOCAL, "DRAFT")).rejects.toThrow("DRAFT is not reachable");

    expect(await signOffRows(LOCAL)).toEqual(rowsBefore);
    expect(rowsBefore.every((row) => row.ended_at === null)).toBe(true);
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).toMatchObject({ status: "APPROVED" });
  });

  test("Given WAITING_APPROVAL with signed_at and seq, then one active MAKER row holds both values", async () => {
    const signedAt = new Date("2037-07-03T04:05:06.000Z");
    await positiveWorkOrderIn(LOCAL, "FXS1");

    const stage = await setRecommendationStage(LOCAL, "WAITING_APPROVAL", { makerRow: { signedAt, seq: 9_000_000_001n } });

    const rows = await signOffRows(LOCAL);
    expect(rows.map((row) => ({ role: row.role, ended_at: row.ended_at, signed_at: row.signed_at, seq: row.seq }))).toEqual([
      { role: "MAKER", ended_at: null, signed_at: signedAt, seq: 9_000_000_001n },
    ]);
    expect(stage.maker?.id).toBe(rows[0]!.id);
    expect(stage.approver).toBeNull();
  });

  test("Given APPROVED, then an active MAKER row and an active APPROVER row that links it, with the greater seq", async () => {
    await positiveWorkOrderIn(LOCAL, "FXS2");
    const stage = await setRecommendationStage(LOCAL, "APPROVED", { maker: WOSG_SIGNER });

    const [maker, approver] = await signOffRows(LOCAL);
    expect(maker).toMatchObject({ role: "MAKER", ended_at: null, signer_email: WOSG_SIGNER.email, maker_sign_off_id: null });
    expect(approver).toMatchObject({ role: "APPROVER", ended_at: null, is_empty_confirmation: false, maker_sign_off_id: maker!.id });
    expect(approver!.seq > maker!.seq).toBe(true);
    expect(stage.approver?.id).toBe(approver!.id);
  });

  test("Given CONFIRMED_EMPTY, then one active APPROVER row with is_empty_confirmation and no maker link", async () => {
    await setRecommendationStage(IMPORT, "CONFIRMED_EMPTY");

    const rows = await signOffRows(IMPORT);
    expect(rows.map((row) => ({ role: row.role, ended_at: row.ended_at, empty: row.is_empty_confirmation, maker: row.maker_sign_off_id }))).toEqual([
      { role: "APPROVER", ended_at: null, empty: true, maker: null },
    ]);
  });

  test("Given REVISION_REQUIRED, then both rows end with REVISED, the WO is DRAFT, and it holds an allocation of the APPROVER row", async () => {
    const { wo, line } = await poLineWithWorkOrder("fxrev", 20, "PRIORITY");
    // B1-R2-F4: a revise needs open quantity 0 on the linked line (BR15). The line is settled as cancelled; the production reader says so.
    await cancelPoOfLine(line.id, 20);
    expect(await openQtyOfPoLine(line.id)).toBe(0);
    expect(await poStatusOfLine(line.id)).toBe("CANCELLED");

    const stage = await setRecommendationStage(LOCAL, "REVISION_REQUIRED", { allocations: [{ workOrderId: wo.id, poItemId: line.id, allocatedQty: 20, cancelledQty: 20 }] });

    const [maker, approver] = await signOffRows(LOCAL);
    expect([maker!.end_reason, approver!.end_reason]).toEqual(["REVISED", "REVISED"]);
    expect(maker!.ended_by).not.toBeNull();
    expect(approver!.seq > maker!.seq).toBe(true);
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).toMatchObject({ status: "DRAFT", approved_by: null, approved_at: null });
    const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id } });
    expect(allocations.map((row) => ({ sign_off: row.recommendation_sign_off_id, priority: row.work_order_priority, qty: Number(row.allocated_qty) }))).toEqual([
      { sign_off: approver!.id, priority: "PRIORITY", qty: 20 },
    ]);
    expect(stage.allocations.map((row) => row.id)).toEqual(allocations.map((row) => row.id));
  });

  test("B1-R2-F4: Given revisionRequiredUnit, then its one allocation sits on a line of the same quantity and the coverage reader gives open_qty 0", async () => {
    const unit = discontinueUnit(3, 2073);

    const revised = await revisionRequiredUnit(unit, "fxrru");

    expect(await openQtyOfPoLine(revised.line.id)).toBe(0);
    expect(await poStatusOfLine(revised.line.id)).toBe("CANCELLED");
    expect(Number(revised.allocations[0]!.cancelled_qty)).toBe(REVISION_ALLOCATION_QTY);
    expect(revised.allocations).toHaveLength(1);
    expect(Number(revised.line.ordered_qty)).toBe(REVISION_ALLOCATION_QTY);
    expect(Number(revised.allocations[0]!.allocated_qty)).toBe(REVISION_ALLOCATION_QTY);
    expect((await computeRecommendationState(prisma, unit)).approvalStage).toBe("REVISION_REQUIRED");
  });

  test("Given REVISION_REQUIRED without an allocation, then the fixture refuses", async () => {
    await expect(setRecommendationStage(LOCAL, "REVISION_REQUIRED")).rejects.toThrow("allocation");
  });

  test("B1-R1-F3: Given a unit with no WO above 0, then WAITING_APPROVAL and APPROVED refuse (a submit of it is not reachable)", async () => {
    await expect(setRecommendationStage(LOCAL, "WAITING_APPROVAL")).rejects.toThrow("needs a WO above 0");
    await positiveWorkOrderIn(LOCAL, "FXR1", 0);

    await expect(setRecommendationStage(LOCAL, "APPROVED")).rejects.toThrow("needs a WO above 0");
    expect(await signOffRows(LOCAL)).toHaveLength(0);
  });

  test("B1-R1-F3: Given APPROVED, then every WO above 0 is APPROVED with the approval snapshot, a WO of quantity 0 stays DRAFT, and the unit reads APPROVED", async () => {
    const positive = await positiveWorkOrderIn(DISCONTINUE, "FXR2", 10);
    const zero = await positiveWorkOrderIn(DISCONTINUE, "FXR3", 0);

    const { approver } = await setRecommendationStage(DISCONTINUE, "APPROVED");

    // B1-R2-F3: the snapshot of the WO equals the signer and the time of the APPROVER row.
    const approved = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: positive.id } });
    expect(approved).toMatchObject({ status: "APPROVED", approved_by: approver!.signer_email, approved_by_name: approver!.signer_name });
    expect(approved.approved_at).toEqual(approver!.signed_at);
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: zero.id } })).toMatchObject({ status: "DRAFT", approved_by: null, approved_at: null });
    expect(await computeRecommendationState(prisma, DISCONTINUE)).toMatchObject({ flow: "RECOMMENDATION", approvalStage: "APPROVED" });
  });

  test("B1-R1-F5: Given a unit whose latest row ended with REVISED, then the DRAFT fixture refuses; a new unit and a revoked unit read DRAFT", async () => {
    const { wo, line } = await poLineWithWorkOrder("fxdr", 10);
    await setRecommendationStage(LOCAL, "REVISION_REQUIRED", { allocations: [{ workOrderId: wo.id, poItemId: line.id, allocatedQty: 10 }] });
    expect((await computeRecommendationState(prisma, LOCAL)).approvalStage).toBe("REVISION_REQUIRED");

    await expect(setRecommendationStage(LOCAL, "DRAFT")).rejects.toThrow("DRAFT is not reachable");

    await setRecommendationStage(IMPORT, "DRAFT");
    expect((await computeRecommendationState(prisma, IMPORT)).approvalStage).toBe("DRAFT");
  });

  test("Given every stage fixture, when the cleanup runs, then no row of the fixtures is left", async () => {
    await positiveWorkOrderIn(LOCAL, "FXC1");
    await positiveWorkOrderIn(DISCONTINUE, "FXC2");
    await setRecommendationStage(LOCAL, "APPROVED");
    await setRecommendationStage(IMPORT, "CONFIRMED_EMPTY");
    await setRecommendationStage(DISCONTINUE, "WAITING_APPROVAL");

    await cleanupRecommendationStages();

    expect(await signOffRows(LOCAL)).toHaveLength(0);
    expect(await signOffRows(IMPORT)).toHaveLength(0);
    expect(await signOffRows(DISCONTINUE)).toHaveLength(0);
  });
});

describe("delete order of the fixture cleanups (N5)", () => {
  test("Given @wosg.test sign-off rows held by a unit event and an allocation, then cleanupSignOff deletes them without a Restrict error", async () => {
    const { wo, line } = await poLineWithWorkOrder("fxdel", 5);
    await positiveWorkOrderIn(LOCAL, "FXD1");
    const { approver } = await setRecommendationStage(LOCAL, "APPROVED", { maker: WOSG_SIGNER, approver: { ...WOSG_SIGNER, accountId: "wosg-stage-approver", email: "stage.approver@wosg.test" } });
    await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: wo.id, po_item_id: line.id, allocated_qty: 5, created_by: "fx@test.local", recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" } });
    await prisma.recommendationUnitEvent.create({
      data: { ...unitShape(LOCAL), event_type: "DRAFT_PO_CREATED", actor_email: "fx@test.local", sign_off_id: approver!.id, po_slug: "prdv-t15-po-fxdel", supplier_name: "T15 fxdel" },
    });

    await cleanupSignOff();

    expect(await prisma.recommendationSignOff.count({ where: { signer_email: { endsWith: "@wosg.test" } } })).toBe(0);
    expect(await prisma.recommendationUnitEvent.count({ where: { sign_off_id: approver!.id } })).toBe(0);
    expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: wo.id } })).toBe(0);
    expect(await prisma.purchaseOrderItem.count({ where: { id: line.id } })).toBe(1);
  });
});
