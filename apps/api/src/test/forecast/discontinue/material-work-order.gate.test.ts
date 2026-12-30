import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { cleanupLegacyUnits, deleteSignOffRows, markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { PERIOD, cleanupDiscontinue, createItemFg, createItemRm, setItemAnchor, setItemRecipe } from "./discontinue.fixtures.js";

// BR22, AB8: the Discontinue save refuses a DIAJUKAN or DIRILIS unit with 409 RECOMMENDATION_LOCKED and changes nothing.
const SAVER = { id: randomUUID(), email: "fdisc.saver@test.local" };
const MAKER = { id: randomUUID(), email: "fdisc.maker@test.local" };
const UNIT: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };

async function cleanup() {
  // N5: unit events, allocations, APPROVER rows, then MAKER rows.
  await deleteSignOffRows({ signer_email: MAKER.email });
  await cleanupLegacyUnits();
  await cleanupDiscontinue();
}
beforeEach(cleanup);
afterEach(cleanup);
// The test signs the unit through `signOff`, a write that needs the release (L1-R2-F1, BR20, N19).
useApprovalRelease();

const body = () => ({ ...PERIOD, idempotency_key: randomUUID() });
const orders = () => prisma.rMWorkOrder.findMany({ where: { source: "DISCONTINUE", ...PERIOD, item: { sku: { startsWith: "FDISC-" } } } });

async function seed() {
  const fg = await createItemFg("G1");
  const a = await createItemRm("ga");
  await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }]);
  await setItemAnchor(fg, a, 10);
  return { fg, a };
}

describe("Discontinue save gate (BR22)", () => {
  test("DRAFT unit: the save creates the item Work Order as before", async () => {
    await seed();

    expect(await saveWorkOrders(body(), SAVER)).toMatchObject({ created: 1 });
  });

  test("DIAJUKAN refuses the save with 409 RECOMMENDATION_LOCKED and nothing changes", async () => {
    const { fg } = await seed();
    await saveWorkOrders(body(), SAVER);
    // The old maker sign was removed (purchase-estimate BR14): the fixture writes the MAKER row of an unfinished legacy unit.
    await markLegacyUnits([UNIT]);
    await prisma.recommendationSignOff.create({ data: {
      scope: "DISCONTINUE", month: PERIOD.month, year: PERIOD.year, fingerprint: (await loadUnitContent(prisma, UNIT)).fingerprint,
      role: "MAKER", signer_account_id: MAKER.id, signer_email: MAKER.email, signer_name: "Maker",
    } });
    await prisma.discontinueAnchor.updateMany({ where: { item_id: fg.id }, data: { quantity: 15 } });
    const before = await orders();

    await expect(saveWorkOrders(body(), SAVER)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });

    expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version])).toEqual(before.map((order) => [order.id, Number(order.quantity), order.version]));
  });
});
