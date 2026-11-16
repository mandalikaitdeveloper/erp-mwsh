import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { getLoss, listFg, saveAnchor } from "../../../modules/application/forecast/discontinue/discontinue.service.js";
import { listMaterials, saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import {
  ACTOR, PERIOD, cleanupDiscontinue, createFg, createRm, lockWaiters, setAnchor, setRecipe, setStock, waitUntil,
} from "./discontinue.fixtures.js";

// Plan T14, IM3, D12: the Discontinue views read `items.status` and the role rows, not finish_goods / raw_materials.

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const listQuery = (extra: Record<string, unknown> = {}) => ({ ...PERIOD, page: 1, take: 20, order: "asc" as const, search: "FDISC", ...extra });
const SAVER = { id: randomUUID(), email: "fdisc.saver@test.local" };

async function seedFg(key: string) {
  const fg = await createFg(key);
  const anchor = await createRm(`${key}-a`);
  const other = await createRm(`${key}-b`);
  await setRecipe(fg.id, [{ rm_id: anchor.id, quantity: "0.3" }, { rm_id: other.id, quantity: "0.7" }]);
  return { fg, anchor, other };
}

const fgCodes = async () => (await listFg(listQuery())).items.map((row) => row.fg_code);

describe("IM3 a Discontinue FG is an item with status DISCONTINUE and an active FG role", () => {
  test("is listed with the SKU as fg_code and the RM SKU as rm_code", async () => {
    const { fg, anchor } = await seedFg("IM1");

    const { items } = await listFg(listQuery());

    expect(items.map((row) => row.fg_code)).toEqual([fg.sku]);
    expect(items[0]?.recipe_rms.find((rm) => rm.rm_slug === anchor.slug)?.rm_code).toBe(anchor.sku);
  });

  test("leaves the item out when items.status changes to ACTIVE or NEW_LAUNCHING, and back in on DISCONTINUE", async () => {
    const { fg } = await seedFg("IM2");
    expect(await fgCodes()).toEqual([fg.sku]);

    await prisma.item.update({ where: { id: fg.id }, data: { status: "ACTIVE" } });
    expect(await fgCodes()).toEqual([]);
    await prisma.item.update({ where: { id: fg.id }, data: { status: "NEW_LAUNCHING" } });
    expect(await fgCodes()).toEqual([]);
    await prisma.item.update({ where: { id: fg.id }, data: { status: "DISCONTINUE" } });
    expect(await fgCodes()).toEqual([fg.sku]);
  });

  test("leaves the item out after its FG role is removed or the item is in Trash", async () => {
    const { fg } = await seedFg("IM3");
    await prisma.finishGoodDetail.update({ where: { item_id: fg.id }, data: { removed_at: new Date() } });
    expect(await fgCodes()).toEqual([]);
    await prisma.finishGoodDetail.update({ where: { item_id: fg.id }, data: { removed_at: null } });
    await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });
    expect(await fgCodes()).toEqual([]);
  });

  test("an RM-only item with status DISCONTINUE is not a Discontinue FG", async () => {
    const rm = await createRm("only", { status: "DISCONTINUE" });
    expect(await fgCodes()).toEqual([]);
    await expect(getLoss(rm.slug, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("a recipe RM whose RM role was removed is not a counted line (BR3)", async () => {
    const fg = await createFg("IM4");
    const live = await createRm("im4-live");
    const gone = await createRm("im4-gone", { roleRemoved: true });
    await setRecipe(fg.id, [{ rm_id: live.id, quantity: 1 }, { rm_id: gone.id, quantity: 1 }]);
    const onlyGone = await createFg("IM5");
    await setRecipe(onlyGone.id, [{ rm_id: gone.id, quantity: 1 }]);

    const { items } = await listFg(listQuery());

    expect(items.map((row) => row.fg_code)).toEqual([fg.sku]);
    expect(items[0]?.recipe_rms.map((rm) => rm.rm_slug)).toEqual([live.slug]);
  });

  test("the loss check reads the RM stock from item_stocks", async () => {
    const { fg, anchor } = await seedFg("IM6");
    await setAnchor(fg.id, anchor.id, 10);
    await setStock(anchor.id, 40);

    const loss = await getLoss(fg.slug, PERIOD);

    expect(loss.rows.find((row) => row.rm_slug === anchor.slug)?.stock).toBe(40);
  });

  test("the material view lists the RM of an anchored item and drops it after the status leaves DISCONTINUE", async () => {
    const { fg, anchor } = await seedFg("IM7");
    await setAnchor(fg.id, anchor.id, 10);
    const query = { ...PERIOD, page: 1, take: 20, order: "asc" as const, search: "FDISC" };
    expect((await listMaterials(query)).items.map((row) => row.rm_code)).toEqual([anchor.sku, `${anchor.sku.slice(0, -1)}b`]);

    await prisma.item.update({ where: { id: fg.id }, data: { status: "ACTIVE" } });

    expect((await listMaterials(query)).total).toBe(0);
  });
});

describe("N3, IM4 the item rows are locked before roles and status are judged", () => {
  async function holdItemLock(itemId: string, change: () => Promise<unknown>) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
      taken();
      await gate;
      await tx.item.update({ where: { id: itemId }, data: { status: "ACTIVE" } });
      await change();
    }, { timeout: 20_000 });
    await lockTaken;
    return { release, holder };
  }

  test("an anchor save waits for the item lock and is refused when the FG left DISCONTINUE meanwhile", async () => {
    const { fg, anchor } = await seedFg("L1");
    const { release, holder } = await holdItemLock(fg.id, async () => undefined);

    const saving = saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: anchor.slug, quantity: 5 }, ACTOR);
    const outcome = saving.then(() => "saved", (error: { statusCode?: number }) => `refused:${error.statusCode}`);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    release();
    await holder;

    expect(await outcome).toBe("refused:404");
    expect(await prisma.discontinueAnchor.count({ where: { fg_id: fg.id } })).toBe(0);
  });

  test("a Work Order save waits for the FG item lock and creates nothing for an FG that left DISCONTINUE meanwhile", async () => {
    const { fg, anchor } = await seedFg("L2");
    await setAnchor(fg.id, anchor.id, 10);
    const { release, holder } = await holdItemLock(fg.id, async () => undefined);

    const saving = saveWorkOrders({ ...PERIOD, idempotency_key: randomUUID() }, SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    release();
    await holder;
    const result = await saving;

    expect(result).toMatchObject({ created: 0, updated: 0, deleted: 0 });
    expect(await prisma.rMWorkOrder.count({ where: { source: "DISCONTINUE", ...PERIOD, rm: { item: { slug: { startsWith: "fdisc-" } } } } })).toBe(0);
  });
});

describe("N3, D14: a recipe RM added while the save waited for the locks is locked before it is read", () => {
  test("a Work Order save locks the RM that a recipe change committed between the discovery and the lock", async () => {
    const { fg, anchor } = await seedFg("E3");
    await setAnchor(fg.id, anchor.id, 10);
    const late = await createRm("E3-late");
    const hold = async (itemId: string, change: (tx: Prisma.TransactionClient) => Promise<void>) => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let taken!: () => void;
      const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
      const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
        taken();
        await gate;
        await change(tx);
      }, { timeout: 20_000 });
      await lockTaken;
      return { release, holder };
    };
    // The late RM is locked by another writer from the start; the save does not know it yet.
    const rmHolder = await hold(late.id, async () => undefined);
    const fgHolder = await hold(fg.id, async (tx) => {
      await tx.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: late.id, quantity: "0.1" } });
    });

    const saving = saveWorkOrders({ ...PERIOD, idempotency_key: randomUUID() }, SAVER);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    fgHolder.release();
    await fgHolder.holder;
    const state = await Promise.race([saving.then(() => "done"), Bun.sleep(600).then(() => "waiting")]);
    rmHolder.release();
    await rmHolder.holder;
    await saving;

    expect(state).toBe("waiting");
  });
});
