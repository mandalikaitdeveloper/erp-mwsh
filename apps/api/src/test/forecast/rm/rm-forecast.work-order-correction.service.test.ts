import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { fx } from "./rm-item.fixture.js";
import { deleteCorrectionWithClient, saveCorrectionWithClient } from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import type { RequestRmWorkOrderCorrectionDTO } from "@erp/shared/forecast/rm/work-order.schema";
import { listHistory } from "../../../modules/application/forecast/rm/history/history.service.js";

const RM_ID = "rm-work-order-correction-history";
const RM_SLUG = "rm-work-order-correction-history";
const ACTOR = "rm-work-order-correction@test.local";

async function cleanup() {
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: RM_ID } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: RM_ID } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: RM_ID } });
  await fx.rawMaterial.deleteMany({ where: { id: RM_ID } });
}

beforeEach(async () => {
  await cleanup();
  await fx.rawMaterial.create({
    data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-WO-CORR", name: "RM WO Correction", is_others: false, updated_by: ACTOR },
  });
  await prisma.rMWorkOrder.create({
    data: { rm_id: RM_ID, month: 10, year: 2026, quantity: 125, created_by: ACTOR },
  });
});
afterEach(cleanup);

const saveCorrection = (body: RequestRmWorkOrderCorrectionDTO) =>
  prisma.$transaction((tx) => saveCorrectionWithClient(tx, { id: RM_ID }, body, ACTOR));
const deleteCorrection = (expected_version: number) =>
  prisma.$transaction((tx) => deleteCorrectionWithClient(tx, { id: RM_ID }, { month: 10, year: 2026, expected_version }, ACTOR));

describe("RM recommendation correction and Work Order history", () => {
  test("persists per-period correction without changing the original Work Order and records its history", async () => {
    const correction = await saveCorrection({
      month: 10, year: 2026, quantity: 140, reason: "Penyesuaian kebutuhan", expected_version: 0,
    });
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
    await saveCorrection({
      month: 10, year: 2026, quantity: 140, expected_version: 0,
    });
    await expect(saveCorrection({
      month: 10, year: 2026, quantity: 150, expected_version: 0,
    })).rejects.toMatchObject({ code: "STALE_RM_CORRECTION" });

    await saveCorrection({
      month: 10, year: 2026, quantity: null, reason: "Dihapus", expected_version: 1,
    });
    const result = await listHistory(RM_SLUG, { month: 10, year: 2026, page: 1, take: 25 });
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

    const result = await listHistory(RM_SLUG, { month: 10, year: 2026, page: 1, take: 25 });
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
    const rows = await prisma.rMWorkOrderChange.findMany({ where: { rm_id: RM_ID, month: 10, year: 2026 }, orderBy: { created_at: "asc" } });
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
    expect((await listHistory(RM_SLUG, { month: 11, year: 2026, page: 1, take: 25 })).total).toBe(1);
    await prisma.rMWorkOrder.create({ data: { rm_id: RM_ID, month: 11, year: 2026, quantity: 90, created_by: ACTOR } });
    const kept = await prisma.rMRecommendationCorrection.findUniqueOrThrow({ where: { rm_id_month_year: { rm_id: RM_ID, month: 11, year: 2026 } } });
    expect(kept.quantity?.toNumber()).toBe(140);
    await prisma.$transaction((tx) => deleteCorrectionWithClient(tx, { id: RM_ID }, { month: 11, year: 2026, expected_version: 1 }, ACTOR));
    expect(await prisma.rMRecommendationCorrection.count({ where: { rm_id: RM_ID, month: 11, year: 2026 } })).toBe(0);
  });

  test("deletes a correction of a period without a Work Order", async () => {
    await saveCorrection({ month: 12, year: 2026, quantity: 60, expected_version: 0 });
    await prisma.$transaction((tx) => deleteCorrectionWithClient(tx, { id: RM_ID }, { month: 12, year: 2026, expected_version: 1 }, ACTOR));
    expect(await prisma.rMRecommendationCorrection.count({ where: { rm_id: RM_ID, month: 12, year: 2026 } })).toBe(0);
  });

  test("rejects correction changes once the Work Order is APPROVED", async () => {
    await saveCorrection({ month: 10, year: 2026, quantity: 140, expected_version: 0 });
    await prisma.rMWorkOrder.update({
      where: { rm_id_month_year: { rm_id: RM_ID, month: 10, year: 2026 } },
      data: { status: "APPROVED", approved_by: ACTOR, approved_at: new Date() },
    });
    await expect(saveCorrection({ month: 10, year: 2026, quantity: 150, expected_version: 1 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(deleteCorrection(1)).rejects.toMatchObject({ statusCode: 400 });
    expect(await prisma.rMRecommendationCorrection.count({ where: { rm_id: RM_ID, month: 10, year: 2026 } })).toBe(1);
    expect((await listHistory(RM_SLUG, { month: 10, year: 2026, page: 1, take: 25 })).total).toBe(1);
  });
});
