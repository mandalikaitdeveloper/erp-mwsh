import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { findLegacyUnitKeys, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import * as stageShared from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import * as legacyGuard from "../../../../modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { unitKeyOf, unitsOfWorkOrders } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { findVisibleOpenWorkOrders } from "../../../../modules/application/purchase/po/candidates/candidates.units.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import {
  findEligibleOpenWorkOrderIds, findLegacyUnitsWithOpenWorkOrders, type CandidateBucket,
} from "../../../../modules/application/purchase/po/candidates/candidates.open-work-orders.shared.js";
import { cleanupLegacyUnits, markLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { cleanupSignOff, createItemRm, createWorkOrder } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { createRmItem } from "../../../prodev/prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../../../prodev/prodev.seed.js";
import { cleanupPurchaseProdev, createCandidateItem, createSupplier } from "./prodev-source.fixture.js";

// L1-R2-F4 (BR21, BR27, AC27e, AC28d, D09): the flow filter of the legacy read runs in SQL, before the row limit, and no statement
// carries one bind parameter per Work Order. The SQL rule (the unit of a General WO is the group of its item, TESTER by SKU prefix,
// otherwise the group of its one preferred supplier) must agree with `unitsOfWorkOrders` and `findLegacyUnitKeys` of the code.
const EMAIL = "wosg.legscope@wosg.test";
const LOCAL: CandidateBucket = { isFragrance: false, source: "LOCAL" };
const PERIOD = { month: 3, year: 2041 };
const SCOPE = { bucket: LOCAL, ...PERIOD };

async function cleanup() {
  await cleanupLegacyUnits();
  await cleanupPurchaseProdev();
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

/** The reference rule of the code: a WO is eligible when it is in no unit or in a legacy unit. */
async function eligibleByCode(workOrderIds: number[]): Promise<number[]> {
  const refs = await prisma.rMWorkOrder.findMany({
    where: { id: { in: workOrderIds } }, orderBy: { id: "asc" },
    select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
  });
  return prisma.$transaction(async (tx) => {
    const units = await unitsOfWorkOrders(tx, refs);
    const keys = await findLegacyUnitKeys(tx, units.filter((unit): unit is SignOffUnit => unit !== null));
    return refs.filter((_ref, index) => { const unit = units[index]; return !unit || keys.has(unitKeyOf(unit)); }).map((ref) => ref.id).sort((a, b) => a - b);
  });
}
const eligibleBySql = (ids: number[]) =>
  prisma.$transaction(async (tx) => (await findEligibleOpenWorkOrderIds(tx, SCOPE, { offset: 0 })).filter((id) => ids.includes(id)).sort((a, b) => a - b));

/** One WO of every shape of the unit rule, in one bucket and one month. */
async function matrix() {
  const general = await createItemRm("LS1", "FP_LOCAL");
  const tester = await createItemRm("LS2", "FP_LOCAL");
  await prisma.item.update({ where: { id: tester.id }, data: { sku: "KA-LSPAR" } });
  const discontinue = await createItemRm("LS3", "FP_LOCAL");
  const generalWo = await createWorkOrder(general.id, 10, { period: PERIOD });
  const testerWo = await createWorkOrder(tester.id, 10, { period: PERIOD });
  const discontinueWo = await createWorkOrder(discontinue.id, 10, { period: PERIOD, source: "DISCONTINUE" });
  // The Prodev WO: a Projection, and a local item that the bucket reads.
  const supplier = await createSupplier("ls", "LOCAL");
  const prodevItem = await createCandidateItem("LSP", supplier.id);
  const { projection } = await seedProjection("LSP", [{ key: "LSP", bom: [{ component: await createRmItem("ls-bom"), quantity: 1 }] }]);
  const prodevWo = await createProdevWorkOrder({ itemId: prodevItem.id, projectionId: projection.id, quantity: 10, ...PERIOD });
  const units: Record<string, SignOffUnit> = {
    general: { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD },
    tester: { scope: "RM_GROUP", group: "TESTER", ...PERIOD },
    discontinue: { scope: "DISCONTINUE", ...PERIOD },
    prodev: { scope: "PRODEV", projectionId: projection.id, ...PERIOD },
  };
  return { ids: [generalWo.id, testerWo.id, discontinueWo.id, prodevWo.id], units, tester };
}

describe("the SQL unit filter agrees with the unit rules of the code", () => {
  test("for every subset of legacy units over the four shapes, the eligible ids are the same", async () => {
    const { ids, units, tester } = await matrix();
    try {
      const names = ["general", "tester", "discontinue", "prodev"] as const;
      for (let mask = 0; mask < 16; mask += 1) {
        await cleanupLegacyUnits();
        const legacy = names.filter((_name, bit) => (mask >> bit) & 1).map((name) => units[name] as SignOffUnit);
        await markLegacyUnits(legacy);

        const expected = await eligibleByCode(ids);
        const actual = await eligibleBySql(ids);

        expect(actual, `mask ${mask}: ${legacy.map(unitKeyOf).join(", ") || "none"}`).toEqual(expected);
        expect(actual.length).toBe(legacy.length);
      }
    } finally {
      await prisma.item.update({ where: { id: tester.id }, data: { sku: "WOSG-LS2" } });
    }
  }, 120_000);

  // R4-F2 (D09): the stage reader binds four parameters per Prodev unit, and the content read five per unit in the legacy-key read. A category and
  // month with thousands of Projections must not go to those reads in one call, so the units go in batches of `unitBatchSize` (default 1000).
  test("the unit stages and the unit closing are read in batches, and the batches give the same result as one read", async () => {
    const { units, tester } = await matrix();
    try {
      await markLegacyUnits(Object.values(units));
      const system: RequestUser = { id: "system", role: "staff", perms: [], email: EMAIL, is_system: true };
      const read = (unitBatchSize?: number) => prisma.$transaction((tx) => findVisibleOpenWorkOrders(tx, SCOPE, system, { unitBatchSize }));
      const states = spyOn(stageShared, "computeRecommendationStates");
      const flows = spyOn(legacyGuard, "resolveUnitFlows");
      let whole: Awaited<ReturnType<typeof read>>;
      let batched: Awaited<ReturnType<typeof read>>;
      let counts: { states: number; flows: number };
      try {
        whole = await read();
        states.mockClear();
        flows.mockClear();
        batched = await read(1);
        counts = { states: states.mock.calls.length, flows: flows.mock.calls.length };
      } finally {
        states.mockRestore();
        flows.mockRestore();
      }

      expect(whole.units).toHaveLength(4);
      expect(batched.units).toEqual(whole.units);
      expect(batched.visibleIds).toEqual(whole.visibleIds);
      // Four units, one unit per batch: four reads of the stages and four reads of the closing. One read of each for the whole set.
      expect(counts).toEqual({ states: 4, flows: 4 });
    } finally {
      await prisma.item.update({ where: { id: tester.id }, data: { sku: "WOSG-LS2" } });
    }
  }, 120_000);

  test("the unit query names exactly the legacy units that have an open WO in the bucket and month (R3-F1)", async () => {
    const { units, tester } = await matrix();
    try {
      const names = () => prisma.$transaction(async (tx) => (await findLegacyUnitsWithOpenWorkOrders(tx, SCOPE)).map((identity) => unitKeyOf({ ...identity, month: PERIOD.month, year: PERIOD.year })).sort());

      expect(await names()).toEqual([]);
      await markLegacyUnits([units.prodev as SignOffUnit, units.tester as SignOffUnit, units.discontinue as SignOffUnit]);
      expect(await names()).toEqual([units.discontinue, units.prodev, units.tester].map((unit) => unitKeyOf(unit as SignOffUnit)).sort());
      await cleanupLegacyUnits();
      await markLegacyUnits([{ scope: "DISCONTINUE", month: PERIOD.month + 1, year: PERIOD.year }, units.general as SignOffUnit]);
      expect(await names()).toEqual([unitKeyOf(units.general as SignOffUnit)]);
    } finally {
      await prisma.item.update({ where: { id: tester.id }, data: { sku: "WOSG-LS2" } });
    }
  }, 120_000);
});
