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
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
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

const fixture = itemPlanningFixture("RMWOS-");

async function cleanup() {
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { slug: { startsWith: "prdv-" } } } });
  await cleanupProdev();
  await fixture.cleanup();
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

describe("BR3: item General paths never read or change an old RM Prodev or Discontinue row (S3b-1)", () => {
  const FG_PERIOD = { month: PERIOD.month, year: PERIOD.year };

  /** An item R1 with a General Work Order, and an old RM X with a Prodev and a Discontinue row of the same period. */
  async function seedItemAndOld() {
    const old = await createRm("wos", { barcode: "PRDV-WOS" });
    const { projection } = await seedProjection("Wos", [{ key: "WOS1", bom: [{ rm: old, quantity: 1 }] }]);
    const prodev = await createProdevWorkOrder({ rmId: old.id, projectionId: projection.id, quantity: 100 });
    const discontinue = await prisma.rMWorkOrder.create({
      data: { rm_id: old.id, ...PERIOD, quantity: 50, status: "DRAFT", source: "DISCONTINUE", created_by: OTHER, updated_by: OTHER },
    });
    const item = await fixture.createRm({ sku: "RMWOS-R1" });
    return { old, prodev, discontinue, item };
  }

  test("AC17b-save: an item save creates its own General row and leaves the old rows untouched; an old id as expected id is stale", async () => {
    const { old, prodev, discontinue, item } = await seedItemAndOld();

    await expect(saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 5, expected_work_order_id: prodev.id, expected_version: prodev.version }, OTHER))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_RM_WORK_ORDER" });
    const created = await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 5, expected_work_order_id: null, expected_version: 0 }, OTHER);

    expect(created.id).not.toBe(prodev.id);
    expect(Number((await fresh(prodev.id)).quantity)).toBe(100);
    expect((await fresh(prodev.id)).version).toBe(prodev.version);
    expect(await fresh(discontinue.id)).toMatchObject({ version: discontinue.version, source: "DISCONTINUE" });
    expect(await prisma.rMWorkOrder.count({ where: { rm_id: old.id } })).toBe(2);
    expect(await prisma.rMWorkOrder.count({ where: { item_id: item.id } })).toBe(1);
  });

  test("an item save edits its own row with its own id and version", async () => {
    const { prodev, item } = await seedItemAndOld();
    const general = await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 7, expected_work_order_id: null, expected_version: 0 }, OTHER);

    const saved = await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 9, expected_work_order_id: general.id!, expected_version: general.version! }, OTHER);

    expect(saved).toMatchObject({ id: general.id, quantity: 9 });
    expect(Number((await fresh(prodev.id)).quantity)).toBe(100);
  });

  test("an item reset deletes its own row only; an old Work Order id returns 404 and keeps the old row", async () => {
    const { prodev, discontinue, item } = await seedItemAndOld();
    const general = await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 7, expected_work_order_id: null, expected_version: 0 }, OTHER);

    await resetWorkOrder(item.id, PERIOD.month, PERIOD.year, general.id!, general.version!, OTHER);

    expect(await prisma.rMWorkOrder.findUnique({ where: { id: general.id! } })).toBeNull();
    await expect(resetWorkOrder(item.id, PERIOD.month, PERIOD.year, prodev.id, prodev.version, OTHER)).rejects.toMatchObject({ statusCode: 404 });
    await expect(resetWorkOrder(item.id, PERIOD.month, PERIOD.year, discontinue.id, discontinue.version, OTHER)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.rMWorkOrder.findUnique({ where: { id: prodev.id } })).not.toBeNull();
    expect(await prisma.rMWorkOrder.findUnique({ where: { id: discontinue.id } })).not.toBeNull();
  });

  test("AC4: the Work Order list shows the item General row only", async () => {
    const { item } = await seedItemAndOld();
    const general = await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 7, expected_work_order_id: null, expected_version: 0 }, OTHER);

    const result = await listWorkOrders({ ...FG_PERIOD, page: 1, take: 100 });

    const mine = result.items.filter((row) => row.sku === "RMWOS-R1");
    expect(mine.map((row) => row.work_order_id)).toEqual([general.id!]);
    expect(result.items.every((row) => row.item_id !== undefined)).toBe(true);
    expect(result.items.some((row) => row.approved_qty === 100 || row.approved_qty === 50)).toBe(false);
  });

  test("the list row, the detail, and the review filter read the item General row (old Prodev APPROVED)", async () => {
    const { item } = await seedItemAndOld();
    await prisma.rMWorkOrder.updateMany({ where: { source: "PRODEV", rm: { slug: { startsWith: "prdv-" } } }, data: { status: "APPROVED" } });
    await fixture.pinSetting();
    const fg = await fixture.createFg({ sku: "RMWOS-FG1" });
    await fixture.setRecipe(fg.id, [{ componentId: item.id, quantity: 1 }]);
    await fixture.setForecast(fg.id, PERIOD.month, PERIOD.year, { base: 10 });
    const general = await saveWorkOrder({ item_id: item.id, ...PERIOD, work_order_quantity: 7, expected_work_order_id: null, expected_version: 0 }, OTHER);

    const detail = await getForecastRmDetail(prisma, item.id, PERIOD.month, PERIOD.year, 3);
    const query = { search: "RMWOS-R1", start_month: PERIOD.month, start_year: PERIOD.year, horizon: 3 };
    const list = await getForecastRm(prisma, query);
    const pending = await getForecastRm(prisma, { ...query, work_order_review: "PENDING" });
    const approved = await getForecastRm(prisma, { ...query, work_order_review: "APPROVED" });

    expect(detail).toMatchObject({ item_id: item.id, work_order_id: general.id, work_order_status: "DRAFT", work_order_quantity: 7 });
    expect(list.items[0]).toMatchObject({ work_order_id: general.id, work_order_status: "DRAFT", work_order_quantity: 7 });
    expect(pending.items.map((row) => row.item_id)).toEqual([item.id]);
    expect(approved.items).toEqual([]);
  });

  test("an item without its own Work Order shows none although an old RM has one, and counts as EMPTY", async () => {
    const { item } = await seedItemAndOld();
    await fixture.pinSetting();
    const fg = await fixture.createFg({ sku: "RMWOS-FG2" });
    await fixture.setRecipe(fg.id, [{ componentId: item.id, quantity: 1 }]);
    await fixture.setForecast(fg.id, PERIOD.month, PERIOD.year, { base: 10 });

    const detail = await getForecastRmDetail(prisma, item.id, PERIOD.month, PERIOD.year, 3);
    const empty = await getForecastRm(prisma, { search: "RMWOS-R1", start_month: PERIOD.month, start_year: PERIOD.year, horizon: 3, work_order_review: "EMPTY" });

    expect(detail.work_order_id ?? null).toBeNull();
    expect(detail.work_order_status).toBeNull();
    expect(empty.items.map((row) => row.item_id)).toEqual([item.id]);
  });
});

describe("RM-owner paths kept for Purchase and S3b-2: correction (old RM rows), forecast reset (items, S3b-2 T11)", () => {
  test("a correction is not blocked by an APPROVED Prodev Work Order of the period", async () => {
    const { rm } = await seedBoth("APPROVED");

    const correction = await prisma.$transaction((tx) => saveCorrectionWithClient(tx, rm, { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, OTHER, null));

    expect(correction?.quantity).toBe(12);
  });

  // L234: the case reset an old RM beside its own Prodev row. The reset now takes an item id (BR3), and an item Work Order is
  // GENERAL only (rm_work_orders_item_source_check). The rule that stays: the item reset guard reads item General rows only,
  // so it never waits for the lock of an old RM Prodev row of the same period.
  test("the General forecast reset does not wait for a Prodev Work Order row lock", async () => {
    const old = await createRm("wos", { barcode: "PRDV-WOS" });
    const { projection } = await seedProjection("Wos", [{ key: "WOS1", bom: [{ rm: old, quantity: 1 }] }]);
    const item = await fixture.createRm({ sku: "RMWOS-RESET-PRODEV" });
    const prodev = await createProdevWorkOrder({ rmId: old.id, projectionId: projection.id, quantity: 100 });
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
        resetByRm(item.id, PERIOD.month, PERIOD.year, OTHER).then(() => "done"),
        Bun.sleep(3_000).then(() => "blocked"),
      ]);
      expect(outcome).toBe("done");
    } finally {
      release();
      await holder;
    }
  });
});


describe("RM-owner paths kept for Discontinue (S3b-2 / S9): correction (old RM rows) and forecast reset (items, T11)", () => {
  const createDiscontinue = (rmId: string, status: "DRAFT" | "APPROVED", quantity = 50) =>
    prisma.rMWorkOrder.create({
      data: { rm_id: rmId, ...PERIOD, quantity, status, source: "DISCONTINUE", created_by: OTHER, updated_by: OTHER },
    });

  test("a correction is not blocked by an APPROVED Discontinue Work Order of the period", async () => {
    const rm = await createRm("wod");
    await createDiscontinue(rm.id, "APPROVED");

    const correction = await prisma.$transaction((tx) => saveCorrectionWithClient(tx, rm, { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, OTHER, null));

    expect(correction?.quantity).toBe(12);
  });

  // L234: the same rule as the Prodev case above, with an old RM Discontinue row (reset takes an item id, BR3).
  test("the General forecast reset does not wait for a Discontinue Work Order row lock and leaves the row", async () => {
    const rm = await createRm("wod");
    const item = await fixture.createRm({ sku: "RMWOS-RESET-DISC" });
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
        resetByRm(item.id, PERIOD.month, PERIOD.year, OTHER).then(() => "done"),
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
