import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { logger } from "../../../lib/logger.js";
import * as fgSlugLib from "../../../lib/fg-slug.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import {
  ResponseListProdevProjectionSchema,
  ResponseProdevBomSchema,
  ResponseProdevProjectionSchema,
  ResponseProdevSalesSchema,
  type RequestProdevProjectionDTO,
} from "../../../modules/application/prodev/projection/projection.schema.js";
import * as fgSheetQueue from "../../../queues/fg-sheet.queue.js";
import { ACTOR, PRDV, addIssuance, cleanupProdev, createChannel, createFg, createGroup, createRm, fgCode, pinSalesHistoryMonths, setRecipe } from "../prodev.fixtures.js";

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

/**
 * A reference group (a main bottle and a vial with sales) and a NEW_LAUNCHING group `GROUP_NAME`
 * of two FG that a Projection can adopt. `newSolo` is a NEW_LAUNCHING FG outside every group.
 */
async function seedWorld() {
  const channelA = await createChannel();
  const channelB = await prisma.issuanceChannel.upsert({
    where: { code: `${PRDV}-CH-B` }, create: { code: `${PRDV}-CH-B`, name: "Prodev B", created_by: ACTOR }, update: {},
  });
  const referenceGroup = await createGroup("PRDV Ref World");
  const refMain = await createFg({ code: fgCode("REFMAIN"), name: "PRDV REF 100", status: "ACTIVE", group_id: referenceGroup.id, role: "MAIN_BOTTLE" });
  const refVial = await createFg({ code: fgCode("REFVIAL"), name: "PRDV REF 2", status: "FAVOURITE", group_id: referenceGroup.id, role: "VIAL" });
  // Window of a June 2031 launch with 3 history months: March, April, May 2031.
  await addIssuance(refMain.id, channelA.id, { year: 2031, month: 3 }, 10);
  await addIssuance(refMain.id, channelB.id, { year: 2031, month: 3 }, 5);
  await addIssuance(refMain.id, channelA.id, { year: 2031, month: 4 }, 20);
  await addIssuance(refMain.id, channelA.id, { year: 2031, month: 5 }, 30);
  await addIssuance(refMain.id, channelA.id, { year: 2031, month: 6 }, 40);
  await addIssuance(refMain.id, channelA.id, { year: 2031, month: 7 }, 50);
  await addIssuance(refVial.id, channelA.id, { year: 2031, month: 3 }, 1);
  await addIssuance(refVial.id, channelA.id, { year: 2031, month: 5 }, 3);
  const rm1 = await createRm("w1");
  const rm2 = await createRm("w2");
  const adoptGroup = await createGroup(GROUP_NAME);
  const newMain = await createFg({ code: `PP100E-${PRDV}`, name: GROUP_NAME, size: 100, category_slug: "edp", group_id: adoptGroup.id, role: "MAIN_BOTTLE" });
  const newVial = await createFg({ code: `V2E-${PRDV}`, name: GROUP_NAME, size: 2, category_slug: "edp", group_id: adoptGroup.id, role: "VIAL" });
  const newSolo = await createFg({ code: `SOLO-${PRDV}`, name: "PRDV WORLD SOLO", category_slug: "edp" });
  return { referenceGroup, refMain, refVial, rm1, rm2, adoptGroup, newMain, newVial, newSolo };
}
type World = Awaited<ReturnType<typeof seedWorld>>;

const bom = (world: World, quantity = 1) => [{ rm_slug: world.rm1.slug, quantity }];

/** The adoption of `GROUP_NAME`: both of its FG, each with a reference FG. */
const request = (world: World, overrides: Partial<RequestProdevProjectionDTO> = {}): RequestProdevProjectionDTO => ({
  group: { mode: "ADOPT", group_id: world.adoptGroup.id, gender: "UNISEX" },
  reference_group_id: world.referenceGroup.id,
  ...LAUNCH,
  horizon: 3,
  members: [
    { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 2 }, { rm_slug: world.rm2.slug, quantity: 1 }] },
    { fg_slug: world.newVial.slug, reference_fg_slug: world.refVial.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 0.5 }] },
  ],
  ...overrides,
});

const NEW_MAIN_CODE = `NEWMAIN-${PRDV}`;
const NEW_VIAL_CODE = `NEWVIAL-${PRDV}`;

/** A new group `NEW_GROUP_NAME` with two new FG, one per reference FG. */
const newGroupRequest = (world: World, overrides: Partial<RequestProdevProjectionDTO> = {}): RequestProdevProjectionDTO => ({
  group: { mode: "NEW", name: NEW_GROUP_NAME, abbreviation: "NWG", gender: "WOMEN" },
  reference_group_id: world.referenceGroup.id,
  ...LAUNCH,
  horizon: 3,
  members: [
    { code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 2 }] },
    { code: NEW_VIAL_CODE, reference_fg_slug: world.refVial.slug, bom: [{ rm_slug: world.rm2.slug, quantity: 1 }] },
  ],
  ...overrides,
});

const writeCounts = async () => ({
  projections: await prisma.prodevProjection.count(),
  members: await prisma.prodevProjectionMember.count(),
  copies: await prisma.prodevSalesCopy.count(),
  groups: await prisma.forecastGroup.count({ where: { name_key: { startsWith: PRDV } } }),
  fgs: await prisma.finishGood.count({ where: { code: { contains: PRDV } } }),
  recipes: await prisma.fGRecipe.count({ where: { fg: { code: { contains: PRDV } } } }),
});

const salesOf = async (fgId: string) =>
  (await prisma.prodevSalesCopy.findMany({ where: { fg_id: fgId }, orderBy: [{ year: "asc" }, { month: "asc" }] }))
    .map((row) => [row.year, row.month, row.qty]);

const bomOf = async (fgId: string) =>
  (await prisma.fGRecipeItem.findMany({ where: { fg_id: fgId }, include: { rm: true }, orderBy: { id: "asc" } }))
    .map((item) => [item.rm.slug, Number(item.quantity)]);

const addForecast = (projectionId: string, fgId: string) =>
  prisma.prodevForecast.create({
    data: { projection_id: projectionId, fg_id: fgId, year: 2031, month: 6, model_used: "SIMPLE_MOVING_AVERAGE", base_forecast: 10, final_forecast: 10 },
  });

const fgByCode = (code: string) =>
  prisma.finishGood.findUniqueOrThrow({ where: { code }, include: { forecast_param: true, prodev_member: true, size: true, category: true, unit: true } });

describe("create with a new group (BR23, BR24)", () => {
  test("AC22: creates the FG from the reference with every copied attribute, in the new group", async () => {
    const world = await seedWorld();
    const unit = await prisma.unit.upsert({ where: { slug: "prdv-unit-fg" }, create: { name: "PRDV Unit FG", slug: "prdv-unit-fg" }, update: {} });
    await prisma.finishGood.update({ where: { id: world.refMain.id }, data: { description: "Reference description", unit_id: unit.id } });
    await prisma.finishGoodForecastParam.update({
      where: { fg_id: world.refMain.id },
      data: { z_value: 1.96, lead_time: 45, reference_distribution_percentage: 12.5, distribution_percentage: 7.25, safety_percentage: 3 },
    });
    const refSized = await createFg({ code: fgCode("REFSIZE"), name: "PRDV REF SIZED", status: "ACTIVE", size: 110, category_slug: "edp", group_id: world.referenceGroup.id, role: "MAIN_BOTTLE" });
    await prisma.finishGood.update({ where: { id: refSized.id }, data: { description: "Sized", unit_id: unit.id } });

    const created = await projectionService.create(newGroupRequest(world, {
      members: [
        { code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) },
        { code: NEW_VIAL_CODE, reference_fg_slug: world.refVial.slug, bom: bom(world) },
        { code: `SIZED-${PRDV}`, reference_fg_slug: refSized.slug, bom: bom(world) },
      ],
    }), ACTOR);

    expect(ResponseProdevProjectionSchema.safeParse(created).success).toBe(true);
    expect(created).toMatchObject({ group_name: NEW_GROUP_NAME, group_adopted: false, member_count: 3, status: "OPEN" });
    expect(created.members?.map((member) => member.fg_created)).toEqual([true, true, true]);
    const main = await fgByCode(NEW_MAIN_CODE);
    expect(main).toMatchObject({
      name: NEW_GROUP_NAME, gender: "WOMEN", status: "NEW_LAUNCHING", is_others: false, deleted_at: null,
      description: "Reference description", unit_id: unit.id, updated_by: ACTOR,
    });
    expect(main.slug).toBe("prdv-world-new");
    expect(main.prodev_member).toMatchObject({ projection_id: created.id, reference_fg_id: world.refMain.id, fg_created: true });
    expect(main.forecast_param).toMatchObject({ forecast_group_id: created.group_id, forecast_role: "MAIN_BOTTLE" });
    expect([main.forecast_param?.z_value, main.forecast_param?.reference_distribution_percentage, main.forecast_param?.distribution_percentage, main.forecast_param?.safety_percentage].map(Number))
      .toEqual([1.96, 12.5, 7.25, 3]);
    expect(main.forecast_param?.lead_time).toBe(45);
    const vial = await fgByCode(NEW_VIAL_CODE);
    expect(vial.forecast_param?.forecast_role).toBe("VIAL");
    expect(vial.slug).toBe("prdv-world-new-2");
    const sized = await fgByCode(`SIZED-${PRDV}`);
    expect([sized.size?.size, sized.category?.slug, sized.unit_id, sized.description]).toEqual([110, "edp", unit.id, "Sized"]);
    const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: created.group_id }, include: { members: true } });
    expect(group.name).toBe(NEW_GROUP_NAME);
    expect(group.members).toHaveLength(3);
  });

  test("AC1, AC32: copies the reference sales and saves the member BOM", async () => {
    const world = await seedWorld();

    await projectionService.create(newGroupRequest(world), ACTOR);

    const main = await fgByCode(NEW_MAIN_CODE);
    const vial = await fgByCode(NEW_VIAL_CODE);
    expect(await salesOf(main.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    expect(await salesOf(vial.id)).toEqual([[2031, 3, 1], [2031, 4, 0], [2031, 5, 3]]);
    expect(await bomOf(main.id)).toEqual([[world.rm1.slug, 2]]);
    expect(await bomOf(vial.id)).toEqual([[world.rm2.slug, 1]]);
    expect(await prisma.forecast.count({ where: { fg_id: { in: [main.id, vial.id] } } })).toBe(0);
  });

  test("AB1, S10: the FG takes the gender of the body and never a client value", async () => {
    const world = await seedWorld();

    await projectionService.create(newGroupRequest(world, { group: { mode: "NEW", name: NEW_GROUP_NAME, abbreviation: "NWG", gender: "MEN" } }), ACTOR);

    expect((await fgByCode(NEW_MAIN_CODE)).gender).toBe("MEN");
  });

  test("a reference FG that is Others or has no role offers no new FG: 400 and nothing is written", async () => {
    const world = await seedWorld();
    const roleless = await createFg({ code: fgCode("NOROLE"), name: "PRDV NO ROLE", status: "ACTIVE", group_id: world.referenceGroup.id, role: null });
    const others = await createFg({ code: fgCode("OTHERSREF"), name: "PRDV OTHERS REF", status: "ACTIVE", is_others: true, group_id: world.referenceGroup.id, role: "SINGLE" });
    const before = await writeCounts();

    for (const reference of [roleless, others]) {
      await expect(projectionService.create(newGroupRequest(world, {
        members: [{ code: NEW_MAIN_CODE, reference_fg_slug: reference.slug, bom: bom(world) }],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(await writeCounts()).toEqual(before);
  });

  test("an adopted FG slug in a new-group body returns 400", async () => {
    const world = await seedWorld();
    const before = await writeCounts();

    await expect(projectionService.create(newGroupRequest(world, {
      members: [{ fg_slug: world.newSolo.slug, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await writeCounts()).toEqual(before);
  });

  test("AC23: a code that an FG has, a deleted FG included, returns 400 with the row path and writes nothing", async () => {
    const world = await seedWorld();
    await createFg({ code: fgCode("TAKEN"), name: "PRDV TAKEN", deleted: true });
    const before = await writeCounts();

    await expect(projectionService.create(newGroupRequest(world, {
      members: [
        { code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) },
        { code: fgCode("TAKEN"), reference_fg_slug: world.refVial.slug, bom: bom(world) },
      ],
    }), ACTOR)).rejects.toMatchObject({
      statusCode: 400, code: "VALIDATION_ERROR", details: [{ path: ["members", 1, "code"] }],
    });

    expect(await writeCounts()).toEqual(before);
  });

  test("a code taken by an FG names every taken row", async () => {
    const world = await seedWorld();
    await createFg({ code: NEW_MAIN_CODE, name: "PRDV TAKEN ONE" });
    await createFg({ code: NEW_VIAL_CODE, name: "PRDV TAKEN TWO" });

    const failure = await projectionService.create(newGroupRequest(world), ACTOR).catch((error: unknown) => error);

    expect(failure).toMatchObject({ statusCode: 400, details: [{ path: ["members", 0, "code"] }, { path: ["members", 1, "code"] }] });
  });

  test("a taken group name returns 409 before any FG is written", async () => {
    const world = await seedWorld();
    await createGroup(NEW_GROUP_NAME);

    await expect(projectionService.create(newGroupRequest(world), ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect(await prisma.finishGood.count({ where: { code: { in: [NEW_MAIN_CODE, NEW_VIAL_CODE] } } })).toBe(0);
  });

  test("AB16: two parallel creates with one code give one success and one 400 with the row path", async () => {
    const world = await seedWorld();
    const body = (name: string) => newGroupRequest(world, {
      group: { mode: "NEW", name, abbreviation: "NWG", gender: "WOMEN" },
      members: [{ code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    });

    const results = await Promise.allSettled([
      projectionService.create(body("PRDV Race One"), ACTOR),
      projectionService.create(body("PRDV Race Two"), ACTOR),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 400, details: [{ path: ["members", 0, "code"] }] });
    const counts = await writeCounts();
    expect(counts.projections).toBe(1);
    expect(counts.fgs).toBe(6); // the 5 fixture FG of the world plus the new FG
    expect(await prisma.forecastGroup.count({ where: { name_key: { startsWith: "PRDV RACE" } } })).toBe(1);
  });

  test("N3: two parallel creates whose group names give one slug base both succeed with different slugs", async () => {
    const world = await seedWorld();
    const body = (name: string, code: string) => newGroupRequest(world, {
      group: { mode: "NEW", name, abbreviation: "NWG", gender: "WOMEN" },
      members: [{ code, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    });

    const results = await Promise.allSettled([
      projectionService.create(body("PRDV Same Slug", `SLUGA-${PRDV}`), ACTOR),
      projectionService.create(body("PRDV Same  Slug", `SLUGB-${PRDV}`), ACTOR),
    ]);

    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    const slugs = (await prisma.finishGood.findMany({ where: { code: { in: [`SLUGA-${PRDV}`, `SLUGB-${PRDV}`] } }, select: { slug: true } })).map((row) => row.slug).sort();
    expect(slugs).toEqual(["prdv-same-slug", "prdv-same-slug-2"]);
  });

  test("N3: a slug that is taken after the read makes the create run again with a new read", async () => {
    const world = await seedWorld();
    await createFg({ code: fgCode("SLUGTAKEN"), name: "PRDV Retry Slug" });
    await prisma.finishGood.update({ where: { code: fgCode("SLUGTAKEN") }, data: { slug: "prdv-retry-slug" } });
    const pick = spyOn(fgSlugLib, "generateUniqueFGSlugs");
    pick.mockImplementationOnce(async () => ["prdv-retry-slug"]);

    const created = await projectionService.create(newGroupRequest(world, {
      group: { mode: "NEW", name: "PRDV Retry Slug", abbreviation: "NWG", gender: "WOMEN" },
      members: [{ code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }), ACTOR);
    const attempts = pick.mock.calls.length;
    pick.mockRestore();

    expect(created.member_count).toBe(1);
    expect((await fgByCode(NEW_MAIN_CODE)).slug).toBe("prdv-retry-slug-2");
    expect(attempts).toBe(2);
  });

  test("N3: a slug that stays taken after 3 attempts returns 400 and writes nothing", async () => {
    const world = await seedWorld();
    await createFg({ code: fgCode("SLUGTAKEN"), name: "PRDV Retry Slug" });
    await prisma.finishGood.update({ where: { code: fgCode("SLUGTAKEN") }, data: { slug: "prdv-retry-slug" } });
    const before = await writeCounts();
    const pick = spyOn(fgSlugLib, "generateUniqueFGSlugs").mockImplementation(async () => ["prdv-retry-slug"]);

    const failure = await projectionService.create(newGroupRequest(world, {
      group: { mode: "NEW", name: "PRDV Retry Slug", abbreviation: "NWG", gender: "WOMEN" },
      members: [{ code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }), ACTOR).catch((error: unknown) => error);
    const attempts = pick.mock.calls.length;
    pick.mockRestore();

    expect(failure).toMatchObject({ statusCode: 400 });
    expect(attempts).toBe(3);
    expect(await writeCounts()).toEqual(before);
  });
});

describe("create with an adopted group (BR1, BR25)", () => {
  test("AC24, AC32: keeps the group id and name, marks it adopted, and saves the BOM of every adopted FG", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(request(world), ACTOR);

    expect(ResponseProdevProjectionSchema.safeParse(created).success).toBe(true);
    expect(created).toMatchObject({
      group_id: world.adoptGroup.id, group_name: GROUP_NAME, group_adopted: true, status: "OPEN", version: 1, member_count: 2,
      launch_month: 6, launch_year: 2031, horizon: 3, work_order_count: 0, draft_work_order_count: 0, has_forecast: false, created_by: ACTOR,
    });
    expect(created.members?.map((member) => [member.fg_code, member.role, member.reference_fg_code, member.fg_created])).toEqual([
      [world.newMain.code, "MAIN_BOTTLE", world.refMain.code, false],
      [world.newVial.code, "VIAL", world.refVial.code, false],
    ]);
    expect(await salesOf(world.newMain.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    expect(await salesOf(world.newVial.id)).toEqual([[2031, 3, 1], [2031, 4, 0], [2031, 5, 3]]);
    expect(await bomOf(world.newMain.id)).toEqual([[world.rm1.slug, 2], [world.rm2.slug, 1]]);
    expect(await bomOf(world.newVial.id)).toEqual([[world.rm1.slug, 0.5]]);
    expect(await prisma.finishGood.count({ where: { code: { contains: PRDV } } })).toBe(5);
  });

  test("adds a new FG by code to the adopted group; the adopted FG keep their role, the new FG gets the row role and the group name", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(request(world, {
      members: [
        ...request(world).members,
        { code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) },
      ],
    }), ACTOR);

    expect(created).toMatchObject({ group_adopted: true, member_count: 3 });
    const added = await fgByCode(NEW_MAIN_CODE);
    expect(added).toMatchObject({ name: GROUP_NAME, status: "NEW_LAUNCHING", gender: "UNISEX" });
    expect(added.forecast_param).toMatchObject({ forecast_group_id: world.adoptGroup.id, forecast_role: "MAIN_BOTTLE" });
    expect(added.prodev_member?.fg_created).toBe(true);
    expect((await prisma.prodevProjectionMember.findUniqueOrThrow({ where: { fg_id: world.newMain.id } })).fg_created).toBe(false);
    expect(await prisma.finishGoodForecastParam.count({ where: { forecast_group_id: world.adoptGroup.id } })).toBe(3);
  });

  test("N10, BR23: a new FG of an adopted group takes the body gender, not the gender of the group FG", async () => {
    const world = await seedWorld();
    await prisma.finishGood.updateMany({ where: { id: { in: [world.newMain.id, world.newVial.id] } }, data: { gender: "WOMEN" } });

    await projectionService.create(request(world, {
      group: { mode: "ADOPT", group_id: world.adoptGroup.id, gender: "MEN" },
      members: [...request(world).members, { code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }), ACTOR);

    expect((await fgByCode(NEW_MAIN_CODE)).gender).toBe("MEN");
    // The adopted FG keep their own gender.
    expect((await fgByCode(world.newMain.code)).gender).toBe("WOMEN");
    expect((await fgByCode(world.newVial.code)).gender).toBe("WOMEN");
  });

  test("AC2, AB1: an ACTIVE FG in the group makes the group not eligible: 400 and nothing is written", async () => {
    const world = await seedWorld();
    await prisma.finishGood.update({ where: { id: world.newVial.id }, data: { status: "ACTIVE" } });
    const before = await writeCounts();

    await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await writeCounts()).toEqual(before);
    expect(await bomOf(world.newMain.id)).toEqual([]);
  });

  test("AC2: a deleted or Others FG in the group makes it not eligible", async () => {
    const world = await seedWorld();
    const before = await writeCounts();

    for (const data of [{ deleted_at: new Date() }, { is_others: true }]) {
      await prisma.finishGood.update({ where: { id: world.newVial.id }, data });
      await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
      await prisma.finishGood.update({ where: { id: world.newVial.id }, data: { deleted_at: null, is_others: false } });
    }

    expect(await writeCounts()).toEqual(before);
  });

  test("AC2, AB17: an FG outside the group as an adopted member returns 400", async () => {
    const world = await seedWorld();
    const before = await writeCounts();

    await expect(projectionService.create(request(world, {
      members: [...request(world).members, { fg_slug: world.newSolo.slug, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await writeCounts()).toEqual(before);
  });

  test("BR25: an adopted FG that the body leaves out returns 400", async () => {
    const world = await seedWorld();
    const before = await writeCounts();

    await expect(projectionService.create(request(world, { members: [request(world).members[0]!] }), ACTOR))
      .rejects.toMatchObject({ statusCode: 400 });

    expect(await writeCounts()).toEqual(before);
  });

  test("AC25: a group of 21 FG, an empty group, and an unknown group return 400, 400, and 404", async () => {
    const world = await seedWorld();
    const big = await createGroup("PRDV Big Adopt");
    const fgs = await prisma.finishGood.createManyAndReturn({
      data: Array.from({ length: 21 }, (_, index) => ({ code: `BIG${index}-${PRDV}`, slug: `big${index}-${PRDV}`.toLowerCase(), name: "PRDV Big", status: "NEW_LAUNCHING" as const, updated_by: ACTOR })),
      select: { id: true },
    });
    await prisma.finishGoodForecastParam.createMany({ data: fgs.map((fg) => ({ fg_id: fg.id, forecast_group_id: big.id, forecast_role: "SINGLE" as const })) });
    const empty = await createGroup("PRDV Empty Adopt");

    for (const [group_id, status] of [[big.id, 400], [empty.id, 400], [NEVER_UUID, 404]] as const) {
      await expect(projectionService.create(request(world, { group: { mode: "ADOPT", group_id, gender: "UNISEX" } }), ACTOR))
        .rejects.toMatchObject({ statusCode: status });
    }
  });

  test("AC25: a group that a Projection already uses returns 409", async () => {
    const world = await seedWorld();
    await projectionService.create(request(world), ACTOR);

    await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect((await writeCounts()).projections).toBe(1);
  });

  test("AB9: two identical parallel adoptions give one Projection and one 409", async () => {
    const world = await seedWorld();

    const results = await Promise.allSettled([projectionService.create(request(world), ACTOR), projectionService.create(request(world), ACTOR)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({ statusCode: 409 });
    const counts = await writeCounts();
    expect(counts.projections).toBe(1);
    expect(counts.members).toBe(2);
  });

  test("AB18: waits for the FG row lock and refuses a group whose FG became ACTIVE meanwhile", async () => {
    const world = await seedWorld();
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const lockedSignal = new Promise<void>((resolve) => { locked = resolve; });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${world.newMain.id} FOR UPDATE`;
      locked();
      await released;
      await tx.finishGood.update({ where: { id: world.newMain.id }, data: { status: "ACTIVE" } });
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
});

describe("create, shared rules (BR2, BR15)", () => {
  test("gives each FG its own sales copy when two share one reference FG (BR2)", async () => {
    const world = await seedWorld();

    await projectionService.create(request(world, {
      members: [
        { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: bom(world) },
        { fg_slug: world.newVial.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm2.slug, quantity: 1 }] },
      ],
    }), ACTOR);

    expect(await salesOf(world.newMain.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    expect(await salesOf(world.newVial.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
  });

  test("replaces an existing BOM of an adopted FG (BR15)", async () => {
    const world = await seedWorld();
    await setRecipe(world.newMain.id, [{ rm_id: world.rm2.id, quantity: 9 }]);

    await projectionService.create(request(world), ACTOR);

    expect(await bomOf(world.newMain.id)).toEqual([[world.rm1.slug, 2], [world.rm2.slug, 1]]);
  });

  test("refuses the same FG in two rows with 400 (BR1)", async () => {
    const world = await seedWorld();
    const member = { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: bom(world) };

    await expect(projectionService.create(request(world, { members: [member, { ...member, reference_fg_slug: world.refVial.slug }] }), ACTOR))
      .rejects.toMatchObject({ statusCode: 400 });

    expect((await writeCounts()).projections).toBe(0);
  });

  test("refuses a member without a usable reference FG with 400 and rolls everything back (BR2, AC29)", async () => {
    const world = await seedWorld();
    const discontinued = await createFg({ code: fgCode("OLDREF"), name: "PRDV OLD REF", status: "DISCONTINUE" });
    const before = await writeCounts();

    for (const reference of ["prdv-no-such-reference", discontinued.slug, world.newSolo.slug]) {
      await expect(projectionService.create(request(world, {
        members: [
          { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: bom(world) },
          { fg_slug: world.newVial.slug, reference_fg_slug: reference, bom: bom(world) },
        ],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(await writeCounts()).toEqual(before);
    expect(await bomOf(world.newMain.id)).toEqual([]);
  });

  test("refuses a reference FG of another group or without a group with 400 and writes nothing (BR2)", async () => {
    const world = await seedWorld();
    const otherGroup = await createGroup("PRDV Ref Other");
    const otherRef = await createFg({ code: fgCode("OTHREF"), name: "PRDV OTHER REF", status: "ACTIVE", group_id: otherGroup.id, role: "MAIN_BOTTLE" });
    const ungroupedRef = await createFg({ code: fgCode("UNGREF"), name: "PRDV UNGROUPED REF", status: "FAVOURITE" });
    const before = await writeCounts();

    for (const reference of [otherRef.slug, ungroupedRef.slug]) {
      await expect(projectionService.create(request(world, {
        members: [
          { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: bom(world) },
          { fg_slug: world.newVial.slug, reference_fg_slug: reference, bom: bom(world) },
        ],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(await writeCounts()).toEqual(before);
    expect(await bomOf(world.newMain.id)).toEqual([]);
  });

  test("refuses an unknown reference group and a BOM with an unknown or Others RM with 400", async () => {
    const world = await seedWorld();
    const others = await createRm("w-others", { is_others: true });
    const before = await writeCounts();

    await expect(projectionService.create(request(world, { reference_group_id: NEVER_UUID }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    for (const rmSlug of ["prdv-no-such-rm", others.slug]) {
      await expect(projectionService.create(request(world, {
        members: [
          { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: rmSlug, quantity: 1 }] },
          request(world).members[1]!,
        ],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
      await expect(projectionService.create(newGroupRequest(world, {
        members: [{ code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: rmSlug, quantity: 1 }] }],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(await writeCounts()).toEqual(before);
  });
});

type EnqueueLogMeta = { fgId: string; error: string };
const isEnqueueLogMeta = (value: unknown): value is EnqueueLogMeta =>
  typeof value === "object" && value !== null && "fgId" in value && "error" in value;
/** The meta objects of the logger calls that name an FG. */
const loggedMeta = (calls: unknown[][]): EnqueueLogMeta[] => calls.flatMap(([, meta]) => (isEnqueueLogMeta(meta) ? [meta] : []));

describe("create, the FG sheet sync after commit (BR27, N5)", () => {
  test("queues one upsert per created FG and none for an adopted FG", async () => {
    const world = await seedWorld();
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockResolvedValue(undefined);

    await projectionService.create(request(world, {
      members: [...request(world).members, { code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }), ACTOR);
    const calls = enqueue.mock.calls.map(([payload]) => payload);
    enqueue.mockRestore();

    expect(calls).toEqual([{ action: "upsert", fgId: (await fgByCode(NEW_MAIN_CODE)).id }]);
  });

  test("AC30: with the queue down the create still returns, keeps the FG, and logs each enqueue error with the FG id", async () => {
    const world = await seedWorld();
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockRejectedValue(new Error("queue down"));
    const log = spyOn(logger, "error");

    const created = await projectionService.create(newGroupRequest(world), ACTOR);
    await Bun.sleep(20);
    const logged = loggedMeta(log.mock.calls);
    enqueue.mockRestore();
    log.mockRestore();

    expect(created.member_count).toBe(2);
    const ids = (await prisma.finishGood.findMany({ where: { code: { in: [NEW_MAIN_CODE, NEW_VIAL_CODE] } }, select: { id: true } })).map((fg) => fg.id).sort();
    expect(ids).toHaveLength(2);
    expect(logged.map((meta) => meta.fgId).sort()).toEqual(ids);
    expect(logged.every((meta) => meta.error === "queue down")).toBe(true);
  });

  test("queues nothing when the create fails", async () => {
    const world = await seedWorld();
    await createFg({ code: NEW_MAIN_CODE, name: "PRDV TAKEN ONE" });
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockResolvedValue(undefined);

    await expect(projectionService.create(newGroupRequest(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    enqueue.mockRestore();

    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe("update", () => {
  const createBase = async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    return { world, created };
  };

  test("replaces the BOM of a member and bumps the version (BR15, AC18)", async () => {
    const { world, created } = await createBase();

    const { projection: updated } = await projectionService.update(created.id, {
      ...request(world),
      version: 1,
      members: [
        { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 5 }] },
        { fg_slug: world.newVial.slug, reference_fg_slug: world.refVial.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 0.5 }] },
      ],
    }, ACTOR);

    expect(updated.version).toBe(2);
    expect(updated.updated_by).toBe(ACTOR);
    expect(await bomOf(world.newMain.id)).toEqual([[world.rm1.slug, 5]]);
  });

  test("keeps copies and forecast rows of a member that did not change", async () => {
    const { world, created } = await createBase();
    await addForecast(created.id, world.newMain.id);

    await projectionService.update(created.id, { ...request(world), version: 1 }, ACTOR);

    expect(await prisma.prodevForecast.count({ where: { fg_id: world.newMain.id } })).toBe(1);
    expect(await salesOf(world.newMain.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
  });

  test("a changed reference copies again and clears that member's forecast (BR3)", async () => {
    const { world, created } = await createBase();
    await addForecast(created.id, world.newMain.id);
    await addForecast(created.id, world.newVial.id);

    await projectionService.update(created.id, {
      ...request(world),
      version: 1,
      members: [
        request(world).members[0]!,
        { fg_slug: world.newVial.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 0.5 }] },
      ],
    }, ACTOR);

    expect(await salesOf(world.newVial.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    expect(await prisma.prodevForecast.count({ where: { fg_id: world.newVial.id } })).toBe(0);
    expect(await prisma.prodevForecast.count({ where: { fg_id: world.newMain.id } })).toBe(1);
  });

  test("a changed launch month copies every member again and deletes the forecast rows (BR3)", async () => {
    const { world, created } = await createBase();
    await addForecast(created.id, world.newMain.id);

    await projectionService.update(created.id, { ...request(world), version: 1, launch_month: 8 }, ACTOR);

    // New window: May, June, July 2031.
    expect(await salesOf(world.newMain.id)).toEqual([[2031, 5, 30], [2031, 6, 40], [2031, 7, 50]]);
    expect(await prisma.prodevForecast.count({ where: { projection_id: created.id } })).toBe(0);
  });

  test("a changed horizon deletes the forecast rows so a new run is needed", async () => {
    const { world, created } = await createBase();
    await addForecast(created.id, world.newMain.id);

    const { projection: updated } = await projectionService.update(created.id, { ...request(world), version: 1, horizon: 6 }, ACTOR);

    expect(updated.horizon).toBe(6);
    expect(updated.has_forecast).toBe(false);
  });

  test("refuses a reference FG of another group or without a group on edit (BR2)", async () => {
    const { world, created } = await createBase();
    const otherGroup = await createGroup("PRDV Ref Other");
    const otherRef = await createFg({ code: fgCode("OTHREF"), name: "PRDV OTHER REF", status: "ACTIVE", group_id: otherGroup.id, role: "MAIN_BOTTLE" });
    const ungroupedRef = await createFg({ code: fgCode("UNGREF"), name: "PRDV UNGROUPED REF", status: "FAVOURITE" });
    const before = await writeCounts();

    for (const reference of [otherRef.slug, ungroupedRef.slug]) {
      await expect(projectionService.update(created.id, {
        ...request(world), version: 1,
        members: [{ ...request(world).members[0]!, reference_fg_slug: reference }, request(world).members[1]!],
      }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(await writeCounts()).toEqual(before);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: created.id } })).version).toBe(1);
  });

  test("refuses a stale version with 409 and writes nothing (AB6, BR22)", async () => {
    const { world, created } = await createBase();
    await projectionService.update(created.id, { ...request(world), version: 1, horizon: 4 }, ACTOR);

    await expect(projectionService.update(created.id, { ...request(world), version: 1, horizon: 9 }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: created.id } })).horizon).toBe(4);
  });

  test("refuses an edit of a FINISHED Projection with 409 and an unknown id with 404 (BR16, BR18)", async () => {
    const { world, created } = await createBase();
    await prisma.prodevProjection.update({ where: { id: created.id }, data: { status: "FINISHED" } });

    await expect(projectionService.update(created.id, { ...request(world), version: 1 }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await expect(projectionService.update(NEVER_UUID, { ...request(world), version: 1 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("two parallel edits with the same version give one success and one 409", async () => {
    const { world, created } = await createBase();

    const results = await Promise.allSettled([
      projectionService.update(created.id, { ...request(world), version: 1, horizon: 4 }, ACTOR),
      projectionService.update(created.id, { ...request(world), version: 1, horizon: 5 }, ACTOR),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: created.id } })).version).toBe(2);
  });
});

/** A Projection that adopts `GROUP_NAME` (2 FG) and adds one new FG by code: 2 adopted members and 1 created member. */
const createMixed = async () => {
  const world = await seedWorld();
  const created = await projectionService.create(request(world, {
    members: [...request(world).members, { code: NEW_MAIN_CODE, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
  }), ACTOR);
  return { world, created, createdFg: await fgByCode(NEW_MAIN_CODE) };
};

/** The saved members of a detail as edit rows, so an edit can drop one of them. */
const savedRows = (world: World, detail: { members?: Array<{ fg_slug: string; reference_fg_slug: string }> }, without: string[] = []) =>
  (detail.members ?? []).filter((member) => !without.includes(member.fg_slug)).map((member) => ({
    fg_slug: member.fg_slug, reference_fg_slug: member.reference_fg_slug, bom: bom(world),
  }));

describe("edit and delete of created FG (BR17, BR25, BR26, N6)", () => {
  test("AC26: an edit that removes a created member soft deletes only that FG", async () => {
    const { world, created, createdFg } = await createMixed();
    await addForecast(created.id, createdFg.id);

    const outcome = await projectionService.update(created.id, {
      ...request(world), version: 1, members: savedRows(world, created, [createdFg.slug]),
    }, ACTOR);

    expect(outcome.projection.member_count).toBe(2);
    expect(outcome.deletedFgCodes).toEqual([NEW_MAIN_CODE]);
    const removed = await fgByCode(NEW_MAIN_CODE);
    expect(removed.deleted_at).not.toBeNull();
    expect(removed.updated_by).toBe(ACTOR);
    expect(removed.forecast_param?.forecast_group_id).toBeNull();
    expect(await prisma.prodevProjectionMember.count({ where: { fg_id: createdFg.id } })).toBe(0);
    expect(await salesOf(createdFg.id)).toEqual([]);
    expect(await prisma.prodevForecast.count({ where: { fg_id: createdFg.id } })).toBe(0);
    expect(await bomOf(createdFg.id)).toEqual([[world.rm1.slug, 1]]);
    for (const adopted of [world.newMain, world.newVial]) {
      const stored = await fgByCode(adopted.code);
      expect(stored).toMatchObject({ deleted_at: null, status: "NEW_LAUNCHING" });
      expect(stored.forecast_param?.forecast_group_id).toBe(world.adoptGroup.id);
    }
  });

  test("AB19: an edit that removes an adopted FG returns 400 and soft deletes nothing", async () => {
    const { world, created, createdFg } = await createMixed();
    const before = await writeCounts();

    await expect(projectionService.update(created.id, {
      ...request(world), version: 1, members: savedRows(world, created, [world.newMain.slug]),
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await writeCounts()).toEqual(before);
    expect((await fgByCode(NEW_MAIN_CODE)).deleted_at).toBeNull();
    expect((await fgByCode(world.newMain.code)).deleted_at).toBeNull();
    expect(await prisma.prodevProjectionMember.count({ where: { fg_id: { in: [world.newMain.id, createdFg.id] } } })).toBe(2);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: created.id } })).version).toBe(1);
  });

  test("an edit adds a new FG by code with its own copy, BOM, role, and the group name", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);

    const outcome = await projectionService.update(created.id, {
      ...request(world), version: 1,
      members: [
        ...savedRows(world, created),
        { code: NEW_VIAL_CODE, reference_fg_slug: world.refVial.slug, bom: [{ rm_slug: world.rm2.slug, quantity: 3 }] },
      ],
    }, ACTOR);

    expect(outcome.projection.member_count).toBe(3);
    expect(outcome.createdFgCodes).toEqual([NEW_VIAL_CODE]);
    const added = await fgByCode(NEW_VIAL_CODE);
    expect(added).toMatchObject({ name: GROUP_NAME, status: "NEW_LAUNCHING" });
    expect(added.forecast_param).toMatchObject({ forecast_group_id: world.adoptGroup.id, forecast_role: "VIAL" });
    expect(added.prodev_member?.fg_created).toBe(true);
    expect(await salesOf(added.id)).toEqual([[2031, 3, 1], [2031, 4, 0], [2031, 5, 3]]);
    expect(await bomOf(added.id)).toEqual([[world.rm2.slug, 3]]);
    expect(outcome.projection.members?.find((member) => member.fg_code === NEW_VIAL_CODE)?.fg_created).toBe(true);
  });

  test("a taken code on edit returns 400 with the row path and writes nothing", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    await createFg({ code: NEW_VIAL_CODE, name: "PRDV TAKEN", deleted: true });
    const before = await writeCounts();

    await expect(projectionService.update(created.id, {
      ...request(world), version: 1,
      members: [...savedRows(world, created), { code: NEW_VIAL_CODE, reference_fg_slug: world.refVial.slug, bom: bom(world) }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400, details: [{ path: ["members", 2, "code"] }] });

    expect(await writeCounts()).toEqual(before);
  });

  test("an edit that names an FG slug that is not a member returns 400", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    const before = await writeCounts();

    await expect(projectionService.update(created.id, {
      ...request(world), version: 1,
      members: [...savedRows(world, created), { fg_slug: world.newSolo.slug, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await writeCounts()).toEqual(before);
  });

  test("the group mode cannot change on edit: 400 and nothing is written", async () => {
    const world = await seedWorld();
    const adopted = await projectionService.create(request(world), ACTOR);
    const other = await createGroup("PRDV World Other Group");
    await createFg({ code: fgCode("OTHERGRP"), name: "PRDV OTHER GRP", group_id: other.id, role: "SINGLE" });
    const before = await writeCounts();

    for (const group of [
      { mode: "NEW" as const, name: "PRDV World Switched", abbreviation: "SWI", gender: "MEN" as const },
      { mode: "ADOPT" as const, group_id: other.id, gender: "UNISEX" as const },
    ]) {
      await expect(projectionService.update(adopted.id, { ...request(world), version: 1, group }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }
    const fresh = await projectionService.create(newGroupRequest(world), ACTOR);
    await expect(projectionService.update(fresh.id, {
      ...newGroupRequest(world), version: 1, group: { mode: "ADOPT", group_id: other.id, gender: "UNISEX" }, members: savedRows(world, fresh),
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect((await writeCounts()).groups).toBe(before.groups + 1);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: adopted.id } })).version).toBe(1);
  });

  test("a new group takes a new name on edit; an adopted group keeps its name", async () => {
    const world = await seedWorld();
    const fresh = await projectionService.create(newGroupRequest(world), ACTOR);

    await projectionService.update(fresh.id, {
      ...newGroupRequest(world), version: 1,
      group: { mode: "NEW", name: "PRDV World Renamed", abbreviation: "NWG", gender: "WOMEN" },
      members: savedRows(world, fresh),
    }, ACTOR);

    const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: fresh.group_id } });
    expect([group.name, group.name_key]).toEqual(["PRDV World Renamed", "PRDV WORLD RENAMED"]);
  });

  test("N10: an edit keeps a saved, created member sent by fg_slug; the FG stays live and created", async () => {
    const { world, created, createdFg } = await createMixed();
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockResolvedValue(undefined);

    const outcome = await projectionService.update(created.id, { ...request(world), version: 1, members: savedRows(world, created) }, ACTOR);
    const calls = enqueue.mock.calls.length;
    enqueue.mockRestore();

    expect(outcome.projection.member_count).toBe(3);
    expect(outcome.createdFgCodes).toEqual([]);
    expect(outcome.deletedFgCodes).toEqual([]);
    expect(calls).toBe(0);
    const kept = await fgByCode(NEW_MAIN_CODE);
    expect(kept.deleted_at).toBeNull();
    expect(kept.prodev_member?.fg_created).toBe(true);
    expect(await bomOf(createdFg.id)).toEqual([[world.rm1.slug, 1]]);
  });

  test("N10: an edit gives its body gender to the FG it adds only; saved FG keep theirs", async () => {
    const { world, created, createdFg } = await createMixed();
    await prisma.finishGood.update({ where: { id: createdFg.id }, data: { gender: "WOMEN" } });

    await projectionService.update(created.id, {
      ...request(world), version: 1,
      group: { mode: "ADOPT", group_id: world.adoptGroup.id, gender: "MEN" },
      members: [...savedRows(world, created), { code: NEW_VIAL_CODE, reference_fg_slug: world.refVial.slug, bom: bom(world) }],
    }, ACTOR);

    expect((await fgByCode(NEW_VIAL_CODE)).gender).toBe("MEN");
    expect((await fgByCode(NEW_MAIN_CODE)).gender).toBe("WOMEN");
    expect((await fgByCode(world.newMain.code)).gender).toBe("UNISEX");
  });

  test("the sheet delete is queued after commit for each soft-deleted FG and never for an adopted FG; an added FG is queued as an upsert", async () => {
    const { world, created, createdFg } = await createMixed();
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockResolvedValue(undefined);

    await projectionService.update(created.id, { ...request(world), version: 1, members: [
      ...savedRows(world, created, [createdFg.slug]),
      { code: NEW_VIAL_CODE, reference_fg_slug: world.refVial.slug, bom: bom(world) },
    ] }, ACTOR);
    const calls = enqueue.mock.calls.map(([payload]) => payload);
    enqueue.mockRestore();

    expect(calls).toHaveLength(2);
    expect(calls).toContainEqual({ action: "delete", fgId: createdFg.id });
    expect(calls).toContainEqual({ action: "upsert", fgId: (await fgByCode(NEW_VIAL_CODE)).id });
  });

  test("BR27: with the queue down an edit that soft deletes an FG still returns, keeps the change, and logs the error with the FG id", async () => {
    const { world, created, createdFg } = await createMixed();
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockRejectedValue(new Error("queue down"));
    const log = spyOn(logger, "error");

    const outcome = await projectionService.update(created.id, { ...request(world), version: 1, members: savedRows(world, created, [createdFg.slug]) }, ACTOR);
    await Bun.sleep(20);
    const logged = loggedMeta(log.mock.calls);
    enqueue.mockRestore();
    log.mockRestore();

    expect(outcome.projection.member_count).toBe(2);
    expect((await fgByCode(NEW_MAIN_CODE)).deleted_at).not.toBeNull();
    expect(logged.map((meta) => meta.fgId)).toEqual([createdFg.id]);
  });

  test("a stale version on edit returns 409 and soft deletes nothing", async () => {
    const { world, created, createdFg } = await createMixed();

    await expect(projectionService.update(created.id, { ...request(world), version: 9, members: savedRows(world, created, [createdFg.slug]) }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect((await fgByCode(NEW_MAIN_CODE)).deleted_at).toBeNull();
  });

  test("AC26: a delete soft deletes the created FG, clears their group, and keeps the adopted group with its FG", async () => {
    const { world, created, createdFg } = await createMixed();
    await addForecast(created.id, createdFg.id);
    await prisma.prodevRecommendationCorrection.create({ data: { projection_id: created.id, rm_id: world.rm1.id, quantity: 5, created_by: ACTOR } });

    const result = await projectionService.destroy(created.id, ACTOR);

    expect(result.deletedFgCodes).toEqual([NEW_MAIN_CODE]);
    expect(await prisma.prodevProjection.count({ where: { id: created.id } })).toBe(0);
    expect(await prisma.prodevSalesCopy.count()).toBe(0);
    expect(await prisma.prodevForecast.count()).toBe(0);
    expect(await prisma.prodevRecommendationCorrection.count()).toBe(0);
    const removed = await fgByCode(NEW_MAIN_CODE);
    expect(removed.deleted_at).not.toBeNull();
    expect(removed.updated_by).toBe(ACTOR);
    expect(removed.forecast_param?.forecast_group_id).toBeNull();
    expect(await bomOf(createdFg.id)).toEqual([[world.rm1.slug, 1]]);
    expect(await prisma.forecastGroup.count({ where: { id: world.adoptGroup.id } })).toBe(1);
    for (const adopted of [world.newMain, world.newVial]) {
      const stored = await fgByCode(adopted.code);
      expect(stored).toMatchObject({ deleted_at: null, status: "NEW_LAUNCHING" });
      expect(stored.forecast_param).toMatchObject({ forecast_group_id: world.adoptGroup.id, forecast_role: expect.any(String) });
    }
  });

  test("AC26: a delete of a new group soft deletes its created FG and removes the group", async () => {
    const world = await seedWorld();
    const fresh = await projectionService.create(newGroupRequest(world), ACTOR);

    const result = await projectionService.destroy(fresh.id, ACTOR);

    expect(result.deletedFgCodes.sort()).toEqual([NEW_MAIN_CODE, NEW_VIAL_CODE].sort());
    expect(await prisma.forecastGroup.count({ where: { id: fresh.group_id } })).toBe(0);
    for (const code of [NEW_MAIN_CODE, NEW_VIAL_CODE]) {
      const stored = await fgByCode(code);
      expect(stored.deleted_at).not.toBeNull();
      expect(stored.forecast_param?.forecast_group_id).toBeNull();
    }
    // The code stays taken over a deleted FG (BR24).
    await expect(projectionService.create(newGroupRequest(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });

  test("the sheet delete is queued after the commit of a delete, one per created FG; the adopted FG are never queued", async () => {
    const { created, createdFg } = await createMixed();
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockResolvedValue(undefined);

    await projectionService.destroy(created.id, ACTOR);
    const calls = enqueue.mock.calls.map(([payload]) => payload);
    enqueue.mockRestore();

    expect(calls).toEqual([{ action: "delete", fgId: createdFg.id }]);
  });

  test("BR27: with the queue down a delete still returns and logs each enqueue error with the FG id", async () => {
    const world = await seedWorld();
    const fresh = await projectionService.create(newGroupRequest(world), ACTOR);
    const enqueue = spyOn(fgSheetQueue, "enqueueFGSheetSync").mockRejectedValue(new Error("queue down"));
    const log = spyOn(logger, "error");

    const result = await projectionService.destroy(fresh.id, ACTOR);
    await Bun.sleep(20);
    const logged = loggedMeta(log.mock.calls);
    enqueue.mockRestore();
    log.mockRestore();

    expect(result.message).toBeString();
    expect(await prisma.prodevProjection.count({ where: { id: fresh.id } })).toBe(0);
    const ids = (await prisma.finishGood.findMany({ where: { code: { in: [NEW_MAIN_CODE, NEW_VIAL_CODE] } }, select: { id: true } })).map((fg) => fg.id).sort();
    expect(logged.map((meta) => meta.fgId).sort()).toEqual(ids);
  });

  test("a refused delete soft deletes nothing: a Work Order exists", async () => {
    const { world, created } = await createMixed();
    await prisma.rMWorkOrder.create({ data: { rm_id: world.rm1.id, month: 6, year: 2031, quantity: 10, created_by: ACTOR, source: "PRODEV", prodev_projection_id:created.id } });

    await expect(projectionService.destroy(created.id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect((await fgByCode(NEW_MAIN_CODE)).deleted_at).toBeNull();
  });
});

describe("detail flags (AC24, AC26)", () => {
  test("returns group_adopted and fg_created per member", async () => {
    const { created } = await createMixed();

    const detail = await projectionService.detail(created.id);

    expect(detail.group_adopted).toBe(true);
    expect(detail.members?.map((member) => [member.fg_code, member.fg_created])).toEqual([
      [NEW_MAIN_CODE, true], [`PP100E-${PRDV}`, false], [`V2E-${PRDV}`, false],
    ]);
  });

  test("a new group is not adopted and its members are created", async () => {
    const world = await seedWorld();
    const fresh = await projectionService.create(newGroupRequest(world), ACTOR);

    const detail = await projectionService.detail(fresh.id);

    expect([detail.group_adopted, ...(detail.members ?? []).map((member) => member.fg_created)]).toEqual([false, true, true]);
  });
});

describe("detail defaults for the edit modal (N10, BR24)", () => {
  const MGB_MAIN = `PW110E-MGB-${PRDV}`;
  const MGB_VIAL = `V2E-MGB-${PRDV}`;
  const mgbRequest = (world: World) => newGroupRequest(world, {
    members: [
      { code: MGB_MAIN, reference_fg_slug: world.refMain.slug, bom: bom(world) },
      { code: MGB_VIAL, reference_fg_slug: world.refVial.slug, bom: bom(world) },
    ],
  });

  test("returns the text after the first dash of the lowest member code and the gender of the members", async () => {
    const world = await seedWorld();
    const fresh = await projectionService.create(mgbRequest(world), ACTOR);

    const detail = await projectionService.detail(fresh.id);

    expect(detail.members?.map((member) => member.fg_code)).toEqual([MGB_MAIN, MGB_VIAL]);
    expect(detail.default_abbreviation).toBe(`MGB-${PRDV}`);
    expect(detail.gender).toBe("WOMEN");
    expect(ResponseProdevProjectionSchema.safeParse(detail).success).toBe(true);
  });

  test("the gender is UNISEX when the members tie", async () => {
    const world = await seedWorld();
    const fresh = await projectionService.create(mgbRequest(world), ACTOR);
    await prisma.finishGood.update({ where: { code: MGB_VIAL }, data: { gender: "MEN" } });

    expect((await projectionService.detail(fresh.id)).gender).toBe("UNISEX");
  });

  test("the gender is the majority of three members", async () => {
    const { created, createdFg } = await createMixed();
    await prisma.finishGood.updateMany({ where: { code: { in: [`PP100E-${PRDV}`, `V2E-${PRDV}`] } }, data: { gender: "MEN" } });
    await prisma.finishGood.update({ where: { id: createdFg.id }, data: { gender: "WOMEN" } });

    expect((await projectionService.detail(created.id)).gender).toBe("MEN");
  });

  test("the abbreviation is null when no member code has a dash", async () => {
    const world = await seedWorld();
    const fresh = await projectionService.create(newGroupRequest(world, {
      members: [{ code: `NODASH${PRDV}`, reference_fg_slug: world.refMain.slug, bom: bom(world) }],
    }), ACTOR);

    expect((await projectionService.detail(fresh.id)).default_abbreviation).toBeNull();
  });

  test("a list item carries neither field", async () => {
    const world = await seedWorld();
    await projectionService.create(mgbRequest(world), ACTOR);

    const { items } = await projectionService.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", search: "PRDV World" });

    expect(items[0]).not.toHaveProperty("default_abbreviation");
    expect(items[0]).not.toHaveProperty("gender");
  });
});

describe("destroy", () => {
  test("refuses a delete when a Prodev Work Order exists (BR17)", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    await prisma.rMWorkOrder.create({ data: { rm_id: world.rm1.id, month: 6, year: 2031, quantity: 10, created_by: ACTOR, source: "PRODEV", prodev_projection_id:created.id } });

    await expect(projectionService.destroy(created.id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect(await prisma.prodevProjection.count({ where: { id: created.id } })).toBe(1);
    expect(await prisma.forecastGroup.count({ where: { id: created.group_id } })).toBe(1);
    expect(await prisma.prodevSalesCopy.count()).toBe(6);
  });

  test("refuses a FINISHED Projection with 409 and an unknown id with 404", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    await prisma.prodevProjection.update({ where: { id: created.id }, data: { status: "FINISHED" } });

    await expect(projectionService.destroy(created.id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await expect(projectionService.destroy(NEVER_UUID, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.prodevProjection.count({ where: { id: created.id } })).toBe(1);
  });
});

describe("list and detail", () => {
  test("lists with counts, filters, sort, and paging", async () => {
    const world = await seedWorld();
    const first = await projectionService.create(request(world), ACTOR);
    const secondGroup = await createGroup("PRDV World Late");
    const second = await prisma.prodevProjection.create({
      data: { forecast_group_id: secondGroup.id, reference_group_id: world.referenceGroup.id, launch_month: 1, launch_year: 2032, horizon: 3, status: "FINISHED", created_by: ACTOR },
    });
    await addForecast(first.id, world.newMain.id);
    await prisma.rMWorkOrder.create({ data: { rm_id: world.rm1.id, month: 6, year: 2031, quantity: 10, created_by: ACTOR, source: "PRODEV", prodev_projection_id:first.id } });
    await prisma.rMWorkOrder.create({ data: { rm_id: world.rm2.id, month: 6, year: 2031, quantity: 10, status: "APPROVED", created_by: ACTOR, source: "PRODEV", prodev_projection_id:first.id } });

    const all = await projectionService.list({ page: 1, take: 20, sortBy: "launch", sortOrder: "desc", search: "PRDV World" });
    const open = await projectionService.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", status: "OPEN" });
    const paged = await projectionService.list({ page: 2, take: 1, sortBy: "launch", sortOrder: "desc", search: "PRDV World" });

    expect(ResponseListProdevProjectionSchema.safeParse(all).success).toBe(true);
    expect(all.items.map((item) => item.id)).toEqual([second.id, first.id]);
    const firstRow = all.items.find((item) => item.id === first.id)!;
    expect(firstRow).toMatchObject({ member_count: 2, work_order_count: 2, draft_work_order_count: 1, has_forecast: true, group_adopted: true });
    expect(firstRow.members).toBeUndefined();
    expect(all.total).toBe(2);
    expect(open.items.map((item) => item.id)).toEqual([first.id]);
    expect(paged.items.map((item) => item.id)).toEqual([first.id]);
  });

  test("detail returns the members and 404 for an unknown id", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);

    const detail = await projectionService.detail(created.id);

    expect(detail.members).toHaveLength(2);
    expect(detail.reference_group_name).toBe("PRDV Ref World");
    await expect(projectionService.detail(NEVER_UUID)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("returns the copied sales and the member BOMs", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);

    const sales = await projectionService.salesCopies(created.id);
    const boms = await projectionService.memberBoms(created.id);

    expect(ResponseProdevSalesSchema.safeParse(sales).success).toBe(true);
    expect(sales.members.map((member) => [member.fg_code, member.months.map((month) => month.qty)])).toEqual([
      [world.newMain.code, [15, 20, 30]], [world.newVial.code, [1, 0, 3]],
    ]);
    expect(ResponseProdevBomSchema.safeParse(boms).success).toBe(true);
    expect(boms.members.map((member) => [member.fg_code, member.items.map((item) => [item.rm_slug, item.quantity])])).toEqual([
      [world.newMain.code, [[world.rm1.slug, 2], [world.rm2.slug, 1]]], [world.newVial.code, [[world.rm1.slug, 0.5]]],
    ]);
    await expect(projectionService.salesCopies(NEVER_UUID)).rejects.toMatchObject({ statusCode: 404 });
    await expect(projectionService.memberBoms(NEVER_UUID)).rejects.toMatchObject({ statusCode: 404 });
  });
});
