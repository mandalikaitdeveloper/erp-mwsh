import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadUnitContent, loadUnitContents, unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { computeUnitStage, computeUnitStages } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { cleanupProdev, createRmItem } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { ACTOR, OTHER_MONTH, PERIOD, cleanupSignOff, createItemRm, createRm, createWorkOrder, releaseUnitsOf, setCorrection, submitUnitsOf } from "./sign-off.fixtures.js";

// BR9, BR27: the batch readers give the same content, fingerprint, and stage as a read of each unit alone.
async function cleanup() {
  await cleanupSignOff();
  await cleanupProdev();
}
beforeEach(cleanup);
afterAll(cleanup);

describe("batched unit content and stage", () => {
  test("loadUnitContents equals loadUnitContent for each unit, across the three scopes and two periods", async () => {
    const ffo = await createRm("BAT1", "FFO");
    const local = await createRm("BAT2", "FP_LOCAL");
    await createWorkOrder(ffo.id, 10);
    await createWorkOrder(ffo.id, 11, { period: OTHER_MONTH });
    await createWorkOrder(local.id, 20);
    await createWorkOrder((await createItemRm("BAT2D", "FP_LOCAL")).id, 30, { source: "DISCONTINUE" });
    await setCorrection(ffo.id, 5, "tidak dihitung");
    const component = await createRmItem("bat3");
    const { projection } = await seedProjection("Bat3", [{ key: "BAT3", bom: [{ component, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
    await prisma.prodevRecommendationCorrection.create({
      data: { projection_id: projection.id, item_id: component.id, item_type: "RM", quantity: new Prisma.Decimal(9), reason: "r", created_by: ACTOR },
    });
    const units: SignOffUnit[] = [
      { scope: "RM_GROUP", group: "FFO", ...PERIOD },
      { scope: "RM_GROUP", group: "FFO", ...OTHER_MONTH },
      { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD },
      { scope: "RM_GROUP", group: "FP_IMPORT", ...PERIOD },
      { scope: "DISCONTINUE", ...PERIOD },
      { scope: "DISCONTINUE", ...OTHER_MONTH },
      { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year },
      { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month + 1, year: LAUNCH.year },
    ];

    const batch = await loadUnitContents(prisma, units);

    expect(batch.size).toBe(units.length);
    for (const unit of units) expect(batch.get(unitKeyOf(unit))).toEqual(await loadUnitContent(prisma, unit));
    expect(batch.get(unitKeyOf(units[6]!))!.workOrderIds).toHaveLength(1);
  });

  test("computeUnitStages equals computeUnitStage for DRAFT, DIAJUKAN, and DIRILIS units", async () => {
    const ffo = await createItemRm("BAT4", "FFO");
    const local = await createItemRm("BAT5", "FP_LOCAL");
    const imported = await createItemRm("BAT6", "FP_IMPORT");
    const wos = [await createWorkOrder(ffo.id, 10), await createWorkOrder(local.id, 20), await createWorkOrder(imported.id, 30)];
    await submitUnitsOf([wos[0]!.id]);
    await releaseUnitsOf([wos[1]!.id]);
    const units: SignOffUnit[] = [
      { scope: "RM_GROUP", group: "FFO", ...PERIOD },
      { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD },
      { scope: "RM_GROUP", group: "FP_IMPORT", ...PERIOD },
    ];

    const batch = await computeUnitStages(prisma, units);

    expect(units.map((unit) => batch.get(unitKeyOf(unit))?.stage)).toEqual(["DIAJUKAN", "DIRILIS", "DRAFT"]);
    for (const unit of units) expect(batch.get(unitKeyOf(unit))).toEqual(await computeUnitStage(prisma, unit));
  });
});
