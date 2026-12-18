import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as optionsService from "../../modules/application/prodev/options/options.service.js";
import * as projectionService from "../../modules/application/prodev/projection/projection.service.js";
import { ACTOR, cleanupProdev, createFgItem, createGroup, createRmItem, itemSku, pinSalesHistoryMonths } from "./prodev.fixtures.js";
import { createLegacyFg } from "../production/legacy-rows.fixture.js";

// S9a BR1, ADR 0029: a forecast parameter row keys an old FG (`fg_id`) or an item (`item_id`). Prodev reads item rows only.
// A group that holds both kinds shows its item members only, and a group with an old FG row is never adopted.
const page = { page: 1, take: 20 };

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

/**
 * An old FG with its parameter row in a group, next to the item rows of that group. It guards the old-row rule that stays
 * until S12d: a Prodev reader skips a group that holds an old FG parameter row.
 */
const addOldFgToGroup = async (suffix: string, groupId: string, status: "ACTIVE" | "NEW_LAUNCHING" = "ACTIVE") => {
  const fg = await createLegacyFg(suffix, { status });
  await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, forecast_group_id: groupId, forecast_role: "SINGLE" } });
  return fg;
};

describe("Prodev reads of a group that holds old FG and item parameter rows", () => {
  test("listReferenceGroups counts the item members only, and a group of old FG rows only is not listed", async () => {
    const mixed = await createGroup("PRDV ItemP Mixed");
    await createFgItem({ sku: itemSku("IM1"), name: "PRDV ItemP Mixed", status: "ACTIVE", group_id: mixed.id, role: "SINGLE" });
    await addOldFgToGroup("IM1OLD", mixed.id);
    const oldOnly = await createGroup("PRDV ItemP Only");
    await addOldFgToGroup("IO1", oldOnly.id);

    const result = await optionsService.listReferenceGroups({ ...page, search: "PRDV ItemP" });

    expect(result.items).toEqual([{ id: mixed.id, name: "PRDV ItemP Mixed", member_count: 1 }]);
    expect(result.total).toBe(1);
  });

  test("listReferenceMembers returns the item members only", async () => {
    const group = await createGroup("PRDV ItemP Members");
    const item = await createFgItem({ sku: itemSku("IR1"), name: "PRDV ItemP Members", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await addOldFgToGroup("IR1OLD", group.id);

    const result = await optionsService.listReferenceMembers(group.id, { ...page });

    expect(result.items.map((member) => member.sku)).toEqual([item.sku]);
    expect(result.total).toBe(1);
  });

  test("listFgOptions takes the reference rows from the item members only", async () => {
    const reference = await createGroup("PRDV ItemP Ref");
    const item = await createFgItem({ sku: itemSku("IF1"), name: "PRDV ItemP Ref", status: "ACTIVE", group_id: reference.id, role: "SINGLE" });
    await addOldFgToGroup("IF1OLD", reference.id);

    const result = await optionsService.listFgOptions({ ...page, reference_group_id: reference.id, abbreviation: "ABC" });

    expect(result.items.map((row) => row.reference_sku)).toEqual([item.sku]);
    expect(result.total).toBe(1);
  });

  test("listAdoptableGroups leaves out a group that holds an old FG parameter row", async () => {
    const mixed = await createGroup("PRDV ItemP Adopt Mixed");
    await createFgItem({ sku: itemSku("IA1"), name: "PRDV ItemP Adopt Mixed", status: "NEW_LAUNCHING", group_id: mixed.id, role: "SINGLE" });
    await addOldFgToGroup("IA1OLD", mixed.id, "NEW_LAUNCHING");
    const clear = await createGroup("PRDV ItemP Adopt Clear");
    await createFgItem({ sku: itemSku("IA2"), name: "PRDV ItemP Adopt Clear", status: "NEW_LAUNCHING", group_id: clear.id, role: "SINGLE" });

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV ItemP Adopt" });

    expect(result.items.map((row) => row.id)).toEqual([clear.id]);
  });

  test("create cannot adopt a group that holds an old FG parameter row and writes nothing", async () => {
    const reference = await createGroup("PRDV ItemP Create Ref");
    const refItem = await createFgItem({ sku: itemSku("IC0"), name: "PRDV ItemP Create Ref", status: "ACTIVE", group_id: reference.id, role: "SINGLE" });
    const mixed = await createGroup("PRDV ItemP Create Mixed");
    const adopted = await createFgItem({ sku: itemSku("IC1"), name: "PRDV ItemP Create Mixed", status: "NEW_LAUNCHING", group_id: mixed.id, role: "SINGLE" });
    await addOldFgToGroup("IC1OLD", mixed.id, "NEW_LAUNCHING");
    const component = await createRmItem("ic1");
    const before = { projections: await prisma.prodevProjection.count(), copies: await prisma.prodevSalesCopy.count() };

    await expect(projectionService.create({
      group: { mode: "ADOPT", group_id: mixed.id, gender: "UNISEX" },
      reference_group_id: reference.id,
      launch_month: 6, launch_year: 2031, horizon: 3,
      members: [{ item_id: adopted.id, reference_item_id: refItem.id, bom: [{ component_item_id: component.id, quantity: 1 }] }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

    expect({ projections: await prisma.prodevProjection.count(), copies: await prisma.prodevSalesCopy.count() }).toEqual(before);
  });
});
