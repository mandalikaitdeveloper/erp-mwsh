import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import {
  ResponseListProdevProjectionSchema,
  ResponseProdevBomSchema,
  ResponseProdevProjectionSchema,
  ResponseProdevSalesSchema,
  type RequestProdevProjectionDTO,
} from "../../../modules/application/prodev/projection/projection.schema.js";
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
  const newMain = await createFg({ code: `PP100E-${PRDV}`, name: "PRDV WORLD 100", size: 100, category_slug: "edp" });
  const newVial = await createFg({ code: `V2E-${PRDV}`, name: "PRDV WORLD 2", size: 2, category_slug: "edp" });
  const newSolo = await createFg({ code: `SOLO-${PRDV}`, name: "PRDV WORLD SOLO", category_slug: "edp" });
  return { referenceGroup, refMain, refVial, rm1, rm2, newMain, newVial, newSolo };
}
type World = Awaited<ReturnType<typeof seedWorld>>;

const request = (world: World, overrides: Partial<RequestProdevProjectionDTO> = {}): RequestProdevProjectionDTO => ({
  group_name: GROUP_NAME,
  reference_group_id: world.referenceGroup.id,
  ...LAUNCH,
  horizon: 3,
  members: [
    { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 2 }, { rm_slug: world.rm2.slug, quantity: 1 }] },
    { fg_slug: world.newVial.slug, reference_fg_slug: world.refVial.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 0.5 }] },
  ],
  ...overrides,
});

const writeCounts = async () => ({
  projections: await prisma.prodevProjection.count(),
  members: await prisma.prodevProjectionMember.count(),
  copies: await prisma.prodevSalesCopy.count(),
  groups: await prisma.forecastGroup.count({ where: { name_key: { startsWith: `${PRDV} WORLD` } } }),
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

describe("create", () => {
  test("saves the group, members, member BOMs, and the copied sales (AC1, BR2, BR3, BR15)", async () => {
    const world = await seedWorld();

    const created = await projectionService.create(request(world), ACTOR);

    expect(ResponseProdevProjectionSchema.safeParse(created).success).toBe(true);
    expect(created).toMatchObject({
      group_name: GROUP_NAME, status: "OPEN", version: 1, member_count: 2, launch_month: 6, launch_year: 2031, horizon: 3,
      work_order_count: 0, draft_work_order_count: 0, has_forecast: false, created_by: ACTOR,
    });
    expect(created.members?.map((member) => [member.fg_code, member.role, member.reference_fg_code])).toEqual([
      [world.newMain.code, "MAIN_BOTTLE", world.refMain.code],
      [world.newVial.code, "VIAL", world.refVial.code],
    ]);
    const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: created.group_id }, include: { members: true } });
    expect(group.name).toBe(GROUP_NAME);
    expect(group.members.map((param) => [param.fg_id, param.forecast_role]).sort()).toEqual([
      [world.newMain.id, "MAIN_BOTTLE"], [world.newVial.id, "VIAL"],
    ].sort());
    // Sales of the 3 months before the launch month, summed over channels, zero months included.
    expect(await salesOf(world.newMain.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    expect(await salesOf(world.newVial.id)).toEqual([[2031, 3, 1], [2031, 4, 0], [2031, 5, 3]]);
    expect(await bomOf(world.newMain.id)).toEqual([[world.rm1.slug, 2], [world.rm2.slug, 1]]);
    expect(await bomOf(world.newVial.id)).toEqual([[world.rm1.slug, 0.5]]);
    expect(await prisma.forecast.count({ where: { fg_id: { in: [world.newMain.id, world.newVial.id] } } })).toBe(0);
  });

  test("gives each new FG its own sales copy when two share one reference FG (BR2)", async () => {
    const world = await seedWorld();

    await projectionService.create(request(world, {
      members: [
        { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] },
        { fg_slug: world.newSolo.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm2.slug, quantity: 1 }] },
      ],
    }), ACTOR);

    expect(await salesOf(world.newMain.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    expect(await salesOf(world.newSolo.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
  });

  test("replaces an existing BOM of a new FG (BR15)", async () => {
    const world = await seedWorld();
    await setRecipe(world.newMain.id, [{ rm_id: world.rm2.id, quantity: 9 }]);

    await projectionService.create(request(world), ACTOR);

    expect(await bomOf(world.newMain.id)).toEqual([[world.rm1.slug, 2], [world.rm2.slug, 1]]);
  });

  test("refuses a member that is not NEW_LAUNCHING with 400 and writes nothing (AC2, AB1)", async () => {
    const world = await seedWorld();
    await prisma.finishGood.update({ where: { id: world.newVial.id }, data: { status: "ACTIVE" } });
    const before = await writeCounts();

    await expect(projectionService.create(request(world), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect(await writeCounts()).toEqual(before);
    expect(await bomOf(world.newMain.id)).toEqual([]);
  });

  test("refuses a deleted, Others, or unknown member with 400", async () => {
    const world = await seedWorld();
    const deleted = await createFg({ code: fgCode("DEL"), name: "PRDV DEL", deleted: true });
    const others = await createFg({ code: fgCode("OTH"), name: "PRDV OTH", is_others: true });

    for (const slug of [deleted.slug, others.slug, "prdv-unknown-fg"]) {
      await expect(projectionService.create(request(world, {
        members: [{ fg_slug: slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] }],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }
    expect((await writeCounts()).projections).toBe(0);
  });

  test("refuses the same FG in two rows with 400 (BR1)", async () => {
    const world = await seedWorld();
    const member = { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] };

    await expect(projectionService.create(request(world, { members: [member, { ...member, reference_fg_slug: world.refVial.slug }] }), ACTOR))
      .rejects.toMatchObject({ statusCode: 400 });

    expect((await writeCounts()).projections).toBe(0);
  });

  test("refuses a member without a usable reference FG with 400 and rolls everything back (BR2)", async () => {
    const world = await seedWorld();
    const discontinued = await createFg({ code: fgCode("OLDREF"), name: "PRDV OLD REF", status: "DISCONTINUE" });
    const before = await writeCounts();

    for (const reference of ["prdv-no-such-reference", discontinued.slug, world.newSolo.slug]) {
      await expect(projectionService.create(request(world, {
        members: [
          { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] },
          { fg_slug: world.newVial.slug, reference_fg_slug: reference, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] },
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
          { fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] },
          { fg_slug: world.newVial.slug, reference_fg_slug: reference, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] },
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

    await expect(projectionService.create(request(world, { reference_group_id: "00000000-0000-4000-8000-000000000000" }), ACTOR))
      .rejects.toMatchObject({ statusCode: 400 });
    for (const rmSlug of ["prdv-no-such-rm", others.slug]) {
      await expect(projectionService.create(request(world, {
        members: [{ fg_slug: world.newMain.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: rmSlug, quantity: 1 }] }],
      }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(await writeCounts()).toEqual(before);
  });

  test("refuses an FG that already sits in another Projection and a taken group name with 409 (BR1)", async () => {
    const world = await seedWorld();
    await projectionService.create(request(world), ACTOR);

    await expect(projectionService.create(request(world, { group_name: "PRDV World Other" }), ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });
    await expect(projectionService.create(request(world, {
      members: [{ fg_slug: world.newSolo.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] }],
    }), ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect((await writeCounts()).projections).toBe(1);
  });

  test("two identical parallel creates give one Projection and one 409 (AB9)", async () => {
    const world = await seedWorld();

    const results = await Promise.allSettled([projectionService.create(request(world), ACTOR), projectionService.create(request(world), ACTOR)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({ statusCode: 409 });
    const counts = await writeCounts();
    expect(counts.projections).toBe(1);
    expect(counts.members).toBe(2);
    expect(counts.groups).toBe(1);
  });

  test("waits for the FG row lock and refuses a member that became ACTIVE meanwhile (AB12)", async () => {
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

describe("update", () => {
  const createBase = async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    return { world, created };
  };

  test("replaces the BOM of a member and bumps the version (BR15, AC18)", async () => {
    const { world, created } = await createBase();

    const updated = await projectionService.update(created.id, {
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

    await projectionService.update(created.id, { ...request(world), version: 1, group_name: "PRDV World Renamed" }, ACTOR);

    expect(await prisma.prodevForecast.count({ where: { fg_id: world.newMain.id } })).toBe(1);
    expect(await salesOf(world.newMain.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: created.group_id } });
    expect([group.name, group.name_key]).toEqual(["PRDV World Renamed", "PRDV WORLD RENAMED"]);
  });

  test("a removed member loses its copy and forecast and leaves the group; a changed reference copies again (AC14, BR3)", async () => {
    const { world, created } = await createBase();
    await addForecast(created.id, world.newMain.id);
    await addForecast(created.id, world.newVial.id);

    const updated = await projectionService.update(created.id, {
      ...request(world),
      version: 1,
      members: [{ fg_slug: world.newVial.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 0.5 }] }],
    }, ACTOR);

    expect(updated.member_count).toBe(1);
    expect(await salesOf(world.newMain.id)).toEqual([]);
    expect(await prisma.prodevForecast.count({ where: { fg_id: world.newMain.id } })).toBe(0);
    const removedParam = await prisma.finishGoodForecastParam.findUnique({ where: { fg_id: world.newMain.id } });
    expect(removedParam?.forecast_group_id).toBeNull();
    expect(removedParam?.forecast_role).toBeNull();
    expect(await salesOf(world.newVial.id)).toEqual([[2031, 3, 15], [2031, 4, 20], [2031, 5, 30]]);
    expect(await prisma.prodevForecast.count({ where: { fg_id: world.newVial.id } })).toBe(0);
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

    const updated = await projectionService.update(created.id, { ...request(world), version: 1, horizon: 6 }, ACTOR);

    expect(updated.horizon).toBe(6);
    expect(updated.has_forecast).toBe(false);
  });

  test("adds a member on edit with its own copy and group role", async () => {
    const { world, created } = await createBase();

    await projectionService.update(created.id, {
      ...request(world),
      version: 1,
      members: [
        ...request(world).members,
        { fg_slug: world.newSolo.slug, reference_fg_slug: world.refVial.slug, bom: [{ rm_slug: world.rm2.slug, quantity: 3 }] },
      ],
    }, ACTOR);

    expect(await salesOf(world.newSolo.id)).toEqual([[2031, 3, 1], [2031, 4, 0], [2031, 5, 3]]);
    const param = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: world.newSolo.id } });
    expect([param.forecast_group_id, param.forecast_role]).toEqual([created.group_id, "SINGLE"]);
    expect(await bomOf(world.newSolo.id)).toEqual([[world.rm2.slug, 3]]);
  });

  test("refuses a reference FG of another group or without a group on edit, also for an added FG (BR2)", async () => {
    const { world, created } = await createBase();
    const otherGroup = await createGroup("PRDV Ref Other");
    const otherRef = await createFg({ code: fgCode("OTHREF"), name: "PRDV OTHER REF", status: "ACTIVE", group_id: otherGroup.id, role: "MAIN_BOTTLE" });
    const ungroupedRef = await createFg({ code: fgCode("UNGREF"), name: "PRDV UNGROUPED REF", status: "FAVOURITE" });
    const before = await writeCounts();
    const added = (reference: string) => ({ fg_slug: world.newSolo.slug, reference_fg_slug: reference, bom: [{ rm_slug: world.rm2.slug, quantity: 3 }] });

    for (const reference of [otherRef.slug, ungroupedRef.slug]) {
      await expect(projectionService.update(created.id, {
        ...request(world), version: 1, members: [...request(world).members, added(reference)],
      }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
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
    await expect(projectionService.update("00000000-0000-4000-8000-000000000000", { ...request(world), version: 1 }, ACTOR))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  test("refuses a member that sits in another Projection with 409 and rolls back", async () => {
    const { world, created } = await createBase();
    const otherGroup = await createGroup("PRDV World Second");
    const otherProjection = await prisma.prodevProjection.create({
      data: { forecast_group_id: otherGroup.id, reference_group_id: world.referenceGroup.id, ...LAUNCH, horizon: 3, created_by: ACTOR },
    });
    await prisma.prodevProjectionMember.create({ data: { projection_id: otherProjection.id, fg_id: world.newSolo.id, reference_fg_id: world.refMain.id } });

    await expect(projectionService.update(created.id, {
      ...request(world),
      version: 1,
      horizon: 5,
      members: [...request(world).members, { fg_slug: world.newSolo.slug, reference_fg_slug: world.refMain.slug, bom: [{ rm_slug: world.rm1.slug, quantity: 1 }] }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: created.id } })).horizon).toBe(3);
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

describe("destroy", () => {
  test("deletes an OPEN Projection with its copies, forecast, corrections, and group (BR17)", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    await addForecast(created.id, world.newMain.id);
    await prisma.prodevRecommendationCorrection.create({ data: { projection_id: created.id, rm_id: world.rm1.id, quantity: 5, created_by: ACTOR } });

    const result = await projectionService.destroy(created.id);

    expect(result.message).toBeString();
    expect(await prisma.prodevProjection.count({ where: { id: created.id } })).toBe(0);
    expect(await prisma.prodevSalesCopy.count()).toBe(0);
    expect(await prisma.prodevForecast.count()).toBe(0);
    expect(await prisma.prodevRecommendationCorrection.count()).toBe(0);
    expect(await prisma.forecastGroup.count({ where: { id: created.group_id } })).toBe(0);
    const param = await prisma.finishGoodForecastParam.findUnique({ where: { fg_id: world.newMain.id } });
    expect(param?.forecast_group_id ?? null).toBeNull();
    expect(await prisma.finishGood.count({ where: { id: world.newMain.id, status: "NEW_LAUNCHING" } })).toBe(1);
  });

  test("refuses a delete when a Prodev Work Order exists (BR17)", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    await prisma.rMWorkOrder.create({ data: { rm_id: world.rm1.id, month: 6, year: 2031, quantity: 10, created_by: ACTOR, prodev_projection_id: created.id } });

    await expect(projectionService.destroy(created.id)).rejects.toMatchObject({ statusCode: 409 });

    expect(await prisma.prodevProjection.count({ where: { id: created.id } })).toBe(1);
    expect(await prisma.forecastGroup.count({ where: { id: created.group_id } })).toBe(1);
    expect(await prisma.prodevSalesCopy.count()).toBe(6);
  });

  test("refuses a FINISHED Projection with 409 and an unknown id with 404", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);
    await prisma.prodevProjection.update({ where: { id: created.id }, data: { status: "FINISHED" } });

    await expect(projectionService.destroy(created.id)).rejects.toMatchObject({ statusCode: 409 });
    await expect(projectionService.destroy("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ statusCode: 404 });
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
    await prisma.rMWorkOrder.create({ data: { rm_id: world.rm1.id, month: 6, year: 2031, quantity: 10, created_by: ACTOR, prodev_projection_id: first.id } });
    await prisma.rMWorkOrder.create({ data: { rm_id: world.rm2.id, month: 6, year: 2031, quantity: 10, status: "APPROVED", created_by: ACTOR, prodev_projection_id: first.id } });

    const all = await projectionService.list({ page: 1, take: 20, sortBy: "launch", sortOrder: "desc", search: "PRDV World" });
    const open = await projectionService.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", status: "OPEN" });
    const paged = await projectionService.list({ page: 2, take: 1, sortBy: "launch", sortOrder: "desc", search: "PRDV World" });

    expect(ResponseListProdevProjectionSchema.safeParse(all).success).toBe(true);
    expect(all.items.map((item) => item.id)).toEqual([second.id, first.id]);
    const firstRow = all.items.find((item) => item.id === first.id)!;
    expect(firstRow).toMatchObject({ member_count: 2, work_order_count: 2, draft_work_order_count: 1, has_forecast: true });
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
    await expect(projectionService.detail("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ statusCode: 404 });
  });

  test("returns the copied sales and the member BOMs", async () => {
    const world = await seedWorld();
    const created = await projectionService.create(request(world), ACTOR);

    const sales = await projectionService.salesCopies(created.id);
    const bom = await projectionService.memberBoms(created.id);

    expect(ResponseProdevSalesSchema.safeParse(sales).success).toBe(true);
    expect(sales.members.map((member) => [member.fg_code, member.months.map((month) => month.qty)])).toEqual([
      [world.newMain.code, [15, 20, 30]], [world.newVial.code, [1, 0, 3]],
    ]);
    expect(ResponseProdevBomSchema.safeParse(bom).success).toBe(true);
    expect(bom.members.map((member) => [member.fg_code, member.items.map((item) => [item.rm_slug, item.quantity])])).toEqual([
      [world.newMain.code, [[world.rm1.slug, 2], [world.rm2.slug, 1]]], [world.newVial.code, [[world.rm1.slug, 0.5]]],
    ]);
    await expect(projectionService.salesCopies("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ statusCode: 404 });
    await expect(projectionService.memberBoms("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ statusCode: 404 });
  });
});
