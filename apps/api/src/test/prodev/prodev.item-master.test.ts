import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as optionsService from "../../modules/application/prodev/options/options.service.js";
import * as finishService from "../../modules/application/prodev/projection/finish.service.js";
import * as projectionService from "../../modules/application/prodev/projection/projection.service.js";
import { ACTOR, PRDV, cleanupProdev, createFg, createGroup, createRm, fgCode, fgx, pinSalesHistoryMonths } from "./prodev.fixtures.js";
import { LAUNCH, seedProjection } from "./prodev.seed.js";

// Plan T15 (IM3, IM12, D14): Prodev on the item master. A member is an FG-only item; adoption refuses an
// item with an active RM role; finish re-checks that under the item lock; FAVOURITE is gone.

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

const page = { page: 1, take: 20 };

/** A reference group with one ACTIVE FG and a group of new members that a Projection can adopt. */
async function adoptWorld(key: string, memberCount = 1) {
  const referenceGroup = await createGroup(`${PRDV} ${key} Ref`);
  const reference = await createFg({ code: fgCode(`${key}REF`), name: `${PRDV} ${key} REF`, status: "ACTIVE", group_id: referenceGroup.id, role: "SINGLE" });
  const adoptGroup = await createGroup(`${PRDV} ${key}`);
  const members = [];
  for (let index = 0; index < memberCount; index += 1) {
    members.push(await createFg({ code: fgCode(`${key}M${index}`), name: `${PRDV} ${key} ${index}`, group_id: adoptGroup.id, role: "SINGLE" }));
  }
  return { referenceGroup, reference, adoptGroup, members };
}

const adoptBody = (world: Awaited<ReturnType<typeof adoptWorld>>, rmSlug: string) => ({
  group: { mode: "ADOPT" as const, group_id: world.adoptGroup.id, gender: "UNISEX" as const },
  reference_group_id: world.referenceGroup.id,
  launch_month: LAUNCH.month,
  launch_year: LAUNCH.year,
  horizon: 3,
  members: world.members.map((member) => ({
    fg_slug: member.slug, reference_fg_slug: world.reference.slug, bom: [{ rm_slug: rmSlug, quantity: 1, use_size_calc: false }],
  })),
});

describe("adoption of an FG-only item (IM12)", () => {
  test("lists a group of FG-only NEW_LAUNCHING items and adopts it", async () => {
    const world = await adoptWorld("ADOPT1", 2);
    const rm = await createRm("adopt1");

    const groups = await optionsService.listAdoptableGroups({ ...page });
    expect(groups.items.map((group) => group.id)).toContain(world.adoptGroup.id);

    const projection = await projectionService.create(adoptBody(world, rm.slug), ACTOR);
    expect(projection).toMatchObject({ group_adopted: true, member_count: 2, status: "OPEN" });
  });

  test("a group with a member that has an active RM role is not listed and is refused with 400", async () => {
    const world = await adoptWorld("ADOPT2", 2);
    const rm = await createRm("adopt2");
    await prisma.rawMaterialDetail.create({ data: { item_id: world.members[1]!.id } });

    const groups = await optionsService.listAdoptableGroups({ ...page });
    expect(groups.items.map((group) => group.id)).not.toContain(world.adoptGroup.id);
    await expect(optionsService.listFgOptions({ ...page, reference_group_id: world.referenceGroup.id, adopt_group_id: world.adoptGroup.id, abbreviation: "MGB" }))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(projectionService.create(adoptBody(world, rm.slug), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    expect(await prisma.prodevProjectionMember.count({ where: { fg_id: { in: world.members.map((member) => member.id) } } })).toBe(0);
  });

  test("a removed RM role (removed_at set) does not block the adoption", async () => {
    const world = await adoptWorld("ADOPT3");
    const rm = await createRm("adopt3");
    await prisma.rawMaterialDetail.create({ data: { item_id: world.members[0]!.id, removed_at: new Date() } });

    const groups = await optionsService.listAdoptableGroups({ ...page });
    expect(groups.items.map((group) => group.id)).toContain(world.adoptGroup.id);
    expect((await projectionService.create(adoptBody(world, rm.slug), ACTOR)).status).toBe("OPEN");
  });

  test("a member whose FG role is removed is not adoptable", async () => {
    const world = await adoptWorld("ADOPT4");
    const rm = await createRm("adopt4");
    await prisma.finishGoodDetail.update({ where: { item_id: world.members[0]!.id }, data: { removed_at: new Date() } });

    await expect(projectionService.create(adoptBody(world, rm.slug), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("a new FG of Prodev is an FG-only item (IM1, IM2)", () => {
  test("creates the item with its FG role, a registry row, the SKU, and no RM role", async () => {
    const referenceGroup = await createGroup(`${PRDV} NEW1 Ref`);
    const reference = await createFg({ code: fgCode("NEW1REF"), name: `${PRDV} NEW1 REF`, status: "ACTIVE", group_id: referenceGroup.id, role: "SINGLE" });
    const rm = await createRm("new1");
    const code = fgCode("NEW1");

    const projection = await projectionService.create({
      group: { mode: "NEW", name: `${PRDV} NEW1`, abbreviation: "NWA", gender: "UNISEX" },
      reference_group_id: referenceGroup.id,
      launch_month: LAUNCH.month,
      launch_year: LAUNCH.year,
      horizon: 3,
      members: [{ code, reference_fg_slug: reference.slug, bom: [{ rm_slug: rm.slug, quantity: 2, use_size_calc: false }] }],
    }, ACTOR);

    expect(projection.members?.[0]).toMatchObject({ fg_code: code, fg_created: true });
    const item = await prisma.item.findUniqueOrThrow({ where: { sku: code }, include: { fg_detail: true, rm_detail: true } });
    expect(item).toMatchObject({ status: "NEW_LAUNCHING", is_others: false, deleted_at: null });
    expect(item.fg_detail?.removed_at).toBeNull();
    expect(item.rm_detail).toBeNull();
    expect(await prisma.itemSkuRegistry.count({ where: { sku: code, item_id: item.id } })).toBe(1);
  });

  test("an SKU in the registry (a Trash item) is refused as a taken code", async () => {
    const referenceGroup = await createGroup(`${PRDV} NEW2 Ref`);
    const reference = await createFg({ code: fgCode("NEW2REF"), name: `${PRDV} NEW2 REF`, status: "ACTIVE", group_id: referenceGroup.id, role: "SINGLE" });
    const rm = await createRm("new2");
    const taken = await createFg({ code: fgCode("NEW2TAKEN"), name: `${PRDV} taken`, status: "ACTIVE", deleted: true });

    await expect(projectionService.create({
      group: { mode: "NEW", name: `${PRDV} NEW2`, abbreviation: "NWB", gender: "UNISEX" },
      reference_group_id: referenceGroup.id,
      launch_month: LAUNCH.month,
      launch_year: LAUNCH.year,
      horizon: 3,
      members: [{ code: taken.code, reference_fg_slug: reference.slug, bom: [{ rm_slug: rm.slug, quantity: 1, use_size_calc: false }] }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("the BOM of a member takes items with an active RM role (IM13)", () => {
  test("an FG-only item or an RM role that was removed is refused as a component", async () => {
    const world = await adoptWorld("BOM1");
    const fgOnly = await createFg({ code: fgCode("BOM1FG"), name: `${PRDV} fg only`, status: "ACTIVE" });
    await expect(projectionService.create(adoptBody(world, fgOnly.slug), ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    const removed = await createRm("bom1-removed");
    await prisma.rawMaterialDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date() } });
    await expect(projectionService.create(adoptBody(world, removed.slug), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("finish re-checks the roles under the item lock (flow.md Prodev finish, AB14)", () => {
  test("an active RM role on a member refuses the finish with 409 PRODEV_OPEN_MEMBER and changes nothing", async () => {
    const rm = await createRm("fin-guard");
    const { projection, members } = await seedProjection("FinGuard", [{ key: "FING", bom: [{ rm, quantity: 1 }] }]);
    // A writer that skipped the role guard (a legacy row): the finish must not trust the adoption check.
    await prisma.rawMaterialDetail.create({ data: { item_id: members[0]!.id } });

    await expect(finishService.finish(projection.id, "lead@test.local")).rejects.toMatchObject({ statusCode: 409, code: "PRODEV_OPEN_MEMBER" });

    expect((await fgx.findUniqueOrThrow({ where: { id: members[0]!.id } })).status).toBe("NEW_LAUNCHING");
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).status).toBe("OPEN");
  });

  test("a finish waits for a writer that holds the member item row, then sees the role it added (N3)", async () => {
    const rm = await createRm("fin-lock");
    const { projection, members } = await seedProjection("FinLock", [{ key: "FINL", bom: [{ rm, quantity: 1 }] }]);
    const memberId = members[0]!.id;
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const lockedSignal = new Promise<void>((resolve) => { locked = resolve; });
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${memberId} FOR UPDATE`;
      locked();
      await released;
      await tx.rawMaterialDetail.create({ data: { item_id: memberId } });
    });
    await lockedSignal;

    const outcome = finishService.finish(projection.id, "lead@test.local").then(() => "finished", (error: { statusCode?: number }) => `failed:${error.statusCode}`);
    const early = await Promise.race([outcome, Bun.sleep(300).then(() => "blocked")]);
    release();
    await writer;

    expect(early).toBe("blocked");
    expect(await outcome).toBe("failed:409");
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).status).toBe("OPEN");
  });

  test("a finish of FG-only members sets the item status ACTIVE and keeps the roles", async () => {
    const rm = await createRm("fin-ok");
    const { projection, members } = await seedProjection("FinOk", [{ key: "FINO", bom: [{ rm, quantity: 1 }] }]);

    await finishService.finish(projection.id, "lead@test.local");

    const item = await prisma.item.findUniqueOrThrow({ where: { id: members[0]!.id }, include: { fg_detail: true, rm_detail: true } });
    expect(item.status).toBe("ACTIVE");
    expect(item.updated_by).toBe("lead@test.local");
    expect(item.fg_detail?.removed_at).toBeNull();
    expect(item.rm_detail).toBeNull();
  });
});

describe("FAVOURITE is gone (IM3)", () => {
  test("reference members are ACTIVE items only and every row reports ACTIVE", async () => {
    const group = await createGroup(`${PRDV} Fav`);
    await createFg({ code: fgCode("FAV1"), name: `${PRDV} fav 1`, status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await createFg({ code: fgCode("FAV2"), name: `${PRDV} fav 2`, status: "NEW_LAUNCHING", group_id: group.id, role: "VIAL" });
    await createFg({ code: fgCode("FAV3"), name: `${PRDV} fav 3`, status: "DISCONTINUE", group_id: group.id, role: "MAIN_BOTTLE" });

    const members = await optionsService.listReferenceMembers(group.id, page);
    expect(members.items.map((item) => item.fg_code)).toEqual([fgCode("FAV1")]);
    expect(members.items.every((item) => item.status === "ACTIVE")).toBe(true);
    expect(JSON.stringify(members)).not.toContain("FAVOURITE");
  });
});
