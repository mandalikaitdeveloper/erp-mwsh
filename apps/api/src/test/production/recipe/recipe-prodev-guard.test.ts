import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { applyProductionRecipeChunk } from "../../../modules/application/production/recipe/import/bulk/bulk.upsert.js";
import { getImportSnapshot } from "../../../modules/application/production/recipe/import/import-cache.shared.js";
import { preview } from "../../../modules/application/production/recipe/import/import.service.js";
import { productionRecipeImportQueue } from "../../../modules/application/production/recipe/import/queue/recipe-import.queue.js";
import { deleteProductionRecipe, saveProductionRecipe } from "../../../modules/application/production/recipe/recipe.service.js";
import { ACTOR, PRDV, cleanupProdev, createRmItem, pinSalesHistoryMonths } from "../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../prodev/prodev.seed.js";

// S9a T12, BR14, AC11: a member item of an OPEN Projection answers 409 on the production recipe save and delete, before
// `requireFgRecipeTarget` would answer 404 for a NEW_LAUNCHING item. The recipe import marks that row (preview and execute).

const MESSAGE = "Item dikelola Prodev";
const GROUP = "RecGuard";
const IMPORT_ACTOR = "recipe-prodev-guard-import@test.local";
const HEADERS = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"];

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await cleanupAll();
  await restoreSetting();
});
beforeEach(cleanupAll);
afterEach(cleanupAll);

async function cleanupAll(): Promise<void> {
  await productionRecipeImportQueue.drain(true);
  await cleanupProdev();
}

async function seedWorld() {
  const rm = await createRmItem("recguard");
  const other = await createRmItem("recguard2");
  const { projection, members } = await seedProjection(GROUP, [{ key: "RGD1", bom: [{ component: rm, quantity: 2 }] }]);
  return { rm, other, projection, member: members[0]! };
}
type World = Awaited<ReturnType<typeof seedWorld>>;

const linesOf = async (itemId: string) =>
  (await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: itemId }, orderBy: { id: "asc" } }))
    .map((line) => [line.component_item_id, Number(line.quantity)]);

const memberVersion = async (world: World) => (await prisma.item.findUniqueOrThrow({ where: { id: world.member.id } })).version;

describe("AC11: the production recipe save and delete of a member of an OPEN Projection", () => {
  test("the save answers 409, not 404, and keeps the recipe", async () => {
    const world = await seedWorld();
    const before = await linesOf(world.member.id);

    await expect(saveProductionRecipe(world.member.id, { version: await memberVersion(world), items: [{ component_item_id: world.other.id, quantity: 7 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect(await linesOf(world.member.id)).toEqual(before);
  });

  test("the delete answers 409, not 404, and keeps the recipe", async () => {
    const world = await seedWorld();
    const before = await linesOf(world.member.id);

    await expect(deleteProductionRecipe(world.member.id, ACTOR)).rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect(await linesOf(world.member.id)).toEqual(before);
    expect(before.length).toBe(1);
  });

  test("an item that no Projection manages keeps its old answer 404 while it is NEW_LAUNCHING", async () => {
    const world = await seedWorld();
    await prisma.item.update({ where: { id: world.member.id }, data: { status: "NEW_LAUNCHING" } });
    await prisma.prodevProjection.update({ where: { id: world.projection.id }, data: { status: "FINISHED" } });

    await expect(deleteProductionRecipe(world.member.id, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("AC11: the production recipe import marks the member row", () => {
  const csv = (world: World): Buffer =>
    Buffer.from([HEADERS.join(","), [world.member.sku, world.other.sku, "3", "FALSE"].join(",")].join("\r\n"), "utf8");

  test("the preview gives the row the Prodev reason and counts no valid group", async () => {
    const world = await seedWorld();

    const saved = await preview(csv(world), IMPORT_ACTOR);

    const row = saved.rows.find((entry) => entry.fg_sku === world.member.sku)!;
    expect(row.status).toBe("skipped");
    expect(row.errors.map((issue) => issue.message)).toEqual([`${MESSAGE}: ${PRDV} ${GROUP}`]);
    expect(saved.valid_fg).toBe(0);
  });

  test("the execute chunk skips a group whose FG item became a member after the preview", async () => {
    const world = await seedWorld();
    const saved = await preview(csv(world), IMPORT_ACTOR);
    expect(saved.valid_fg).toBe(0);
    const snapshot = await getImportSnapshot(saved.import_id, IMPORT_ACTOR);
    const group = snapshot?.groups.find((entry) => entry.fg_sku === world.member.sku);
    if (!snapshot || !group) throw new Error("the snapshot holds the group");
    // A snapshot made before the item joined the Projection has no row error: clear it, as the old preview would.
    const writable = { ...group, errors: [], fg_item_id: world.member.id, items: [{ component_item_id: world.other.id, rm_sku: world.other.sku, quantity: 3, unit_id: null, use_size_calc: false, row_number: 2 }] };
    const payload = { import_id: saved.import_id, actor_email: IMPORT_ACTOR, mode: "replace" as const, payload_hash: snapshot.payload_hash, total_fg: 1, total_rows: 1, orphan_rows: 0 };

    const results = await applyProductionRecipeChunk(payload, [writable]);

    expect(results[0]?.outcome).toBe("skipped");
    expect(results[0]?.reasons.map((reason) => reason.message)).toEqual([`${MESSAGE}: ${PRDV} ${GROUP}`]);
    expect(await linesOf(world.member.id)).toEqual([[world.rm.id, 2]]);
  });
});
