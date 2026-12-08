import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as settingsService from "../../../modules/application/forecast/settings/settings.service.js";
import * as finishService from "../../../modules/application/prodev/projection/finish.service.js";
import { ACTOR, cleanupProdev, createRm, pinSalesHistoryMonths } from "../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../prodev/prodev.seed.js";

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
  const rm = await createRm("grp");
  const { projection, members } = await seedProjection("Grp", [{ key: "GRP1", bom: [{ rm, quantity: 1 }] }]);
  return { projection, member: members[0]!, groupId: projection.group_id };
}

const listedNames = async () => (await settingsService.listGroups({ search: GROUP_NAME, page: 1, take: 25 })).items.map((item) => item.name).sort();

describe("BR12: the group of an OPEN Projection is hidden and refused", () => {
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
    expect((await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: member.id } })).forecast_group_id).toBe(groupId);
    expect(await prisma.forecastConfigHistory.count({ where: { group_id: groupId } })).toBe(0);
  });

  test("another group cannot take a member of the OPEN group", async () => {
    const { member } = await seedOpenProjection();

    // Prodev keeps its old FG until S9: an old FG id is no FG item, so Settings refuses it with 422 (AC9) and the row stays.
    await expect(settingsService.createGroup(
      { name: "PRDV Grp Other", members: [{ item_id: member.id, role: "SINGLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 0 }] },
      PERMISSIONS,
      ACTOR,
    )).rejects.toMatchObject({ statusCode: 422 });
    expect((await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: member.id } })).forecast_group_id).not.toBeNull();
  });

  test("AC8: after the finish the group shows in the list and opens in detail", async () => {
    const { projection, groupId } = await seedOpenProjection();
    expect(await listedNames()).toEqual([`${GROUP_NAME} Ref`]);

    await finishService.finish(projection.id, ACTOR);

    expect(await listedNames()).toEqual([GROUP_NAME, `${GROUP_NAME} Ref`]);
    expect(await settingsService.getGroup(groupId)).toMatchObject({ id: groupId, name: GROUP_NAME });
  });
});
