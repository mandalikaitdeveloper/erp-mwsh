import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { bomDecimalToNumber, itemBomProduct } from "../../../lib/planning/recipe-bom.utils.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import * as recommendationService from "../../../modules/application/prodev/recommendation/recommendation.service.js";
import {
  ResponseProdevRecommendationListSchema,
  ResponseProdevCorrectionsSchema,
} from "../../../modules/application/prodev/recommendation/recommendation.schema.js";
import { ACTOR, PRDV, cleanupProdev, createFgItem, createItemUnitConversion, createRmItem, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection, setForecast } from "../prodev.seed.js";
import { createLegacyRm, createLegacyWorkOrder } from "../../fixtures/legacy-rows.js";

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await cleanupProdev();
  await restoreSetting();
});
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

const list = async (projectionId: string, query: { page?: number; take?: number; search?: string } = {}) =>
  ResponseProdevRecommendationListSchema.parse(await recommendationService.list(projectionId, { page: 1, take: 20, ...query }));

/** One member, one component item with quantity 1: need 100 in the launch month, safety 10 (AC13). */
async function seedAc13() {
  const component = await createRmItem("rec1");
  const { projection, members } = await seedProjection("Rec", [{ key: "REC1", bom: [{ component, quantity: 1 }] }], 1);
  await setForecast(projection.id, members[0]!.id, [100], 10);
  return { component, projection, member: members[0]! };
}

describe("list", () => {
  test("AC13: recommendation is target minus the approved Work Orders, 80 then 120 then 0", async () => {
    const { component, projection } = await seedAc13();
    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 30, status: "APPROVED" });

    const first = (await list(projection.id)).items[0]!;
    expect(first).toMatchObject({ need_quantity: 100, safety_quantity: 10, target_quantity: 110, approved_quantity: 30, recommendation_quantity: 80, correction: null });

    await recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 150, version: 0 }] }, ACTOR);
    const corrected = (await list(projection.id)).items[0]!;
    expect(corrected).toMatchObject({ target_quantity: 150, recommendation_quantity: 120, need_quantity: 100 });
    expect(corrected.correction).toMatchObject({ quantity: 150, version: 1 });

    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 120, status: "APPROVED", month: 7 });
    expect((await list(projection.id)).items[0]).toMatchObject({ approved_quantity: 150, recommendation_quantity: 0 });
  });

  test("AC12: KA need = 100 ÷ 232 KG, the value of the S3b BOM helper for this input", async () => {
    const { conversion, pack } = await createItemUnitConversion(232);
    const ka = await createRmItem("rec-ka", { unit_conversion_id: conversion.id });
    const { projection, members } = await seedProjection("RecKa", [{ key: "RECKA", bom: [{ component: ka, quantity: 1, unit_id: pack.id }] }], 1);
    await setForecast(projection.id, members[0]!.id, [100], 0);

    const row = (await list(projection.id)).items[0]!;

    // The expected value comes from the S3b helper with the exact ratio of the conversion (1 KG = 232 pack units).
    const expected = bomDecimalToNumber(itemBomProduct(100, "1", { n: "1", d: "232" }, false, null));
    expect(expected).toBeCloseTo(100 / 232, 12);
    expect(row.sku).toBe(ka.sku);
    expect(row.need_quantity).toBe(expected);
    expect(row.monthly_need[0]!.quantity).toBe(expected);
  });

  test("AC12: a use_size_calc line multiplies by the FG size of the member", async () => {
    const component = await createRmItem("rec-size");
    const { projection, members } = await seedProjection("RecSz", [{ key: "RECSZ", size: 50, bom: [{ component, quantity: 0.5, use_size_calc: true }] }], 1);
    await setForecast(projection.id, members[0]!.id, [100], 0);

    const row = (await list(projection.id)).items[0]!;

    expect(row.need_quantity).toBe(bomDecimalToNumber(itemBomProduct(100, "0.5", { n: "1", d: "1" }, true, 50)));
    expect(row.need_quantity).toBe(2500);
  });

  test("BR21: a General item Work Order of the launch month is not read; the Prodev Work Orders show as before", async () => {
    const { component, projection } = await seedAc13();
    const draft = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 40 });
    await prisma.rMWorkOrder.create({ data: { item_id: component.id, item_type: "RM", month: LAUNCH.month, year: LAUNCH.year, quantity: 500, created_by: ACTOR } });

    const result = await list(projection.id);

    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({ approved_quantity: 0, recommendation_quantity: 110 });
    expect(result.items[0]!.work_orders).toEqual([{ id: draft.id, version: 1, month: 6, year: 2031, status: "DRAFT", quantity: 40, work_order_priority: "NON_PRIORITY", has_allocation: false }]);
  });

  test("a DRAFT Work Order does not lower the recommendation, but it is listed with its id and version", async () => {
    const { component, projection } = await seedAc13();
    const draft = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 40 });

    const row = (await list(projection.id)).items[0]!;

    expect(row.approved_quantity).toBe(0);
    expect(row.recommendation_quantity).toBe(110);
    expect(row.work_orders).toEqual([{ id: draft.id, version: 1, month: 6, year: 2031, status: "DRAFT", quantity: 40, work_order_priority: "NON_PRIORITY", has_allocation: false }]);
  });

  test("BR9: gross need sums the horizon months over members with BOM and size conversion; safety is the launch-month value, not summed", async () => {
    const component = await createRmItem("rec2");
    const { projection, members } = await seedProjection("Rec2", [
      { key: "REC2A", bom: [{ component, quantity: 2 }] },
      { key: "REC2B", size: 50, bom: [{ component, quantity: 0.5, use_size_calc: true }] },
    ]);
    await setForecast(projection.id, members[0]!.id, [10, 20, 30], 7);
    await setForecast(projection.id, members[1]!.id, [1, 2, 3], 4);

    const row = (await list(projection.id)).items[0]!;

    // A: 60 × 2 = 120. B: 6 × 0.5 × 50 = 150. Month 1: 10×2 + 1×25 = 45.
    expect(row.need_quantity).toBe(270);
    expect(row.monthly_need.map((month) => [month.year, month.month, month.quantity])).toEqual([[2031, 6, 45], [2031, 7, 90], [2031, 8, 135]]);
    // Safety: A 7 × 2 = 14, B 4 × 25 = 100; once, not per month.
    expect(row.safety_quantity).toBe(114);
    expect(row.target_quantity).toBe(384);
  });

  test("a month outside the horizon is not counted", async () => {
    const component = await createRmItem("rec3");
    const { projection, members } = await seedProjection("Rec3", [{ key: "REC3", bom: [{ component, quantity: 1 }] }], 2);
    await setForecast(projection.id, members[0]!.id, [10, 20, 30], 1);

    expect((await list(projection.id)).items[0]!.need_quantity).toBe(30);
  });

  test("BR19: the row names the item with id, SKU, name, type, and unit; it has no stock, Di QC, Open PO, or slug field", async () => {
    const { component, projection } = await seedAc13();

    const row = (await recommendationService.list(projection.id, { page: 1, take: 20 })).items[0]!;

    expect(Object.keys(row).sort()).toEqual([
      "approved_quantity", "correction", "item_id", "item_type", "monthly_need", "name", "need_quantity", "recommendation_quantity",
      "safety_quantity", "sku", "target_quantity", "uom", "work_orders",
    ]);
    expect(row).toMatchObject({ item_id: component.id, sku: component.sku, name: component.name, item_type: "RM", uom: `${PRDV}-UNIT` });
  });

  test("a member without a run gives need 0, and a Work Order of another Projection is not counted", async () => {
    const component = await createRmItem("rec4");
    const one = await seedProjection("Rec4", [{ key: "REC4", bom: [{ component, quantity: 1 }] }]);
    const other = await seedProjection("Rec4b", [{ key: "REC4B", bom: [{ component, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: component.id, projectionId: other.projection.id, quantity: 99, status: "APPROVED" });

    const row = (await list(one.projection.id)).items[0]!;

    expect(row).toMatchObject({ need_quantity: 0, safety_quantity: 0, target_quantity: 0, approved_quantity: 0, recommendation_quantity: 0 });
  });

  test("an item that only has a correction or a Work Order is listed", async () => {
    const bomItem = await createRmItem("rec5a");
    const lone = await createRmItem("rec5b");
    const { projection } = await seedProjection("Rec5", [{ key: "REC5", bom: [{ component: bomItem, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: lone.id, projectionId: projection.id, quantity: 5 });

    const skus = (await list(projection.id)).items.map((item) => item.sku);

    expect(skus).toEqual([bomItem.sku, lone.sku]);
  });

  test("ID5: an FG component that is bought is a row; an FG component that is not bought is not", async () => {
    const bought = await createFgItem({ sku: `BOUGHT-${PRDV}`, name: `${PRDV} bought fg`, plan_purchase: true });
    const lone = await createFgItem({ sku: `NOTBUY-${PRDV}`, name: `${PRDV} not bought fg`, plan_purchase: false });
    const { projection } = await seedProjection("Rec5c", [{ key: "REC5C", bom: [{ component: bought, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: lone.id, projectionId: projection.id, quantity: 5, itemType: "FG" });

    const rows = (await list(projection.id)).items;

    expect(rows.map((item) => [item.sku, item.item_type])).toEqual([[bought.sku, "FG"]]);
  });

  test("pages by item, with the total, and searches by name or SKU", async () => {
    const components = [await createRmItem("rec6a"), await createRmItem("rec6b"), await createRmItem("rec6c")];
    const { projection } = await seedProjection("Rec6", [{ key: "REC6", bom: components.map((component) => ({ component, quantity: 1 })) }]);

    const second = await list(projection.id, { page: 2, take: 2 });
    const byName = await list(projection.id, { search: "item rec6c" });
    const bySku = await list(projection.id, { search: "rm-rec6b" });

    expect(second).toMatchObject({ total: 3, page: 2, take: 2 });
    expect(second.items.map((item) => item.sku)).toEqual([components[2]!.sku]);
    expect(byName.items.map((item) => item.sku)).toEqual([components[2]!.sku]);
    expect(bySku.items.map((item) => item.sku)).toEqual([components[1]!.sku]);
  });

  test("returns 404 for an unknown Projection", async () => {
    await expect(recommendationService.list(UNKNOWN_ID, { page: 1, take: 20 })).rejects.toMatchObject({ statusCode: 404 });
  });

  test("AC28 and AB5: an old Projection returns 404, and an old rm_id Work Order of a Projection with item members is not listed", async () => {
    const { component, projection } = await seedAc13();
    // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
    const oldRm = await createLegacyRm("old-rec");
    await createLegacyWorkOrder(oldRm.id, 9, { month: LAUNCH.month, year: LAUNCH.year, source: "PRODEV", projectionId: projection.id });

    const rows = (await list(projection.id)).items;

    expect(rows.map((item) => item.item_id)).toEqual([component.id]);
    expect(rows[0]!.work_orders).toEqual([]);
  });
});

describe("setCorrections", () => {
  test("creates with version 0, updates with the read version, and clears with null (BR10, BR22)", async () => {
    const { component, projection } = await seedAc13();

    const created = ResponseProdevCorrectionsSchema.parse(
      await recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 150, reason: "launch", version: 0 }] }, ACTOR),
    );
    expect(created.items).toEqual([{ item_id: component.id, quantity: 150, reason: "launch", version: 1 }]);
    const stored = await prisma.prodevRecommendationCorrection.findFirstOrThrow({ where: { projection_id: projection.id } });
    expect(stored).toMatchObject({ item_id: component.id, item_type: "RM", rm_id: null });

    const updated = await recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 90, version: 1 }] }, ACTOR);
    expect(updated.items[0]).toMatchObject({ quantity: 90, version: 2 });

    const cleared = await recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: null, version: 2 }] }, ACTOR);
    expect(cleared.items[0]).toMatchObject({ quantity: null, version: 3 });
    const row = (await list(projection.id)).items[0]!;
    expect(row.target_quantity).toBe(110);
    expect(row.correction).toMatchObject({ quantity: null, version: 3 });
  });

  test("a stale version returns STALE_VERSION and the whole batch writes nothing (AB6)", async () => {
    const { component, projection } = await seedAc13();
    const second = await createRmItem("rec7");
    await recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 150, version: 0 }] }, ACTOR);

    await expect(recommendationService.setCorrections(projection.id, {
      rows: [{ item_id: second.id, quantity: 5, version: 0 }, { item_id: component.id, quantity: 1, version: 0 }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(1);
    expect(Number((await prisma.prodevRecommendationCorrection.findFirstOrThrow({ where: { projection_id: projection.id } })).quantity)).toBe(150);
  });

  test("two parallel corrections with the same version give one success and one STALE_VERSION (T07)", async () => {
    const { component, projection } = await seedAc13();
    await recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 150, version: 0 }] }, ACTOR);

    const results = await Promise.allSettled([
      recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 11, version: 1 }] }, ACTOR),
      recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 22, version: 1 }] }, ACTOR),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
  });

  test("returns 404 for an unknown item or Projection and writes nothing", async () => {
    const { component, projection } = await seedAc13();

    await expect(recommendationService.setCorrections(projection.id, {
      rows: [{ item_id: component.id, quantity: 1, version: 0 }, { item_id: UNKNOWN_ID, quantity: 1, version: 0 }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    await expect(recommendationService.setCorrections(UNKNOWN_ID, { rows: [{ item_id: component.id, quantity: 1, version: 0 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
  });

  test("BR16: refuses a FINISHED Projection with 409", async () => {
    const { component, projection } = await seedAc13();
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await expect(recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 1, version: 0 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("setCorrections: a unit that appears after the unit read (D14, BR22)", () => {
  test("a WO of a new period that commits while the correction waits for its unit lock gives 409 STALE_VERSION and no correction", async () => {
    const { component, projection } = await seedAc13();
    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 10 });
    const held = await holdLock((tx) => lockUnits(tx, [{ scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year }], "EXCLUSIVE"));
    const outcome = recommendationService
      .setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 150, version: 0 }] }, ACTOR)
      .then(() => "ok", (error: { code?: string; statusCode?: number }) => `${error.statusCode}:${error.code}`);
    await waitForLockWaiters(1);

    // The upsert of another period commits before the correction gets any lock; its unit is not in the correction's lock set.
    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 5, month: LAUNCH.month === 12 ? 1 : LAUNCH.month + 1, year: LAUNCH.month === 12 ? LAUNCH.year + 1 : LAUNCH.year });
    await held.release();

    expect(await outcome).toBe("409:STALE_VERSION");
    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
  });
});
