import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  resolveChangeRowUnit, resolveChangeRowUnits, type ChangeRowUnitSource,
} from "../../../modules/application/forecast/internal/sign-off/recommendation-unit-identity.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { LAUNCH, createRmItem, seedProjection } from "../../prodev/prodev.seed.js";
import { ACTOR, createItemRm, setPreferred } from "./sign-off.fixtures.js";
import { cleanupRecommendationFlow, trashItem } from "./recommendation-flow.fixtures.js";

// T12 (be-basis, BR22, A29): the unit identity of a new `rm_work_order_changes` row. The input is the item, the scope
// (the Projection for a Prodev row), and the period, never a WO id: a correction can exist before its WO.
// No test in this file creates a Work Order: the identity never needs one.
const PERIOD = { month: 9, year: 2053 };

beforeEach(cleanupRecommendationFlow);
afterAll(async () => {
  await prisma.rMWorkOrderChange.deleteMany({ where: { created_by: ACTOR, year: PERIOD.year } });
  await cleanupRecommendationFlow();
});

/** Writes a change row with the identity, so the CHECK rm_work_order_changes_unit_shape_check judges the shape. */
async function writeChangeRow(itemId: string, identity: Awaited<ReturnType<typeof resolveChangeRowUnit>>) {
  const row = await prisma.rMWorkOrderChange.create({
    data: { item_id: itemId, item_type: "RM", ...PERIOD, type: "PRIORITY_UPDATED", after: { priority: "PRIORITY" }, created_by: ACTOR, ...identity },
  });
  await prisma.rMWorkOrderChange.delete({ where: { id: row.id } });
}

describe("unit identity of a change row (BR22, A29)", () => {
  test("Given a General item of the FFO group with no WO in the period, then the identity is RM_GROUP FFO and the CHECK accepts it", async () => {
    const item = await createItemRm("T12ID1", "FFO");

    const identity = await resolveChangeRowUnit(prisma, { source: "GENERAL", itemId: item.id, ...PERIOD });

    expect(identity).toEqual({ unit_scope: "RM_GROUP", unit_planning_group: "FFO", unit_prodev_projection_id: null });
    await writeChangeRow(item.id, identity);
  });

  test("Given a Prodev row, then the identity is PRODEV with the Projection and no group", async () => {
    const component = await createRmItem("T12ID2");
    const { projection } = await seedProjection("T12Id2", [{ key: "T12ID2", bom: [{ component, quantity: 1 }] }]);

    const identity = await resolveChangeRowUnit(prisma, { source: "PRODEV", itemId: component.id, projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year });

    expect(identity).toEqual({ unit_scope: "PRODEV", unit_planning_group: null, unit_prodev_projection_id: projection.id });
    await writeChangeRow(component.id, identity);
  });

  test("Given a Discontinue row, then the identity is DISCONTINUE with no group and no Projection", async () => {
    const item = await createItemRm("T12ID3", "FFO");

    const identity = await resolveChangeRowUnit(prisma, { source: "DISCONTINUE", itemId: item.id, ...PERIOD });

    expect(identity).toEqual({ unit_scope: "DISCONTINUE", unit_planning_group: null, unit_prodev_projection_id: null });
    await writeChangeRow(item.id, identity);
  });

  test("Given a planning group move of the item, then the identity follows the group of now", async () => {
    const item = await createItemRm("T12ID4", "FFO");
    const before = await resolveChangeRowUnit(prisma, { source: "GENERAL", itemId: item.id, ...PERIOD });

    await setPreferred(item.id, "FP_LOCAL");
    const after = await resolveChangeRowUnit(prisma, { source: "GENERAL", itemId: item.id, ...PERIOD });

    expect(before.unit_planning_group).toBe("FFO");
    expect(after).toEqual({ unit_scope: "RM_GROUP", unit_planning_group: "FP_LOCAL", unit_prodev_projection_id: null });
  });

  test("Given a General item in Trash (no planning group), then the identity is all null and the CHECK accepts it", async () => {
    const item = await createItemRm("T12ID5", "FFO");
    await trashItem(item.id);

    const identity = await resolveChangeRowUnit(prisma, { source: "GENERAL", itemId: item.id, ...PERIOD });

    expect(identity).toEqual({ unit_scope: null, unit_planning_group: null, unit_prodev_projection_id: null });
    await writeChangeRow(item.id, identity);
  });

  test("Given 1 and 12 sources, then resolveChangeRowUnits runs the same number of statements and keeps the input order (D09)", async () => {
    const sources: ChangeRowUnitSource[] = [];
    for (let index = 0; index < 4; index += 1) {
      const item = await createItemRm(`T12CNT${index}`, index % 2 === 0 ? "FFO" : "FP_LOCAL");
      sources.push({ source: "GENERAL", itemId: item.id, ...PERIOD }, { source: "DISCONTINUE", itemId: item.id, ...PERIOD }, { source: "GENERAL", itemId: item.id, month: 10, year: PERIOD.year });
    }
    const count = async (list: ChangeRowUnitSource[]) => {
      let calls = 0;
      const identities = await prisma.$transaction((tx) => resolveChangeRowUnits(countingTx(tx, () => { calls += 1; }), list));
      return { calls, identities };
    };

    const one = await count(sources.slice(0, 1));
    const many = await count(sources);

    expect(many.calls).toBe(one.calls);
    expect(many.identities.map((identity) => identity.unit_planning_group)).toEqual(
      [0, 1, 2, 3].flatMap((index) => { const group = index % 2 === 0 ? "FFO" : "FP_LOCAL"; return [group, null, group]; }),
    );
  });
});
