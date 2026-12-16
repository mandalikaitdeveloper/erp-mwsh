import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { countMaterialCandidates } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import {
  ACTOR, EXCLUDED_SKU, PERIOD, cleanupDiscontinue, createFg, createItemDiscontinueOrder, createItemFg, createItemRm, createItemWorkOrder, createRm, setAnchor,
  setItemAnchor, setItemRecipe, setRecipe,
} from "./discontinue.fixtures.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

describe("S18 material candidate count (the cap upper bound)", () => {
  test("counts each counted recipe component of an anchored Discontinue FG item once, plus the item Work Orders of the month", async () => {
    const anchored = await createItemFg("C1", { status: "DISCONTINUE" });
    const a = await createItemRm("c-a");
    const b = await createItemRm("c-b");
    const excluded = await createItemRm("c-x", { sku: EXCLUDED_SKU });
    const others = await createItemRm("c-o", { isOthers: true });
    const deleted = await createItemRm("c-d", { deleted: true });
    await setItemRecipe(anchored.id, [a, b, excluded, others, deleted].map((item) => ({ componentId: item.id, quantity: 1 })));
    await setItemAnchor(anchored, a, 1);

    const active = await createItemFg("C2", { status: "ACTIVE" });
    const ofActive = await createItemRm("c-active");
    await setItemRecipe(active.id, [{ componentId: ofActive.id, quantity: 1 }]);
    await setItemAnchor(active, ofActive, 1);

    const otherMonth = await createItemFg("C3", { status: "DISCONTINUE" });
    const ofOtherMonth = await createItemRm("c-month");
    await setItemRecipe(otherMonth.id, [{ componentId: ofOtherMonth.id, quantity: 1 }]);
    await setItemAnchor(otherMonth, ofOtherMonth, 1, { month: 4, year: PERIOD.year });

    const orderOnly = await createItemRm("c-wo");
    const orderOtherMonth = await createItemRm("c-wo-month");
    await createItemDiscontinueOrder(orderOnly, 5, { status: "APPROVED" });
    await createItemDiscontinueOrder(a, 5, { status: "APPROVED" });
    await createItemDiscontinueOrder(orderOtherMonth, 5, { status: "APPROVED", period: { month: 4, year: PERIOD.year } });

    // a and b (recipe) + orderOnly (Work Order only); a is also a Work Order item and counts once.
    expect(await countMaterialCandidates(prisma, PERIOD)).toBe(3);
    expect(await countMaterialCandidates(prisma, { month: 4, year: PERIOD.year })).toBe(2);
    expect(await countMaterialCandidates(prisma, { month: 5, year: PERIOD.year })).toBe(0);
  });

  test("AB3: old anchors, old rm_id Discontinue Work Orders, and General item Work Orders add no candidate", async () => {
    const anchored = await createItemFg("C4", { status: "DISCONTINUE" });
    const a = await createItemRm("c4-a");
    await setItemRecipe(anchored.id, [{ componentId: a.id, quantity: 1 }]);
    await setItemAnchor(anchored, a, 1);
    const orderOnly = await createItemRm("c4-wo");
    await createItemDiscontinueOrder(orderOnly, 5);
    expect(await countMaterialCandidates(prisma, PERIOD)).toBe(2);

    const oldFg = await createFg("C5");
    const oldRm = await createRm("c5-a");
    await setRecipe(oldFg.id, [{ rm_id: oldRm.id, quantity: 1 }]);
    await setAnchor(oldFg.id, oldRm.id, 1);
    await prisma.rMWorkOrder.create({ data: { rm_id: oldRm.id, ...PERIOD, quantity: 5, source: "DISCONTINUE", created_by: ACTOR } });
    await createItemWorkOrder("count", 7);

    expect(await countMaterialCandidates(prisma, PERIOD)).toBe(2);
  });
});
