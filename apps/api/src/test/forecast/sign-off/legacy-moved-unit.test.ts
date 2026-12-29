import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resetApprovedWorkOrders, resetApprovedWorkOrdersOfUnits } from "../../../modules/application/forecast/recommendation/recommendation.revise.shared.js";
import { resolveUnitFlows } from "../../../modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { computeRecommendationStates } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { findLegacyUnitKeys, unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { markLegacyUnits, markMovedLegacyUnits } from "../../fixtures/recommendation-units.js";
import { createItemRm } from "./sign-off.fixtures.js";
import { cleanupRecommendationFlow, createFlowWorkOrder } from "./recommendation-flow.fixtures.js";

// T14 (be-legacy): the legacy marker and the reset form of purchase-estimate (README BR11, BR12, R1, D9, D10).
// `moved_at` decides the flow: a legacy row with it set is a new-flow unit (RECOMMENDATION); with it null the unit stays LEGACY.
// Periods are in 2047, far from the periods of the other files.
const ACTOR = "legacy.moved@wosg.test";
const FFO_UNIT = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: 2047 });
const FP_UNIT = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: 2047 });
const DISC_UNIT = (month: number): SignOffUnit => ({ scope: "DISCONTINUE", month, year: 2047 });

async function cleanup() {
  await cleanupRecommendationFlow();
}
beforeEach(cleanup);
afterAll(cleanup);

/** One WO of a new item in the unit. `GENERAL` rows fill an RM_GROUP unit through the preferred supplier kind of the item. */
async function seedWorkOrder(unit: SignOffUnit, suffix: string, status: "DRAFT" | "APPROVED", quantity = 10) {
  if (unit.scope !== "RM_GROUP") {
    const item = await createItemRm(suffix, "NONE");
    return createFlowWorkOrder({ itemId: item.id, quantity, month: unit.month, year: unit.year, source: "DISCONTINUE", status });
  }
  const item = await createItemRm(suffix, unit.group === "FFO" ? "FFO" : "FP_LOCAL");
  return createFlowWorkOrder({ itemId: item.id, quantity, month: unit.month, year: unit.year, source: "GENERAL", status });
}

describe("legacy marker: moved_at decides the flow (R1)", () => {
  test("Given moved_at is null, then the unit is a legacy unit in every reader", async () => {
    const unit = DISC_UNIT(1);
    await seedWorkOrder(unit, "MV1", "DRAFT");
    await markLegacyUnits([unit]);
    const key = unitKeyOf(unit);

    expect((await findLegacyUnitKeys(prisma, [unit])).has(key)).toBe(true);
    expect((await resolveUnitFlows(prisma, [unit])).get(key)?.flow).toBe("LEGACY");
    const state = (await computeRecommendationStates(prisma, [unit])).get(key);
    expect(state?.flow).toBe("LEGACY");
    expect(state?.approvalStage).toBeNull();
  });

  test("Given moved_at is set, then the unit is a unit of the new flow in every reader", async () => {
    const unit = DISC_UNIT(2);
    await seedWorkOrder(unit, "MV2", "DRAFT");
    await markMovedLegacyUnits([unit]);
    const key = unitKeyOf(unit);

    expect((await findLegacyUnitKeys(prisma, [unit])).has(key)).toBe(false);
    expect((await resolveUnitFlows(prisma, [unit])).get(key)).toEqual({ flow: "RECOMMENDATION", finished: false });
    const state = (await computeRecommendationStates(prisma, [unit])).get(key);
    expect(state?.flow).toBe("RECOMMENDATION");
    expect(state?.approvalStage).toBe("DRAFT");
  });

  test("Given a moved unit with no active sign-off and a latest end LEGACY_MOVED, then the stage is DRAFT, not REVISION_REQUIRED (D10)", async () => {
    const unit = DISC_UNIT(3);
    await seedWorkOrder(unit, "MV3", "DRAFT");
    await markMovedLegacyUnits([unit]);
    const signer = { signer_account_id: "legacy-moved", signer_email: ACTOR, signer_name: "Legacy Moved" };
    const shape = { scope: unit.scope, month: unit.month, year: unit.year };
    const ended = { ended_at: new Date(), ended_by: ACTOR, end_reason: "LEGACY_MOVED" as const };
    await prisma.recommendationSignOff.create({ data: { ...shape, fingerprint: "legacy-moved-fp", role: "MAKER", ...signer, ...ended } });

    const state = (await computeRecommendationStates(prisma, [unit])).get(unitKeyOf(unit));
    expect(state?.latest?.end_reason).toBe("LEGACY_MOVED");
    expect(state?.maker).toBeNull();
    expect(state?.approver).toBeNull();
    expect(state?.approvalStage).toBe("DRAFT");
  });
});

describe("resetApprovedWorkOrdersOfUnits (BR11, D9)", () => {
  const seedThreeUnits = async (suffix: string) => {
    const units = [FFO_UNIT(4), FP_UNIT(4), DISC_UNIT(4)];
    const entries = [];
    for (const [index, unit] of units.entries()) {
      const approved = await seedWorkOrder(unit, `${suffix}A${index}`, "APPROVED");
      const draft = await seedWorkOrder(unit, `${suffix}D${index}`, "DRAFT");
      entries.push({ unit, workOrderIds: [approved.id, draft.id], approvedId: approved.id, draftId: draft.id });
    }
    return entries;
  };

  test("resets the APPROVED WOs of three units and writes one RESET row per changed WO with the identity of its own unit", async () => {
    const entries = await seedThreeUnits("RS");

    const changed = await prisma.$transaction((tx) => resetApprovedWorkOrdersOfUnits(tx, entries.map(({ unit, workOrderIds }) => ({ unit, workOrderIds })), ACTOR));

    expect(changed).toBe(3);
    for (const entry of entries) {
      const approved = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: entry.approvedId } });
      expect(approved.status).toBe("DRAFT");
      expect(approved.approved_by).toBeNull();
      expect(approved.exchange_rate_history_id).toBeNull();
      expect(approved.version).toBe(2);
      const rows = await prisma.rMWorkOrderChange.findMany({ where: { work_order_id: { in: [entry.approvedId, entry.draftId] } } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        work_order_id: entry.approvedId, type: "RESET", created_by: ACTOR,
        unit_scope: entry.unit.scope,
        unit_planning_group: entry.unit.scope === "RM_GROUP" ? entry.unit.group : null,
      });
    }
  });

  test("runs the same number of statements for 1 and for 3 units (D09)", async () => {
    const entries = await seedThreeUnits("CT");
    const run = async (list: typeof entries) => {
      let calls = 0;
      await prisma.$transaction((tx) => resetApprovedWorkOrdersOfUnits(countingTx(tx, () => { calls += 1; }), list.map(({ unit, workOrderIds }) => ({ unit, workOrderIds })), ACTOR));
      return calls;
    };
    // The first run resets the WOs of the first unit only; the second run finds them DRAFT and the other two APPROVED.
    const one = await run(entries.slice(0, 1));
    const three = await run(entries);
    expect(three).toBe(one);
  });

  test("the one-unit form keeps its signature and result", async () => {
    const [entry] = await seedThreeUnits("ONE");
    const changed = await prisma.$transaction((tx) => resetApprovedWorkOrders(tx, entry!.unit, entry!.workOrderIds, ACTOR));
    expect(changed).toBe(1);
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: entry!.draftId } })).toBe(0);
  });
});
