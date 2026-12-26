import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { classifyOpenWorkOrders } from "../../../../modules/application/purchase/po/candidates/candidates.units.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupSignOff, createItemRm, createWorkOrder, markLegacyUnitsOf, releaseUnitsOf, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { countingTx } from "../../../fixtures/counting-tx.js";

// D09, BR27, AC44, QD2: classifying the open Work Orders runs the same number of statements for 3 and for 30 units.
// Each unit is a General period of one item (RM_GROUP). DIAJUKAN and DIRILIS units take the approved-count and PO-allocation reads.
const YEAR = 2053;
const ACTOR: RequestUser = { id: "cand-count", email: "cand-count@wosg.test", is_system: true, perms: [] } as unknown as RequestUser;
const period = (index: number) => ({ month: (index % 12) + 1, year: YEAR + Math.floor(index / 12) });

beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

async function seed(count: number): Promise<number[]> {
  const item = await createItemRm("CUC1", "FFO");
  const ids: number[] = [];
  for (let index = 0; index < count; index += 1) {
    ids.push((await createWorkOrder(item.id, 10, { period: period(index) })).id);
  }
  // T48: only the unfinished legacy units are classified, so every unit is a legacy unit (the named fixture of T10).
  await markLegacyUnitsOf(ids);
  // Units 1 and 2 are DIAJUKAN and DIRILIS; the rest stay DRAFT.
  if (count > 1) await submitUnitsOf([ids[1]!]);
  if (count > 2) await releaseUnitsOf([ids[2]!]);
  return ids;
}

const statementsFor = async (ids: number[]) => {
  let calls = 0;
  const result = await prisma.$transaction((tx) => classifyOpenWorkOrders(countingTx(tx, () => { calls += 1; }), ids, ACTOR));
  return { calls, result };
};

describe("classifyOpenWorkOrders statement count (D09, AC44)", () => {
  test("runs the same number of statements for 3 and for 30 units", async () => {
    const all = await seed(30);

    const few = await statementsFor(all.slice(0, 3));
    const many = await statementsFor(all);

    expect(many.calls).toBe(few.calls);
    expect(few.result.units).toHaveLength(3);
    expect(many.result.units).toHaveLength(30);
    expect(many.result.visibleIds.sort()).toEqual([all[1]!, all[2]!].sort());
    expect([...many.result.releasedIds]).toEqual([all[2]!]);
    expect(many.result.units.filter((unit) => unit.stage === "DIRILIS")).toHaveLength(1);
  });
});
