import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import {
  listWorkOrders,
  resetByRm,
  resetWorkOrder,
  saveWorkOrder,
} from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { getForecastRm, getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { fetchRmPlanningScope } from "../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";
import {
  approveWorkOrderWithClient,
  saveCorrectionWithClient,
} from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import * as prodevWorkOrderService from "../../../modules/application/prodev/work-order/work-order.service.js";
import { ACTOR, cleanupProdev, createRm, pinSalesHistoryMonths } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";

const APPROVER = "work-order-source.approver@test.local";
const OTHER = "work-order-source.other@test.local";
const PERIOD = { month: LAUNCH.month, year: LAUNCH.year };

let restoreSetting: () => Promise<void>;
let previousSetting: { fg_forecast_active: boolean } | null = null;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
  previousSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: { fg_forecast_active: true } });
});
afterAll(async () => {
  await cleanup();
  // Restore the flag before the pin: the pin restore deletes the row when the pin created it.
  if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
  await restoreSetting();
});

async function cleanup() {
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { slug: { startsWith: "prdv-" } } } });
  await cleanupProdev();
}
beforeEach(cleanup);
afterEach(cleanup);

/** One RM with a General and a Prodev Work Order of the same period. The Prodev row is older (lower id). */
async function seedBoth(prodevStatus: "DRAFT" | "APPROVED" = "DRAFT") {
  const rm = await createRm("wos", { barcode: "PRDV-WOS" });
  const { projection } = await seedProjection("Wos", [{ key: "WOS1", bom: [{ rm, quantity: 1 }] }]);
  const prodev = await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 100, status: prodevStatus });
  const general = await prisma.rMWorkOrder.create({
    data: { rm_id: rm.id, ...PERIOD, quantity: 7, created_by: OTHER, updated_by: OTHER },
  });
  return { rm, projection, prodev, general };
}

const fresh = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });

/** Runs `run` in RM mode (the setting that reads RMs without an active FG BOM); the RM needs an anchor forecast row. */
async function inRmMode<T>(rmId: string, run: () => Promise<T>): Promise<T> {
  await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: false }, update: { fg_forecast_active: false } });
  const forecastFor = new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1));
  await prisma.rMForecast.create({
    data: { rm_id: rmId, ...PERIOD, base_forecast: 10, final_forecast: 10, forecast_for: forecastFor, generated_in: forecastFor, updated_by: OTHER },
  });
  return run();
}

describe("AC11: General paths touch only the General row", () => {
  test("save creates the General row next to a Prodev one and a Prodev id as expected id is stale (AB4)", async () => {
    const rm = await createRm("wos");
    const { projection } = await seedProjection("Wos", [{ key: "WOS1", bom: [{ rm, quantity: 1 }] }]);
    const prodev = await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 100 });

    await expect(saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 5, expected_work_order_id: prodev.id, expected_version: prodev.version }, OTHER))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_RM_WORK_ORDER" });
    const created = await saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 5, expected_work_order_id: null, expected_version: 0 }, OTHER);

    expect(created.id).not.toBe(prodev.id);
    expect(Number((await fresh(prodev.id)).quantity)).toBe(100);
    expect((await fresh(prodev.id)).version).toBe(prodev.version);
    expect(await prisma.rMWorkOrder.count({ where: { rm_id: rm.id } })).toBe(2);
  });

  test("save edits the General row only, with the General id and version", async () => {
    const { rm, prodev, general } = await seedBoth();

    const saved = await saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 9, expected_work_order_id: general.id, expected_version: general.version }, OTHER);

    expect(saved).toMatchObject({ id: general.id, quantity: 9 });
    expect(Number((await fresh(prodev.id)).quantity)).toBe(100);
    expect((await fresh(prodev.id)).version).toBe(prodev.version);
  });

  test("reset deletes the General row only; a Prodev-only period returns 404 and keeps the Prodev row (AB4)", async () => {
    const { rm, prodev, general } = await seedBoth();

    await resetWorkOrder(rm.slug, PERIOD.month, PERIOD.year, general.id, general.version, OTHER);

    expect(await prisma.rMWorkOrder.findUnique({ where: { id: general.id } })).toBeNull();
    expect(await fresh(prodev.id)).toMatchObject({ prodev_projection_id: prodev.prodev_projection_id });
    await expect(resetWorkOrder(rm.slug, PERIOD.month, PERIOD.year, prodev.id, prodev.version, OTHER))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.rMWorkOrder.findUnique({ where: { id: prodev.id } })).not.toBeNull();
  });

  test("the Work Order list shows the General row only", async () => {
    const { rm, general } = await seedBoth();

    const result = await listWorkOrders({ ...PERIOD, rm_slug: rm.slug });

    expect(result.items.map((item) => item.work_order_id)).toEqual([general.id]);
    expect(result.total).toBe(1);
  });

  test("the list row, the detail, and the review filter read the General row (Prodev APPROVED, General DRAFT)", async () => {
    const { rm, general } = await seedBoth("APPROVED");
    const anchor = { month: PERIOD.month, year: PERIOD.year };
    const scopeBase = { visibility: "ALL" as const, sortBy: "code" as const, sortOrder: "asc" as const, anchor, activeMode: false, skip: 0, take: 50, search: "PRDV-WOS" };

    const pending = await fetchRmPlanningScope(prisma, { ...scopeBase, workOrderReview: "PENDING" });
    const approved = await fetchRmPlanningScope(prisma, { ...scopeBase, workOrderReview: "APPROVED" });
    const { detail, list } = await inRmMode(rm.id, async () => ({
      detail: await getForecastRmDetail(prisma, rm.slug, anchor.month, anchor.year, 3),
      list: await getForecastRm(prisma, { search: "PRDV-WOS", start_month: anchor.month, start_year: anchor.year, horizon: 3 }),
    }));

    expect(pending.rmIds).toEqual([rm.id]);
    expect(approved.rmIds).toEqual([]);
    expect(detail).toMatchObject({ work_order_id: general.id, work_order_status: "DRAFT", work_order_quantity: 7 });
    expect(list.items[0]).toMatchObject({ work_order_id: general.id, work_order_status: "DRAFT", work_order_quantity: 7 });
  });

  test("a Prodev-only RM shows no Work Order and counts as EMPTY", async () => {
    const rm = await createRm("wos", { barcode: "PRDV-WOS" });
    const { projection } = await seedProjection("Wos", [{ key: "WOS1", bom: [{ rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 100, status: "APPROVED" });
    const scope = await fetchRmPlanningScope(prisma, {
      visibility: "ALL", sortBy: "code", sortOrder: "asc", anchor: PERIOD, activeMode: false, skip: 0, take: 50, search: "PRDV-WOS", workOrderReview: "EMPTY",
    });

    const detail = await inRmMode(rm.id, () => getForecastRmDetail(prisma, rm.slug, PERIOD.month, PERIOD.year, 3));

    expect(scope.rmIds).toEqual([rm.id]);
    expect(detail.work_order_id ?? null).toBeNull();
    expect(detail.work_order_status).toBeNull();
  });

  test("a correction is not blocked by an APPROVED Prodev Work Order of the period", async () => {
    const { rm } = await seedBoth("APPROVED");

    const correction = await prisma.$transaction((tx) => saveCorrectionWithClient(tx, rm, { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, OTHER, null));

    expect(correction?.quantity).toBe(12);
  });

  test("the General forecast reset does not wait for a Prodev Work Order row lock", async () => {
    const { rm, prodev } = await seedBoth();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${prodev.id} FOR UPDATE`;
      taken();
      await gate;
    }, { timeout: 20_000 });
    await lockTaken;

    try {
      const outcome = await Promise.race([
        resetByRm(rm.slug, PERIOD.month, PERIOD.year, OTHER).then(() => "done"),
        Bun.sleep(3_000).then(() => "blocked"),
      ]);
      expect(outcome).toBe("done");
    } finally {
      release();
      await holder;
    }
  });
});

describe("BR10 (Discontinue): General paths never read or change a Discontinue row", () => {
  const createDiscontinue = (rmId: string, status: "DRAFT" | "APPROVED", quantity = 50) =>
    prisma.rMWorkOrder.create({
      data: { rm_id: rmId, ...PERIOD, quantity, status, source: "DISCONTINUE", created_by: OTHER, updated_by: OTHER },
    });
  const scopeOf = (workOrderReview: "PENDING" | "APPROVED" | "EMPTY") => fetchRmPlanningScope(prisma, {
    visibility: "ALL", sortBy: "code", sortOrder: "asc", anchor: PERIOD, activeMode: false, skip: 0, take: 50, search: "PRDV-WOD", workOrderReview,
  });

  test("save creates the General row next to a Discontinue one and a Discontinue id as expected id is stale", async () => {
    const rm = await createRm("wod");
    const discontinue = await createDiscontinue(rm.id, "DRAFT");

    await expect(saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 5, expected_work_order_id: discontinue.id, expected_version: discontinue.version }, OTHER))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_RM_WORK_ORDER" });
    const created = await saveWorkOrder({ rm_slug: rm.slug, ...PERIOD, work_order_quantity: 5, expected_work_order_id: null, expected_version: 0 }, OTHER);

    expect(created.id).not.toBe(discontinue.id);
    expect(await prisma.rMWorkOrder.findFirstOrThrow({ where: { rm_id: rm.id, source: "GENERAL" } })).toMatchObject({ id: created.id });
    expect(await fresh(discontinue.id)).toMatchObject({ version: discontinue.version, source: "DISCONTINUE" });
    expect(Number((await fresh(discontinue.id)).quantity)).toBe(50);
  });

  test("reset of a Discontinue-only period returns 404 and keeps the Discontinue row", async () => {
    const rm = await createRm("wod");
    const discontinue = await createDiscontinue(rm.id, "DRAFT");

    await expect(resetWorkOrder(rm.slug, PERIOD.month, PERIOD.year, discontinue.id, discontinue.version, OTHER))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(await prisma.rMWorkOrder.findUnique({ where: { id: discontinue.id } })).not.toBeNull();
  });

  test("the Work Order list shows neither a DRAFT nor an APPROVED Discontinue row", async () => {
    const rmDraft = await createRm("wod-draft");
    const rmApproved = await createRm("wod-approved");
    await createDiscontinue(rmDraft.id, "DRAFT");
    await createDiscontinue(rmApproved.id, "APPROVED");

    const draft = await listWorkOrders({ ...PERIOD, rm_slug: rmDraft.slug });
    const approved = await listWorkOrders({ ...PERIOD, rm_slug: rmApproved.slug });

    expect(draft.total).toBe(0);
    expect(approved.total).toBe(0);
  });

  test("the list row, the detail, and the review filter read the General row (Discontinue APPROVED, General DRAFT)", async () => {
    const rm = await createRm("wod", { barcode: "PRDV-WOD" });
    await createDiscontinue(rm.id, "APPROVED");
    const general = await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, ...PERIOD, quantity: 7, created_by: OTHER, updated_by: OTHER } });

    const pending = await scopeOf("PENDING");
    const approved = await scopeOf("APPROVED");
    const { detail, list } = await inRmMode(rm.id, async () => ({
      detail: await getForecastRmDetail(prisma, rm.slug, PERIOD.month, PERIOD.year, 3),
      list: await getForecastRm(prisma, { search: "PRDV-WOD", start_month: PERIOD.month, start_year: PERIOD.year, horizon: 3 }),
    }));

    expect(pending.rmIds).toEqual([rm.id]);
    expect(approved.rmIds).toEqual([]);
    expect(detail).toMatchObject({ work_order_id: general.id, work_order_status: "DRAFT", work_order_quantity: 7 });
    expect(list.items[0]).toMatchObject({ work_order_id: general.id, work_order_status: "DRAFT", work_order_quantity: 7 });
  });

  test("a Discontinue-only RM (DRAFT or APPROVED) shows no Work Order and counts as EMPTY", async () => {
    for (const status of ["DRAFT", "APPROVED"] as const) {
      await cleanup();
      const rm = await createRm("wod", { barcode: "PRDV-WOD" });
      await createDiscontinue(rm.id, status);

      const empty = await scopeOf("EMPTY");
      const detail = await inRmMode(rm.id, () => getForecastRmDetail(prisma, rm.slug, PERIOD.month, PERIOD.year, 3));

      expect(empty.rmIds).toEqual([rm.id]);
      expect(detail.work_order_id ?? null).toBeNull();
      expect(detail.work_order_status).toBeNull();
    }
  });

  test("a correction is not blocked by an APPROVED Discontinue Work Order of the period", async () => {
    const rm = await createRm("wod");
    await createDiscontinue(rm.id, "APPROVED");

    const correction = await prisma.$transaction((tx) => saveCorrectionWithClient(tx, rm, { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, OTHER, null));

    expect(correction?.quantity).toBe(12);
  });

  test("the General forecast reset does not wait for a Discontinue Work Order row lock and leaves the row", async () => {
    const rm = await createRm("wod");
    const discontinue = await createDiscontinue(rm.id, "DRAFT");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${discontinue.id} FOR UPDATE`;
      taken();
      await gate;
    }, { timeout: 20_000 });
    await lockTaken;

    try {
      const outcome = await Promise.race([
        resetByRm(rm.slug, PERIOD.month, PERIOD.year, OTHER).then(() => "done"),
        Bun.sleep(3_000).then(() => "blocked"),
      ]);
      expect(outcome).toBe("done");
    } finally {
      release();
      await holder;
    }
    expect(await fresh(discontinue.id)).toMatchObject({ source: "DISCONTINUE", version: discontinue.version });
  });
});

describe("BR10, BR21: approve by id and RM", () => {
  const approve = (rmId: string, order: { id: number; version: number }, actorEmail: string) =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${rmId} FOR UPDATE`;
      return approveWorkOrderWithClient(tx, { id: rmId }, { ...PERIOD, work_order_id: order.id, expected_version: order.version }, actorEmail, null);
    });

  test("approves the Prodev row by id and leaves the General row DRAFT, then the General row by id", async () => {
    const { rm, prodev, general } = await seedBoth();

    const approvedProdev = await approve(rm.id, prodev, APPROVER);

    expect(approvedProdev).toMatchObject({ id: prodev.id, status: "APPROVED", approved_by: APPROVER });
    expect((await fresh(general.id)).status).toBe("DRAFT");
    const approvedGeneral = await approve(rm.id, general, OTHER);
    expect(approvedGeneral).toMatchObject({ id: general.id, status: "APPROVED" });
  });

  test("AB13: the creator and the last updater of a Prodev Work Order get 403 and nothing changes", async () => {
    const { rm, prodev } = await seedBoth();
    await prisma.rMWorkOrder.update({ where: { id: prodev.id }, data: { updated_by: OTHER } });
    const current = await fresh(prodev.id);

    await expect(approve(rm.id, current, ACTOR)).rejects.toMatchObject({ statusCode: 403 });
    await expect(approve(rm.id, current, OTHER)).rejects.toMatchObject({ statusCode: 403 });

    expect((await fresh(prodev.id)).status).toBe("DRAFT");
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: prodev.id, type: "APPROVED" } })).toBe(0);
    expect(await approve(rm.id, current, APPROVER)).toMatchObject({ status: "APPROVED" });
  });

  test("a General Work Order keeps its behavior: its creator may approve it", async () => {
    const { rm, general } = await seedBoth();

    expect(await approve(rm.id, general, OTHER)).toMatchObject({ id: general.id, status: "APPROVED" });
  });

  test("an id of another RM returns 404", async () => {
    const { prodev } = await seedBoth();
    const other = await createRm("wos-other");

    await expect(approve(other.id, prodev, APPROVER)).rejects.toMatchObject({ statusCode: 404 });
    expect((await fresh(prodev.id)).status).toBe("DRAFT");
  });
});

describe("AB8: approve and Prodev upsert of one Work Order (held-lock race)", () => {
  async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
      SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
  }
  async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
      if (await done()) return;
      await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
  }
  const upsertBody = (rmSlug: string, order: { id: number; version: number }, quantity: number) => ({
    idempotency_key: randomUUID(),
    rows: [{ rm_slug: rmSlug, ...PERIOD, quantity, expected_work_order_id: order.id, expected_version: order.version }],
  });
  const actor = () => ({ id: randomUUID(), email: ACTOR });

  test("approve holds the Work Order lock: the waiting upsert gets 409 and the quantity is unchanged", async () => {
    const { rm, projection, prodev } = await seedBoth();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const approver = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${rm.id} FOR UPDATE`;
      const approved = await approveWorkOrderWithClient(tx, { id: rm.id }, { ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }, APPROVER, null);
      taken();
      await gate;
      return approved;
    }, { timeout: 20_000 });
    await lockTaken;

    const upsert = prodevWorkOrderService.upsert(projection.id, upsertBody(rm.slug, prodev, 55), actor()).then(
      () => ({ ok: true as const }),
      (error: { statusCode?: number }) => ({ ok: false as const, status: error.statusCode }),
    );
    await waitUntil(async () => (await lockWaiters()) >= 1);
    release();
    const approved = await approver;
    const outcome = await upsert;

    expect(approved.status).toBe("APPROVED");
    expect(outcome).toEqual({ ok: false, status: 409 });
    expect(Number((await fresh(prodev.id)).quantity)).toBe(100);
  });

  test("the upsert side holds the Work Order lock: the waiting approve gets 409 and stays DRAFT", async () => {
    const { rm, prodev } = await seedBoth();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${prodev.id} FOR UPDATE`;
      await tx.rMWorkOrder.update({ where: { id: prodev.id }, data: { quantity: 55, version: { increment: 1 } } });
      taken();
      await gate;
    }, { timeout: 20_000 });
    await lockTaken;

    const approving = prisma.$transaction((tx) =>
      approveWorkOrderWithClient(tx, { id: rm.id }, { ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }, APPROVER, null),
    ).then(() => ({ ok: true as const }), (error: { statusCode?: number }) => ({ ok: false as const, status: error.statusCode }));
    await waitUntil(async () => (await lockWaiters()) >= 1);
    release();
    await writer;

    expect(await approving).toEqual({ ok: false, status: 409 });
    expect(await fresh(prodev.id)).toMatchObject({ status: "DRAFT", version: prodev.version + 1 });
  });

  test("parallel approve and upsert: exactly one wins", async () => {
    const { rm, projection, prodev } = await seedBoth();

    const [approve, upsert] = await Promise.allSettled([
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${rm.id} FOR UPDATE`;
        return approveWorkOrderWithClient(tx, { id: rm.id }, { ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }, APPROVER, null);
      }),
      prodevWorkOrderService.upsert(projection.id, upsertBody(rm.slug, prodev, 55), actor()),
    ]);

    expect([approve.status, upsert.status].sort()).toEqual(["fulfilled", "rejected"]);
    const failure = (approve.status === "rejected" ? approve : upsert) as PromiseRejectedResult;
    expect(failure.reason).toMatchObject({ statusCode: 409 });
  });
});
