import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationUnitSchema, ResponseRecommendationWorkOrderPrioritySchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs } from "../sign-off/sign-off.route-helpers.js";
import { discontinueUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { ACTOR_EMAIL, BASE, KEY, cleanupT27, codeOf, dataOf, get, tokenWith, unitUrl } from "./recommendation.fixtures.js";

// T29 (be-core): PATCH /api/app/forecast/recommendation/work-orders/priority (BR2, BR3, AC2, AC3 server, AC39, AB7, AC52,
// PO2, PP4, PZ3). Every unit of this file sits in 2056, far from the periods of the other files, because a unit covers the
// whole month. The Prodev cases sit in the launch window of the Projection (2031).
const YEAR = 2056;
const ffo = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });
const unitBody = (unit: SignOffUnit) => ({
  kind: unit.scope,
  key: unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE",
  month: unit.month,
  year: unit.year,
});

let submitToken: string;
beforeAll(async () => {
  await cleanupT27();
  submitToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanupT27);
afterAll(cleanupT27);

type Row = { work_order_id: number; expected_version: number };
const rowOf = (order: { id: number; version: number }): Row => ({ work_order_id: order.id, expected_version: order.version });

const patch = async (body: unknown, bearer?: string): Promise<Response> =>
  app.request(`${BASE}/work-orders/priority`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
  });
const setBody = (unit: SignOffUnit, rows: Row[], priority: "PRIORITY" | "NON_PRIORITY" = "PRIORITY") => ({ unit: unitBody(unit), rows, priority });

let counter = 0;
/** One FFO item and its General WO in the month of the unit. */
async function seedWo(unit: SignOffUnit, quantity = 10) {
  counter += 1;
  const item = await createItemRm(`T29${counter}`, "FFO");
  const order = await createWorkOrder(item.id, quantity, { period: { month: unit.month, year: unit.year } });
  return { item, order };
}
const orderOf = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });
const changesOf = (id: number) => prisma.rMWorkOrderChange.findMany({ where: { work_order_id: id, type: "PRIORITY_UPDATED" } });

describe("released: the Priority write", () => {
  useApprovalRelease();

  test("401 without a token", async () => {
    const { order } = await seedWo(ffo(1));

    expect((await patch(setBody(ffo(1), [rowOf(order)]))).status).toBe(401);
  });

  test("403 for a token without forecast:rm:submit, also one with only approve; the WO stays", async () => {
    const { order } = await seedWo(ffo(1));
    const readOnly = await tokenWith([KEY.read, KEY.prodevRead]);
    const approveOnly = await tokenWith([KEY.approve]);

    expect((await patch(setBody(ffo(1), [rowOf(order)]), readOnly)).status).toBe(403);
    expect((await patch(setBody(ffo(1), [rowOf(order)]), approveOnly)).status).toBe(403);

    expect((await orderOf(order.id)).priority).toBe("NON_PRIORITY");
  });

  test("AC3 server: 3 of 8 WOs set to PRIORITY in bulk: the 3 are PRIORITY, the versions are one higher, and the unit totals read 3 and 5", async () => {
    const unit = ffo(2);
    const orders = [];
    for (let index = 0; index < 8; index += 1) orders.push((await seedWo(unit)).order);
    const chosen = orders.slice(0, 3);

    const res = await patch(setBody(unit, chosen.map(rowOf)), submitToken);

    expect(res.status).toBe(200);
    const data = ResponseRecommendationWorkOrderPrioritySchema.parse(await dataOf(res));
    expect(data).toEqual({ updated_count: 3, rows: chosen.map((order) => ({ work_order_id: order.id, version: order.version + 1 })) });
    const stored = await prisma.rMWorkOrder.findMany({ where: { id: { in: orders.map((order) => order.id) } }, orderBy: { id: "asc" } });
    expect(stored.map((order) => order.priority)).toEqual([...Array(3).fill("PRIORITY"), ...Array(5).fill("NON_PRIORITY")]);
    const reader = await tokenWith([KEY.read]);
    const unitRead = ResponseRecommendationUnitSchema.parse(await dataOf(await get(unitUrl(unit), reader))) as ResponseRecommendationUnitDTO;
    expect([unitRead.totals.priority_count, unitRead.totals.non_priority_count]).toEqual([3, 5]);
  });

  test("AC2: a new WO is NON_PRIORITY, and the write sets NON_PRIORITY back", async () => {
    const unit = ffo(3);
    const { order } = await seedWo(unit);
    expect(order.priority).toBe("NON_PRIORITY");
    const first = await patch(setBody(unit, [rowOf(order)], "PRIORITY"), submitToken);
    const versionAfterFirst = (await orderOf(order.id)).version;

    const second = await patch(setBody(unit, [{ work_order_id: order.id, expected_version: versionAfterFirst }], "NON_PRIORITY"), submitToken);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await orderOf(order.id)).toMatchObject({ priority: "NON_PRIORITY", version: order.version + 2 });
  });

  test("C2-R1-F11, AC2: a WO that the normal save creates in the next month starts NON_PRIORITY while the WO of the month before stays PRIORITY", async () => {
    const unit = ffo(3);
    const { item, order } = await seedWo(unit);
    expect((await patch(setBody(unit, [rowOf(order)], "PRIORITY"), submitToken)).status).toBe(200);

    const next = await saveWorkOrder({ item_id: item.id, month: 4, year: YEAR, work_order_quantity: 7, expected_work_order_id: null, expected_version: 0 }, ACTOR_EMAIL);

    expect(next.id).toBeDefined();
    expect((await orderOf(next.id as number)).priority).toBe("NON_PRIORITY");
    expect((await orderOf(order.id)).priority).toBe("PRIORITY");
  });

  test("AC32, P1-R5-F3: each written WO gets one PRIORITY_UPDATED row with the unit identity, the before and after Priority, and the actor; the activity log names the actor and the unit; the old WO history read returns the row", async () => {
    const unit = ffo(4);
    const { item, order } = await seedWo(unit);

    const res = await patch(setBody(unit, [rowOf(order)]), submitToken);

    expect(res.status).toBe(200);
    const rows = await changesOf(order.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      item_id: item.id, month: unit.month, year: unit.year, created_by: ACTOR_EMAIL, before: { priority: "NON_PRIORITY" }, after: { priority: "PRIORITY" },
      unit_scope: "RM_GROUP", unit_planning_group: "FFO", unit_prodev_projection_id: null,
    });
    const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL, description: { contains: "Priority" } }, orderBy: { created_at: "desc" }, take: 1 });
    expect(logs[0]).toMatchObject({ activity: "UPDATE" });
    expect(logs[0]!.description).toContain("FFO");
    expect(logs[0]!.description).toContain(`${unit.month}/${unit.year}`);
    const history = await get(`/api/app/forecast/rm/workorder/${item.id}/history?month=${unit.month}&year=${unit.year}`, await tokenWith([KEY.read]));
    const historyRows = (await dataOf<{ items: Array<{ type: string; before: unknown; after: unknown }> }>(history)).items;
    expect(historyRows.find((row) => row.type === "PRIORITY_UPDATED")).toMatchObject({ before: { priority: "NON_PRIORITY" }, after: { priority: "PRIORITY" } });
  });

  test("400 for a duplicate WO id and for 501 rows; no WO changes", async () => {
    const unit = ffo(5);
    const { order } = await seedWo(unit);
    const many = Array.from({ length: 501 }, (_, index) => ({ work_order_id: order.id + index + 1, expected_version: 1 }));

    const duplicate = await patch(setBody(unit, [rowOf(order), rowOf(order)]), submitToken);
    const tooMany = await patch(setBody(unit, many), submitToken);

    expect([duplicate.status, tooMany.status]).toEqual([400, 400]);
    expect(await orderOf(order.id)).toMatchObject({ priority: "NON_PRIORITY", version: order.version });
  });

  test("404 for a WO id that does not exist; the other WO of the request stays", async () => {
    const unit = ffo(5);
    const { order } = await seedWo(unit);

    const res = await patch(setBody(unit, [rowOf(order), { work_order_id: order.id + 100_000, expected_version: 1 }]), submitToken);

    expect(res.status).toBe(404);
    expect(await orderOf(order.id)).toMatchObject({ priority: "NON_PRIORITY", version: order.version });
  });

  test("a stale row version answers 409 STALE_RM_WORK_ORDER and no WO of the request changes", async () => {
    const unit = ffo(6);
    const first = (await seedWo(unit)).order;
    const second = (await seedWo(unit)).order;
    await prisma.rMWorkOrder.update({ where: { id: second.id }, data: { version: { increment: 1 } } });

    const res = await patch(setBody(unit, [rowOf(first), rowOf(second)]), submitToken);

    expect([res.status, await codeOf(res)]).toEqual([409, "STALE_RM_WORK_ORDER"]);
    expect((await orderOf(first.id)).priority).toBe("NON_PRIORITY");
    expect(await changesOf(first.id)).toHaveLength(0);
  });

  test("AC4: a WAITING_APPROVAL or APPROVED unit answers 409 RECOMMENDATION_LOCKED and the WO stays", async () => {
    const waiting = ffo(7);
    const approved = ffo(8);
    const a = (await seedWo(waiting)).order;
    const b = (await seedWo(approved)).order;
    await setRecommendationStage(waiting, "WAITING_APPROVAL");
    await setRecommendationStage(approved, "APPROVED");

    const first = await patch(setBody(waiting, [rowOf(a)]), submitToken);
    const second = await patch(setBody(approved, [rowOf(b)]), submitToken);

    expect([first.status, await codeOf(first)]).toEqual([409, "RECOMMENDATION_LOCKED"]);
    expect([second.status, await codeOf(second)]).toEqual([409, "RECOMMENDATION_LOCKED"]);
    expect([(await orderOf(a.id)).priority, (await orderOf(b.id)).priority]).toEqual(["NON_PRIORITY", "NON_PRIORITY"]);
  });

  test("BR3: a CONFIRMED_EMPTY unit takes the write", async () => {
    const unit = ffo(9);
    const { order } = await seedWo(unit, 0);
    await setRecommendationStage(unit, "CONFIRMED_EMPTY");

    const res = await patch(setBody(unit, [rowOf(order)]), submitToken);

    expect(res.status).toBe(200);
    expect((await orderOf(order.id)).priority).toBe("PRIORITY");
  });

  test("a legacy unit answers 409 RECOMMENDATION_LEGACY_UNIT and the WO stays", async () => {
    const unit = ffo(10);
    const { order } = await seedWo(unit);
    await markLegacyUnits([unit]);

    const res = await patch(setBody(unit, [rowOf(order)]), submitToken);

    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_LEGACY_UNIT"]);
    expect((await orderOf(order.id)).priority).toBe("NON_PRIORITY");
  });

  test("AC39, AB7: the request names a DRAFT unit and the WO of a WAITING_APPROVAL unit: 409 and no WO changes", async () => {
    const draft = ffo(1);
    const waiting = ffo(2);
    const own = (await seedWo(draft)).order;
    const foreign = (await seedWo(waiting)).order;
    await setRecommendationStage(waiting, "WAITING_APPROVAL");

    const res = await patch(setBody(draft, [rowOf(own), rowOf(foreign)]), submitToken);

    expect(res.status).toBe(409);
    expect([(await orderOf(own.id)).priority, (await orderOf(foreign.id)).priority]).toEqual(["NON_PRIORITY", "NON_PRIORITY"]);
    expect(await changesOf(own.id)).toHaveLength(0);
  });

  test("AB7: the request names one DRAFT unit and the WO of another DRAFT unit (other month, other scope): 409 and no WO changes", async () => {
    const unit = ffo(3);
    const otherMonth = (await seedWo(ffo(4))).order;
    const discontinue = discontinueUnit(3, YEAR);
    counter += 1;
    const dItem = await createItemRm(`T29D${counter}`, "FFO");
    const otherScope = await createWorkOrder(dItem.id, 5, { period: { month: 3, year: YEAR }, source: "DISCONTINUE" });

    const crossMonth = await patch(setBody(unit, [rowOf(otherMonth)]), submitToken);
    const crossScope = await patch(setBody(unit, [rowOf(otherScope)]), submitToken);
    const own = await patch(setBody(discontinue, [rowOf(otherScope)]), submitToken);

    expect([crossMonth.status, crossScope.status]).toEqual([409, 409]);
    expect((await orderOf(otherMonth.id)).priority).toBe("NON_PRIORITY");
    expect(own.status).toBe(200);
    expect((await orderOf(otherScope.id)).priority).toBe("PRIORITY");
  });

  test("S05: a holder of forecast:rm:submit without prodev:read writes the Priority of a Prodev WO", async () => {
    const rm = await createRmItem("T29P");
    const seeded = await seedProjection("T29 projection", [{ key: "T29PM", bom: [{ component: rm, quantity: 1 }] }]);
    const order = await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: 2031 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };

    const res = await patch(setBody(unit, [rowOf(order)]), submitToken);

    expect(res.status).toBe(200);
    expect((await orderOf(order.id)).priority).toBe("PRIORITY");
    expect(await changesOf(order.id)).toMatchObject([{ unit_scope: "PRODEV", unit_prodev_projection_id: seeded.projection.id, unit_planning_group: null }]);
  });

  test("PZ3: the stored Prodev WO of an item in Trash, sent with its old id and version, answers 404 and nothing changes", async () => {
    const rm = await createRmItem("T29T");
    const seeded = await seedProjection("T29 trash", [{ key: "T29TM", bom: [{ component: rm, quantity: 1 }] }]);
    const order = await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: 2031 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: 2031 };
    await prisma.item.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });

    const res = await patch(setBody(unit, [rowOf(order)]), submitToken);

    expect(res.status).toBe(404);
    expect(await orderOf(order.id)).toMatchObject({ priority: "NON_PRIORITY", version: order.version });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: order.id } })).toBe(0);
  });

  test("PZ3 held lock: the Trash update commits while the PATCH waits on the item row; the PATCH answers 404 and nothing changes", async () => {
    const unit = ffo(11);
    const { item, order } = await seedWo(unit);
    const hold = await holdLock(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR NO KEY UPDATE`;
      await tx.$executeRaw`UPDATE items SET deleted_at = now() WHERE id = ${item.id}`;
    });
    const waiting = patch(setBody(unit, [rowOf(order)]), submitToken);
    await waitForLockWaiters(1);
    await hold.release();

    const res = await waiting;

    expect(res.status).toBe(404);
    expect(await orderOf(order.id)).toMatchObject({ priority: "NON_PRIORITY", version: order.version });
  });

  test("a Priority write while another caller holds the unit lock waits, then reads the new stage", async () => {
    const unit = ffo(12);
    const { order } = await seedWo(unit);
    const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
    const waiting = patch(setBody(unit, [rowOf(order)]), submitToken);
    await waitForLockWaiters(1);
    await setRecommendationStage(unit, "WAITING_APPROVAL");
    await hold.release();

    const res = await waiting;

    expect([res.status, await codeOf(res)]).toEqual([409, "RECOMMENDATION_LOCKED"]);
    expect((await orderOf(order.id)).priority).toBe("NON_PRIORITY");
  });

  test("PO2, PP4: two PATCH requests on one WO with the same expected_version wait on the WO row; then one is 200 and one is 409 STALE_RM_WORK_ORDER, the version is one higher, and one PRIORITY_UPDATED row exists", async () => {
    const unit = ffo(1);
    const { order } = await seedWo(unit);
    const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${order.id} FOR UPDATE`; });
    const first = patch(setBody(unit, [rowOf(order)]), submitToken);
    const second = patch(setBody(unit, [rowOf(order)]), submitToken);
    await waitForLockWaiters(2);
    // A row lock wait shows as a `transactionid` wait (on the holder) and, for the second waiter, as a `tuple` wait on the table.
    const waiters = await prisma.$queryRaw<Array<{ pid: number; locktype: string; relname: string | null }>>`
      SELECT DISTINCT l.pid, l.locktype, c.relname FROM pg_locks l
      JOIN pg_stat_activity a ON a.pid = l.pid AND a.datname = current_database()
      LEFT JOIN pg_class c ON c.oid = l.relation
      WHERE NOT l.granted AND l.locktype IN ('tuple', 'transactionid')`;
    expect(new Set(waiters.map((waiter) => waiter.pid)).size).toBeGreaterThanOrEqual(2);
    expect(waiters.some((waiter) => waiter.locktype === "tuple" && waiter.relname === "rm_work_orders")).toBe(true);
    await hold.release();

    const results = await Promise.all([first, second]);

    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const refused = results.find((res) => res.status === 409)!;
    expect(await codeOf(refused)).toBe("STALE_RM_WORK_ORDER");
    expect(await orderOf(order.id)).toMatchObject({ priority: "PRIORITY", version: order.version + 1 });
    expect(await changesOf(order.id)).toHaveLength(1);
  });

  test("P2-R12-F5: an act-as session that holds forecast:rm:submit writes the Priority; the activity log names the real actor", async () => {
    const unit = ffo(2);
    const { order } = await seedWo(unit);
    const { actor, target } = await createActAsPair([KEY.submit]);
    try {
      const actAsToken = await actAsTokenFor(actor, target, [KEY.submit]);

      const res = await patch(setBody(unit, [rowOf(order)]), actAsToken);

      expect(res.status).toBe(200);
      expect((await orderOf(order.id)).priority).toBe("PRIORITY");
      const log = await prisma.loggingActivity.findFirst({ where: { email: actor.email, description: { contains: "Priority" } } });
      expect(log?.description).toContain(target.email);
    } finally {
      await endActAs(actor);
      await cleanupActAsPair();
    }
  });
});

describe("before the backfill (N9)", () => {
  test("503 RECOMMENDATION_NOT_RELEASED while approval_released_at is not stored", async () => {
    const { order } = await seedWo(ffo(1));

    const res = await patch(setBody(ffo(1), [rowOf(order)]), submitToken);

    expect([res.status, await codeOf(res)]).toEqual([503, "RECOMMENDATION_NOT_RELEASED"]);
    expect((await orderOf(order.id)).priority).toBe("NON_PRIORITY");
  });
});
