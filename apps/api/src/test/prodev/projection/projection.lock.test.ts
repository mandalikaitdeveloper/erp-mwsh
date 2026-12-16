import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../../lib/locks.js";
import { lockItemsInOrder } from "../../../lib/recipe-write.js";
import { updateItem } from "../../../modules/application/item/item.service.js";
import { lockGroup, lockItemsAndConversions, lockOpenProjection } from "../../../modules/application/prodev/internal/prodev.lock.shared.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import { saveProductionRecipe } from "../../../modules/application/production/recipe/recipe.service.js";
import { ACTOR, PRDV, cleanupProdev, createFgItem, createGroup, createRmItem, itemSku, pinSalesHistoryMonths } from "../prodev.fixtures.js";

// N7 (held-lock tests, rule 11): BR20 fixes one lock order: the PRODUCTION_RECIPE_GRAPH domain lock, the Projection, the
// Forecast Group, every touched item in one pass by id, then the unit conversions. Each test holds the first lock in one
// transaction, starts the second writer, asserts that it waits, releases, and asserts that the writer then finishes.

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await cleanupProdev();
  await restoreSetting();
});
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

const LAUNCH = { launch_month: 6, launch_year: 2031 };
const WAIT_MS = 300;

async function seedWorld() {
  const referenceGroup = await createGroup("PRDV Lock Ref");
  const refMain = await createFgItem({ sku: itemSku("LREFMAIN"), name: "PRDV LREF", status: "ACTIVE", group_id: referenceGroup.id, role: "MAIN_BOTTLE" });
  const refVial = await createFgItem({ sku: itemSku("LREFVIAL"), name: "PRDV LREF 2", status: "ACTIVE", group_id: referenceGroup.id, role: "VIAL" });
  const rm1 = await createRmItem("l1");
  const adoptGroup = await createGroup("PRDV Lock World");
  const newMain = await createFgItem({ sku: itemSku("LMAIN"), name: "PRDV Lock World", status: "NEW_LAUNCHING", group_id: adoptGroup.id, role: "MAIN_BOTTLE" });
  const newVial = await createFgItem({ sku: itemSku("LVIAL"), name: "PRDV Lock World", status: "NEW_LAUNCHING", group_id: adoptGroup.id, role: "VIAL" });
  const owner = await createFgItem({ sku: itemSku("LOWNER"), name: "PRDV Lock Owner", status: "ACTIVE" });
  const projection = await projectionService.create({
    group: { mode: "ADOPT", group_id: adoptGroup.id, gender: "UNISEX" },
    reference_group_id: referenceGroup.id,
    ...LAUNCH,
    horizon: 3,
    members: [
      { item_id: newMain.id, reference_item_id: refMain.id, bom: [{ component_item_id: rm1.id, quantity: 1 }] },
      { item_id: newVial.id, reference_item_id: refVial.id, bom: [{ component_item_id: rm1.id, quantity: 1 }] },
    ],
  }, ACTOR);
  return { referenceGroup, refMain, refVial, rm1, adoptGroup, newMain, newVial, owner, projection };
}
type World = Awaited<ReturnType<typeof seedWorld>>;

/** Opens a transaction that takes the first lock of a writer, signals, and waits for `release`. */
function hold(take: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  let held!: () => void;
  const heldSignal = new Promise<void>((resolve) => { held = resolve; });
  const done = prisma.$transaction(async (tx) => {
    await take(tx);
    held();
    await released;
  }, { maxWait: 10_000, timeout: 30_000 });
  return { release, done, held: heldSignal };
}

/** The locks that a Projection save holds in BR20 order, held until `release`. */
const holdProjectionLocks = (world: World) =>
  hold(async (tx) => {
    await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
    await lockOpenProjection(tx, world.projection.id);
    await lockGroup(tx, world.adoptGroup.id);
    await lockItemsAndConversions(tx, [world.newMain.id, world.newVial.id, world.rm1.id, world.refMain.id, world.refVial.id]);
  });

/**
 * Asserts that the writer still waits after `WAIT_MS`, then releases the holder. The release runs when the assertion fails
 * too, so a failed test never leaves a lock for the next test.
 */
async function expectWaitsThenRelease(outcome: Promise<string>, holder: ReturnType<typeof hold>): Promise<void> {
  try {
    expect(await Promise.race([outcome, Bun.sleep(WAIT_MS).then(() => "blocked")])).toBe("blocked");
  } finally {
    holder.release();
    await holder.done;
  }
}

const outcomeOf = <T>(promise: Promise<T>) =>
  promise.then(() => "done", (error: { statusCode?: number }) => `failed:${error.statusCode ?? "?"}`);

const recipeBody = (world: World) => ({ version: 1, items: [{ component_item_id: world.rm1.id, quantity: 4 }] });

const statusBody = (world: World, status: "ACTIVE" | "NEW_LAUNCHING") => ({
  type: "FG" as const,
  id: world.newMain.id,
  data: {
    sku: world.newMain.sku, name: world.newMain.name, category: `${PRDV}-CAT`, unit: `${PRDV}-UNIT`, size: 100, gender: "UNISEX" as const,
    status, version: world.newMain.version,
  },
});

const updateBody = (world: World) => ({
  group: { mode: "ADOPT" as const, group_id: world.adoptGroup.id, gender: "UNISEX" as const },
  reference_group_id: world.referenceGroup.id,
  ...LAUNCH,
  horizon: 3,
  version: world.projection.version,
  members: [
    { item_id: world.newMain.id, reference_item_id: world.refMain.id, bom: [{ component_item_id: world.rm1.id, quantity: 2 }] },
    { item_id: world.newVial.id, reference_item_id: world.refVial.id, bom: [{ component_item_id: world.rm1.id, quantity: 3 }] },
  ],
});

describe("BR20: lock order of a Projection save (N7)", () => {
  test("a Projection save that holds the locks blocks a production recipe save of a component until commit", async () => {
    const world = await seedWorld();
    const holder = holdProjectionLocks(world);
    await holder.held;

    const outcome = outcomeOf(saveProductionRecipe(world.owner.id, recipeBody(world), ACTOR));
    await expectWaitsThenRelease(outcome, holder);

    expect(await outcome).toBe("done");
    const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: world.owner.id } });
    expect(lines.map((line) => [line.component_item_id, Number(line.quantity)])).toEqual([[world.rm1.id, 4]]);
  });

  test("a Projection save that holds the locks blocks an item status edit of a member until commit", async () => {
    const world = await seedWorld();
    const holder = holdProjectionLocks(world);
    await holder.held;

    const outcome = outcomeOf(updateItem(statusBody(world, "ACTIVE"), ACTOR));
    await expectWaitsThenRelease(outcome, holder);

    // After the lock the edit sees the final state. T12 adds the member guard (409); before it the edit is allowed.
    expect(["done", "failed:409"]).toContain(await outcome);
  });

  test("a production recipe save that holds the graph lock blocks a Projection save until commit, then the save finishes", async () => {
    const world = await seedWorld();
    // The first lock of a recipe save only: items that the save locks later are not held, so the wait proves the graph lock.
    const holder = hold(async (tx) => {
      await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
    });
    await holder.held;

    const outcome = outcomeOf(projectionService.update(world.projection.id, updateBody(world), ACTOR));
    await expectWaitsThenRelease(outcome, holder);

    expect(await outcome).toBe("done");
    const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: world.newVial.id } });
    expect(lines.map((line) => Number(line.quantity))).toEqual([3]);
  });

  test("a writer that holds the row of a component blocks a Projection save until commit", async () => {
    const world = await seedWorld();
    // Another writer holds the component row (`lockItemsInOrder`); the Projection save locks it in the same one pass.
    const holder = hold(async (tx) => {
      await lockItemsInOrder(tx, [world.rm1.id]);
    });
    await holder.held;

    const outcome = outcomeOf(projectionService.update(world.projection.id, updateBody(world), ACTOR));
    await expectWaitsThenRelease(outcome, holder);

    expect(await outcome).toBe("done");
  });

  test("a member status edit that holds the item row blocks a Projection save until commit, then the save sees the final state", async () => {
    const world = await seedWorld();
    const holder = hold(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${world.newMain.id} FOR UPDATE`;
    });
    await holder.held;

    const outcome = outcomeOf(projectionService.update(world.projection.id, updateBody(world), ACTOR));
    await expectWaitsThenRelease(outcome, holder);

    expect(await outcome).toBe("done");
  });

  test("a Projection save, a production recipe save, and an item edit that run together all settle with no deadlock", async () => {
    const world = await seedWorld();

    const results = await Promise.allSettled([
      projectionService.update(world.projection.id, updateBody(world), ACTOR),
      saveProductionRecipe(world.owner.id, recipeBody(world), ACTOR),
      updateItem(statusBody(world, "ACTIVE"), ACTOR),
    ]);

    for (const result of results) {
      if (result.status === "rejected") {
        const reason = result.reason as { code?: string; message?: string; statusCode?: number };
        expect(`${reason.code ?? ""} ${reason.message ?? ""}`).not.toMatch(/40P01|deadlock/i);
      }
    }
    expect(results.filter((result) => result.status === "fulfilled").length).toBeGreaterThanOrEqual(2);
  });
});
