import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import prisma from "../../../config/prisma.js";
import { ResponseDiscontinueWorkOrderSaveSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { saveAnchor } from "../../../modules/application/forecast/discontinue/discontinue.service.js";
import { saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import {
  PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemOpenPo, createItemRm, createItemWorkOrder, createSupplier,
  lockWaiters, setItemAnchor, setItemForecastStatus, setItemRecipe, waitUntil,
} from "./discontinue.fixtures.js";
import { createLegacyFg, createLegacyRecipe, createLegacyRm } from "../../fixtures/legacy-rows.js";
import { cleanupLegacyUnits, markLegacyUnits } from "../../fixtures/recommendation-units.js";

// The legacy unit marker (recommendation approval BR20) is removed before the fixtures, as a PRODEV row restricts its Projection.
const cleanup = async () => {
  await cleanupLegacyUnits();
  await cleanupDiscontinue();
};
beforeEach(cleanup);
afterEach(cleanup);

const SAVER = { id: randomUUID(), email: "fdisc.saver@test.local" };
const body = (extra: Partial<{ month: number; year: number; idempotency_key: string }> = {}) => ({ ...PERIOD, idempotency_key: randomUUID(), ...extra });
const discontinueOrders = () => prisma.rMWorkOrder.findMany({ where: { source: "DISCONTINUE", ...PERIOD, item: { sku: { startsWith: "FDISC-" } } }, orderBy: { item_id: "asc" } });
const orderOf = (itemId: string) => prisma.rMWorkOrder.findFirst({ where: { item_id: itemId, source: "DISCONTINUE", ...PERIOD } });
const changesOf = (itemId: string) => prisma.rMWorkOrderChange.findMany({ where: { item_id: itemId }, orderBy: { created_at: "asc" } });

/** FG item with anchor A (1) and S (2): anchor 10 → A needs 10, S needs 20. */
async function seed() {
  const fg = await createItemFg("W1");
  const a = await createItemRm("wa");
  const s = await createItemRm("ws");
  await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }, { componentId: s.id, quantity: 2 }]);
  await setItemAnchor(fg, a, 10);
  return { fg, a, s };
}

async function allocate(workOrderId: number, item: { id: string; sku: string; type: "FG" | "RM" }) {
  const supplier = await createSupplier(`al${workOrderId}`);
  const po = await createItemOpenPo(`al${workOrderId}`, item, supplier.id, 5);
  await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: workOrderId, po_item_id: po.items[0]!.id, allocated_qty: 5, created_by: SAVER.email } });
}

describe("BR9 save Discontinue item Work Orders", () => {
  test("AC10: creates a DRAFT item Work Order per positive recommendation, source DISCONTINUE, rm_id NULL, with CREATED change rows", async () => {
    const { a, s } = await seed();

    const result = ResponseDiscontinueWorkOrderSaveSchema.parse(await saveWorkOrders(body(), SAVER));

    expect(result).toEqual({ created: 2, updated: 0, deleted: 0, skipped: [], replayed: false });
    expect(await orderOf(a.id)).toMatchObject({ status: "DRAFT", version: 1, source: "DISCONTINUE", rm_id: null, item_id: a.id, item_type: "RM", created_by: SAVER.email });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
    expect((await changesOf(s.id)).map((change) => [change.type, change.item_type, change.rm_id])).toEqual([["CREATED", "RM", null]]);
  });

  test("AC10: a replay with the same key returns the same result with replayed: true and writes nothing more", async () => {
    const { s } = await seed();
    const request = body();

    const first = await saveWorkOrders(request, SAVER);
    const replay = await saveWorkOrders(request, SAVER);

    expect(first).toEqual({ created: 2, updated: 0, deleted: 0, skipped: [], replayed: false });
    expect(replay).toEqual({ ...first, replayed: true });
    expect(await discontinueOrders()).toHaveLength(2);
    expect(await changesOf(s.id)).toHaveLength(1);
  });

  test("updates a DRAFT quantity with version + 1 and a QUANTITY_UPDATED change row", async () => {
    const { fg, a, s } = await seed();
    await saveWorkOrders(body(), SAVER);
    await prisma.discontinueAnchor.updateMany({ where: { item_id: fg.id }, data: { quantity: 15 } });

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

  test("AC11: an APPROVED Work Order whose recommendation changed is skipped with WORK_ORDER_APPROVED", async () => {
    const { s } = await seed();
    const approved = await createItemDiscontinueOrder(s, 7, { status: "APPROVED", createdBy: SAVER.email });

    const result = await saveWorkOrders(body(), SAVER);

    expect(result.skipped).toEqual([{ item_id: s.id, sku: s.sku, code: "WORK_ORDER_APPROVED" }]);
    expect(await orderOf(s.id)).toMatchObject({ id: approved.id, status: "APPROVED", version: 1 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(7);
  });

  test("deletes a DRAFT Work Order whose recommendation is 0, with a RESET change row", async () => {
    await seed();
    const orphan = await createItemRm("orphan");
    const draft = await createItemDiscontinueOrder(orphan, 4, { createdBy: SAVER.email });

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 2, deleted: 1 });
    expect(await prisma.rMWorkOrder.findUnique({ where: { id: draft.id } })).toBeNull();
    expect((await changesOf(orphan.id)).map((change) => [change.type, change.work_order_id])).toEqual([["RESET", draft.id]]);
  });

  // A unit of the new flow takes the below-allocated rule instead (material-work-order.guards.test.ts); a legacy unit keeps this skip.
  test("AC11: in a legacy unit a Work Order with a PO allocation stays unchanged and is skipped with WORK_ORDER_HAS_PURCHASE_ALLOCATIONS, for a new positive value and for 0", async () => {
    await markLegacyUnits([{ scope: "DISCONTINUE", ...PERIOD }]);
    const { s } = await seed();
    const orphan = await createItemRm("alloc0");
    const changed = await createItemDiscontinueOrder(s, 7, { createdBy: SAVER.email });
    const zero = await createItemDiscontinueOrder(orphan, 4, { createdBy: SAVER.email });
    await allocate(changed.id, s);
    await allocate(zero.id, orphan);

    const result = await saveWorkOrders(body(), SAVER);

    // Sorted by SKU: "FDISC-alloc0" before "FDISC-ws".
    expect(result.skipped).toEqual([
      { item_id: orphan.id, sku: orphan.sku, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" },
      { item_id: s.id, sku: s.sku, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" },
    ]);
    expect(await orderOf(s.id)).toMatchObject({ id: changed.id, version: 1 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(7);
    expect(await prisma.rMWorkOrder.findUnique({ where: { id: zero.id } })).not.toBeNull();
  });

  test("AC11: a finalized item period is skipped with ITEM_PERIOD_FINALIZED; the other rows are saved", async () => {
    const { a, s } = await seed();
    await setItemForecastStatus(s, "FINALIZED");

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 1, skipped: [{ item_id: s.id, sku: s.sku, code: "ITEM_PERIOD_FINALIZED" }] });
    expect(await orderOf(a.id)).not.toBeNull();
    expect(await orderOf(s.id)).toBeNull();
  });

  test("a DRAFT forecast period does not stop the save", async () => {
    const { s } = await seed();
    await setItemForecastStatus(s, "DRAFT");

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 2, skipped: [] });
  });

  test("leaves a General item Work Order of the same item and month untouched", async () => {
    const { s } = await seed();
    const general = await prisma.rMWorkOrder.create({ data: { item_id: s.id, item_type: "RM", ...PERIOD, quantity: 3, created_by: SAVER.email } });

    await saveWorkOrders(body(), SAVER);

    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: general.id } })).toMatchObject({ source: "GENERAL", version: 1 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
  });

  // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d): an old rm_id Work Order and an old anchor are untouched.
  test("AB3: an old rm_id Discontinue Work Order, an old anchor, and a General item Work Order are neither locked, changed, nor counted", async () => {
    const { a, s } = await seed();
    const oldFg = await createLegacyFg("OLDW");
    const oldRm = await createLegacyRm("old-w");
    await createLegacyRecipe(oldFg.id, [oldRm.id]);
    await prisma.discontinueAnchor.create({ data: { fg_id: oldFg.id, anchor_rm_id: oldRm.id, quantity: 50, ...PERIOD, created_by: SAVER.email, updated_by: SAVER.email } });
    const oldOrder = await prisma.rMWorkOrder.create({ data: { rm_id: oldRm.id, ...PERIOD, quantity: 6, source: "DISCONTINUE", created_by: SAVER.email } });
    const { order: generalOrder } = await createItemWorkOrder("save", 9);

    const result = await saveWorkOrders(body(), SAVER);

    expect(result).toMatchObject({ created: 2, updated: 0, deleted: 0, skipped: [] });
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: oldOrder.id } })).toMatchObject({ version: 1, status: "DRAFT", item_id: null });
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: oldOrder.id } })).quantity)).toBe(6);
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: generalOrder.id } })).toMatchObject({ source: "GENERAL", version: 1 });
    expect(Number((await orderOf(a.id))?.quantity)).toBe(10);
    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: oldOrder.id } })).toBe(0);
  });

  test("AB2: two parallel saves with different keys both succeed and leave one Work Order per item", async () => {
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
      await tx.discontinueAnchor.updateMany({ where: { item_id: fg.id }, data: { quantity: 25 } });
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
    // The save takes the month lock, then waits on this item row lock, so it holds the month lock meanwhile.
    const rowHolder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${s.id} FOR UPDATE`;
      taken();
      await gate;
    }, { timeout: 20_000 });
    await lockTaken;

    const saving = saveWorkOrders(body(), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    const anchoring = saveAnchor({ fg_item_id: fg.id, ...PERIOD, anchor_item_id: a.id, quantity: 30 }, SAVER.email);
    await waitUntil(async () => (await lockWaiters()) >= 2);
    expect(Number((await prisma.discontinueAnchor.findFirstOrThrow({ where: { item_id: fg.id } })).quantity)).toBe(10);
    release();
    await rowHolder;
    await saving;
    await anchoring;

    expect(Number((await orderOf(s.id))?.quantity)).toBe(20);
    expect(Number((await prisma.discontinueAnchor.findFirstOrThrow({ where: { item_id: fg.id } })).quantity)).toBe(30);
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

  test("AB2: two parallel calls with one key have one effect", async () => {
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
    await prisma.discontinueAnchor.updateMany({ data: { quantity: 12 }, where: { item: { sku: "FDISC-W1" } } });

    const other = await saveWorkOrders(request, { id: randomUUID(), email: "fdisc.other@test.local" });

    expect(other).toMatchObject({ replayed: false, updated: 2 });
    expect(Number((await orderOf(s.id))?.quantity)).toBe(24);
  });
});

describe("T09 the save sends a fixed number of statements", () => {
  /** One FG item of its own month with `count` counted components; anchor on the first one, so every component is a new DRAFT. */
  async function seedMonth(key: string, count: number, month: number) {
    const fg = await createItemFg(key);
    const components = [];
    for (let index = 0; index < count; index += 1) components.push(await createItemRm(`${key}-${index}`));
    await setItemRecipe(fg.id, components.map((component) => ({ componentId: component.id, quantity: 1 })));
    await setItemAnchor(fg, components[0]!, 10, { month, year: PERIOD.year });
  }

  const countSaveStatements = async (month: number) => {
    const spy = spyOn(pg.Client.prototype, "query");
    try {
      spy.mockClear();
      const result = await saveWorkOrders(body({ month }), SAVER);
      return { calls: spy.mock.calls.length, result };
    } finally {
      spy.mockRestore();
    }
  };

  test("a month of 1 material row and a month of 25 material rows send the same number of statements", async () => {
    await seedMonth("T1", 1, PERIOD.month);
    await seedMonth("T2", 25, PERIOD.month + 1);

    const small = await countSaveStatements(PERIOD.month);
    const large = await countSaveStatements(PERIOD.month + 1);

    expect(small.result).toMatchObject({ created: 1, updated: 0, deleted: 0 });
    expect(large.result).toMatchObject({ created: 25, updated: 0, deleted: 0 });
    expect(small.calls).toBeGreaterThan(0);
    expect(large.calls).toBe(small.calls);
  });
});
