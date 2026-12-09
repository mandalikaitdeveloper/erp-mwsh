import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { deleteCorrectionWithClient, saveCorrectionWithClient } from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import type { RequestRmWorkOrderCorrectionDTO } from "@erp/shared/forecast/rm/work-order.schema";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { listHistory } from "../../../modules/application/forecast/rm/history/history.service.js";

const PREFIX = "RMWC-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-work-order-correction@test.local";
const OLD_RM_ID = "rm-work-order-correction-old";
let ITEM_ID = "";

async function cleanup() {
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: OLD_RM_ID } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: OLD_RM_ID } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: OLD_RM_ID } });
  await prisma.rawMaterial.deleteMany({ where: { id: OLD_RM_ID } });
  await fixture.cleanup();
}

// Each history write gets its own clock: Prisma fills created_at in JS at ms precision, so two quick writes tie and
// listHistory (created_at desc, id desc with a random uuid) answers a random order (L293).
const CLOCK_START = Date.now();
let clockStep = 0;
const tick = () => setSystemTime(new Date(CLOCK_START + ++clockStep * 1000));

beforeEach(async () => {
  clockStep = 0;
  await cleanup();
  ITEM_ID = (await fixture.createRm({ sku: `${PREFIX}R1` })).id;
  await prisma.rMWorkOrder.create({
    data: { item_id: ITEM_ID, item_type: "RM", month: 10, year: 2026, quantity: 125, created_by: ACTOR },
  });
});
afterEach(async () => {
  setSystemTime();
  await cleanup();
});

// The owner of an item correction is `{ id, itemType }` (S3b-1, BR13). The old RM owner `{ id }` stays for Purchase.
const owner = () => ({ id: ITEM_ID, itemType: "RM" as const });
const saveCorrection = (body: RequestRmWorkOrderCorrectionDTO) => {
  tick();
  return prisma.$transaction((tx) => saveCorrectionWithClient(tx, owner(), body, ACTOR, null));
};
const deleteCorrection = (expected_version: number) => {
  tick();
  return prisma.$transaction((tx) => deleteCorrectionWithClient(tx, owner(), { month: 10, year: 2026, expected_version }, ACTOR, null));
};
describe("RM recommendation correction and Work Order history", () => {
  test("persists per-period correction without changing the original Work Order and records its history", async () => {
    const correction = await saveCorrection({
      month: 10, year: 2026, quantity: 140, reason: "Penyesuaian kebutuhan", expected_version: 0,
    });
    expect(correction).toMatchObject({ quantity: 140, reason: "Penyesuaian kebutuhan", version: 1, updated_by: ACTOR });

    const workOrder = await prisma.rMWorkOrder.findFirstOrThrow({
      where: { item_id: ITEM_ID, month: 10, year: 2026 },
    });
    expect(workOrder.quantity.toNumber()).toBe(125);
    expect(workOrder.status).toBe("DRAFT");

    const result = await listHistory(ITEM_ID, { month: 10, year: 2026, page: 1, take: 25 });
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      type: "CORRECTION_UPDATED", before: null,
      after: { quantity: 140, reason: "Penyesuaian kebutuhan", version: 1 }, created_by: ACTOR,
    });
  });

  test("uses correction version to reject stale edits and records explicit clearing", async () => {
    await saveCorrection({
      month: 10, year: 2026, quantity: 140, expected_version: 0,
    });
    await expect(saveCorrection({
      month: 10, year: 2026, quantity: 150, expected_version: 0,
    })).rejects.toMatchObject({ code: "STALE_RM_CORRECTION" });

    await saveCorrection({
      month: 10, year: 2026, quantity: null, reason: "Dihapus", expected_version: 1,
    });
    const result = await listHistory(ITEM_ID, { month: 10, year: 2026, page: 1, take: 25 });
    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({
      type: "CORRECTION_CLEARED",
      before: { quantity: 140, version: 1 },
      after: { quantity: null, reason: "Dihapus", version: 2 },
    });
  });

  test("keeps the correction version monotonic across delete and recreate", async () => {
    await saveCorrection({ month: 10, year: 2026, quantity: 140, expected_version: 0 });
    await saveCorrection({ month: 10, year: 2026, quantity: 150, expected_version: 1 });
    await deleteCorrection(2);
    await expect(deleteCorrection(2)).rejects.toMatchObject({ statusCode: 404 });

    const recreated = await saveCorrection({ month: 10, year: 2026, quantity: 90, expected_version: 0 });
    expect(recreated).toMatchObject({ quantity: 90, version: 3 });
    await expect(saveCorrection({ month: 10, year: 2026, quantity: 95, expected_version: 2 })).rejects.toMatchObject({ code: "STALE_RM_CORRECTION" });
    await expect(deleteCorrection(2)).rejects.toMatchObject({ code: "STALE_RM_CORRECTION" });

    const result = await listHistory(ITEM_ID, { month: 10, year: 2026, page: 1, take: 25 });
    expect(result.total).toBe(4);
    expect(result.items[0]).toMatchObject({ type: "CORRECTION_UPDATED", before: null, after: { quantity: 90, version: 3 } });
    expect(result.items[1]).toMatchObject({ type: "CORRECTION_CLEARED", before: { quantity: 150, version: 2 }, after: { deleted: true } });
  });

  test("continues from the highest recorded version even when history timestamps tie or run backwards", async () => {
    await saveCorrection({ month: 10, year: 2026, quantity: 140, expected_version: 0 });
    await saveCorrection({ month: 10, year: 2026, quantity: 150, expected_version: 1 });
    await deleteCorrection(2);

    // Transaction-start timestamps at millisecond resolution can tie or invert the write order:
    // give the oldest (v1) row the newest timestamp and let the v2 rows share an older one.
    const rows = await prisma.rMWorkOrderChange.findMany({ where: { item_id: ITEM_ID, month: 10, year: 2026 }, orderBy: { created_at: "asc" } });
    expect(rows).toHaveLength(3);
    const older = new Date("2026-10-01T00:00:00.000Z");
    const newer = new Date("2026-10-01T00:00:00.001Z");
    await prisma.rMWorkOrderChange.update({ where: { id: rows[0]!.id }, data: { created_at: newer } });
    await prisma.rMWorkOrderChange.update({ where: { id: rows[1]!.id }, data: { created_at: older } });
    await prisma.rMWorkOrderChange.update({ where: { id: rows[2]!.id }, data: { created_at: older } });

    const recreated = await saveCorrection({ month: 10, year: 2026, quantity: 90, expected_version: 0 });
    expect(recreated).toMatchObject({ quantity: 90, version: 3 });
    await expect(saveCorrection({ month: 10, year: 2026, quantity: 95, expected_version: 2 })).rejects.toMatchObject({ code: "STALE_RM_CORRECTION" });
    await expect(deleteCorrection(2)).rejects.toMatchObject({ code: "STALE_RM_CORRECTION" });
  });

  test("accepts a correction for a period without a Work Order, and keeps it when the Work Order is created", async () => {
    const saved = await saveCorrection({ month: 11, year: 2026, quantity: 140, reason: "Ada kebutuhan", expected_version: 0 });
    expect(saved).toMatchObject({ quantity: 140, reason: "Ada kebutuhan", version: 1 });
    expect((await listHistory(ITEM_ID, { month: 11, year: 2026, page: 1, take: 25 })).total).toBe(1);
    await prisma.rMWorkOrder.create({ data: { item_id: ITEM_ID, item_type: "RM", month: 11, year: 2026, quantity: 90, created_by: ACTOR } });
    const kept = await prisma.rMRecommendationCorrection.findUniqueOrThrow({ where: { item_id_month_year: { item_id: ITEM_ID, month: 11, year: 2026 } } });
    expect(kept.quantity?.toNumber()).toBe(140);
    await prisma.$transaction((tx) => deleteCorrectionWithClient(tx, owner(), { month: 11, year: 2026, expected_version: 1 }, ACTOR, null));
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: ITEM_ID, month: 11, year: 2026 } })).toBe(0);
  });

  test("deletes a correction of a period without a Work Order", async () => {
    await saveCorrection({ month: 12, year: 2026, quantity: 60, expected_version: 0 });
    await prisma.$transaction((tx) => deleteCorrectionWithClient(tx, owner(), { month: 12, year: 2026, expected_version: 1 }, ACTOR, null));
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: ITEM_ID, month: 12, year: 2026 } })).toBe(0);
  });

  test("rejects correction changes once the Work Order is APPROVED", async () => {
    await saveCorrection({ month: 10, year: 2026, quantity: 140, expected_version: 0 });
    await prisma.rMWorkOrder.update({
      where: { id: (await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: ITEM_ID, month: 10, year: 2026 } })).id },
      data: { status: "APPROVED", approved_by: ACTOR, approved_at: new Date() },
    });
    await expect(saveCorrection({ month: 10, year: 2026, quantity: 150, expected_version: 1 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(deleteCorrection(1)).rejects.toMatchObject({ statusCode: 400 });
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: ITEM_ID, month: 10, year: 2026 } })).toBe(1);
    expect((await listHistory(ITEM_ID, { month: 10, year: 2026, page: 1, take: 25 })).total).toBe(1);
  });

  test("BR3: an old RM owner and an item owner never see each other's correction or history", async () => {
    await prisma.rawMaterial.create({ data: { id: OLD_RM_ID, slug: OLD_RM_ID, barcode: "RM-WC-OLD", name: "RM WC Old", is_others: false, updated_by: ACTOR } });
    await saveCorrection({ month: 10, year: 2026, quantity: 140, expected_version: 0 });
    const oldOwner = { id: OLD_RM_ID };

    // The old owner starts at version 0 even though the item has version 1 for the same period.
    const old = await prisma.$transaction((tx) => saveCorrectionWithClient(tx, oldOwner, { month: 10, year: 2026, quantity: 9, expected_version: 0 }, ACTOR, null));

    expect(old).toMatchObject({ quantity: 9, version: 1 });
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: ITEM_ID } })).toBe(1);
    expect(await prisma.rMRecommendationCorrection.count({ where: { rm_id: OLD_RM_ID } })).toBe(1);
    const history = await listHistory(ITEM_ID, { month: 10, year: 2026, page: 1, take: 25 });
    expect(history.total).toBe(1);
    expect(history.items[0]).toMatchObject({ after: { quantity: 140 } });
    await expect(listHistory("00000000-0000-4000-8000-000000000000", { month: 10, year: 2026, page: 1, take: 25 })).rejects.toMatchObject({ statusCode: 404 });
  });
});
