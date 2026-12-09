import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { ResponseDiscontinueWorkOrderSaveSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { saveAnchor } from "../../../modules/application/forecast/discontinue/discontinue.service.js";
import { saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import {
  PERIOD, cleanupDiscontinue, createFg, createItemWorkOrder, createOpenPo, createRm, createSupplier, lockWaiters, setAnchor, setRecipe, waitUntil,
} from "./discontinue.fixtures.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const SAVER = { id: randomUUID(), email: "fdisc.saver@test.local" };
const body = (extra: Partial<{ month: number; year: number; idempotency_key: string }> = {}) => ({ ...PERIOD, idempotency_key: randomUUID(), ...extra });
const discontinueOrders = () => prisma.rMWorkOrder.findMany({ where: { source: "DISCONTINUE", ...PERIOD, rm: { slug: { startsWith: "fdisc-" } } }, orderBy: { rm_id: "asc" } });
const orderOf = (rmId: string) => prisma.rMWorkOrder.findFirst({ where: { rm_id: rmId, source: "DISCONTINUE", ...PERIOD } });
const changesOf = (rmId: string) => prisma.rMWorkOrderChange.findMany({ where: { rm_id: rmId }, orderBy: { created_at: "asc" } });

/** FG with anchor A (1) and RM S (2): anchor 10 → A needs 10, S needs 20. */
async function seed() {
  const fg = await createFg("W1");
  const a = await createRm("wa");
  const s = await createRm("ws");
  await setRecipe(fg.id, [{ rm_id: a.id, quantity: 1 }, { rm_id: s.id, quantity: 2 }]);
  await setAnchor(fg.id, a.id, 10);
  return { fg, a, s };
}

const createOrder = (rmId: string, quantity: number, status: "DRAFT" | "APPROVED" = "DRAFT") =>
  prisma.rMWorkOrder.create({ data: { rm_id: rmId, ...PERIOD, quantity, status, source: "DISCONTINUE", created_by: SAVER.email, updated_by: SAVER.email } });

async function allocate(workOrderId: number, rmId: string) {
  const supplier = await createSupplier(`al${workOrderId}`);
  const po = await createOpenPo(`al${workOrderId}`, rmId, supplier.id, 5);
  await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: workOrderId, po_item_id: po.items[0]!.id, allocated_qty: 5, created_by: SAVER.email } });
}

describe("BR9 save Discontinue Work Orders", () => {
  test("creates a DRAFT Work Order per positive recommendation, with CREATED change rows", async () => {
    const { a, s } = await seed();

    const result = ResponseDiscontinueWorkOrderSaveSchema.parse(await saveWorkOrders(body(), SAVER));

    expect(result).toEqual({ created: 2, updated: 0, deleted: 0, skipped: [], replayed: false });
    expect(await orderOf(a.id)).toMatchObject({ status: "DRAFT", version: 1, created_by: SAVER.email });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
    expect((await changesOf(s.id)).map((change) => change.type)).toEqual(["CREATED"]);
  });

  test("updates a DRAFT quantity with version + 1 and a QUANTITY_UPDATED change row", async () => {
    const { fg, a, s } = await seed();
    await saveWorkOrders(body(), SAVER);
    await prisma.discontinueAnchor.updateMany({ where: { fg_id: fg.id }, data: { quantity: 15 } });

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 0, updated: 2, deleted: 0, skipped: [] });
    expect(await orderOf(s.id)).toMatchObject({ version: 2, status: "DRAFT" });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(30);
    expect((await changesOf(a.id)).map((change) => change.type)).toEqual(["CREATED", "QUANTITY_UPDATED"]);
  });

  test("an unchanged recommendation writes nothing", async () => {
    const { s } = await seed();
    await saveWorkOrders(body(), SAVER);

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 0, updated: 0, deleted: 0, skipped: [] });
    expect(await orderOf(s.id)).toMatchObject({ version: 1 });
  });

  test("skips an APPROVED Work Order whose recommendation changed", async () => {
    const { s } = await seed();
    const approved = await createOrder(s.id, 7, "APPROVED");

    const result = await saveWorkOrders(body(), SAVER);

    expect(result.skipped).toEqual([{ rm_slug: s.slug, code: "WORK_ORDER_APPROVED" }]);
    expect(await orderOf(s.id)).toMatchObject({ id: approved.id, status: "APPROVED", version: 1 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(7);
  });

  test("deletes a DRAFT Work Order whose recommendation is 0, with a RESET change row", async () => {
    await seed();
    const orphan = await createRm("orphan");
    const draft = await createOrder(orphan.id, 4);

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 2, deleted: 1 });
    expect(await prisma.rMWorkOrder.findUnique({ where: { id: draft.id } })).toBeNull();
    expect((await changesOf(orphan.id)).map((change) => [change.type, change.work_order_id])).toEqual([["RESET", draft.id]]);
  });

  test("a Work Order with a PO allocation stays unchanged and is reported, for a new positive value and for 0", async () => {
    const { s } = await seed();
    const orphan = await createRm("alloc0");
    const changed = await createOrder(s.id, 7);
    const zero = await createOrder(orphan.id, 4);
    await allocate(changed.id, s.id);
    await allocate(zero.id, orphan.id);

    const result = await saveWorkOrders(body(), SAVER);

    // Sorted by RM slug: "fdisc-rm-alloc0" before "fdisc-rm-ws".
    expect(result.skipped).toEqual([
      { rm_slug: orphan.slug, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" },
      { rm_slug: s.slug, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" },
    ]);
    expect(await orderOf(s.id)).toMatchObject({ id: changed.id, version: 1 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(7);
    expect(await prisma.rMWorkOrder.findUnique({ where: { id: zero.id } })).not.toBeNull();
  });

  test("a finalized RM period refuses its row; the other rows are saved", async () => {
    const { a, s } = await seed();
    const forecastFor = new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 1));
    await prisma.rMForecast.create({
      data: { rm_id: s.id, ...PERIOD, base_forecast: 1, final_forecast: 1, forecast_for: forecastFor, generated_in: forecastFor, status: "FINALIZED", updated_by: SAVER.email },
    });

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 1, skipped: [{ rm_slug: s.slug, code: "RM_PERIOD_FINALIZED" }] });
    expect(await orderOf(a.id)).not.toBeNull();
    expect(await orderOf(s.id)).toBeNull();
  });

  test("leaves a General Work Order of the same RM and month untouched", async () => {
    const { s } = await seed();
    const general = await prisma.rMWorkOrder.create({ data: { rm_id: s.id, ...PERIOD, quantity: 3, created_by: SAVER.email } });

    await saveWorkOrders(body(), SAVER);

    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: general.id } })).toMatchObject({ source: "GENERAL", version: 1 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
  });

  test("BR21: an item Work Order of the same month is neither locked nor changed; the old rows save as before", async () => {
    const { a, s } = await seed();
    const { order: itemOrder } = await createItemWorkOrder("save", 9);
    await createOrder(s.id, 5);

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 1, updated: 1, deleted: 0, skipped: [] });
    expect(Number((await orderOf(a.id))?.quantity)).toBe(10);
    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemOrder.id } })).toMatchObject({ rm_id: null, version: 1, status: "DRAFT" });
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemOrder.id } })).quantity)).toBe(9);
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: itemOrder.id } })).toBe(0);
  });

  test("N3: two parallel saves with different keys both succeed and leave one Work Order per RM", async () => {
    await seed();

    const outcomes = await Promise.allSettled([saveWorkOrders(body(), SAVER), saveWorkOrders(body(), SAVER)]);

    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await discontinueOrders()).toHaveLength(2);
  });
});

describe("D14, T07 held-lock races on the month lock", () => {
  test("an anchor write holds the month lock: the waiting Work Order save uses the new anchor", async () => {
    const { fg, s } = await seed();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`forecast-discontinue:${PERIOD.year}-${PERIOD.month}`}::text, 0))`;
      await tx.discontinueAnchor.updateMany({ where: { fg_id: fg.id }, data: { quantity: 25 } });
      taken();
      await gate;
    }, { timeout: 20_000 });
    await lockTaken;

    const saving = saveWorkOrders(body(), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    release();
    await writer;
    await saving;

    expect(Number((await orderOf(s.id))?.quantity)).toBe(50);
  });

  test("a Work Order save holds the month lock: the waiting anchor save commits after it", async () => {
    const { fg, a, s } = await seed();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    // The save takes the month lock, then waits on this RM row lock, so it holds the month lock meanwhile.
    const rowHolder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${s.id} FOR UPDATE`;
      taken();
      await gate;
    }, { timeout: 20_000 });
    await lockTaken;

    const saving = saveWorkOrders(body(), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    const anchoring = saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: a.slug, quantity: 30 }, SAVER.email);
    await waitUntil(async () => (await lockWaiters()) >= 2);
    expect(Number((await prisma.discontinueAnchor.findFirstOrThrow({ where: { fg_id: fg.id } })).quantity)).toBe(10);
    release();
    await rowHolder;
    await saving;
    await anchoring;

    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
    expect(Number((await prisma.discontinueAnchor.findFirstOrThrow({ where: { fg_id: fg.id } })).quantity)).toBe(30);
  });
});

describe("S11, T08 idempotency", () => {
  test("a replay with the same key has one effect and returns replayed: true", async () => {
    const { s } = await seed();
    const request = body();

    const first = await saveWorkOrders(request, SAVER);
    const replay = await saveWorkOrders(request, SAVER);

    expect(first.replayed).toBe(false);
    expect(replay).toEqual({ ...first, replayed: true });
    expect(await orderOf(s.id)).toMatchObject({ version: 1 });
    expect(await changesOf(s.id)).toHaveLength(1);
  });

  test("the same key with another month is 409 IDEMPOTENCY_CONFLICT", async () => {
    await seed();
    const request = body();
    await saveWorkOrders(request, SAVER);

    await expect(saveWorkOrders({ ...request, month: PERIOD.month + 1 }, SAVER)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
  });

  test("two parallel calls with one key have one effect", async () => {
    const { s } = await seed();
    const request = body();

    const results = await Promise.all([saveWorkOrders(request, SAVER), saveWorkOrders(request, SAVER)]);

    expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
    expect(await prisma.discontinueWorkOrderBatch.count({ where: { idempotency_key: request.idempotency_key } })).toBe(1);
    expect(await changesOf(s.id)).toHaveLength(1);
  });

  test("the key is scoped per actor: another actor with the same key is not a replay", async () => {
    const { s } = await seed();
    const request = body();
    await saveWorkOrders(request, SAVER);
    await prisma.discontinueAnchor.updateMany({ data: { quantity: 12 }, where: { fg: { code: "FDISC-W1" } } });

    const other = await saveWorkOrders(request, { id: randomUUID(), email: "fdisc.other@test.local" });

    expect(other).toMatchObject({ replayed: false, updated: 2 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(24);
  });
});
