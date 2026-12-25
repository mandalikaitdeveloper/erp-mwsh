import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { QueryProdevRecommendationSchema, ResponseProdevRecommendationListSchema } from "@erp/shared/prodev/recommendation.schema";
import * as recommendationService from "../../../modules/application/prodev/recommendation/recommendation.service.js";
import { traceStatements } from "../../fixtures/statements.js";
import { countByStatement } from "../../forecast/recommendation/recommendation.fixtures.js";
import { cleanupT27 } from "../../forecast/recommendation/recommendation.fixtures.js";
import { createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { createRmItem, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../prodev.seed.js";

// T29 (be-core): `work_order_priority`, `has_allocation`, and the `priority` filter with `month` and `year` of
// GET /api/app/prodev/projections/:id/recommendation (BR2, AC3, R22, P2-R4-F2, P2-R5-F5, D09). One item row holds the WOs of
// several months, so both fields sit on each `work_orders[]` entry and the filter reads the WO of the chosen month.
let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await cleanupT27();
  await restoreSetting();
});
beforeEach(cleanupT27);

const list = async (projectionId: string, extra: Record<string, unknown> = {}) =>
  ResponseProdevRecommendationListSchema.parse(await recommendationService.list(projectionId, QueryProdevRecommendationSchema.parse({ page: "1", take: "20", ...extra })));

let counter = 0;
/** One projection with `count` component items; item i has WOs in the launch month 6 and in month 7 (2031). */
async function seed(count: number) {
  counter += 1;
  const items = [];
  for (let index = 0; index < count; index += 1) items.push(await createRmItem(`t29pr${counter}${index}`));
  const { projection } = await seedProjection(`T29 pr${counter}`, [{ key: `T29PR${counter}`, bom: items.map((component) => ({ component, quantity: 1 })) }], 2);
  return { projection, items };
}
const wo = (projectionId: string, itemId: string, month: number, priority: "PRIORITY" | "NON_PRIORITY") =>
  createProdevWorkOrder({ itemId, projectionId, quantity: 5, month, year: 2031 }).then(async (order) =>
    priority === "PRIORITY" ? prisma.rMWorkOrder.update({ where: { id: order.id }, data: { priority } }) : order);

describe("work_orders[] entries and the priority filter", () => {
  test("BR2: each work_orders[] entry carries its own Priority", async () => {
    const { projection, items } = await seed(1);
    await wo(projection.id, items[0]!.id, 6, "PRIORITY");
    await wo(projection.id, items[0]!.id, 7, "NON_PRIORITY");

    const row = (await list(projection.id)).items[0]!;

    expect(row.work_orders.map((order) => [order.month, order.work_order_priority])).toEqual([[6, "PRIORITY"], [7, "NON_PRIORITY"]]);
  });

  test("R22, AC52: has_allocation is true for an entry with any allocation row, also a fully cancelled one, and false for an entry without one", async () => {
    const { projection, items } = await seed(1);
    const june = await wo(projection.id, items[0]!.id, 6, "NON_PRIORITY");
    await wo(projection.id, items[0]!.id, 7, "NON_PRIORITY");
    const supplier = await createSupplier("t29prodev", "LOCAL");
    await createPoLine({
      key: "t29prodev", supplierId: supplier.id, currency: "IDR", itemId: items[0]!.id, allocations: [{ workOrderId: june.id, qty: 5, cancelledQty: 5 }],
    });

    const row = (await list(projection.id)).items[0]!;

    expect(row.work_orders.map((order) => [order.month, order.has_allocation])).toEqual([[6, true], [7, false]]);
  });

  test("P2-R5-F5: an item with PRIORITY in June and NON_PRIORITY in July: each month filter returns the row only for its month; an item with no WO in the month is in neither result; the filter runs before the page", async () => {
    const { projection, items } = await seed(2);
    await wo(projection.id, items[0]!.id, 6, "PRIORITY");
    await wo(projection.id, items[0]!.id, 7, "NON_PRIORITY");
    await wo(projection.id, items[1]!.id, 7, "PRIORITY");
    const ids = async (extra: Record<string, unknown>) => (await list(projection.id, extra)).items.map((row) => row.item_id);

    expect(await ids({ priority: "PRIORITY", month: "6", year: "2031" })).toEqual([items[0]!.id]);
    expect(await ids({ priority: "NON_PRIORITY", month: "6", year: "2031" })).toEqual([]);
    expect(await ids({ priority: "NON_PRIORITY", month: "7", year: "2031" })).toEqual([items[0]!.id]);
    expect(await ids({ priority: "PRIORITY", month: "7", year: "2031" })).toEqual([items[1]!.id]);
    const paged = await list(projection.id, { priority: "PRIORITY", month: "7", year: "2031", take: "1" });
    expect([paged.total, paged.items.map((row) => row.item_id)]).toEqual([1, [items[1]!.id]]);
    expect((await list(projection.id)).total).toBe(2);
  });

  test("the query schema refuses priority without month and year", () => {
    expect(QueryProdevRecommendationSchema.safeParse({ priority: "PRIORITY" }).success).toBe(false);
    expect(QueryProdevRecommendationSchema.safeParse({ priority: "PRIORITY", month: "6", year: "2031" }).success).toBe(true);
  });

  test("route: priority without month and year is a validation error and nothing is read; with the period it answers 200 with both fields", async () => {
    const { projection, items } = await seed(1);
    await wo(projection.id, items[0]!.id, 6, "PRIORITY");
    const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["prodev:read"], is_system: false, email: "prodev.priority@test.local" });
    const url = `/api/app/prodev/projections/${projection.id}/recommendation`;
    const call = (query: string) => app.request(`${url}?${query}`, { headers: { Authorization: `Bearer ${token}` } });

    const refused = await call("priority=PRIORITY");
    const accepted = await call("priority=PRIORITY&month=6&year=2031");

    // This route answers 422 for every query error (ADR 0026, `prodev.routes.test.ts`), so the missing period does too.
    expect(refused.status).toBe(422);
    expect(accepted.status).toBe(200);
    const data = ((await accepted.json()) as { data: { items: Array<{ work_orders: Array<{ work_order_priority: string; has_allocation: boolean }> }> } }).data;
    expect(data.items[0]!.work_orders[0]).toMatchObject({ work_order_priority: "PRIORITY", has_allocation: false });
  });

  test("D09: the list runs the same statements for one row and for many rows", async () => {
    const small = await seed(1);
    await wo(small.projection.id, small.items[0]!.id, 6, "PRIORITY");
    const large = await seed(4);
    for (const item of large.items) await wo(large.projection.id, item.id, 6, "PRIORITY");
    const supplier = await createSupplier("t29prodevb", "LOCAL");
    const heavy = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: large.items[0]!.id } });
    await createPoLine({ key: "t29prodevb", supplierId: supplier.id, currency: "IDR", itemId: large.items[0]!.id, allocations: [{ workOrderId: heavy.id, qty: 5 }] });

    const one = await traceStatements(() => list(small.projection.id, { priority: "PRIORITY", month: "6", year: "2031" }));
    const many = await traceStatements(() => list(large.projection.id, { priority: "PRIORITY", month: "6", year: "2031" }));

    expect([one.result.items.length, many.result.items.length]).toEqual([1, 4]);
    expect(countByStatement(many.statements)).toEqual(countByStatement(one.statements));
  });
});
