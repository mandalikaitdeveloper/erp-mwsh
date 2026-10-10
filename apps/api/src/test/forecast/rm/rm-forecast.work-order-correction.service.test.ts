import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { saveCorrection } from "../../../modules/application/forecast/rm/correction/correction.service.js";
import { listHistory } from "../../../modules/application/forecast/rm/history/history.service.js";

const RM_ID = "rm-work-order-correction-history";
const RM_SLUG = "rm-work-order-correction-history";
const ACTOR = "rm-work-order-correction@test.local";

async function cleanup() {
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: RM_ID } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: RM_ID } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: RM_ID } });
  await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
}

beforeEach(async () => {
  await cleanup();
  await prisma.rawMaterial.create({
    data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-WO-CORR", name: "RM WO Correction", is_others: false, updated_by: ACTOR },
  });
  await prisma.rMWorkOrder.create({
    data: { rm_id: RM_ID, month: 10, year: 2026, quantity: 125, created_by: ACTOR },
  });
});
afterEach(cleanup);

describe("RM recommendation correction and Work Order history", () => {
  test("persists per-period correction without changing the original Work Order and records its history", async () => {
    const correction = await saveCorrection(RM_SLUG, {
      month: 10, year: 2026, quantity: 140, reason: "Penyesuaian kebutuhan", expected_version: 0,
    }, ACTOR);
    expect(correction).toMatchObject({ quantity: 140, reason: "Penyesuaian kebutuhan", version: 1, updated_by: ACTOR });

    const workOrder = await prisma.rMWorkOrder.findUniqueOrThrow({
      where: { rm_id_month_year: { rm_id: RM_ID, month: 10, year: 2026 } },
    });
    expect(workOrder.quantity.toNumber()).toBe(125);
    expect(workOrder.status).toBe("DRAFT");

    const result = await listHistory(RM_SLUG, { month: 10, year: 2026, page: 1, take: 25 });
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      type: "CORRECTION_UPDATED", before: null,
      after: { quantity: 140, reason: "Penyesuaian kebutuhan", version: 1 }, created_by: ACTOR,
    });
  });

  test("uses correction version to reject stale edits and records explicit clearing", async () => {
    await saveCorrection(RM_SLUG, {
      month: 10, year: 2026, quantity: 140, expected_version: 0,
    }, ACTOR);
    await expect(saveCorrection(RM_SLUG, {
      month: 10, year: 2026, quantity: 150, expected_version: 0,
    }, ACTOR)).rejects.toMatchObject({ code: "STALE_RM_CORRECTION" });

    await saveCorrection(RM_SLUG, {
      month: 10, year: 2026, quantity: null, reason: "Dihapus", expected_version: 1,
    }, ACTOR);
    const result = await listHistory(RM_SLUG, { month: 10, year: 2026, page: 1, take: 25 });
    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({
      type: "CORRECTION_CLEARED",
      before: { quantity: 140, version: 1 },
      after: { quantity: null, reason: "Dihapus", version: 2 },
    });
  });
});
