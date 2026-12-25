import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { findLegacyUnitKeys, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { unitKeyOf, unitsOfWorkOrders } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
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
