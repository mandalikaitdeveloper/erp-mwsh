import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import {
  approveItemWorkOrder,
  listWorkOrders,
  resetByRm,
  resetWorkOrder,
  saveWorkOrder,
} from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import type { RequestUser } from "../../../types/index.js";
import { getForecastRm, getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import {
  approveWorkOrderWithClient,
  saveCorrectionWithClient,
} from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import * as prodevWorkOrderService from "../../../modules/application/prodev/work-order/work-order.service.js";
import { ACTOR, cleanupProdev, createRm, createRmItem, pinSalesHistoryMonths } from "../../prodev/prodev.fixtures.js";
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
  // The correction of an RM item restricts the item (L290); the PRDV fixture items of this file own such rows.
  await prisma.rMRecommendationCorrection.deleteMany({ where: { item: { sku: { contains: "PRDV" } } } });
  // S9: a Prodev item Work Order restricts its Projection (L290), so the item Work Orders of this file go first.
  await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: "RMWOS-" } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { startsWith: "RMWOS-" } } } });
  await cleanupProdev();
  await fixture.cleanup();
}
beforeEach(cleanup);
afterEach(cleanup);

/** One RM item with a General and a Prodev Work Order of the same period (S9a BR11). The Prodev row is older (lower id). */
async function seedBoth(prodevStatus: "DRAFT" | "APPROVED" = "DRAFT") {
  const rm = await createRmItem("wos");
  const { projection } = await seedProjection("Wos", [{ key: "WOS1", bom: [{ component: rm, quantity: 1 }] }]);
  const prodev = await createProdevWorkOrder({ itemId: rm.id, itemType: "RM", projectionId: projection.id, quantity: 100, status: prodevStatus });
  const general = await prisma.rMWorkOrder.create({
    data: { item_id: rm.id, item_type: "RM", ...PERIOD, quantity: 7, created_by: OTHER, updated_by: OTHER },
  });
  return { rm, projection, prodev, general };
}

/** The owner of an item Work Order writer (S3b-1 BR13). */
const ownerOf = (item: { id: string }) => ({ id: item.id, itemType: "RM" } as const);

/** A BOM component for the Projection that parents an old `rm_id` Work Order (the old row needs a parent Projection). */
const oldRowParent = async (key: string) => {
  const component = await createRmItem(`${key}-parent`);
  return seedProjection("Wos", [{ key: "WOS1", bom: [{ component, quantity: 1 }] }]);
};

const fresh = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });

describe("BR3: item General paths never read or change an old RM Prodev or Discontinue row (S3b-1)", () => {
  const FG_PERIOD = { month: PERIOD.month, year: PERIOD.year };

  /** An item R1 with a General Work Order, and an old RM X with a Prodev and a Discontinue row of the same period. */
  async function seedItemAndOld() {
    const old = await createRm("wos", { barcode: "PRDV-WOS" });
    const { projection } = await oldRowParent("old");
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

    const correction = await prisma.$transaction((tx) => saveCorrectionWithClient(tx, ownerOf(rm), { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, OTHER, null));

    expect(correction?.quantity).toBe(12);
  });

  // L234: the case reset an old RM beside its own Prodev row. The reset now takes an item id (BR3). The rule that stays: the
  // item reset guard reads item General rows only (the S9 migration dropped rm_work_orders_item_source_check, so an item
  // may hold PRODEV and DISCONTINUE rows too), so it never waits for the lock of an old RM Prodev row of the same period.
  test("the General forecast reset does not wait for a Prodev Work Order row lock", async () => {
    const old = await createRm("wos", { barcode: "PRDV-WOS" });
    const { projection } = await oldRowParent("reset");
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

  test("a correction of an item is not blocked by an APPROVED Discontinue Work Order of the period", async () => {
    const item = await fixture.createRm({ sku: "RMWOS-CORR-DISC" });
    await prisma.rMWorkOrder.create({
      data: { item_id: item.id, item_type: "RM", ...PERIOD, quantity: 50, status: "APPROVED", source: "DISCONTINUE", created_by: OTHER, updated_by: OTHER },
    });

    const correction = await prisma.$transaction((tx) => saveCorrectionWithClient(tx, ownerOf(item), { ...PERIOD, quantity: 12, reason: null, expected_version: 0 }, OTHER, null));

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

describe("BR10, BR21: approve by id and item", () => {
  const approve = (itemId: string, order: { id: number; version: number }, actorEmail: string) =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
      return approveWorkOrderWithClient(tx, { id: itemId, itemType: "RM" }, { ...PERIOD, work_order_id: order.id, expected_version: order.version }, actorEmail, null);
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

  test("an id of another item returns 404", async () => {
    const { prodev } = await seedBoth();
    const other = await createRmItem("wos-other");

    await expect(approve(other.id, prodev, APPROVER)).rejects.toMatchObject({ statusCode: 404 });
    expect((await fresh(prodev.id)).status).toBe("DRAFT");
  });
});

// S9a BR11 and S9b BR10 (the S9 migration dropped rm_work_orders_item_source_check): one item holds a General, a Prodev, and a
// Discontinue Work Order of one month. Every General reader and writer filters on `source` (D1).
describe("S9: General, Prodev, and Discontinue item Work Orders of one item and month", () => {
  const SYSTEM_USER: RequestUser = { id: "wos-s9", role: "system", perms: [], email: "wos-s9@test.local", is_system: true };

  /** Item R1 with a General (7, DRAFT), a Prodev (100, APPROVED), and a Discontinue (50, APPROVED) Work Order of PERIOD. */
  async function seedItemSources() {
    await fixture.pinSetting();
    const r1 = await fixture.createRm({ sku: "RMWOS-R1" });
    const fg = await fixture.createFg({ sku: "RMWOS-FGS" });
    await fixture.setRecipe(fg.id, [{ componentId: r1.id, quantity: 1 }]);
    await fixture.setForecast(fg.id, PERIOD.month, PERIOD.year, { base: 10 });
    const { projection } = await seedProjection("WosS9", [{ key: "WOSS9", bom: [{ component: r1, quantity: 1 }] }]);
    const prodev = await createProdevWorkOrder({ itemId: r1.id, itemType: "RM", projectionId: projection.id, quantity: 100, status: "APPROVED" });
    const discontinue = await prisma.rMWorkOrder.create({
      data: { item_id: r1.id, item_type: "RM", ...PERIOD, quantity: 50, status: "APPROVED", source: "DISCONTINUE", created_by: OTHER, updated_by: OTHER },
    });
    const general = await saveWorkOrder({ item_id: r1.id, ...PERIOD, work_order_quantity: 7, expected_work_order_id: null, expected_version: 0 }, OTHER);
    return { r1, prodev, discontinue, general };
  }

  test("S9b AC12: the General list, the Recommendation list, and the detail show only the General row", async () => {
    const { r1, general } = await seedItemSources();

    const workOrders = await listWorkOrders({ ...PERIOD, item_id: r1.id, page: 1, take: 100 });
    const detail = await getForecastRmDetail(prisma, r1.id, PERIOD.month, PERIOD.year, 3);
    const list = await getForecastRm(prisma, { search: "RMWOS-R1", start_month: PERIOD.month, start_year: PERIOD.year, horizon: 3 });

    expect(workOrders.items.map((row) => row.work_order_id)).toEqual([general.id!]);
    expect(detail).toMatchObject({ work_order_id: general.id, work_order_status: "DRAFT", work_order_quantity: 7 });
    expect(list.items.map((row) => row.work_order_id)).toEqual([general.id]);
    expect(list.items[0]).toMatchObject({ work_order_status: "DRAFT", work_order_quantity: 7 });
  });

  test("AC15: a General save and a General reset change only the General row", async () => {
    const { r1, prodev, discontinue, general } = await seedItemSources();

    const saved = await saveWorkOrder({ item_id: r1.id, ...PERIOD, work_order_quantity: 9, expected_work_order_id: general.id!, expected_version: general.version! }, OTHER);
    expect(saved).toMatchObject({ id: general.id, quantity: 9 });
    expect(await fresh(prodev.id)).toMatchObject({ quantity: prodev.quantity, version: prodev.version, status: "APPROVED", source: "PRODEV" });
    expect(await fresh(discontinue.id)).toMatchObject({ version: discontinue.version, status: "APPROVED", source: "DISCONTINUE" });

    await resetWorkOrder(r1.id, PERIOD.month, PERIOD.year, saved.id!, saved.version!, OTHER);

    expect(await prisma.rMWorkOrder.findUnique({ where: { id: general.id! } })).toBeNull();
    expect(await prisma.rMWorkOrder.count({ where: { item_id: r1.id } })).toBe(2);
    expect(await fresh(prodev.id)).toMatchObject({ version: prodev.version, status: "APPROVED" });
    expect(await fresh(discontinue.id)).toMatchObject({ version: discontinue.version, status: "APPROVED" });
  });

  test("approveItemWorkOrder refuses a PRODEV or DISCONTINUE item Work Order with 404 and changes nothing", async () => {
    const { r1, prodev, discontinue, general } = await seedItemSources();
    await prisma.rMWorkOrder.updateMany({ where: { id: { in: [prodev.id, discontinue.id] } }, data: { status: "DRAFT" } });
    const draftProdev = await fresh(prodev.id);
    const draftDiscontinue = await fresh(discontinue.id);

    await expect(approveItemWorkOrder(r1.id, { ...PERIOD, work_order_id: draftProdev.id, expected_version: draftProdev.version }, SYSTEM_USER, APPROVER))
      .rejects.toMatchObject({ statusCode: 404 });
    await expect(approveItemWorkOrder(r1.id, { ...PERIOD, work_order_id: draftDiscontinue.id, expected_version: draftDiscontinue.version }, SYSTEM_USER, APPROVER))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(await fresh(prodev.id)).toMatchObject({ status: "DRAFT", version: draftProdev.version, approved_by: null });
    expect(await fresh(discontinue.id)).toMatchObject({ status: "DRAFT", version: draftDiscontinue.version, approved_by: null });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: { in: [prodev.id, discontinue.id] }, type: "APPROVED" } })).toBe(0);
    // Positive control: the General row of the same item passes the source check (it may stop at a later gate, never at 404).
    const outcome = await approveItemWorkOrder(r1.id, { ...PERIOD, work_order_id: general.id!, expected_version: general.version! }, SYSTEM_USER, APPROVER)
      .then(() => 200, (error: { statusCode?: number }) => error.statusCode);
    expect(outcome).not.toBe(404);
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
  const upsertBody = (itemId: string, order: { id: number; version: number }, quantity: number) => ({
    idempotency_key: randomUUID(),
    rows: [{ item_id: itemId, ...PERIOD, quantity, expected_work_order_id: order.id, expected_version: order.version }],
  });
  const actor = () => ({ id: randomUUID(), email: ACTOR });

  test("approve holds the Work Order lock: the waiting upsert gets 409 and the quantity is unchanged", async () => {
    const { rm, projection, prodev } = await seedBoth();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const approver = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE`;
      const approved = await approveWorkOrderWithClient(tx, ownerOf(rm), { ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }, APPROVER, null);
      taken();
      await gate;
      return approved;
    }, { timeout: 20_000 });
    await lockTaken;

    const upsert = prodevWorkOrderService.upsert(projection.id, upsertBody(rm.id, prodev, 55), actor()).then(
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
      approveWorkOrderWithClient(tx, ownerOf(rm), { ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }, APPROVER, null),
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
        await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE`;
        return approveWorkOrderWithClient(tx, ownerOf(rm), { ...PERIOD, work_order_id: prodev.id, expected_version: prodev.version }, APPROVER, null);
      }),
      prodevWorkOrderService.upsert(projection.id, upsertBody(rm.id, prodev, 55), actor()),
    ]);

    expect([approve.status, upsert.status].sort()).toEqual(["fulfilled", "rejected"]);
    const failure = (approve.status === "rejected" ? approve : upsert) as PromiseRejectedResult;
    expect(failure.reason).toMatchObject({ statusCode: 409 });
  });
});
