import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import * as itemLock from "../../../lib/item-lock.js";
import { saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { PERIOD, cleanupDiscontinue, createFg, createRm, lockWaiters, setAnchor, setRecipe, waitUntil } from "./discontinue.fixtures.js";

// IM4/D14: when a recipe change commits between the discovery and the item lock, the save does not add
// locks in a later pass (a second lock call can deadlock with a writer that holds the new RM). It restarts
// the whole transaction and locks every id in one sorted statement.

const lockSpy = spyOn(itemLock, "lockItems");
const SAVER = { id: randomUUID(), email: "fdisc.restart@test.local" };

beforeEach(async () => {
  await cleanupDiscontinue();
  lockSpy.mockClear();
});
afterEach(cleanupDiscontinue);
afterAll(() => lockSpy.mockRestore());

describe("saveWorkOrders item lock restart", () => {
  test("a recipe line added while the lock waits restarts the transaction with one sorted lock of every id", async () => {
    const fg = await createFg("R1");
    const a = await createRm("ra");
    const s = await createRm("rs");
    const added = await createRm("rn");
    await setRecipe(fg.id, [{ rm_id: a.id, quantity: 1 }, { rm_id: s.id, quantity: 2 }]);
    await setAnchor(fg.id, a.id, 10);

    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let held: () => void = () => {};
    const heldAt = new Promise<void>((resolve) => { held = resolve; });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE`;
      held();
      await gate;
      await tx.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: added.id, quantity: 3 } });
    });
    await heldAt;

    const save = saveWorkOrders({ ...PERIOD, idempotency_key: randomUUID() }, SAVER);
    await waitUntil(async () => (await lockWaiters()) > 0);
    release();
    await writer;
    const result = await save;

    expect(result.created).toBe(3);
    const everyId = [fg.id, a.id, s.id, added.id].sort();
    const calls = lockSpy.mock.calls.map((call) => [...new Set(call[1])].sort());
    // No call locks only a part of a set a later call adds to: the last call holds every id, sorted in one statement.
    expect(calls.at(-1)).toEqual(everyId);
    expect(calls.every((ids) => ids.length === 0 || ids.length >= 3)).toBe(true);
  });
});
