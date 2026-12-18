import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as settingsService from "../../../modules/application/forecast/settings/settings.service.js";
import * as finishService from "../../../modules/application/prodev/projection/finish.service.js";
import { ACTOR, PRDV, cleanupProdev, createFgItem, createGroup, createRmItem, itemSku, pinSalesHistoryMonths } from "../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../prodev/prodev.seed.js";
import { createLegacyFg } from "../../production/legacy-rows.fixture.js";

// S9a T12, BR14, AC28: the Forecast Settings guard reads the item members of an OPEN Projection, and the delete of a
// group that any Projection uses stays refused, an old Projection (members with `fg_id` only) included.

const PERMISSIONS = { canManageStructure: true, canManageAcuan: true, canManageEdar: true };
const GROUP_NAME = "PRDV Grp";

let restoreSetting: () => Promise<void>;
beforeAll(async () => { restoreSetting = await pinSalesHistoryMonths(3); });
afterAll(async () => {
  await cleanupProdev();
  await restoreSetting();
});
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

async function seedOpenProjection() {
  const rm = await createRmItem("grp");
  const { projection, members } = await seedProjection("Grp", [{ key: "GRP1", bom: [{ component: rm, quantity: 1 }] }]);
  return { projection, member: members[0]!, groupId: projection.group_id };
}

const listedNames = async () => (await settingsService.listGroups({ search: GROUP_NAME, page: 1, take: 25 })).items.map((item) => item.name).sort();
const memberParam = (itemId: string) => prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: itemId } });

describe("BR14: the group of an OPEN Projection is hidden and refused", () => {
  test("the list hides it and keeps the reference group, which stays a General group", async () => {
    await seedOpenProjection();

    expect(await listedNames()).toEqual([`${GROUP_NAME} Ref`]);
    expect((await settingsService.listGroups({ search: GROUP_NAME, page: 1, take: 25 })).total).toBe(1);
  });

  test("detail, update, and delete return 409 and change nothing", async () => {
    const { groupId, member } = await seedOpenProjection();
    const before = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: groupId } });

    await expect(settingsService.getGroup(groupId)).rejects.toMatchObject({ statusCode: 409 });
    await expect(settingsService.updateGroup(groupId, { name: "PRDV Grp Renamed", members: [], version: before.version }, PERMISSIONS, ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });
    await expect(settingsService.deleteGroup(groupId, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    const after = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: groupId } });
    expect(after).toMatchObject({ name: before.name, version: before.version });
    expect((await memberParam(member.id)).forecast_group_id).toBe(groupId);
    expect(await prisma.forecastConfigHistory.count({ where: { group_id: groupId } })).toBe(0);
  });

  test("a role change of a member in Settings returns 409 and keeps the role", async () => {
    const { groupId, member } = await seedOpenProjection();
    const before = await memberParam(member.id);
    const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: groupId } });
    const role = before.forecast_role === "MAIN_BOTTLE" ? "VIAL" : "MAIN_BOTTLE";

    await expect(settingsService.updateGroup(groupId, {
      name: group.name,
      version: group.version,
      members: [{ item_id: member.id, role, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 0 }],
    }, PERMISSIONS, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect((await memberParam(member.id)).forecast_role).toBe(before.forecast_role);
  });

  test("another group cannot take a member item of the OPEN Projection: 409 Item dikelola Prodev", async () => {
    const { member, groupId } = await seedOpenProjection();

    await expect(settingsService.createGroup(
      { name: "PRDV Grp Other", members: [{ item_id: member.id, role: "SINGLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 0 }] },
      PERMISSIONS,
      ACTOR,
    )).rejects.toMatchObject({ statusCode: 409, message: "Item dikelola Prodev" });

    expect((await memberParam(member.id)).forecast_group_id).toBe(groupId);
  });

  test("AC8: after the finish the group shows in the list and opens in detail", async () => {
    const { projection, groupId } = await seedOpenProjection();
    expect(await listedNames()).toEqual([`${GROUP_NAME} Ref`]);

    await finishService.finish(projection.id, ACTOR);

    expect(await listedNames()).toEqual([GROUP_NAME, `${GROUP_NAME} Ref`]);
    expect(await settingsService.getGroup(groupId)).toMatchObject({ id: groupId, name: GROUP_NAME });
  });
});

describe("BR14, BR20, D14: a member write of Settings takes the item row lock before the membership read", () => {
  test("a group create waits on a held item lock and then sees the new OPEN membership: 409", async () => {
    const { projection } = await seedOpenProjection();
    const reference = await createFgItem({ sku: itemSku("LKREF"), name: `${PRDV} Lock Ref`, status: "ACTIVE" });
    const target = await createFgItem({ sku: itemSku("LKTGT"), name: `${PRDV} Lock Target`, status: "ACTIVE" });
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let held!: () => void;
    const heldSignal = new Promise<void>((resolve) => { held = resolve; });
    // A Prodev write: it holds the row of the target item and has not yet committed the membership.
    const prodevWrite = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${target.id} FOR UPDATE`;
      held();
      await released;
      await tx.prodevProjectionMember.create({
        data: { projection_id: projection.id, item_id: target.id, item_type: "FG", reference_item_id: reference.id, reference_item_type: "FG" },
      });
    }, { maxWait: 10_000, timeout: 30_000 });
    await heldSignal;

    let settled = false;
    const settingsWrite = settingsService.createGroup(
      { name: "PRDV Grp Lock", members: [{ item_id: target.id, role: "SINGLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 0 }] },
      PERMISSIONS,
      ACTOR,
    ).then(() => { settled = true; }, () => { settled = true; });
    await new Promise((resolve) => setTimeout(resolve, 400));
    const waited = !settled;
    release();
    await prodevWrite;
    await settingsWrite;

    expect(waited).toBe(true);
    await expect(settingsService.createGroup(
      { name: "PRDV Grp Lock", members: [{ item_id: target.id, role: "SINGLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 0 }] },
      PERMISSIONS,
      ACTOR,
    )).rejects.toMatchObject({ statusCode: 409, message: "Item dikelola Prodev" });
    expect((await memberParam(target.id).catch(() => null))?.forecast_group_id ?? null).toBeNull();
  });
});

describe("AC28: the delete of a group that any Projection uses stays refused", () => {
  test("a FINISHED item Projection keeps its group: 409 and the group stays", async () => {
    const { projection, groupId } = await seedOpenProjection();
    await finishService.finish(projection.id, ACTOR);

    await expect(settingsService.deleteGroup(groupId, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect(await prisma.forecastGroup.count({ where: { id: groupId } })).toBe(1);
  });

  // Guards the Restrict FK from a Projection to its group: an old Projection (members with `fg_id` only) keeps its group.
  test("an old Projection (members with fg_id only) keeps its group, OPEN or FINISHED", async () => {
    const oldGroup = await createGroup(`${PRDV} OldGrp`);
    const oldReference = await createGroup(`${PRDV} OldGrp Ref`);
    const oldFg = await createLegacyFg("OLDG");
    const oldFgReference = await createLegacyFg("OLDGREF");
    const projection = await prisma.prodevProjection.create({
      data: {
        forecast_group_id: oldGroup.id, reference_group_id: oldReference.id, launch_month: 6, launch_year: 2031, horizon: 3, created_by: ACTOR,
        members: { create: [{ fg_id: oldFg.id, reference_fg_id: oldFgReference.id }] },
      },
    });

    await expect(settingsService.deleteGroup(oldGroup.id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
    await expect(settingsService.deleteGroup(oldGroup.id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect(await prisma.forecastGroup.count({ where: { id: oldGroup.id } })).toBe(1);
  });
});
