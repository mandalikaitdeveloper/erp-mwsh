import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_CSV_COLUMNS } from "@erp/shared/item/import/import.schema";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../lib/locks.js";
import { bulkUpsertItemBatch } from "../../modules/application/item/import/bulk/bulk.upsert.js";
import * as importService from "../../modules/application/item/import/import.service.js";
import { itemImportQueue } from "../../modules/application/item/import/queue/item-import.queue.js";
import type { ItemImportRecord } from "../../modules/application/item/import/import.schema.js";
import { getItem, updateItem, type UpdateItemInput } from "../../modules/application/item/item.service.js";
import { bulkChangeItemOthers } from "../../modules/application/item/item-others.service.js";
import { bulkChangeItemStatus } from "../../modules/application/item/item-status.service.js";
import { unrestrictedSupplierAccess } from "../../modules/application/item/item-supplier.service.js";
import { trashItem, trashItemWithRecipe } from "../../modules/application/item/item-trash.service.js";
import { lockGroup, lockItemsAndConversions, lockOpenProjection } from "../../modules/application/prodev/internal/prodev.lock.shared.js";
import * as finishService from "../../modules/application/prodev/projection/finish.service.js";
import { ACTOR, PRDV, cleanupProdev, createFgItem, createRmItem, itemSku, pinSalesHistoryMonths } from "../prodev/prodev.fixtures.js";
import { seedProjection } from "../prodev/prodev.seed.js";

// S9a T12, BR14, AC20: a write outside Prodev that changes status, Others, Trash, Forecast Group, role, or recipe of a
// member item of an OPEN Projection is refused with 409 "Item dikelola Prodev". The item detail names the Projection.
// Real Postgres and Redis; the import worker runs through `processItemImportJob`.

const MESSAGE = "Item dikelola Prodev";
const GROUP = "Guard";
const IMPORT_ACTOR = "item-prodev-guard-import@test.local";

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
  await cleanupProdev();
  await prisma.loggingActivity.deleteMany({ where: { email: IMPORT_ACTOR } });
  const keys = await redisClient.keys("item-import:*");
  if (keys.length > 0) await redisClient.del(...keys);
  for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

async function seedWorld() {
  const rm = await createRmItem("guard");
  const { projection, members } = await seedProjection(GROUP, [{ key: "GRD1", bom: [{ component: rm, quantity: 2 }] }]);
  const member = members[0]!;
  const plain = await createFgItem({ sku: itemSku("GRDPLAIN"), name: `${PRDV} Plain`, status: "NEW_LAUNCHING" });
  return { rm, projection, member, plain };
}
type World = Awaited<ReturnType<typeof seedWorld>>;

const editInput = (item: { id: string; sku: string; name: string; version: number }, data: Record<string, unknown> = {}): UpdateItemInput => ({
  type: "FG",
  id: item.id,
  data: {
    sku: item.sku, name: item.name, category: `${PRDV}-CAT`, unit: `${PRDV}-UNIT`, size: 100, gender: "UNISEX",
    status: "NEW_LAUNCHING", version: item.version, ...data,
  } as Extract<UpdateItemInput, { type: "FG" }>["data"],
});

const stored = (id: string) => prisma.item.findUniqueOrThrow({ where: { id } });
const memberState = async (world: World) => {
  const item = await stored(world.member.id);
  const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: world.member.id }, orderBy: { id: "asc" } });
  const param = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: world.member.id } });
  return {
    status: item.status, is_others: item.is_others, deleted_at: item.deleted_at, version: item.version,
    lines: lines.map((line) => [line.component_item_id, Number(line.quantity)]),
    group: param.forecast_group_id, role: param.forecast_role,
  };
};

describe("AC20: the item edit of a member of an OPEN Projection", () => {
  test("refuses status ACTIVE with 409 and changes nothing", async () => {
    const world = await seedWorld();
    const before = await memberState(world);

    await expect(updateItem(editInput(world.member, { status: "ACTIVE" }), ACTOR)).rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect(await memberState(world)).toEqual(before);
  });

  test("refuses Others on with 409 and changes nothing", async () => {
    const world = await seedWorld();
    const before = await memberState(world);

    await expect(updateItem(editInput(world.member, { is_others: true }), ACTOR)).rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect(await memberState(world)).toEqual(before);
  });

  test("refuses a Forecast Group change with 409 and changes nothing", async () => {
    const world = await seedWorld();
    const before = await memberState(world);
    const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: before.group! } });

    await expect(updateItem(editInput(world.member, { forecast_change: { current: { id: group.id, version: group.version }, next: null } }), ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });

    expect(await memberState(world)).toEqual(before);
  });

  test("refuses a role change with 409 and changes nothing", async () => {
    const world = await seedWorld();
    const before = await memberState(world);
    const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: before.group! } });
    const next = { id: group.id, version: group.version, role: before.role === "MAIN_BOTTLE" ? ("VIAL" as const) : ("MAIN_BOTTLE" as const) };

    await expect(updateItem(editInput(world.member, { forecast_change: { current: { id: group.id, version: group.version }, next } }), ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });

    expect(await memberState(world)).toEqual(before);
  });

  test("refuses the FG Builder recipe step with 409 and keeps the recipe", async () => {
    const world = await seedWorld();
    const before = await memberState(world);

    await expect(updateItem(editInput(world.member, { recipe: { description: null, items: [{ component_item_id: world.rm.id, quantity: 9 }] } }), ACTOR))
      .rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect(await memberState(world)).toEqual(before);
  });

  test("still allows a name change that touches none of the guarded fields", async () => {
    const world = await seedWorld();

    const edited = await updateItem(editInput(world.member, { name: `${PRDV} Renamed` }), ACTOR);

    expect(edited.name).toBe(`${PRDV} Renamed`);
    expect((await stored(world.member.id)).status).toBe("NEW_LAUNCHING");
  });

  test("lets an item that no Projection manages change its status", async () => {
    const world = await seedWorld();

    const edited = await updateItem(editInput(world.plain, { status: "ACTIVE" }), ACTOR);

    expect(edited.status).toBe("ACTIVE");
  });
});

describe("AC20: Trash and the bulk actions", () => {
  test("trashItem refuses the member with 409 and keeps it live", async () => {
    const world = await seedWorld();

    await expect(trashItem("FG", world.member.id, ACTOR)).rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect((await stored(world.member.id)).deleted_at).toBeNull();
  });

  test("trashItemWithRecipe refuses the member with 409 and keeps the item and its recipe", async () => {
    const world = await seedWorld();
    const before = await memberState(world);

    await expect(trashItemWithRecipe(world.member.id, ACTOR, world.member.version)).rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect(await memberState(world)).toEqual(before);
  });

  test("trashItem still moves an item that no Projection manages to Trash", async () => {
    const world = await seedWorld();

    const trashed = await trashItem("FG", world.plain.id, ACTOR);

    expect(trashed.deleted_at).not.toBeNull();
  });

  test("a bulk status change that holds a member is refused as a whole", async () => {
    const world = await seedWorld();

    await expect(bulkChangeItemStatus("FG", { ids: [world.member.id, world.plain.id], status: "ACTIVE" }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect((await stored(world.member.id)).status).toBe("NEW_LAUNCHING");
    expect((await stored(world.plain.id)).status).toBe("NEW_LAUNCHING");
  });

  test("a bulk status change to the stored status of a member is not a change", async () => {
    const world = await seedWorld();

    const result = await bulkChangeItemStatus("FG", { ids: [world.member.id], status: "NEW_LAUNCHING" }, ACTOR);

    expect(result.count).toBe(1);
  });

  test("a bulk Others change that holds a member is refused as a whole", async () => {
    const world = await seedWorld();

    await expect(bulkChangeItemOthers("FG", { ids: [world.member.id, world.plain.id], is_others: true }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, message: MESSAGE });

    expect((await stored(world.member.id)).is_others).toBe(false);
    expect((await stored(world.plain.id)).is_others).toBe(false);
  });

  test("a bulk status change of items that no Projection manages goes through", async () => {
    const world = await seedWorld();

    const result = await bulkChangeItemStatus("FG", { ids: [world.plain.id], status: "ACTIVE" }, ACTOR);

    expect(result.count).toBe(1);
  });
});

describe("AC20: the item detail names the Projection", () => {
  test("returns prodev_projection { id, name } for a member and null for a non-member", async () => {
    const world = await seedWorld();

    const member = await getItem("FG", world.member.id);
    const plain = await getItem("FG", world.plain.id);

    expect(member.prodev_projection).toEqual({ id: world.projection.id, name: `${PRDV} ${GROUP}` });
    expect(plain.prodev_projection).toBeNull();
  });

  test("returns null once the Projection is FINISHED", async () => {
    const world = await seedWorld();
    await finishService.finish(world.projection.id, ACTOR);

    expect((await getItem("FG", world.member.id)).prodev_projection).toBeNull();
  });
});

describe("N9: the FG item import marks the member row as an error", () => {
  const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
  const fileOf = (skus: string[]) =>
    [
      ITEM_CSV_COLUMNS.FG.join(","),
      ...skus.map((sku) => {
        const values: Record<string, string> = { SKU: sku, NAME: `${PRDV} Imported`, CATEGORY: `${PRDV}-CAT`, UNIT: `${PRDV}-UNIT`, STATUS: "ACTIVE", OTHERS: "FALSE", SIZE: "100", GENDER: "UNISEX" };
        return ITEM_CSV_COLUMNS.FG.map((column) => cell(values[column] ?? "")).join(",");
      }),
    ].join("\n");

  test("the preview gives the member row the result error with the reason and keeps the other row", async () => {
    const world = await seedWorld();

    const preview = await importService.preview("FG", Buffer.from(fileOf([world.member.sku, world.plain.sku])), IMPORT_ACTOR, unrestrictedSupplierAccess);

    const memberRow = preview.rows.find((row) => row.sku === world.member.sku)!;
    const plainRow = preview.rows.find((row) => row.sku === world.plain.sku)!;
    expect(memberRow.result).toBe("error");
    expect(memberRow.errors).toEqual([`${MESSAGE}: ${PRDV} ${GROUP}`]);
    expect(plainRow.result).toBe("update");
  });

  test("the execute batch gives the member row an error under the item lock and writes the other row", async () => {
    const world = await seedWorld();
    const record = (sku: string): ItemImportRecord => ({
      sku, name: `${PRDV} Imported`, category: `${PRDV}-CAT`, unit: `${PRDV}-UNIT`, status: "ACTIVE", size: 100, gender: "UNISEX",
      min_stock: null, is_others: null, plan_purchase: null, purchase: null,
    });

    const outcome = await prisma.$transaction((tx) => bulkUpsertItemBatch(tx, "FG", [
      { row: 2, record: record(world.member.sku) },
      { row: 3, record: record(world.plain.sku) },
    ], IMPORT_ACTOR));

    expect(outcome.errors).toEqual([{ row: 2, sku: world.member.sku, message: `${MESSAGE}: ${PRDV} ${GROUP}` }]);
    expect(outcome.updated).toBe(1);
    expect((await stored(world.member.id)).status).toBe("NEW_LAUNCHING");
    expect((await stored(world.plain.id)).status).toBe("ACTIVE");
  });
});

describe("N7: a member status edit and a Projection save lock", () => {
  test("the edit waits on the Projection locks and then sees the membership", async () => {
    const world = await seedWorld();
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let held!: () => void;
    const heldSignal = new Promise<void>((resolve) => { held = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
      await lockOpenProjection(tx, world.projection.id);
      await lockGroup(tx, world.projection.group_id);
      await lockItemsAndConversions(tx, [world.member.id, world.rm.id]);
      held();
      await released;
    }, { maxWait: 10_000, timeout: 30_000 });
    await heldSignal;

    const outcome = updateItem(editInput(world.member, { status: "ACTIVE" }), ACTOR)
      .then(() => "done", (error: { statusCode?: number }) => `failed:${error.statusCode ?? "?"}`);
    try {
      expect(await Promise.race([outcome, Bun.sleep(300).then(() => "blocked")])).toBe("blocked");
    } finally {
      release();
      await holder;
    }

    expect(await outcome).toBe("failed:409");
    expect((await stored(world.member.id)).status).toBe("NEW_LAUNCHING");
  });
});
