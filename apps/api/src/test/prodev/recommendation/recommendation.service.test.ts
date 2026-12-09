import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import * as recommendationService from "../../../modules/application/prodev/recommendation/recommendation.service.js";
import {
  ResponseProdevRecommendationListSchema,
  ResponseProdevCorrectionsSchema,
} from "../../../modules/application/prodev/recommendation/recommendation.schema.js";
import { ACTOR, cleanupProdev, createRm, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createItemWorkOrder, createProdevWorkOrder, seedProjection, setForecast } from "../prodev.seed.js";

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

/** One member, one RM with quantity 1: need 100 in the launch month, safety 10 (AC4). */
async function seedAc4() {
  const rm = await createRm("rec1");
  const { projection, members } = await seedProjection("Rec", [{ key: "REC1", bom: [{ rm, quantity: 1 }] }], 1);
  await setForecast(projection.id, members[0]!.id, [100], 10);
  return { rm, projection, member: members[0]! };
}

describe("list", () => {
  test("AC4: recommendation is target minus the approved Work Orders, 80 then 120 then 0", async () => {
    const { rm, projection } = await seedAc4();
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 30, status: "APPROVED" });

    const first = (await list(projection.id)).items[0]!;
    expect(first).toMatchObject({ need_quantity: 100, safety_quantity: 10, target_quantity: 110, approved_quantity: 30, recommendation_quantity: 80, correction: null });

    await recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 150, version: 0 }] }, ACTOR);
    const corrected = (await list(projection.id)).items[0]!;
    expect(corrected).toMatchObject({ target_quantity: 150, recommendation_quantity: 120, need_quantity: 100 });
    expect(corrected.correction).toMatchObject({ quantity: 150, version: 1 });

    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 120, status: "APPROVED", month: 7 });
    expect((await list(projection.id)).items[0]).toMatchObject({ approved_quantity: 150, recommendation_quantity: 0 });
  });

  test("BR21: an item Work Order of the launch month is not read; the Prodev Work Orders show as before", async () => {
    const { rm, projection } = await seedAc4();
    const draft = await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 40 });
    await createItemWorkOrder("rec", 500);

    const result = await list(projection.id);

    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({ approved_quantity: 0, recommendation_quantity: 110 });
    expect(result.items[0]!.work_orders).toEqual([{ id: draft.id, version: 1, month: 6, year: 2031, status: "DRAFT", quantity: 40 }]);
  });

  test("a DRAFT Work Order does not lower the recommendation, but it is listed with its id and version", async () => {
    const { rm, projection } = await seedAc4();
    const draft = await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 40 });

    const row = (await list(projection.id)).items[0]!;

    expect(row.approved_quantity).toBe(0);
    expect(row.recommendation_quantity).toBe(110);
    expect(row.work_orders).toEqual([{ id: draft.id, version: 1, month: 6, year: 2031, status: "DRAFT", quantity: 40 }]);
  });

  test("BR5: gross need sums the horizon months over members with BOM and size conversion; safety is the launch-month value, not summed", async () => {
    const rm = await createRm("rec2");
    const { projection, members } = await seedProjection("Rec2", [
      { key: "REC2A", bom: [{ rm, quantity: 2 }] },
      { key: "REC2B", size: 50, bom: [{ rm, quantity: 0.5, use_size_calc: true }] },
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
    const rm = await createRm("rec3");
    const { projection, members } = await seedProjection("Rec3", [{ key: "REC3", bom: [{ rm, quantity: 1 }] }], 2);
    await setForecast(projection.id, members[0]!.id, [10, 20, 30], 1);

    expect((await list(projection.id)).items[0]!.need_quantity).toBe(30);
  });

  test("BR6: the row has no stock, Di QC, or Open PO field", async () => {
    const { projection } = await seedAc4();

    const row = (await recommendationService.list(projection.id, { page: 1, take: 20 })).items[0]!;

    expect(Object.keys(row).sort()).toEqual([
      "approved_quantity", "correction", "monthly_need", "need_quantity", "recommendation_quantity", "rm_code", "rm_name",
      "rm_slug", "safety_quantity", "target_quantity", "uom", "work_orders",
    ]);
  });

  test("a member without a run gives need 0, and a Work Order of another Projection is not counted", async () => {
    const rm = await createRm("rec4");
    const one = await seedProjection("Rec4", [{ key: "REC4", bom: [{ rm, quantity: 1 }] }]);
    const other = await seedProjection("Rec4b", [{ key: "REC4B", bom: [{ rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ rmId: rm.id, projectionId: other.projection.id, quantity: 99, status: "APPROVED" });

    const row = (await list(one.projection.id)).items[0]!;

    expect(row).toMatchObject({ need_quantity: 0, safety_quantity: 0, target_quantity: 0, approved_quantity: 0, recommendation_quantity: 0 });
  });

  test("an RM that only has a correction or a Work Order is listed", async () => {
    const bomRm = await createRm("rec5a");
    const lone = await createRm("rec5b");
    const { projection } = await seedProjection("Rec5", [{ key: "REC5", bom: [{ rm: bomRm, quantity: 1 }] }]);
    await createProdevWorkOrder({ rmId: lone.id, projectionId: projection.id, quantity: 5 });

    const slugs = (await list(projection.id)).items.map((item) => item.rm_slug);

    expect(slugs).toEqual(["prdv-rec5a", "prdv-rec5b"]);
  });

  test("pages by RM, with the total, and searches by name or code", async () => {
    const rms = [await createRm("rec6a"), await createRm("rec6b", { barcode: "PRDVBAR6" }), await createRm("rec6c")];
    const { projection } = await seedProjection("Rec6", [{ key: "REC6", bom: rms.map((rm) => ({ rm, quantity: 1 })) }]);

    const second = await list(projection.id, { page: 2, take: 2 });
    const byName = await list(projection.id, { search: "rec6c" });
    const byCode = await list(projection.id, { search: "prdvbar6" });

    expect(second).toMatchObject({ total: 3, page: 2, take: 2 });
    expect(second.items.map((item) => item.rm_slug)).toEqual(["prdv-rec6c"]);
    expect(byName.items.map((item) => item.rm_slug)).toEqual(["prdv-rec6c"]);
    expect(byCode.items.map((item) => item.rm_slug)).toEqual(["prdv-rec6b"]);
  });

  test("returns 404 for an unknown Projection", async () => {
    await expect(recommendationService.list(UNKNOWN_ID, { page: 1, take: 20 })).rejects.toMatchObject({ statusCode: 404 });
  });

  // N10 evidence: the page query plan on the track test database (the repo has no statement-count helper, T09).
  test("N10: EXPLAIN of the page query", async () => {
    const { projection } = await seedAc4();
    const plan = await prisma.$queryRaw<Array<{ "QUERY PLAN": string }>>`
      EXPLAIN SELECT r.id FROM "raw_materials" r
      WHERE r.id IN (
        SELECT i.rm_id FROM "fg_recipe_items" i JOIN "prodev_projection_members" m ON m.fg_id = i.fg_id WHERE m.projection_id = ${projection.id}
        UNION SELECT rm_id FROM "prodev_recommendation_corrections" WHERE projection_id = ${projection.id}
        UNION SELECT rm_id FROM "rm_work_orders" WHERE prodev_projection_id = ${projection.id})
      ORDER BY r.name, r.id LIMIT 20 OFFSET 0`;
    console.log(plan.map((row) => row["QUERY PLAN"]).join("\n"));
    expect(plan.length).toBeGreaterThan(0);
  });
});

describe("setCorrections", () => {
  test("creates with version 0, updates with the read version, and clears with null (BR22)", async () => {
    const { rm, projection } = await seedAc4();

    const created = ResponseProdevCorrectionsSchema.parse(
      await recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 150, reason: "launch", version: 0 }] }, ACTOR),
    );
    expect(created.items).toEqual([{ rm_slug: rm.slug, quantity: 150, reason: "launch", version: 1 }]);

    const updated = await recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 90, version: 1 }] }, ACTOR);
    expect(updated.items[0]).toMatchObject({ quantity: 90, version: 2 });

    const cleared = await recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: null, version: 2 }] }, ACTOR);
    expect(cleared.items[0]).toMatchObject({ quantity: null, version: 3 });
    const row = (await list(projection.id)).items[0]!;
    expect(row.target_quantity).toBe(110);
    expect(row.correction).toMatchObject({ quantity: null, version: 3 });
  });

  test("a stale version returns STALE_VERSION and the whole batch writes nothing (AB6)", async () => {
    const { rm, projection } = await seedAc4();
    const second = await createRm("rec7");
    await recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 150, version: 0 }] }, ACTOR);

    await expect(recommendationService.setCorrections(projection.id, {
      rows: [{ rm_slug: second.slug, quantity: 5, version: 0 }, { rm_slug: rm.slug, quantity: 1, version: 0 }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(1);
    expect(Number((await prisma.prodevRecommendationCorrection.findFirstOrThrow({ where: { projection_id: projection.id } })).quantity)).toBe(150);
  });

  test("two parallel corrections with the same version give one success and one STALE_VERSION (T07)", async () => {
    const { rm, projection } = await seedAc4();
    await recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 150, version: 0 }] }, ACTOR);

    const results = await Promise.allSettled([
      recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 11, version: 1 }] }, ACTOR),
      recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 22, version: 1 }] }, ACTOR),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
  });

  test("returns 404 for an unknown RM or Projection and writes nothing", async () => {
    const { rm, projection } = await seedAc4();

    await expect(recommendationService.setCorrections(projection.id, {
      rows: [{ rm_slug: rm.slug, quantity: 1, version: 0 }, { rm_slug: "prdv-missing", quantity: 1, version: 0 }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    await expect(recommendationService.setCorrections(UNKNOWN_ID, { rows: [{ rm_slug: rm.slug, quantity: 1, version: 0 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
  });

  test("BR16: refuses a FINISHED Projection with 409", async () => {
    const { rm, projection } = await seedAc4();
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await expect(recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 1, version: 0 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("setCorrections: a unit that appears after the unit read (D14, BR22)", () => {
  test("a WO of a new period that commits while the correction waits for its unit lock gives 409 STALE_VERSION and no correction", async () => {
    const { rm, projection } = await seedAc4();
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 10 });
    const held = await holdLock((tx) => lockUnits(tx, [{ scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year }], "EXCLUSIVE"));
    const outcome = recommendationService
      .setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 150, version: 0 }] }, ACTOR)
      .then(() => "ok", (error: { code?: string; statusCode?: number }) => `${error.statusCode}:${error.code}`);
    await waitForLockWaiters(1);

    // The upsert of another period commits before the correction gets any lock; its unit is not in the correction's lock set.
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 5, month: LAUNCH.month === 12 ? 1 : LAUNCH.month + 1, year: LAUNCH.month === 12 ? LAUNCH.year + 1 : LAUNCH.year });
    await held.release();

    expect(await outcome).toBe("409:STALE_VERSION");
    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
  });
});
