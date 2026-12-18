import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { loadStages, unitKeyOf } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { cleanupSignOff, createItemRm, createWorkOrder } from "./sign-off.fixtures.js";

// D09, BR27, AC44, QD2: the stage list of the sign-off units runs the same number of statements for 3 and for 30 units.
const YEAR = 2051;
const units = (count: number): SignOffUnit[] =>
  Array.from({ length: count }, (_, index): SignOffUnit => ({ scope: "DISCONTINUE", month: (index % 12) + 1, year: YEAR + Math.floor(index / 12) }));

beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

const statementsFor = async (list: SignOffUnit[]) => {
  let calls = 0;
  const stages = await prisma.$transaction((tx) => loadStages(countingTx(tx, () => { calls += 1; }), list));
  return { calls, stages };
};

describe("loadStages statement count (D09, AC44)", () => {
  test("runs the same number of statements for 3 and for 30 units", async () => {
    const rm = await createItemRm("STG1", "FFO");
    for (const unit of units(30)) await createWorkOrder(rm.id, 10, { source: "DISCONTINUE", period: { month: unit.month, year: unit.year } });

    const few = await statementsFor(units(3));
    const many = await statementsFor(units(30));

    expect(many.calls).toBe(few.calls);
    expect(many.stages.size).toBe(30);
    expect(many.stages.get(unitKeyOf(units(1)[0]!))).toBe("DRAFT");
  });
});
