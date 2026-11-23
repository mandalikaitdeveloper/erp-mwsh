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
import { cleanupProdev } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { createRm as createProdevRm } from "../../prodev/prodev.fixtures.js";
import {
  ACTOR, OTHER_MONTH, PERIOD, approve, cleanupSignOff, clearCorrection, createExcludedRm, createRm, deleteRm, createSigner, createWorkOrder, setCorrection, setPreferred, setQuantity,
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
    const ffo = await createRm("FFO1", "FFO");
    const local = await createRm("LOC1", "FP_LOCAL");
    const imp = await createRm("IMP1", "FP_IMPORT");
    const wo = await createWorkOrder(ffo.id, 10);
    await createWorkOrder(local.id, 20);
    await createWorkOrder(imp.id, 30);
    await createWorkOrder(ffo.id, 40, { period: OTHER_MONTH });

    const content = await loadUnitContent(prisma, FFO);

    expect(content.workOrderIds).toEqual([wo.id]);
  });

  test("an RM with no preferred supplier follows the category fallback, and a hidden RM counts (BR9)", async () => {
    const none = await createRm("NONE1", "NONE");
    const hidden = await createRm("HID1", "FFO");
    const noneWo = await createWorkOrder(none.id, 10);
    const hiddenWo = await createWorkOrder(hidden.id, 10);
    await prisma.rMPlanningVisibility.create({ data: { rm_id: hidden.id, ...PERIOD, hidden_by: ACTOR } });

    try {
      expect((await loadUnitContent(prisma, IMPORT)).workOrderIds).toEqual([noneWo.id]);
      expect((await loadUnitContent(prisma, FFO)).workOrderIds).toEqual([hiddenWo.id]);
      expect((await loadUnitContent(prisma, LOCAL)).workOrderIds).toEqual([]);
    } finally {
      await prisma.rMPlanningVisibility.deleteMany({ where: { rm_id: hidden.id } });
    }
  });

  test("ignores Discontinue and Prodev WOs of the same RM and month", async () => {
    const ffo = await createRm("FFO2", "FFO");
    const general = await createWorkOrder(ffo.id, 10);
    await createWorkOrder(ffo.id, 99, { source: "DISCONTINUE" });

    expect((await loadUnitContent(prisma, FFO)).workOrderIds).toEqual([general.id]);
  });

  test("AC14: a quantity change moves the fingerprint, and the old quantity brings it back", async () => {
    const ffo = await createRm("FFO3", "FFO");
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
    const ffo = await createRm("FFO4", "FFO");
    const wo = await createWorkOrder(ffo.id, 100);
    const signed = await fingerprint(FFO);

    await saveWorkOrder({ rm_slug: ffo.slug, ...PERIOD, work_order_quantity: 120, expected_work_order_id: wo.id, expected_version: wo.version }, ACTOR);

    expect(await fingerprint(FFO)).not.toBe(signed);
  });

  test("AC15: create, reset, and delete of a WO each move the fingerprint", async () => {
    const ffo = await createRm("FFO5", "FFO");
    const other = await createRm("FFO6", "FFO");
    const kept = await createWorkOrder(ffo.id, 100);
    const f0 = await fingerprint(FFO);

    const created = await saveWorkOrder({ rm_slug: other.slug, ...PERIOD, work_order_quantity: 5, expected_work_order_id: null, expected_version: 0 }, ACTOR);
    const f1 = await fingerprint(FFO);
    if (created.id === undefined || created.version === undefined) throw new Error("the save returned no WO id");
    await resetWorkOrder(other.slug, PERIOD.month, PERIOD.year, created.id, created.version, ACTOR);
    const f2 = await fingerprint(FFO);
    await prisma.rMWorkOrder.delete({ where: { id: kept.id } });
    const f3 = await fingerprint(FFO);

    expect(f1).not.toBe(f0);
    expect(f2).toBe(f0);
    expect(f3).not.toBe(f0);
  });

  test("AC15: a correction saved or cleared moves the fingerprint, and a correction of another month does not", async () => {
    const ffo = await createRm("FFO7", "FFO");
    await createWorkOrder(ffo.id, 100);
    const f0 = await fingerprint(FFO);

    await setCorrection(ffo.id, 50, "A", OTHER_MONTH);
    const otherMonth = await fingerprint(FFO);
    await setCorrection(ffo.id, 50, "A");
    const saved = await fingerprint(FFO);
    await clearCorrection(ffo.id);
    const cleared = await fingerprint(FFO);

    expect(otherMonth).toBe(f0);
    expect(saved).not.toBe(f0);
    expect(cleared).toBe(f0);
  });

  test("AC35: a changed correction reason moves the fingerprint when the quantity stays", async () => {
    const ffo = await createRm("FFO8", "FFO");
    await createWorkOrder(ffo.id, 100);
    await setCorrection(ffo.id, 50, "A");
    const withA = await fingerprint(FFO);

    await setCorrection(ffo.id, 50, "B");

    expect(await fingerprint(FFO)).not.toBe(withA);
  });

  test("AC16: an approval does not move the fingerprint", async () => {
    const ffo = await createRm("FFO9", "FFO");
    const wo = await createWorkOrder(ffo.id, 100);
    const approver = await createSigner("Approver", { signature: true });
    const signed = await fingerprint(FFO);

    await approve(wo.id, approver);

    expect(await fingerprint(FFO)).toBe(signed);
  });

  test("AC17: a change of another month does not move the fingerprint", async () => {
    const ffo = await createRm("FFO10", "FFO");
    await createWorkOrder(ffo.id, 100);
    const december = await createWorkOrder(ffo.id, 5, { period: OTHER_MONTH });
    const signed = await fingerprint(FFO);

    await setQuantity(december.id, 7);

    expect(await fingerprint(FFO)).toBe(signed);
  });

  test("AC30: a new preferred supplier moves the RM from one unit to the other and changes both fingerprints", async () => {
    const rm = await createRm("MOV1", "FP_LOCAL");
    await createWorkOrder(rm.id, 100);
    const localBefore = await fingerprint(LOCAL);
    const importBefore = await fingerprint(IMPORT);

    await setPreferred(rm.id, "FP_IMPORT");

    expect(await fingerprint(LOCAL)).not.toBe(localBefore);
    expect(await fingerprint(IMPORT)).not.toBe(importBefore);
    expect((await loadUnitContent(prisma, IMPORT)).workOrderIds).toHaveLength(1);
    expect((await loadUnitContent(prisma, LOCAL)).workOrderIds).toHaveLength(0);
  });

  test("F2: a WO and a correction of a deleted RM are not in the unit", async () => {
    const shown = await createRm("SHOWN1", "FFO");
    const gone = await createRm("GONE1", "FFO");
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

  test("F2: a WO and a correction of an RM with an excluded barcode are not in the unit", async () => {
    const shown = await createRm("SHOWN2", "FP_IMPORT");
    const shownWo = await createWorkOrder(shown.id, 10);
    const before = await fingerprint(IMPORT);
    const excluded = await createExcludedRm();

    await createWorkOrder(excluded.id, 20);
    await setCorrection(excluded.id, 5, "x");

    const content = await loadUnitContent(prisma, IMPORT);
    expect(content.workOrderIds).toEqual([shownWo.id]);
    expect(content.fingerprint).toBe(before);
  });

  test("be1 F1: a correction of an RM with no WO in the unit does not change the fingerprint", async () => {
    const withWo = await createRm("CORR1", "FFO");
    const noWo = await createRm("CORR2", "FFO");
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

describe("DISCONTINUE content", () => {
  test("counts the Discontinue WOs of the month only, with no corrections", async () => {
    const rm = await createRm("DSC1", "FFO");
    const discontinue = await createWorkOrder(rm.id, 10, { source: "DISCONTINUE" });
    await createWorkOrder(rm.id, 20);
    await createWorkOrder(rm.id, 30, { source: "DISCONTINUE", period: OTHER_MONTH });
    const before = await fingerprint(DISCONTINUE);

    await setCorrection(rm.id, 5, "x");

    expect((await loadUnitContent(prisma, DISCONTINUE)).workOrderIds).toEqual([discontinue.id]);
    expect(await fingerprint(DISCONTINUE)).toBe(before);
  });
});

describe("PRODEV content", () => {
  test("counts the Projection WOs of the month and the corrections of the Projection for those RMs", async () => {
    const rm = await createProdevRm("sg1");
    const rmOther = await createProdevRm("sg2");
    const { projection: p1 } = await seedProjection("Sg1", [{ key: "SG1", bom: [{ rm, quantity: 1 }] }]);
    const { projection: p2 } = await seedProjection("Sg2", [{ key: "SG2", bom: [{ rm: rmOther, quantity: 1 }] }]);
    const wo1 = await createProdevWorkOrder({ rmId: rm.id, projectionId: p1.id, quantity: 100 });
    await createProdevWorkOrder({ rmId: rmOther.id, projectionId: p2.id, quantity: 50 });
    await createProdevWorkOrder({ rmId: rm.id, projectionId: p1.id, quantity: 7, month: LAUNCH.month + 1 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: p1.id, month: LAUNCH.month, year: LAUNCH.year };
    const unit2: SignOffUnit = { scope: "PRODEV", projectionId: p2.id, month: LAUNCH.month, year: LAUNCH.year };
    const before = await fingerprint(unit);
    const before2 = await fingerprint(unit2);

    await prisma.prodevRecommendationCorrection.create({ data: { projection_id: p1.id, rm_id: rm.id, quantity: new Prisma.Decimal(9), reason: "r", created_by: ACTOR } });
    const withCorrection = await fingerprint(unit);
    await prisma.rMWorkOrder.update({ where: { id: wo1.id }, data: { quantity: new Prisma.Decimal(101) } });

    expect((await loadUnitContent(prisma, unit)).workOrderIds).toEqual([wo1.id]);
    expect(withCorrection).not.toBe(before);
    expect(await fingerprint(unit)).not.toBe(withCorrection);
    expect(await fingerprint(unit2)).toBe(before2);
  });

  test("be1 F1: a correction of an RM with no WO of the Projection does not change the fingerprint", async () => {
    const rm = await createProdevRm("sg3");
    const rmNoWo = await createProdevRm("sg4");
    const { projection } = await seedProjection("Sg3", [{ key: "SG3", bom: [{ rm, quantity: 1 }, { rm: rmNoWo, quantity: 1 }] }]);
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 100 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year };
    const before = await fingerprint(unit);

    await prisma.prodevRecommendationCorrection.create({ data: { projection_id: projection.id, rm_id: rmNoWo.id, quantity: new Prisma.Decimal(9), reason: "r", created_by: ACTOR } });

    expect(await fingerprint(unit)).toBe(before);
  });
});
