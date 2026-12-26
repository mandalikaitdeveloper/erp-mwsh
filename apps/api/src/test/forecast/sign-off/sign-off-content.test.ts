import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
  correctionTuple,
  fingerprintOf,
  loadUnitContent,
  workOrderTuple,
  type SignOffUnit,
} from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { resetWorkOrder, saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { cleanupProdev, createRmItem } from "../../prodev/prodev.fixtures.js";
import { createLegacyRm, createLegacyWorkOrder } from "../../fixtures/legacy-rows.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import {
  ACTOR, OTHER_MONTH, PERIOD, approve, cleanupSignOff, clearCorrection, createExcludedItem, createItemRm, deleteRm, createSigner, createWorkOrder, setCorrection, setPreferred, setQuantity,
} from "./sign-off.fixtures.js";

const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const IMPORT: SignOffUnit = { scope: "RM_GROUP", group: "FP_IMPORT", ...PERIOD };
const DISCONTINUE: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };

async function cleanup() {
  await cleanupSignOff();
  await cleanupProdev();
}
beforeEach(cleanup);
afterAll(cleanup);

const fingerprint = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;

describe("fingerprint tuples (flow.md → Unit content and fingerprint)", () => {
  test("gives a 64 char lowercase hex digest", () => {
    expect(fingerprintOf([workOrderTuple(1, "rm-1", 100)])).toMatch(/^[0-9a-f]{64}$/);
  });

  test("does not depend on the order of the tuples", () => {
    const a = workOrderTuple(1, "rm-1", 100);
    const b = workOrderTuple(2, "rm-2", 5);
    const c = correctionTuple("rm-1", 50, "A");

    expect(fingerprintOf([a, b, c])).toBe(fingerprintOf([c, b, a]));
  });

  test("writes a quantity with two decimals, so 100 and 100.00 give one digest", () => {
    expect(fingerprintOf([workOrderTuple(1, "rm-1", 100)])).toBe(fingerprintOf([workOrderTuple(1, "rm-1", new Prisma.Decimal("100.00"))]));
  });

  test("keeps a null apart from the text 'null' and one field apart from the next", () => {
    expect(fingerprintOf([correctionTuple("rm-1", null, null)])).not.toBe(fingerprintOf([correctionTuple("rm-1", null, "null")]));
    expect(fingerprintOf([correctionTuple("rm-1", 1, "a")])).not.toBe(fingerprintOf([correctionTuple("rm-1", 1, "a\",\"b")]));
    expect(fingerprintOf([workOrderTuple(1, "rm-1", 1)])).not.toBe(fingerprintOf([workOrderTuple(2, "rm-1", 1)]));
  });

  test("changes with the quantity, the reason, and the WO id", () => {
    const base = fingerprintOf([workOrderTuple(1, "rm-1", 100), correctionTuple("rm-1", 50, "A")]);

    expect(fingerprintOf([workOrderTuple(1, "rm-1", 120), correctionTuple("rm-1", 50, "A")])).not.toBe(base);
    expect(fingerprintOf([workOrderTuple(1, "rm-1", 100), correctionTuple("rm-1", 50, "B")])).not.toBe(base);
  });
});

describe("RM_GROUP content (BR2, BR9, N3)", () => {
  test("counts the General WOs of the unit group and month only", async () => {
    const ffo = await createItemRm("FFO1", "FFO");
    const local = await createItemRm("LOC1", "FP_LOCAL");
    const imp = await createItemRm("IMP1", "FP_IMPORT");
    const wo = await createWorkOrder(ffo.id, 10);
    await createWorkOrder(local.id, 20);
    await createWorkOrder(imp.id, 30);
    await createWorkOrder(ffo.id, 40, { period: OTHER_MONTH });

    const content = await loadUnitContent(prisma, FFO);

    expect(content.workOrderIds).toEqual([wo.id]);
  });

  test("an item with no preferred supplier follows the category fallback, and a hidden item counts (BR9)", async () => {
    const none = await createItemRm("NONE1", "NONE");
    const hidden = await createItemRm("HID1", "FFO");
    const noneWo = await createWorkOrder(none.id, 10);
    const hiddenWo = await createWorkOrder(hidden.id, 10);
    await prisma.rMPlanningVisibility.create({ data: { item_id: hidden.id, item_type: "RM", ...PERIOD, hidden_by: ACTOR } });

    try {
      expect((await loadUnitContent(prisma, IMPORT)).workOrderIds).toEqual([noneWo.id]);
      expect((await loadUnitContent(prisma, FFO)).workOrderIds).toEqual([hiddenWo.id]);
      expect((await loadUnitContent(prisma, LOCAL)).workOrderIds).toEqual([]);
    } finally {
      await prisma.rMPlanningVisibility.deleteMany({ where: { item_id: hidden.id } });
    }
  });

  test("ignores Discontinue WOs of the same month", async () => {
    const ffo = await createItemRm("FFO2", "FFO");
    const general = await createWorkOrder(ffo.id, 10);
    await createWorkOrder((await createItemRm("FFO2D", "FFO")).id, 99, { source: "DISCONTINUE" });

    expect((await loadUnitContent(prisma, FFO)).workOrderIds).toEqual([general.id]);
  });

  test("AC14: a quantity change moves the fingerprint, and the old quantity brings it back", async () => {
    const ffo = await createItemRm("FFO3", "FFO");
    const wo = await createWorkOrder(ffo.id, 100);
    const signed = await fingerprint(FFO);

    await setQuantity(wo.id, 120);
    const changed = await fingerprint(FFO);
    await setQuantity(wo.id, 100);
    const restored = await fingerprint(FFO);

    expect(changed).not.toBe(signed);
    expect(restored).toBe(signed);
  });

  test("AC14: the save service of the WO moves the fingerprint", async () => {
    const ffo = await createItemRm("FFO4", "FFO");
    const wo = await createWorkOrder(ffo.id, 100);
    const signed = await fingerprint(FFO);

    await saveWorkOrder({ item_id: ffo.id, ...PERIOD, work_order_quantity: 120, expected_work_order_id: wo.id, expected_version: wo.version }, ACTOR);

    expect(await fingerprint(FFO)).not.toBe(signed);
  });

  test("AC15: create, reset, and delete of a WO each move the fingerprint", async () => {
    const ffo = await createItemRm("FFO5", "FFO");
    const other = await createItemRm("FFO6", "FFO");
    const kept = await createWorkOrder(ffo.id, 100);
    const f0 = await fingerprint(FFO);

    const created = await saveWorkOrder({ item_id: other.id, ...PERIOD, work_order_quantity: 5, expected_work_order_id: null, expected_version: 0 }, ACTOR);
    const f1 = await fingerprint(FFO);
    if (created.id === undefined || created.version === undefined) throw new Error("the save returned no WO id");
    await resetWorkOrder(other.id, PERIOD.month, PERIOD.year, created.id, created.version, ACTOR);
    const f2 = await fingerprint(FFO);
    await prisma.rMWorkOrder.delete({ where: { id: kept.id } });
    const f3 = await fingerprint(FFO);

    expect(f1).not.toBe(f0);
    expect(f2).toBe(f0);
    expect(f3).not.toBe(f0);
  });

  test("A7, BR29: an RM correction saved, changed, or cleared leaves the RM_GROUP fingerprint unchanged", async () => {
    const ffo = await createItemRm("FFO7", "FFO");
    await createWorkOrder(ffo.id, 100);
    const f0 = await fingerprint(FFO);

    await setCorrection(ffo.id, 50, "A", OTHER_MONTH);
    await setCorrection(ffo.id, 50, "A");
    const saved = await fingerprint(FFO);
    await setCorrection(ffo.id, 50, "B");
    const reasonChanged = await fingerprint(FFO);
    await clearCorrection(ffo.id);
    const cleared = await fingerprint(FFO);

    expect([saved, reasonChanged, cleared]).toEqual([f0, f0, f0]);
  });

  test("AC16: an approval does not move the fingerprint", async () => {
    const ffo = await createItemRm("FFO9", "FFO");
    const wo = await createWorkOrder(ffo.id, 100);
    const approver = await createSigner("Approver", { signature: true });
    const signed = await fingerprint(FFO);

    await approve(wo.id, approver);

    expect(await fingerprint(FFO)).toBe(signed);
  });

  test("AC17: a change of another month does not move the fingerprint", async () => {
    const ffo = await createItemRm("FFO10", "FFO");
    await createWorkOrder(ffo.id, 100);
    const december = await createWorkOrder(ffo.id, 5, { period: OTHER_MONTH });
    const signed = await fingerprint(FFO);

    await setQuantity(december.id, 7);

    expect(await fingerprint(FFO)).toBe(signed);
  });

  test("AC30: a new preferred supplier moves the RM from one unit to the other and changes both fingerprints", async () => {
    const rm = await createItemRm("MOV1", "FP_LOCAL");
    await createWorkOrder(rm.id, 100);
    const localBefore = await fingerprint(LOCAL);
    const importBefore = await fingerprint(IMPORT);

    await setPreferred(rm.id, "FP_IMPORT");

    expect(await fingerprint(LOCAL)).not.toBe(localBefore);
    expect(await fingerprint(IMPORT)).not.toBe(importBefore);
    expect((await loadUnitContent(prisma, IMPORT)).workOrderIds).toHaveLength(1);
    expect((await loadUnitContent(prisma, LOCAL)).workOrderIds).toHaveLength(0);
  });

  test("F2: a WO and a correction of a deleted item are not in the unit", async () => {
    const shown = await createItemRm("SHOWN1", "FFO");
    const gone = await createItemRm("GONE1", "FFO");
    const shownWo = await createWorkOrder(shown.id, 10);
    const before = await fingerprint(FFO);
    const goneWo = await createWorkOrder(gone.id, 20);
    await setCorrection(gone.id, 5, "x");
    expect((await loadUnitContent(prisma, FFO)).workOrderIds).toEqual([shownWo.id, goneWo.id]);

    await deleteRm(gone.id);

    const content = await loadUnitContent(prisma, FFO);
    expect(content.workOrderIds).toEqual([shownWo.id]);
    expect(content.fingerprint).toBe(before);
  });

  test("F2: a WO and a correction of an item with an excluded SKU are not in the unit", async () => {
    const shown = await createItemRm("SHOWN2", "FP_IMPORT");
    const shownWo = await createWorkOrder(shown.id, 10);
    const before = await fingerprint(IMPORT);
    const excluded = await createExcludedItem();

    await createWorkOrder(excluded.id, 20);
    await setCorrection(excluded.id, 5, "x");

    const content = await loadUnitContent(prisma, IMPORT);
    expect(content.workOrderIds).toEqual([shownWo.id]);
    expect(content.fingerprint).toBe(before);
  });

  test("be1 F1: a correction of an RM with no WO in the unit does not change the fingerprint", async () => {
    const withWo = await createItemRm("CORR1", "FFO");
    const noWo = await createItemRm("CORR2", "FFO");
    await createWorkOrder(withWo.id, 100);
    const before = await fingerprint(FFO);

    await setCorrection(noWo.id, 50, "no WO");

    expect(await fingerprint(FFO)).toBe(before);
  });

  test("an empty unit has a stable fingerprint and no WO", async () => {
    const content = await loadUnitContent(prisma, FFO);

    expect(content.workOrderIds).toEqual([]);
    expect(content.fingerprint).toBe(fingerprintOf([]));
  });
});

describe("RM_GROUP content covers item Work Orders only (BR3, BR14)", () => {
  // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d): an old rm_id Work Order does not move the fingerprint.
  test("AC5: the fingerprint covers the item Work Order only, an old RM Work Order of the same month does not move it", async () => {
    const item = await createItemRm("AC5I", "FP_LOCAL");
    const old = await createLegacyRm("AC5O");
    const itemWo = await createWorkOrder(item.id, 10);
    // The four-field tuple below is the tuple of a legacy unit (BR20); a new-flow unit adds the Priority (T11).
    await markLegacyUnits([LOCAL]);
    const before = await fingerprint(LOCAL);

    const oldWo = await createLegacyWorkOrder(old.id, 99, PERIOD);
    await setQuantity(oldWo.id, 120);

    const content = await loadUnitContent(prisma, LOCAL);
    expect(content.workOrderIds).toEqual([itemWo.id]);
    expect(content.fingerprint).toBe(before);
    expect(content.fingerprint).toBe(fingerprintOf([workOrderTuple(itemWo.id, item.id, 10)]));
  });

  test("the tuple holds the item id: a change of the item Work Order quantity moves the fingerprint", async () => {
    const item = await createItemRm("AC5T", "FFO");
    const wo = await createWorkOrder(item.id, 10);
    const before = await fingerprint(FFO);

    await setQuantity(wo.id, 11);

    expect(await fingerprint(FFO)).not.toBe(before);
  });

  test("BR17: a Work Order of an excluded SKU is not in the unit", async () => {
    const shown = await createItemRm("AC5S", "FP_IMPORT");
    const shownWo = await createWorkOrder(shown.id, 10);
    const excluded = await createExcludedItem();
    await createWorkOrder(excluded.id, 20);

    expect((await loadUnitContent(prisma, IMPORT)).workOrderIds).toEqual([shownWo.id]);
  });
});

describe("DISCONTINUE content", () => {
  test("counts the Discontinue WOs of the month only, with no corrections", async () => {
    // S9b BR13 (N8): item Work Orders only.
    const item = await createItemRm("DSC1", "FFO");
    const discontinue = await createWorkOrder(item.id, 10, { source: "DISCONTINUE" });
    await createWorkOrder(item.id, 20);
    await createWorkOrder(item.id, 30, { source: "DISCONTINUE", period: OTHER_MONTH });
    const before = await fingerprint(DISCONTINUE);

    await setCorrection(item.id, 5, "x");

    expect((await loadUnitContent(prisma, DISCONTINUE)).workOrderIds).toEqual([discontinue.id]);
    expect(await fingerprint(DISCONTINUE)).toBe(before);
  });
});

describe("PRODEV content", () => {
  test("counts the Projection WOs of the month and the corrections of the Projection for those items", async () => {
    const component = await createRmItem("sg1");
    const componentOther = await createRmItem("sg2");
    const { projection: p1 } = await seedProjection("Sg1", [{ key: "SG1", bom: [{ component, quantity: 1 }] }]);
    const { projection: p2 } = await seedProjection("Sg2", [{ key: "SG2", bom: [{ component: componentOther, quantity: 1 }] }]);
    const wo1 = await createProdevWorkOrder({ itemId: component.id, projectionId: p1.id, quantity: 100 });
    await createProdevWorkOrder({ itemId: componentOther.id, projectionId: p2.id, quantity: 50 });
    await createProdevWorkOrder({ itemId: component.id, projectionId: p1.id, quantity: 7, month: LAUNCH.month + 1 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: p1.id, month: LAUNCH.month, year: LAUNCH.year };
    const unit2: SignOffUnit = { scope: "PRODEV", projectionId: p2.id, month: LAUNCH.month, year: LAUNCH.year };
    const before = await fingerprint(unit);
    const before2 = await fingerprint(unit2);

    await prisma.prodevRecommendationCorrection.create({
      data: { projection_id: p1.id, item_id: component.id, item_type: "RM", quantity: new Prisma.Decimal(9), reason: "r", created_by: ACTOR },
    });
    const withCorrection = await fingerprint(unit);
    await prisma.rMWorkOrder.update({ where: { id: wo1.id }, data: { quantity: new Prisma.Decimal(101) } });

    expect((await loadUnitContent(prisma, unit)).workOrderIds).toEqual([wo1.id]);
    expect(withCorrection).not.toBe(before);
    expect(await fingerprint(unit)).not.toBe(withCorrection);
    expect(await fingerprint(unit2)).toBe(before2);
  });

  test("be1 F1: a correction of an item with no WO of the Projection does not change the fingerprint", async () => {
    const component = await createRmItem("sg3");
    const componentNoWo = await createRmItem("sg4");
    const { projection } = await seedProjection("Sg3", [{ key: "SG3", bom: [{ component, quantity: 1 }, { component: componentNoWo, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year };
    const before = await fingerprint(unit);

    await prisma.prodevRecommendationCorrection.create({
      data: { projection_id: projection.id, item_id: componentNoWo.id, item_type: "RM", quantity: new Prisma.Decimal(9), reason: "r", created_by: ACTOR },
    });

    expect(await fingerprint(unit)).toBe(before);
  });
});
