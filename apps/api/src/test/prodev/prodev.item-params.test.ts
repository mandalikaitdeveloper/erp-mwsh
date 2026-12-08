import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as optionsService from "../../modules/application/prodev/options/options.service.js";
import * as projectionService from "../../modules/application/prodev/projection/projection.service.js";
import { itemForecastFixture } from "../forecast/fixtures/item-forecast.fixture.js";
import { ACTOR, cleanupProdev, createFg, createGroup, createRm, fgCode, pinSalesHistoryMonths } from "./prodev.fixtures.js";

// S8 N3: a forecast parameter row keys an old FG (`fg_id`) or an item (`item_id`). Prodev reads old FG rows only.
// A group that holds both kinds must keep its old members for the reference reads and must never be adopted.
const items = itemForecastFixture({ prefix: "PRDVI-" });
const page = { page: 1, take: 20 };

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await items.cleanup();
  await cleanupProdev();
  await restoreSetting();
});
const clean = async () => {
  await items.cleanup();
  await cleanupProdev();
};
beforeEach(clean);
afterEach(clean);

/** Puts the parameter row of a new FG item into a forecast group, next to the old FG rows of that group. */
async function addItemToGroup(suffix: string, groupId: string) {
  const item = await items.createFgItem({ suffix });
  await prisma.finishGoodForecastParam.update({
    where: { item_id: item.id },
    data: { forecast_group_id: groupId, forecast_role: "SINGLE" },
  });
  return item;
}

describe("Prodev reads of a group that holds old FG and item parameter rows", () => {
  test("listReferenceGroups counts the old FG members only, and a group of item rows only is not listed", async () => {
    const mixed = await createGroup("PRDV ItemP Mixed");
    await createFg({ code: fgCode("IM1"), name: "PRDV ItemP Mixed", status: "ACTIVE", group_id: mixed.id, role: "SINGLE" });
    await addItemToGroup("M1", mixed.id);
    const itemsOnly = await createGroup("PRDV ItemP Only");
    await addItemToGroup("O1", itemsOnly.id);

    const result = await optionsService.listReferenceGroups({ ...page, search: "PRDV ItemP" });

    expect(result.items).toEqual([{ id: mixed.id, name: "PRDV ItemP Mixed", member_count: 1 }]);
    expect(result.total).toBe(1);
  });

  test("listReferenceMembers returns the old FG only", async () => {
    const group = await createGroup("PRDV ItemP Members");
    const old = await createFg({ code: fgCode("IR1"), name: "PRDV ItemP Members", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await addItemToGroup("R1", group.id);

    const result = await optionsService.listReferenceMembers(group.id, { ...page });

    expect(result.items.map((member) => member.fg_code)).toEqual([old.code]);
    expect(result.total).toBe(1);
  });

  test("listFgOptions takes the reference rows from the old FG only", async () => {
    const reference = await createGroup("PRDV ItemP Ref");
    const old = await createFg({ code: fgCode("IF1"), name: "PRDV ItemP Ref", status: "ACTIVE", group_id: reference.id, role: "SINGLE" });
    await addItemToGroup("F1", reference.id);

    const result = await optionsService.listFgOptions({ ...page, reference_group_id: reference.id, abbreviation: "ABC" });

    expect(result.items.map((row) => row.reference_fg_code)).toEqual([old.code]);
    expect(result.total).toBe(1);
  });

  test("listAdoptableGroups leaves out a group that holds an item parameter row", async () => {
    const mixed = await createGroup("PRDV ItemP Adopt Mixed");
    await createFg({ code: fgCode("IA1"), name: "PRDV ItemP Adopt Mixed", group_id: mixed.id, role: "SINGLE" });
    await addItemToGroup("A1", mixed.id);
    const clear = await createGroup("PRDV ItemP Adopt Clear");
    await createFg({ code: fgCode("IA2"), name: "PRDV ItemP Adopt Clear", group_id: clear.id, role: "SINGLE" });

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV ItemP Adopt" });

    expect(result.items.map((row) => row.id)).toEqual([clear.id]);
  });

  test("create cannot adopt a group that holds an item parameter row and writes nothing", async () => {
    const reference = await createGroup("PRDV ItemP Create Ref");
    const refFg = await createFg({ code: fgCode("IC0"), name: "PRDV ItemP Create Ref", status: "ACTIVE", group_id: reference.id, role: "SINGLE" });
    const mixed = await createGroup("PRDV ItemP Create Mixed");
    const adopted = await createFg({ code: fgCode("IC1"), name: "PRDV ItemP Create Mixed", group_id: mixed.id, role: "SINGLE" });
    await addItemToGroup("C1", mixed.id);
    const rm = await createRm("ic1");
    const before = { projections: await prisma.prodevProjection.count(), copies: await prisma.prodevSalesCopy.count() };

    await expect(projectionService.create({
      group: { mode: "ADOPT", group_id: mixed.id, gender: "UNISEX" },
      reference_group_id: reference.id,
      launch_month: 6, launch_year: 2031, horizon: 3,
      members: [{ fg_slug: adopted.slug, reference_fg_slug: refFg.slug, bom: [{ rm_slug: rm.slug, quantity: 1 }] }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect({ projections: await prisma.prodevProjection.count(), copies: await prisma.prodevSalesCopy.count() }).toEqual(before);
  });
});
