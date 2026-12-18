import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client as PgClient } from "pg";
import prisma from "../../../config/prisma.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import {
  RequestProdevProjectionSchema,
  RequestUpdateProdevProjectionSchema,
  ResponseProdevBomSchema,
  ResponseProdevProjectionListSchema,
  ResponseProdevProjectionSchema,
  ResponseProdevSalesSchema,
  type RequestProdevProjectionDTO,
} from "../../../modules/application/prodev/projection/projection.schema.js";
import {
  ACTOR, PRDV, addItemIssuance, bulkFgItems, cleanupProdev, createChannel, createFgItem, createGroup, createItemUnitConversion, createRmItem,
  itemSku, pinSalesHistoryMonths, setItemRecipe,
} from "../prodev.fixtures.js";
import { LAUNCH as SEED_LAUNCH, createProdevWorkOrder } from "../prodev.seed.js";
import { createLegacyFg, createLegacyRm, createLegacyWorkOrder } from "../../production/legacy-rows.fixture.js";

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
const GROUP_NAME = "PRDV World";
const NEW_GROUP_NAME = "PRDV World New";
const NEVER_UUID = "00000000-0000-4000-8000-000000000000";
const NEW_MAIN_SKU = itemSku("NEWMAIN");
const NEW_VIAL_SKU = itemSku("NEWVIAL");

/**
 * A reference group (a main bottle and a vial with sales and forecast params) and a NEW_LAUNCHING group `GROUP_NAME`
 * of two FG items that a Projection can adopt. `newSolo` is a NEW_LAUNCHING FG item outside every group.
 * `rm1` has a conversion (1 item unit = 10 packs); `rm2` has none.
 */
async function seedWorld() {
  const channelA = await createChannel();
  const channelB = await prisma.issuanceChannel.upsert({
    where: { code: `${PRDV}-CH-B` }, create: { code: `${PRDV}-CH-B`, name: "Prodev B", created_by: ACTOR }, update: {},
  });
  const { conversion, pack } = await createItemUnitConversion(10);
  const referenceGroup = await createGroup("PRDV Ref World");
  const refMain = await createFgItem({
    sku: itemSku("REFMAIN"), name: "PRDV REF 100", status: "ACTIVE", group_id: referenceGroup.id, role: "MAIN_BOTTLE", size: 100,
    category_slug: "edp", plan_purchase: true, description: "Reference note", unit_conversion_id: conversion.id, gender: "MEN",
    params: { z_value: 1.65, lead_time: 2, reference_distribution_percentage: 40, distribution_percentage: 35, safety_percentage: 10 },
  });
  const refVial = await createFgItem({
    sku: itemSku("REFVIAL"), name: "PRDV REF 2", status: "ACTIVE", group_id: referenceGroup.id, role: "VIAL", size: 2, category_slug: "edp",
  });
  // Window of a June 2031 launch with 3 history months: March, April, May 2031.
  await addItemIssuance(refMain.id, channelA.id, { year: 2031, month: 3 }, 10);
  await addItemIssuance(refMain.id, channelB.id, { year: 2031, month: 3 }, 5);
  await addItemIssuance(refMain.id, channelA.id, { year: 2031, month: 4 }, 20);
  await addItemIssuance(refMain.id, channelA.id, { year: 2031, month: 5 }, 30);
  await addItemIssuance(refMain.id, channelA.id, { year: 2031, month: 6 }, 40);
  await addItemIssuance(refMain.id, channelA.id, { year: 2031, month: 7 }, 50);
  await addItemIssuance(refVial.id, channelA.id, { year: 2031, month: 3 }, 1);
  await addItemIssuance(refVial.id, channelA.id, { year: 2031, month: 5 }, 3);
  const rm1 = await createRmItem("w1", { unit_conversion_id: conversion.id });
  const rm2 = await createRmItem("w2");
  const adoptGroup = await createGroup(GROUP_NAME);
  const newMain = await createFgItem({ sku: itemSku("PP100E"), name: GROUP_NAME, status: "NEW_LAUNCHING", size: 100, category_slug: "edp", group_id: adoptGroup.id, role: "MAIN_BOTTLE" });
  const newVial = await createFgItem({ sku: itemSku("V2E"), name: GROUP_NAME, status: "NEW_LAUNCHING", size: 2, category_slug: "edp", group_id: adoptGroup.id, role: "VIAL" });
  const newSolo = await createFgItem({ sku: itemSku("SOLO"), name: "PRDV WORLD SOLO", status: "NEW_LAUNCHING", category_slug: "edp" });
  return { channelA, channelB, conversion, pack, referenceGroup, refMain, refVial, rm1, rm2, adoptGroup, newMain, newVial, newSolo };
}
type World = Awaited<ReturnType<typeof seedWorld>>;

const bom = (world: World, quantity = 1) => [{ component_item_id: world.rm1.id, quantity }];

/** The adoption of `GROUP_NAME`: both of its FG items, each with a reference item. */
const request = (world: World, overrides: Partial<RequestProdevProjectionDTO> = {}): RequestProdevProjectionDTO => ({
  group: { mode: "ADOPT", group_id: world.adoptGroup.id, gender: "UNISEX" },
  reference_group_id: world.referenceGroup.id,
  ...LAUNCH,
  horizon: 3,
  members: [
    { item_id: world.newMain.id, reference_item_id: world.refMain.id, bom: [{ component_item_id: world.rm1.id, quantity: 2 }, { component_item_id: world.rm2.id, quantity: 1 }] },
    { item_id: world.newVial.id, reference_item_id: world.refVial.id, bom: [{ component_item_id: world.rm1.id, quantity: 0.5 }] },
  ],
  ...overrides,
});

/** A new group with one new FG item `NEW_MAIN_SKU`. */
const newGroupRequest = (world: World, overrides: Partial<RequestProdevProjectionDTO> = {}): RequestProdevProjectionDTO => ({
  group: { mode: "NEW", name: NEW_GROUP_NAME, abbreviation: "NWG", gender: "WOMEN" },
  reference_group_id: world.referenceGroup.id,
  ...LAUNCH,
  horizon: 3,
  members: [{ sku: NEW_MAIN_SKU, reference_item_id: world.refMain.id, bom: bom(world) }],
  ...overrides,
});

const memberSkus = (detail: { members?: Array<{ sku: string }> }): string[] => (detail.members ?? []).map((member) => member.sku);

async function writeCounts() {
  return {
    projections: await prisma.prodevProjection.count({ where: { forecast_group: { name_key: { startsWith: PRDV } } } }),
    members: await prisma.prodevProjectionMember.count({ where: { projection: { forecast_group: { name_key: { startsWith: PRDV } } } } }),
    items: await prisma.item.count({ where: { sku: { contains: PRDV } } }),
    lines: await prisma.productionRecipeLine.count({ where: { recipe: { item: { sku: { contains: PRDV } } } } }),
  };
}

describe("create with a new group (BR3, BR4, BR6, BR7)", () => {
  test("AC4: creates the FG item from the reference with every copied attribute, in the new group", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(newGroupRequest(world), ACTOR);

    const item = await prisma.item.findUniqueOrThrow({
      where: { sku: NEW_MAIN_SKU },
      include: { forecast_params: true, suppliers: true, category: true, unit: true },
    });
    expect(item).toMatchObject({
      type: "FG", name: NEW_GROUP_NAME, gender: "WOMEN", status: "NEW_LAUNCHING", is_others: false, plan_purchase: false,
      description: "Reference note", unit_conversion_id: world.conversion.id, unit_id: world.refMain.unit_id,
      category_id: world.refMain.category_id, size_id: world.refMain.size_id, updated_by: ACTOR,
    });
    expect(item.suppliers).toHaveLength(0);
    expect(item.forecast_params).toHaveLength(1);
    const [param] = item.forecast_params;
    expect(param).toMatchObject({ forecast_role: "MAIN_BOTTLE", lead_time: 2, forecast_group_id: created.group_id, item_type: "FG" });
    expect([Number(param!.z_value), Number(param!.reference_distribution_percentage), Number(param!.distribution_percentage), Number(param!.safety_percentage)])
      .toEqual([1.65, 40, 35, 10]);
    expect(ResponseProdevProjectionSchema.safeParse(created).success).toBe(true);
    expect(created).toMatchObject({ group_name: NEW_GROUP_NAME, group_adopted: false, member_count: 1, version: 1, status: "OPEN" });
    expect(created.members).toMatchObject([{
      sku: NEW_MAIN_SKU, name: NEW_GROUP_NAME, role: "MAIN_BOTTLE", fg_created: true,
      reference_item_id: world.refMain.id, reference_sku: world.refMain.sku, reference_name: world.refMain.name,
    }]);
    expect(await prisma.productionRecipe.count({ where: { item_id: item.id } })).toBe(1);
  });

  test("AC9: copies the sales of the reference item over all channels for the window before the launch month", async () => {
    const world = await seedWorld();
    const restore = await pinSalesHistoryMonths(2);
    try {
      await addItemIssuance(world.refVial.id, world.channelA.id, { year: 2026, month: 10 }, 40);
      await addItemIssuance(world.refVial.id, world.channelB.id, { year: 2026, month: 10 }, 60);
      await addItemIssuance(world.refVial.id, world.channelA.id, { year: 2026, month: 11 }, 80);

      const created = await projectionService.create(
        newGroupRequest(world, { launch_year: 2026, launch_month: 12, members: [{ sku: NEW_VIAL_SKU, reference_item_id: world.refVial.id, bom: bom(world) }] }),
        ACTOR,
      );

      const sales = await projectionService.salesCopies(created.id);
      expect(sales.members.map((member) => [member.sku, member.months])).toEqual([[NEW_VIAL_SKU, [
        { year: 2026, month: 10, qty: 100 }, { year: 2026, month: 11, qty: 80 },
      ]]]);
    } finally {
      await restore();
    }
  });

  test("copies the window of 3 months with zero months, one copy row per member item", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(request(world), ACTOR);

    const sales = await projectionService.salesCopies(created.id);
    expect(ResponseProdevSalesSchema.safeParse(sales).success).toBe(true);
    // The members sort by SKU: PP100E before V2E.
    expect(sales.members.map((member) => [member.sku, member.months.map((month) => month.qty)])).toEqual([
      [world.newMain.sku, [15, 20, 30]], [world.newVial.sku, [1, 0, 3]],
    ]);
  });

  test("AC10: saves the recipe lines of the member with unit and use_size_calc, and shows them with the unit value", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(newGroupRequest(world, {
      members: [{
        sku: NEW_MAIN_SKU, reference_item_id: world.refMain.id,
        bom: [{ component_item_id: world.rm1.id, quantity: 3, unit_id: world.pack.id, use_size_calc: true }, { component_item_id: world.rm2.id, quantity: 2 }],
      }],
    }), ACTOR);

    const item = await prisma.item.findUniqueOrThrow({ where: { sku: NEW_MAIN_SKU }, select: { id: true } });
    const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: item.id }, orderBy: { id: "asc" } });
    expect(lines.map((line) => [line.component_item_id, Number(line.quantity), line.unit_id, line.use_size_calc])).toEqual([
      [world.rm1.id, 3, world.pack.id, true], [world.rm2.id, 2, null, false],
    ]);
    const boms = await projectionService.memberBoms(created.id);
    expect(ResponseProdevBomSchema.safeParse(boms).success).toBe(true);
    expect(boms.members.map((member) => member.sku)).toEqual([NEW_MAIN_SKU]);
    expect(boms.members[0]!.items.map((line) => [line.component_sku, line.quantity, line.unit, line.quantity_in_item_unit, line.use_size_calc])).toEqual([
      [world.rm1.sku, 3, world.pack.name, "0.3", true], [world.rm2.sku, 2, `${PRDV}-UNIT`, "2", false],
    ]);
  });

  test("a unit that is not in the conversion of the component returns 400 INVALID_RECIPE_UNIT with the member and line index", async () => {
    const world = await seedWorld();

    await expect(projectionService.create(newGroupRequest(world, {
      members: [{ sku: NEW_MAIN_SKU, reference_item_id: world.refMain.id, bom: [{ component_item_id: world.rm2.id, quantity: 1, unit_id: world.pack.id }] }],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "INVALID_RECIPE_UNIT", details: { lines: [{ member: 0, index: 0 }] } });
    expect((await writeCounts()).projections).toBe(0);
  });

  test("the Step 1 gender applies to every new item and each item copies its size from its own reference (S10)", async () => {
    const world = await seedWorld();

    await projectionService.create(newGroupRequest(world, {
      group: { mode: "NEW", name: NEW_GROUP_NAME, abbreviation: "NWG", gender: "UNISEX" },
      members: [
        { sku: NEW_MAIN_SKU, reference_item_id: world.refMain.id, bom: bom(world) },
        { sku: NEW_VIAL_SKU, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR);

    const items = await prisma.item.findMany({ where: { sku: { in: [NEW_MAIN_SKU, NEW_VIAL_SKU] } }, orderBy: { sku: "asc" } });
    expect(items.map((item) => item.sku)).toEqual([NEW_MAIN_SKU, NEW_VIAL_SKU]);
    expect(items.map((item) => item.gender)).toEqual(["UNISEX", "UNISEX"]);
    expect(items.map((item) => item.size_id)).toEqual([world.refMain.size_id, world.refVial.size_id]);
  });

  test("AC5, AB1: a body with a copied attribute or a slug is refused by the strict schema", () => {
    const base = { sku: NEW_MAIN_SKU, reference_item_id: NEVER_UUID, bom: [{ component_item_id: NEVER_UUID, quantity: 1 }] };
    const body = (member: object) => ({
      group: { mode: "NEW", name: "G", abbreviation: "ABC", gender: "WOMEN" },
      reference_group_id: NEVER_UUID, launch_month: 6, launch_year: 2031, horizon: 3, members: [member],
    });

    expect(RequestProdevProjectionSchema.safeParse(body(base)).success).toBe(true);
    for (const extra of [{ size: 100 }, { category: "EDP" }, { status: "ACTIVE" }, { plan_purchase: true }, { suppliers: [] }, { fg_slug: "x" }, { fg_created: true }]) {
      expect(RequestProdevProjectionSchema.safeParse(body({ ...base, ...extra })).success).toBe(false);
    }
    expect(RequestUpdateProdevProjectionSchema.safeParse({ ...body(base), version: 1, fg_slug: "x" }).success).toBe(false);
  });

  test("AC7: a SKU that an item in Trash has returns 400 with the row path and writes nothing", async () => {
    const world = await seedWorld();
    await createFgItem({ sku: NEW_MAIN_SKU, name: "PRDV trashed", status: "ACTIVE", deleted: true });
    const before = await writeCounts();

    await expect(projectionService.create(newGroupRequest(world), ACTOR)).rejects.toMatchObject({
      statusCode: 400, details: [{ path: ["members", 0, "sku"] }],
    });

    expect(await writeCounts()).toEqual(before);
    expect(await prisma.forecastGroup.count({ where: { name_key: { startsWith: "PRDV WORLD NEW" } } })).toBe(0);
  });

  test("a SKU taken by a live item names every taken row", async () => {
    const world = await seedWorld();
    await createFgItem({ sku: NEW_MAIN_SKU, name: "PRDV taken 1" });
    await createFgItem({ sku: NEW_VIAL_SKU, name: "PRDV taken 2" });

    await expect(projectionService.create(newGroupRequest(world, {
      members: [
        { sku: NEW_MAIN_SKU, reference_item_id: world.refMain.id, bom: bom(world) },
        { sku: NEW_VIAL_SKU, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR)).rejects.toMatchObject({
      statusCode: 400, details: [{ path: ["members", 0, "sku"] }, { path: ["members", 1, "sku"] }],
    });
  });

  test("a taken group name returns 409 before any item is written", async () => {
    const world = await seedWorld();
    await createGroup(NEW_GROUP_NAME);
    const before = await writeCounts();

    await expect(projectionService.create(newGroupRequest(world), ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect(await writeCounts()).toEqual(before);
  });

  test("two parallel creates with one SKU give one success and one 400 with the row path", async () => {
    const world = await seedWorld();
    const body = (name: string) => newGroupRequest(world, { group: { mode: "NEW", name, abbreviation: "NWG", gender: "WOMEN" } });

    const results = await Promise.allSettled([
      projectionService.create(body("PRDV Race One"), ACTOR),
      projectionService.create(body("PRDV Race Two"), ACTOR),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 400, details: [{ path: ["members", 0, "sku"] }] });
    const counts = await writeCounts();
    expect(counts.projections).toBe(1);
    expect(await prisma.forecastGroup.count({ where: { name_key: { startsWith: "PRDV RACE" } } })).toBe(1);
  });

  test("AC3: a reference item that is DISCONTINUE, Others, without a role, or in another group returns 400 and writes nothing", async () => {
    const world = await seedWorld();
    const otherGroup = await createGroup("PRDV Other Ref");
    const discontinued = await createFgItem({ sku: itemSku("REFDIS"), name: "PRDV dis", status: "DISCONTINUE", group_id: world.referenceGroup.id, role: "SINGLE" });
    const trashed = await createFgItem({ sku: itemSku("REFTRASH"), name: "PRDV trash", status: "ACTIVE", deleted: true, group_id: world.referenceGroup.id, role: "SINGLE" });
    const others = await createFgItem({ sku: itemSku("REFOTH"), name: "PRDV others", status: "ACTIVE", is_others: true, group_id: world.referenceGroup.id, role: "SINGLE" });
    const noRole = await createFgItem({ sku: itemSku("REFNOROLE"), name: "PRDV norole", status: "ACTIVE", group_id: world.referenceGroup.id, role: null });
    const elsewhere = await createFgItem({ sku: itemSku("REFELSE"), name: "PRDV else", status: "ACTIVE", group_id: otherGroup.id, role: "SINGLE" });
    const before = await writeCounts();

    for (const reference of [discontinued, trashed, others, noRole, elsewhere, { id: NEVER_UUID }]) {
      await expect(projectionService.create(newGroupRequest(world, {
        members: [{ sku: NEW_MAIN_SKU, reference_item_id: reference.id, bom: bom(world) }],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(await writeCounts()).toEqual(before);
  });

  test("a component that is unknown, Others, or in Trash returns 400 INVALID_RECIPE_COMPONENT and writes nothing", async () => {
    const world = await seedWorld();
    const others = await createRmItem("oth", { is_others: true });
    const trashed = await createRmItem("trash", { deleted: true });
    const before = await writeCounts();

    await expect(projectionService.create(newGroupRequest(world, {
      members: [{
        sku: NEW_MAIN_SKU, reference_item_id: world.refMain.id,
        bom: [{ component_item_id: others.id, quantity: 1 }, { component_item_id: trashed.id, quantity: 1 }, { component_item_id: NEVER_UUID, quantity: 1 }],
      }],
    }), ACTOR)).rejects.toMatchObject({
      statusCode: 400, code: "INVALID_RECIPE_COMPONENT",
      details: { lines: [{ member: 0, index: 0, reason: "OTHERS" }, { member: 0, index: 1, reason: "TRASHED" }, { member: 0, index: 2, reason: "UNKNOWN" }] },
    });

    expect(await writeCounts()).toEqual(before);
  });

  test("a recipe loop through an adopted member returns 400 RECIPE_LOOP and writes nothing", async () => {
    const world = await seedWorld();
    // F is a bought FG item whose stored recipe holds the member `newMain`; the member recipe would hold F: a loop.
    const bought = await createFgItem({ sku: itemSku("BOUGHT"), name: "PRDV bought", status: "ACTIVE", plan_purchase: true });
    await setItemRecipe(bought.id, [{ component_item_id: world.newMain.id, quantity: 1 }]);

    await expect(projectionService.create(request(world, {
      members: [
        { item_id: world.newMain.id, reference_item_id: world.refMain.id, bom: [{ component_item_id: bought.id, quantity: 1 }] },
        { item_id: world.newVial.id, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "RECIPE_LOOP" });

    expect((await writeCounts()).projections).toBe(0);
  });

  test("D09: the number of statements of a save does not depend on the number of members", async () => {
    const world = await seedWorld();
    // The spy on the pg client counts every statement that the real save sends, BEGIN and COMMIT included. The spy calls through.
    const countFor = async (memberCount: number): Promise<number> => {
      const members = Array.from({ length: memberCount }, (_, index) => ({
        sku: itemSku(`CNT${memberCount}X${index}`), reference_item_id: world.refMain.id, bom: bom(world),
      }));
      const spy = spyOn(PgClient.prototype, "query");
      try {
        await projectionService.create(
          newGroupRequest(world, { group: { mode: "NEW", name: `PRDV Count ${memberCount}`, abbreviation: "CNT", gender: "WOMEN" }, members }),
          ACTOR,
        );
        return spy.mock.calls.length;
      } finally {
        spy.mockRestore();
      }
    };

    const small = await countFor(2);
    const large = await countFor(20);

    expect(small).toBeGreaterThan(0);
    expect(large).toBe(small);
    expect(large).toBeLessThan(40);
    expect((await writeCounts()).projections).toBe(2);
  });
});

describe("create with an adopted group (BR5)", () => {
  test("AC8: keeps the group id and name, marks it adopted, and saves the recipe of every adopted member", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(request(world), ACTOR);

    expect(created).toMatchObject({ group_id: world.adoptGroup.id, group_name: GROUP_NAME, group_adopted: true, member_count: 2 });
    expect(created.members?.map((member) => [member.sku, member.fg_created])).toEqual([[world.newMain.sku, false], [world.newVial.sku, false]]);
    const mainLines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: world.newMain.id }, orderBy: { id: "asc" } });
    expect(mainLines.map((line) => [line.component_item_id, Number(line.quantity)])).toEqual([[world.rm1.id, 2], [world.rm2.id, 1]]);
    expect((await prisma.item.findUniqueOrThrow({ where: { id: world.newMain.id } })).status).toBe("NEW_LAUNCHING");
  });

  test("adds a new item by SKU to the adopted group; the adopted items keep their role and gender, the new item takes the row role", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(request(world, {
      members: [
        ...request(world).members,
        { sku: NEW_MAIN_SKU, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
      group: { mode: "ADOPT", group_id: world.adoptGroup.id, gender: "MEN" },
    }), ACTOR);

    expect(created).toMatchObject({ member_count: 3, group_adopted: true });
    const added = await prisma.item.findUniqueOrThrow({ where: { sku: NEW_MAIN_SKU }, include: { forecast_params: true } });
    expect(added).toMatchObject({ name: GROUP_NAME, gender: "MEN", status: "NEW_LAUNCHING" });
    expect(added.forecast_params[0]).toMatchObject({ forecast_role: "VIAL", forecast_group_id: world.adoptGroup.id });
    expect((await prisma.item.findUniqueOrThrow({ where: { id: world.newMain.id } })).gender).toBe("UNISEX");
    expect(created.members?.filter((member) => member.fg_created).map((member) => member.sku)).toEqual([NEW_MAIN_SKU]);
  });

  test("AC8: an ACTIVE item in the group makes the group not adoptable: 400 and nothing is written", async () => {
    const world = await seedWorld();
    await prisma.item.update({ where: { id: world.newVial.id }, data: { status: "ACTIVE" } });

    await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect((await writeCounts()).projections).toBe(0);
  });

  test("a group with a trashed or Others item is not adoptable", async () => {
    const world = await seedWorld();
    await prisma.item.update({ where: { id: world.newVial.id }, data: { deleted_at: new Date() } });
    await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    await prisma.item.update({ where: { id: world.newVial.id }, data: { deleted_at: null, is_others: true } });

    await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });

  test("AB2: an item outside the group as an adopted member returns 400 and writes no recipe line", async () => {
    const world = await seedWorld();

    await expect(projectionService.create(request(world, {
      members: [
        { item_id: world.newMain.id, reference_item_id: world.refMain.id, bom: bom(world) },
        { item_id: world.newSolo.id, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect((await writeCounts()).projections).toBe(0);
    expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: world.newSolo.id } })).toBe(0);
  });

  test("an adopted item that the body leaves out returns 400", async () => {
    const world = await seedWorld();

    await expect(projectionService.create(request(world, { members: request(world).members.slice(0, 1) }), ACTOR))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  test("an item id in a new-group body returns 400", async () => {
    const world = await seedWorld();

    await expect(projectionService.create(newGroupRequest(world, {
      members: [{ item_id: world.newSolo.id, reference_item_id: world.refMain.id, bom: bom(world) }],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: world.newSolo.id } })).toBe(0);
  });

  test("a group of 21 items, an empty group, and an unknown group return 400, 400, and 404", async () => {
    const world = await seedWorld();
    const big = await createGroup("PRDV Big");
    await bulkFgItems(21, "NEW_LAUNCHING", "BIG", big.id);
    const empty = await createGroup("PRDV Empty");
    const adopt = (group_id: string) => request(world, { group: { mode: "ADOPT", group_id, gender: "UNISEX" } });

    await expect(projectionService.create(adopt(big.id), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    await expect(projectionService.create(adopt(empty.id), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    await expect(projectionService.create(adopt(NEVER_UUID), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("a group that a Projection already uses returns 409", async () => {
    const world = await seedWorld();
    await projectionService.create(request(world), ACTOR);

    await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 409 });
  });

  test("two identical parallel adoptions give one Projection and one 409", async () => {
    const world = await seedWorld();

    const results = await Promise.allSettled([projectionService.create(request(world), ACTOR), projectionService.create(request(world), ACTOR)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({ statusCode: 409 });
    expect((await writeCounts()).members).toBe(2);
  });

  test("waits for the item row lock and refuses a group whose item became ACTIVE meanwhile", async () => {
    const world = await seedWorld();
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const lockedSignal = new Promise<void>((resolve) => { locked = resolve; });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${world.newMain.id} FOR UPDATE`;
      locked();
      await released;
      await tx.item.update({ where: { id: world.newMain.id }, data: { status: "ACTIVE" } });
    });
    await lockedSignal;

    const outcome = projectionService.create(request(world), ACTOR).then(() => "created", (error: { statusCode?: number }) => `failed:${error.statusCode}`);
    const early = await Promise.race([outcome, Bun.sleep(300).then(() => "blocked")]);
    release();
    await writer;

    expect(early).toBe("blocked");
    expect(await outcome).toBe("failed:400");
    expect((await writeCounts()).projections).toBe(0);
  });

  test("gives each item its own sales copy when two share one reference item", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(request(world, {
      members: [
        { item_id: world.newMain.id, reference_item_id: world.refMain.id, bom: bom(world) },
        { item_id: world.newVial.id, reference_item_id: world.refMain.id, bom: bom(world) },
      ],
    }), ACTOR);

    const sales = await projectionService.salesCopies(created.id);
    expect(sales.members.map((member) => member.months.map((month) => month.qty))).toEqual([[15, 20, 30], [15, 20, 30]]);
  });

  test("replaces an existing recipe of an adopted item", async () => {
    const world = await seedWorld();
    await setItemRecipe(world.newMain.id, [{ component_item_id: world.rm2.id, quantity: 9 }]);

    await projectionService.create(request(world), ACTOR);

    const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: world.newMain.id } });
    expect(lines.map((line) => [line.component_item_id, Number(line.quantity)]).sort()).toEqual([[world.rm1.id, 2], [world.rm2.id, 1]].sort());
    expect(await prisma.productionRecipe.count({ where: { item_id: world.newMain.id } })).toBe(1);
  });

  test("refuses the same item in two rows with 400", async () => {
    const world = await seedWorld();
    const first = request(world).members[0]!;

    await expect(projectionService.create(request(world, { members: [first, first] }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("update (BR7, BR17, AC23, AB2)", () => {
  async function seedCreated(world: World) {
    return projectionService.create(newGroupRequest(world, {
      members: [
        { sku: NEW_MAIN_SKU, reference_item_id: world.refMain.id, bom: bom(world) },
        { sku: NEW_VIAL_SKU, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR);
  }
  const updateBody = (world: World, created: { version: number }, overrides: Record<string, unknown> = {}) => ({
    group: { mode: "NEW" as const, name: NEW_GROUP_NAME, abbreviation: "NWG", gender: "WOMEN" as const },
    reference_group_id: world.referenceGroup.id,
    ...LAUNCH,
    horizon: 3,
    members: [
      { item_id: "", reference_item_id: world.refMain.id, bom: bom(world) },
    ],
    version: created.version,
    ...overrides,
  });
  const byId = async (sku: string) => prisma.item.findUniqueOrThrow({ where: { sku }, select: { id: true } });

  test("replaces the recipe of a member and bumps the version", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const vial = await byId(NEW_VIAL_SKU);

    const changed = await projectionService.update(created.id, updateBody(world, created, {
      members: [
        { item_id: main.id, reference_item_id: world.refMain.id, bom: [{ component_item_id: world.rm2.id, quantity: 7 }] },
        { item_id: vial.id, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR);

    expect(changed.projection.version).toBe(created.version + 1);
    const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: main.id } });
    expect(lines.map((line) => [line.component_item_id, Number(line.quantity)])).toEqual([[world.rm2.id, 7]]);
  });

  test("keeps the copies of a member that did not change; a changed reference copies again; a new launch month copies every member again", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const vial = await byId(NEW_VIAL_SKU);
    const members = (reference: string) => [
      { item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) },
      { item_id: vial.id, reference_item_id: reference, bom: bom(world) },
    ];

    const sameLaunch = await projectionService.update(created.id, updateBody(world, created, { members: members(world.refMain.id) }), ACTOR);
    const afterReference = await projectionService.salesCopies(sameLaunch.projection.id);
    expect(afterReference.members.map((member) => [member.sku, member.months.map((month) => month.qty)])).toEqual([
      [NEW_MAIN_SKU, [15, 20, 30]], [NEW_VIAL_SKU, [15, 20, 30]],
    ]);

    const later = await projectionService.update(created.id, updateBody(world, sameLaunch.projection, { launch_month: 7, members: members(world.refMain.id) }), ACTOR);
    const afterLaunch = await projectionService.salesCopies(later.projection.id);
    expect(afterLaunch.members.map((member) => member.months.map((month) => [month.month, month.qty]))).toEqual([
      [[4, 20], [5, 30], [6, 40]], [[4, 20], [5, 30], [6, 40]],
    ]);
  });

  test("a changed launch month or horizon deletes the forecast rows so a new run is needed", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const vial = await byId(NEW_VIAL_SKU);
    await prisma.prodevForecast.create({
      data: { projection_id: created.id, item_id: main.id, year: 2031, month: 6, model_used: "LINEAR_REGRESSION", base_forecast: 5, final_forecast: 5 },
    });
    const members = [
      { item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) },
      { item_id: vial.id, reference_item_id: world.refVial.id, bom: bom(world) },
    ];

    await projectionService.update(created.id, updateBody(world, created, { members, horizon: 4 }), ACTOR);

    expect(await prisma.prodevForecast.count({ where: { projection_id: created.id } })).toBe(0);
  });

  test("AC23: an edit that removes a created member moves only that item to Trash and clears its group", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);

    const changed = await projectionService.update(created.id, updateBody(world, created, {
      members: [{ item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) }],
    }), ACTOR);

    expect(memberSkus(changed.projection)).toEqual([NEW_MAIN_SKU]);
    expect(changed.trashedSkus).toEqual([NEW_VIAL_SKU]);
    const vial = await prisma.item.findUniqueOrThrow({ where: { sku: NEW_VIAL_SKU }, include: { forecast_params: true } });
    expect(vial.deleted_at).not.toBeNull();
    expect(vial.forecast_params[0]).toMatchObject({ forecast_group_id: null, forecast_role: null });
    expect((await prisma.item.findUniqueOrThrow({ where: { id: main.id } })).deleted_at).toBeNull();
    expect(await prisma.prodevProjectionMember.count({ where: { projection_id: created.id } })).toBe(1);
  });

  test("AC23: an edit that removes an adopted member returns 400 and trashes nothing", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);

    await expect(projectionService.update(created.id, updateBody(world, created, {
      group: { mode: "ADOPT", group_id: world.adoptGroup.id, gender: "UNISEX" },
      members: [{ item_id: world.newMain.id, reference_item_id: world.refMain.id, bom: bom(world) }],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect((await prisma.item.findUniqueOrThrow({ where: { id: world.newVial.id } })).deleted_at).toBeNull();
    expect(await prisma.prodevProjectionMember.count({ where: { projection_id: created.id } })).toBe(2);
  });

  test("an edit adds a new item by SKU with its own copy, recipe, role, and the group name", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const vial = await byId(NEW_VIAL_SKU);
    const extraSku = itemSku("EXTRA");

    const changed = await projectionService.update(created.id, updateBody(world, created, {
      group: { mode: "NEW", name: NEW_GROUP_NAME, abbreviation: "NWG", gender: "MEN" },
      members: [
        { item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) },
        { item_id: vial.id, reference_item_id: world.refVial.id, bom: bom(world) },
        { sku: extraSku, reference_item_id: world.refVial.id, bom: bom(world, 4) },
      ],
    }), ACTOR);

    expect(changed.createdSkus).toEqual([extraSku]);
    const extra = await prisma.item.findUniqueOrThrow({ where: { sku: extraSku }, include: { forecast_params: true } });
    expect(extra).toMatchObject({ name: NEW_GROUP_NAME, gender: "MEN", status: "NEW_LAUNCHING" });
    expect(extra.forecast_params[0]).toMatchObject({ forecast_role: "VIAL", forecast_group_id: created.group_id });
    const sales = await projectionService.salesCopies(created.id);
    expect(sales.members.find((member) => member.sku === extraSku)?.months.map((month) => month.qty)).toEqual([1, 0, 3]);
    // The body gender applies to the item this edit adds only; saved items keep theirs.
    expect((await prisma.item.findUniqueOrThrow({ where: { id: main.id } })).gender).toBe("WOMEN");
  });

  test("AB2: an edit that names an item that is not a member returns 400 and writes no recipe line", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const vial = await byId(NEW_VIAL_SKU);

    await expect(projectionService.update(created.id, updateBody(world, created, {
      members: [
        { item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) },
        { item_id: vial.id, reference_item_id: world.refVial.id, bom: bom(world) },
        { item_id: world.newSolo.id, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: world.newSolo.id } })).toBe(0);
  });

  test("a taken SKU on edit returns 400 with the row path and writes nothing", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const vial = await byId(NEW_VIAL_SKU);
    const before = await writeCounts();

    await expect(projectionService.update(created.id, updateBody(world, created, {
      members: [
        { item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) },
        { item_id: vial.id, reference_item_id: world.refVial.id, bom: bom(world) },
        { sku: world.newSolo.sku, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400, details: [{ path: ["members", 2, "sku"] }] });

    expect(await writeCounts()).toEqual(before);
  });

  test("the group mode cannot change on edit: 400 and nothing is written", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);

    await expect(projectionService.update(created.id, updateBody(world, created, {
      members: [
        { item_id: world.newMain.id, reference_item_id: world.refMain.id, bom: bom(world) },
        { item_id: world.newVial.id, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });

  test("a stale version returns 409 and writes nothing; a FINISHED Projection returns 409; an unknown id returns 404", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const body = updateBody(world, created, { members: [{ item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) }] });

    await expect(projectionService.update(created.id, { ...body, version: created.version + 5 }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    expect(await prisma.prodevProjectionMember.count({ where: { projection_id: created.id } })).toBe(2);
    await prisma.prodevProjection.update({ where: { id: created.id }, data: { status: "FINISHED" } });
    await expect(projectionService.update(created.id, body, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await expect(projectionService.update(NEVER_UUID, body, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("two parallel edits with the same version give one success and one 409", async () => {
    const world = await seedWorld();
    const created = await seedCreated(world);
    const main = await byId(NEW_MAIN_SKU);
    const vial = await byId(NEW_VIAL_SKU);
    const body = updateBody(world, created, {
      members: [
        { item_id: main.id, reference_item_id: world.refMain.id, bom: bom(world) },
        { item_id: vial.id, reference_item_id: world.refVial.id, bom: bom(world) },
      ],
    });

    const results = await Promise.allSettled([projectionService.update(created.id, body, ACTOR), projectionService.update(created.id, body, ACTOR)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected[0]!.reason).toMatchObject({ statusCode: 409 });
  });
});

describe("destroy (BR17)", () => {
  test("AC23: a delete moves the created items to Trash and removes the new group; the adopted group keeps its items", async () => {
    const world = await seedWorld();
    const adopted = await projectionService.create(request(world), ACTOR);
    const created = await projectionService.create(newGroupRequest(world), ACTOR);

    const adoptedResult = await projectionService.destroy(adopted.id, ACTOR);
    const createdResult = await projectionService.destroy(created.id, ACTOR);

    expect(adoptedResult).toMatchObject({ message: "Proyeksi berhasil dihapus", trashedSkus: [] });
    expect(createdResult.trashedSkus).toEqual([NEW_MAIN_SKU]);
    expect((await prisma.item.findUniqueOrThrow({ where: { sku: NEW_MAIN_SKU } })).deleted_at).not.toBeNull();
    expect((await prisma.item.findUniqueOrThrow({ where: { id: world.newMain.id } })).deleted_at).toBeNull();
    expect(await prisma.forecastGroup.count({ where: { id: world.adoptGroup.id } })).toBe(1);
    expect(await prisma.forecastGroup.count({ where: { id: created.group_id } })).toBe(0);
    expect(await prisma.prodevProjection.count({ where: { id: { in: [adopted.id, created.id] } } })).toBe(0);
  });

  test("refuses a delete when a Prodev Work Order exists, and a FINISHED or unknown Projection", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    await prisma.rMWorkOrder.create({
      data: { item_id: world.rm1.id, item_type: "RM", source: "PRODEV", prodev_projection_id: created.id, month: 6, year: 2031, quantity: 5, created_by: ACTOR, updated_by: ACTOR },
    });

    await expect(projectionService.destroy(created.id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await prisma.rMWorkOrder.deleteMany({ where: { prodev_projection_id: created.id } });
    await prisma.prodevProjection.update({ where: { id: created.id }, data: { status: "FINISHED" } });
    await expect(projectionService.destroy(created.id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await expect(projectionService.destroy(NEVER_UUID, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.prodevProjection.count({ where: { id: created.id } })).toBe(1);
  });
});

describe("old Projections (BR1, AC1, AC28, AB5)", () => {
  /** An old Projection: its member row has `fg_id` and no `item_id` (finish_goods era). */
  async function seedOldProjection() {
    const referenceGroup = await createGroup("PRDV Old Ref");
    const group = await createGroup("PRDV Old Group");
    // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d): every test of this block seeds one old Projection.
    const oldReference = await createLegacyFg("OLDREF", { status: "ACTIVE" });
    const old = await createLegacyFg("OLD", { status: "NEW_LAUNCHING" });
    await prisma.finishGoodForecastParam.createMany({
      data: [
        { fg_id: oldReference.id, forecast_group_id: referenceGroup.id, forecast_role: "SINGLE" },
        { fg_id: old.id, forecast_group_id: group.id, forecast_role: "SINGLE" },
      ],
    });
    const projection = await prisma.prodevProjection.create({
      data: {
        forecast_group_id: group.id, reference_group_id: referenceGroup.id, launch_month: 6, launch_year: 2031, horizon: 3, created_by: ACTOR,
        members: { create: [{ fg_id: old.id, reference_fg_id: oldReference.id, fg_created: true }] },
      },
    });
    await prisma.prodevSalesCopy.create({ data: { projection_id: projection.id, fg_id: old.id, year: 2031, month: 5, qty: 7 } });
    return { projection, group, referenceGroup };
  }

  test("AC28: detail, sales, recipe, edit, and delete of an old Projection return 404 and change nothing", async () => {
    const world = await seedWorld();
    const old = await seedOldProjection();

    await expect(projectionService.detail(old.projection.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(projectionService.salesCopies(old.projection.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(projectionService.memberBoms(old.projection.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(projectionService.update(old.projection.id, {
      group: { mode: "NEW", name: "PRDV Old Group", abbreviation: "OLD", gender: "UNISEX" }, reference_group_id: world.referenceGroup.id,
      ...LAUNCH, horizon: 3, version: 1, members: [{ sku: itemSku("OLDNEW"), reference_item_id: world.refMain.id, bom: bom(world) }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    await expect(projectionService.destroy(old.projection.id, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.prodevProjection.count({ where: { id: old.projection.id } })).toBe(1);
    expect(await prisma.prodevSalesCopy.count({ where: { projection_id: old.projection.id } })).toBe(1);
  });

  test("AC1: the list shows the item Projection and hides the old one", async () => {
    const world = await seedWorld();
    const old = await seedOldProjection();
    const created = await projectionService.create(request(world), ACTOR);

    const list = await projectionService.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" });

    const ids = list.items.map((row) => row.id);
    expect(ids).toContain(created.id);
    expect(ids).not.toContain(old.projection.id);
    expect(list.total).toBe(list.items.length);
  });

  test("an old member row beside the item members is not shown nor counted", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    const stray = await createLegacyFg("STRAY", { status: "NEW_LAUNCHING" });
    const strayReference = await createLegacyFg("STRAYREF", { status: "ACTIVE" });
    await prisma.prodevProjectionMember.create({ data: { projection_id: created.id, fg_id: stray.id, reference_fg_id: strayReference.id } });

    const detail = await projectionService.detail(created.id);

    expect(detail.member_count).toBe(2);
    expect(detail.members).toHaveLength(2);
    expect(memberSkus(detail)).not.toContain(stray.code);
    const sales = await projectionService.salesCopies(created.id);
    expect(sales.members).toHaveLength(2);
    expect((await projectionService.memberBoms(created.id)).members).toHaveLength(2);
  });
});

describe("list and detail", () => {
  test("detail returns the flags, the defaults for the edit modal, and 404 for an unknown id", async () => {
    const world = await seedWorld();
    const adopted = await projectionService.create(request(world), ACTOR);
    const created = await projectionService.create(newGroupRequest(world), ACTOR);

    expect(adopted).toMatchObject({ group_adopted: true, default_abbreviation: PRDV });
    expect(adopted.members?.every((member) => member.fg_created === false)).toBe(true);
    const detail = await projectionService.detail(created.id);
    expect(detail).toMatchObject({ group_adopted: false, gender: "WOMEN" });
    expect(detail.members?.every((member) => member.fg_created === true)).toBe(true);
    // The text after the first dash of the lowest member SKU is the abbreviation default (BR4).
    expect(detail.default_abbreviation).toBe(PRDV);
    await expect(projectionService.detail(NEVER_UUID)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("the gender default is the majority of the members and UNISEX on a tie", async () => {
    const world = await seedWorld();
    await prisma.item.update({ where: { id: world.newMain.id }, data: { gender: "MEN" } });
    await prisma.item.update({ where: { id: world.newVial.id }, data: { gender: "WOMEN" } });
    const created = await projectionService.create(request(world), ACTOR);
    expect((await projectionService.detail(created.id)).gender).toBe("UNISEX");

    await prisma.item.update({ where: { id: world.newVial.id }, data: { gender: "MEN" } });
    expect((await projectionService.detail(created.id)).gender).toBe("MEN");
  });

  test("lists with counts, filters, sort, and paging", async () => {
    const world = await seedWorld();
    const first = await projectionService.create(request(world), ACTOR);
    const second = await projectionService.create(newGroupRequest(world), ACTOR);
    await prisma.prodevProjection.update({ where: { id: second.id }, data: { launch_year: 2030 } });

    const all = await projectionService.list({ page: 1, take: 20, sortBy: "launch", sortOrder: "asc", search: "PRDV" });
    const filtered = await projectionService.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", search: "world new" });
    const paged = await projectionService.list({ page: 2, take: 1, sortBy: "launch", sortOrder: "asc", search: "PRDV" });

    expect(ResponseProdevProjectionListSchema.safeParse(all).success).toBe(true);
    expect(all.items.map((row) => row.id)).toEqual([second.id, first.id]);
    expect(all.items.every((row) => row.members === undefined)).toBe(true);
    expect(all.items.map((row) => row.member_count)).toEqual([1, 2]);
    expect(filtered.items.map((row) => row.id)).toEqual([second.id]);
    expect(paged).toMatchObject({ total: 2, page: 2, take: 1 });
    expect(paged.items.map((row) => row.id)).toEqual([first.id]);
  });

  test("BR1: an old rm_id Work Order of the Projection is not counted, an item Work Order is", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    const oldRm = await createLegacyRm("oldwo");
    await createLegacyWorkOrder(oldRm.id, 5, { month: SEED_LAUNCH.month, year: SEED_LAUNCH.year, source: "PRODEV", projectionId: created.id });
    await createProdevWorkOrder({ itemId: world.rm1.id, projectionId: created.id, quantity: 7 });

    const detail = await projectionService.detail(created.id);
    const listed = await projectionService.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", search: "PRDV" });

    expect(detail).toMatchObject({ work_order_count: 1, draft_work_order_count: 1 });
    expect(listed.items.find((row) => row.id === created.id)).toMatchObject({ work_order_count: 1, draft_work_order_count: 1 });
  });
});
