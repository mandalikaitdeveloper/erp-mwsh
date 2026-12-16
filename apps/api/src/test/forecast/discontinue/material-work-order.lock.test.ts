import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import {
  PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemRm, lockWaiters, setItemAnchor, setItemForecastStatus, setItemRecipe, waitUntil,
} from "./discontinue.fixtures.js";

// N2, rule 11: the Work Order save takes its locks in the order of flow.md → Lock order:
// unit SHARED → month advisory lock → items FOR UPDATE → item forecasts FOR SHARE → Discontinue Work Orders FOR UPDATE → stage gate.
beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const SAVER = { id: randomUUID(), email: "fdisc.saver@test.local" };
const UNIT: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };
const body = (idempotency_key: string = randomUUID()) => ({ ...PERIOD, idempotency_key });
const discontinueOrders = () => prisma.rMWorkOrder.findMany({ where: { source: "DISCONTINUE", ...PERIOD, item: { sku: { startsWith: "FDISC-" } } } });

/** FG item with anchor A (1) and S (2): anchor 10 → A needs 10, S needs 20. */
async function seed() {
  const fg = await createItemFg("L1");
  const a = await createItemRm("la");
  const s = await createItemRm("ls");
  await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }, { componentId: s.id, quantity: 2 }]);
  await setItemAnchor(fg, a, 10);
  return { fg, a, s };
}

/** A transaction that holds its locks until `release()`; resolves `held` once the locks are taken. */
function holdTransaction(take: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let taken!: () => void;
  const held = new Promise<void>((resolve) => { taken = resolve; });
  const done = prisma.$transaction(async (tx) => {
    await take(tx);
    taken();
    await gate;
  }, { timeout: 30_000 });
  return { held, release, done };
}

/** True when the month advisory lock of the PERIOD is free (the probe takes it and drops it at the end of its transaction). */
const monthLockIsFree = (): Promise<boolean> =>
  prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<Array<{ ok: boolean }>>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${`forecast-discontinue:${PERIOD.year}-${PERIOD.month}`}::text, 0)) AS ok`;
    return row?.ok ?? false;
  });

/** The text of the lock error (SQLSTATE 55P03) of a NOWAIT probe, or null when the probe got the lock. */
const nowaitFailure = async (probe: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<unknown>): Promise<string | null> => {
  try {
    await prisma.$transaction(async (tx) => { await probe(tx); });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

describe("N2 held sign-off unit lock", () => {
  test("a save waits on a held unit lock (lockUnits EXCLUSIVE) before it takes the month lock, then completes with one effect", async () => {
    await seed();
    const holder = holdTransaction((tx) => lockUnits(tx, [UNIT], "EXCLUSIVE"));
    await holder.held;

    const saving = saveWorkOrders(body(), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);

    expect(await monthLockIsFree()).toBe(true);
    expect(await discontinueOrders()).toHaveLength(0);
    holder.release();
    await holder.done;
    const result = await saving;

    expect(result).toEqual({ created: 2, updated: 0, deleted: 0, skipped: [], replayed: false });
    expect(await discontinueOrders()).toHaveLength(2);
  });
});

describe("N2 held idempotency key", () => {
  test("a save waits on an identical running save that holds the key, then replays its result: one effect", async () => {
    const { s } = await seed();
    const key = randomUUID();
    // The first save takes the month lock, then waits on this item row lock, so its key is held until the row is free.
    const holder = holdTransaction(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${s.id} FOR UPDATE`; });
    await holder.held;
    const first = saveWorkOrders(body(key), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);

    const second = saveWorkOrders(body(key), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 2);
    expect(await discontinueOrders()).toHaveLength(0);
    holder.release();
    await holder.done;
    const results = await Promise.all([first, second]);

    expect(results.map((result) => result.replayed)).toEqual([false, true]);
    expect(results[1]).toEqual({ ...results[0], replayed: true });
    expect(await discontinueOrders()).toHaveLength(2);
    expect(await prisma.discontinueWorkOrderBatch.count({ where: { idempotency_key: key } })).toBe(1);
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: s.id } })).toBe(1);
  });
});

describe("N2 lock order of the save", () => {
  test("a save blocked on a held item forecast row holds the month lock and the item rows already (month → items → forecasts)", async () => {
    const { s } = await seed();
    await setItemForecastStatus(s, "DRAFT");
    const holder = holdTransaction(async (tx) => { await tx.$queryRaw`SELECT id FROM rm_forecasts WHERE item_id = ${s.id} FOR UPDATE`; });
    await holder.held;

    const saving = saveWorkOrders(body(), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);

    expect(await monthLockIsFree()).toBe(false);
    expect(await nowaitFailure((tx) => tx.$queryRaw`SELECT id FROM items WHERE id = ${s.id} FOR UPDATE NOWAIT`)).toContain("55P03");
    holder.release();
    await holder.done;

    expect(await saving).toMatchObject({ created: 2, replayed: false });
  });

  test("a save blocked on a held Discontinue Work Order row holds the item forecast rows already (forecasts → Work Orders)", async () => {
    const { s } = await seed();
    await setItemForecastStatus(s, "DRAFT");
    const draft = await createItemDiscontinueOrder(s, 7, { createdBy: SAVER.email });
    const holder = holdTransaction(async (tx) => { await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${draft.id} FOR UPDATE`; });
    await holder.held;

    const saving = saveWorkOrders(body(), SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);

    expect(await nowaitFailure((tx) => tx.$queryRaw`SELECT id FROM rm_forecasts WHERE item_id = ${s.id} FOR UPDATE NOWAIT`)).toContain("55P03");
    holder.release();
    await holder.done;

    expect(await saving).toMatchObject({ created: 1, updated: 1, replayed: false });
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: draft.id } })).quantity)).toBe(20);
  });
});
