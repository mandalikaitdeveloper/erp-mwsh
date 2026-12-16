import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { loadItemSalesHistory } from "../../modules/application/forecast/internal/forecast.run.shared.js";
import { addItemIssuance, cleanupProdev, createChannel, createRmItem } from "../prodev/prodev.fixtures.js";
import { LAUNCH, seedProjection } from "../prodev/prodev.seed.js";

// S9a BR16, AC22 (replaces S8 README ID3): after the finish, the item run uses the copied sales of a month when the item has
// no item issuance row for that month. Real sales replace the copy month by month. Only FINISHED Projections and rows with
// `item_id` count (BR1): an old `fg_id` copy never seeds an item.
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

const COPY_MONTH = { year: LAUNCH.year, month: LAUNCH.month - 2 };
const OTHER_MONTH = { year: LAUNCH.year, month: LAUNCH.month - 1 };
const PERIODS = [COPY_MONTH, OTHER_MONTH];

async function seedMember(status: "OPEN" | "FINISHED") {
  const component = await createRmItem("seed");
  const { projection, members } = await seedProjection("Seed", [{ key: "SEED1", bom: [{ component, quantity: 1 }] }]);
  const member = members[0]!;
  // The save already wrote a copy row for each month of the window (0 without reference sales); set the tested month.
  await prisma.prodevSalesCopy.deleteMany({ where: { projection_id: projection.id, item_id: member.id } });
  await prisma.prodevSalesCopy.create({ data: { projection_id: projection.id, item_id: member.id, ...COPY_MONTH, qty: 100 } });
  if (status === "FINISHED") await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
  return { projection, member };
}

describe("BR16: the item run seeds its history from the copy of a FINISHED Projection", () => {
  test("AC22: a month without an item issuance row uses the copy (100); an item issuance of 70 replaces it", async () => {
    const { member } = await seedMember("FINISHED");

    const seeded = await loadItemSalesHistory(prisma, [member.id], PERIODS);
    const channel = await createChannel();
    await addItemIssuance(member.id, channel.id, COPY_MONTH, 70);
    const replaced = await loadItemSalesHistory(prisma, [member.id], PERIODS);

    expect(Object.fromEntries(seeded)).toEqual({ [`${member.id}|${COPY_MONTH.year}|${COPY_MONTH.month}`]: 100 });
    expect(Object.fromEntries(replaced)).toEqual({ [`${member.id}|${COPY_MONTH.year}|${COPY_MONTH.month}`]: 70 });
  });

  test("a real row with 0 stays 0 and does not fall back to the copy", async () => {
    const { member } = await seedMember("FINISHED");
    const channel = await createChannel();
    await addItemIssuance(member.id, channel.id, COPY_MONTH, 0);

    const history = await loadItemSalesHistory(prisma, [member.id], PERIODS);

    expect(history.get(`${member.id}|${COPY_MONTH.year}|${COPY_MONTH.month}`)).toBe(0);
  });

  test("an OPEN Projection gives no seed", async () => {
    const { member } = await seedMember("OPEN");

    const history = await loadItemSalesHistory(prisma, [member.id], PERIODS);

    expect(history.size).toBe(0);
  });

  test("a copy outside the requested periods is not read, and no item gives an empty map", async () => {
    const { member } = await seedMember("FINISHED");

    const outside = await loadItemSalesHistory(prisma, [member.id], [OTHER_MONTH]);
    const none = await loadItemSalesHistory(prisma, [], PERIODS);

    expect(outside.size).toBe(0);
    expect(none.size).toBe(0);
  });
});
