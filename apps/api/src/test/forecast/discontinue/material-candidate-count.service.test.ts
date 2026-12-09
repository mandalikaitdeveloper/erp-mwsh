import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { countMaterialCandidates } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { ACTOR, PERIOD, cleanupDiscontinue, createFg, createItemWorkOrder, createRm, setAnchor, setRecipe } from "./discontinue.fixtures.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const workOrder = (rmId: string, period: { month: number; year: number }) =>
  prisma.rMWorkOrder.create({ data: { rm_id: rmId, ...period, quantity: 5, status: "APPROVED", source: "DISCONTINUE", created_by: ACTOR } });

describe("S18 material candidate count (the cap upper bound)", () => {
  test("counts each counted recipe RM of an anchored Discontinue FG once, plus the Work Order RMs of the month", async () => {
    const anchored = await createFg("C1", { status: "DISCONTINUE" });
    const a = await createRm("c-a");
    const b = await createRm("c-b");
    const excluded = await createRm("c-x", { barcode: "FO-ALK" });
    const others = await createRm("c-o", { is_others: true });
    const deleted = await createRm("c-d", { deleted: true });
    await setRecipe(anchored.id, [a, b, excluded, others, deleted].map((rm) => ({ rm_id: rm.id, quantity: 1 })));
    await setAnchor(anchored.id, a.id, 1);

    const active = await createFg("C2", { status: "ACTIVE" });
    const ofActive = await createRm("c-active");
    await setRecipe(active.id, [{ rm_id: ofActive.id, quantity: 1 }]);
    await setAnchor(active.id, ofActive.id, 1);

    const otherMonth = await createFg("C3", { status: "DISCONTINUE" });
    const ofOtherMonth = await createRm("c-month");
    await setRecipe(otherMonth.id, [{ rm_id: ofOtherMonth.id, quantity: 1 }]);
    await setAnchor(otherMonth.id, ofOtherMonth.id, 1, { month: 4, year: PERIOD.year });

    const orderOnly = await createRm("c-wo");
    const orderOtherMonth = await createRm("c-wo-month");
    await workOrder(orderOnly.id, PERIOD);
    await workOrder(a.id, PERIOD);
    await workOrder(orderOtherMonth.id, { month: 4, year: PERIOD.year });

    // a and b (recipe) + orderOnly (Work Order only); a is also a Work Order RM and counts once.
    expect(await countMaterialCandidates(prisma, PERIOD)).toBe(3);
    expect(await countMaterialCandidates(prisma, { month: 4, year: PERIOD.year })).toBe(2);
    expect(await countMaterialCandidates(prisma, { month: 5, year: PERIOD.year })).toBe(0);
  });

  test("BR21: an item Work Order of the same month adds no candidate; the old rows count as before", async () => {
    const anchored = await createFg("C4", { status: "DISCONTINUE" });
    const a = await createRm("c4-a");
    await setRecipe(anchored.id, [{ rm_id: a.id, quantity: 1 }]);
    await setAnchor(anchored.id, a.id, 1);
    const orderOnly = await createRm("c4-wo");
    await workOrder(orderOnly.id, PERIOD);
    expect(await countMaterialCandidates(prisma, PERIOD)).toBe(2);

    await createItemWorkOrder("count", 7);

    expect(await countMaterialCandidates(prisma, PERIOD)).toBe(2);
  });
});
