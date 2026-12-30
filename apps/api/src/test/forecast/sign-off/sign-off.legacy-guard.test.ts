import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { resolveUnitFlows } from "../../../modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { createCandidateItem, createPoLine, createSupplier, type PurchaseCategory } from "../../fixtures/legacy-move.fixture.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { cleanupActivity } from "./sign-off.route-helpers.js";
import { cleanupRecommendationFlow, createFlowWorkOrder } from "./recommendation-flow.fixtures.js";

// T13 (be-basis): the finished rule of a legacy unit (README BR27, flow.md → Cutover, Legacy closing). A legacy unit is finished
// when every WO has sum(allocated − cancelled) at least equal to its quantity (an over-allocation counts as full; a WO of
// quantity 0 and a unit without a WO count as finished). `resolveUnitFlows` reads it for the unit read (`legacy_finished`) and
// the allocation gate. The four old sign-off functions that shared this guard were removed (purchase-estimate BR14, L234).
// The General units of this file are in 2049, far from the periods of the other files.

const GENERAL_PERIOD = { month: 3, year: 2049 };
const DISCONTINUE_PERIOD = { month: 4, year: 2049 };

async function cleanup() {
  await cleanupActivity();
  await cleanupRecommendationFlow();
}
beforeEach(cleanup);
afterAll(cleanup);

type Scope = "RM_GROUP" | "PRODEV" | "DISCONTINUE";
type ScopeUnit = { unit: SignOffUnit; itemId: string; supplierId: number; workOrderId: number; key: string };

let keySeq = 0;
const nextKey = (prefix: string) => `${prefix}${(keySeq += 1)}`;

/**
 * One unit of the scope with one APPROVED WO of quantity 10 of a candidate item (a PRDV item with a preferred supplier).
 * A FRAGRANCE supplier puts the General item in the FFO group. No legacy row: the caller marks the unit legacy.
 */
async function seedUnit(scope: Scope, quantity = 10, discontinueMonth = DISCONTINUE_PERIOD.month): Promise<ScopeUnit> {
  const key = nextKey(`lg${scope.slice(0, 2).toLowerCase()}`);
  const category: PurchaseCategory = scope === "RM_GROUP" ? "FRAGRANCE" : "LOCAL";
  const supplier = await createSupplier(key, category);
  const item = await createCandidateItem(key.toUpperCase(), supplier.id);
  if (scope === "PRODEV") {
    const { projection } = await seedProjection(key.toUpperCase(), [{ key: `${key.toUpperCase()}M`, bom: [{ component: item, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: item.id, projectionId: projection.id, quantity, status: "APPROVED" });
    return { unit: { scope: "PRODEV", projectionId: projection.id, ...LAUNCH }, itemId: item.id, supplierId: supplier.id, workOrderId: wo.id, key };
  }
  const period = scope === "RM_GROUP" ? GENERAL_PERIOD : { ...DISCONTINUE_PERIOD, month: discontinueMonth };
  const wo = await createFlowWorkOrder({ itemId: item.id, quantity, ...period, source: scope === "RM_GROUP" ? "GENERAL" : "DISCONTINUE", status: "APPROVED" });
  const unit: SignOffUnit = scope === "RM_GROUP" ? { scope: "RM_GROUP", group: "FFO", ...period } : { scope: "DISCONTINUE", ...period };
  return { unit, itemId: item.id, supplierId: supplier.id, workOrderId: wo.id, key };
}

/** A PO line that allocates `qty` of the WO (and cancels `cancelledQty` of it). */
const allocate = (seeded: ScopeUnit, qty: number, cancelledQty = 0) =>
  createPoLine({ key: nextKey(`${seeded.key}po`), supplierId: seeded.supplierId, currency: "IDR", itemId: seeded.itemId, allocations: [{ workOrderId: seeded.workOrderId, qty, cancelledQty }] });

const activeRows = (unit: SignOffUnit) =>
  prisma.recommendationSignOff.findMany({ where: { scope: unit.scope, month: unit.month, year: unit.year, ended_at: null }, orderBy: { seq: "asc" } });

describe("resolveUnitFlows: the finished rule (BR27)", () => {
  test("Given a partial allocation, then the legacy unit is not finished; given a full one, then it is finished", async () => {
    const seeded = await seedUnit("DISCONTINUE");
    await markLegacyUnits([seeded.unit]);
    await allocate(seeded, 4);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: false });

    await allocate(seeded, 6);
    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: true });
  });

  test("B2-R1-F2: Given a net allocation above the WO quantity (12 of 10), then the legacy unit is finished and no sign-off row exists", async () => {
    const seeded = await seedUnit("DISCONTINUE");
    await markLegacyUnits([seeded.unit]);
    await allocate(seeded, 12);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: true });
    expect(await activeRows(seeded.unit)).toHaveLength(0);
  });

  test("Given an allocation that is fully cancelled, then the quantity is open again and the unit is not finished", async () => {
    const seeded = await seedUnit("DISCONTINUE");
    await markLegacyUnits([seeded.unit]);
    await allocate(seeded, 10, 10);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: false });
  });

  test("Given only a WO of quantity 0, then the legacy unit is finished; a second open WO makes it unfinished", async () => {
    const seeded = await seedUnit("DISCONTINUE", 0);
    await markLegacyUnits([seeded.unit]);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: true });

    const second = await createCandidateItem(`${seeded.key.toUpperCase()}B`, seeded.supplierId);
    await createFlowWorkOrder({ itemId: second.id, quantity: 5, ...DISCONTINUE_PERIOD, source: "DISCONTINUE" });
    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: false });
  });

  test("Given 1 unit and 3 units of one scope, then the read runs the same number of statements (D09), and each unit has its own answer", async () => {
    const units = [await seedUnit("DISCONTINUE", 10, 4), await seedUnit("DISCONTINUE", 10, 5), await seedUnit("DISCONTINUE", 10, 6)];
    await markLegacyUnits(units.slice(0, 2).map((seeded) => seeded.unit));
    await allocate(units[1]!, 10);
    const count = async (list: SignOffUnit[]) => {
      let calls = 0;
      await prisma.$transaction(async (tx) => { await resolveUnitFlows(countingTx(tx, () => { calls += 1; }), list); });
      return calls;
    };

    const flows = await resolveUnitFlows(prisma, units.map((seeded) => seeded.unit));

    expect(units.map((seeded) => flows.get(unitKeyOf(seeded.unit)))).toEqual([
      { flow: "LEGACY", finished: false }, { flow: "LEGACY", finished: true }, { flow: "RECOMMENDATION", finished: false },
    ]);
    expect(await count(units.map((seeded) => seeded.unit))).toBe(await count([units[0]!.unit]));
  });

  test("Given a unit without a WO and a legacy row, then the legacy unit is finished (BR27)", async () => {
    const seeded = await seedUnit("RM_GROUP");
    await prisma.rMWorkOrder.delete({ where: { id: seeded.workOrderId } });
    await markLegacyUnits([seeded.unit]);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: true });
  });
});
