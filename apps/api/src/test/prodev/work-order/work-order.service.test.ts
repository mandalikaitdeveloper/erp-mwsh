import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import * as workOrderService from "../../../modules/application/prodev/work-order/work-order.service.js";
import {
  ResponseProdevWorkOrderDiscardSchema,
  ResponseProdevWorkOrderUpsertSchema,
} from "../../../modules/application/prodev/work-order/work-order.schema.js";
import { ACTOR, cleanupProdev, createRm, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createItemWorkOrder, createProdevWorkOrder, seedProjection } from "../prodev.seed.js";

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

// Most tests read the result only; the replay flag has its own tests below.
const upsert = async (...args: Parameters<typeof workOrderService.upsert>) => (await workOrderService.upsert(...args)).result;

const actor = () => ({ id: randomUUID(), email: ACTOR });

type Row = { rm_slug: string; quantity: number; month?: number; year?: number; expected_work_order_id?: number | null; expected_version?: number | null };
const upsertBody = (rows: Row[], key: string = randomUUID()) => ({
  idempotency_key: key,
  rows: rows.map((row) => ({
    rm_slug: row.rm_slug,
    month: row.month ?? LAUNCH.month,
    year: row.year ?? LAUNCH.year,
    quantity: row.quantity,
    expected_work_order_id: row.expected_work_order_id ?? null,
    expected_version: row.expected_version ?? null,
  })),
});

async function seed() {
  const rmA = await createRm("wo1");
  const rmB = await createRm("wo2");
  const { projection } = await seedProjection("Wo", [{ key: "WO1", bom: [{ rm: rmA, quantity: 1 }, { rm: rmB, quantity: 1 }] }]);
  return { rmA, rmB, projection };
}

const ordersOf = (projectionId: string) =>
  prisma.rMWorkOrder.findMany({ where: { prodev_projection_id: projectionId }, orderBy: [{ rm_id: "asc" }, { year: "asc" }, { month: "asc" }] });

describe("upsert", () => {
  test("AC8 data: creates DRAFT Prodev Work Orders in request order with a CREATED history row each", async () => {
    const { rmA, rmB, projection } = await seed();

    const result = ResponseProdevWorkOrderUpsertSchema.parse(await upsert(projection.id, upsertBody([
      { rm_slug: rmB.slug, quantity: 20 },
      { rm_slug: rmA.slug, quantity: 10.5, month: 7 },
    ]), actor()));

    expect(result.results.map((row) => [row.rm_slug, row.month, row.quantity, row.version, row.status, row.action])).toEqual([
      [rmB.slug, 6, 20, 1, "DRAFT", "CREATED"],
      [rmA.slug, 7, 10.5, 1, "DRAFT", "CREATED"],
    ]);
    const orders = await ordersOf(projection.id);
    expect(orders).toHaveLength(2);
    expect(orders.every((order) => order.prodev_projection_id === projection.id && order.status === "DRAFT" && order.created_by === ACTOR)).toBe(true);
    const history = await prisma.rMWorkOrderChange.findMany({ where: { work_order_id: { in: orders.map((order) => order.id) } } });
    expect(history.map((row) => row.type)).toEqual(["CREATED", "CREATED"]);
  });

  test("a Prodev Work Order lives next to the General one of the same RM and month (BR9)", async () => {
    const { rmA, projection } = await seed();
    const general = await prisma.rMWorkOrder.create({
      data: { rm_id: rmA.id, month: LAUNCH.month, year: LAUNCH.year, quantity: 5, created_by: ACTOR },
    });

    await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]), actor());

    expect(await prisma.rMWorkOrder.count({ where: { rm_id: rmA.id } })).toBe(2);
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: general.id } })).quantity)).toBe(5);
  });

  test("BR21: an item Work Order of the same month is not read or locked; the Prodev Work Order saves as before", async () => {
    const { rmA, projection } = await seed();
    const { order: itemOrder } = await createItemWorkOrder("upsert", 9);
    const [created] = (await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]), actor())).results;

    const result = await upsert(projection.id, upsertBody([
      { rm_slug: rmA.slug, quantity: 40, expected_work_order_id: created!.work_order_id, expected_version: created!.version },
    ]), actor());

    expect(result.results[0]).toMatchObject({ action: "UPDATED", version: 2, quantity: 40 });
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemOrder.id } })).toMatchObject({ rm_id: null, version: 1 });
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemOrder.id } })).quantity)).toBe(9);
    expect(await ordersOf(projection.id)).toHaveLength(1);
  });

  test("updates a DRAFT with its id and version: version +1 and a QUANTITY_UPDATED row with the before values", async () => {
    const { rmA, projection } = await seed();
    const [created] = (await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]), actor())).results;

    const result = await upsert(projection.id, upsertBody([
      { rm_slug: rmA.slug, quantity: 40, expected_work_order_id: created!.work_order_id, expected_version: created!.version },
    ]), actor());

    expect(result.results[0]).toMatchObject({ work_order_id: created!.work_order_id, version: 2, quantity: 40, action: "UPDATED" });
    const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: created!.work_order_id, type: "QUANTITY_UPDATED" } });
    expect(change.before).toMatchObject({ quantity: 10, version: 1 });
    expect(change.after).toMatchObject({ quantity: 40, version: 2 });
  });

  test("D12: a stale row returns STALE_VERSION and the whole batch writes nothing", async () => {
    const { rmA, rmB, projection } = await seed();
    const [created] = (await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]), actor())).results;

    await expect(upsert(projection.id, upsertBody([
      { rm_slug: rmB.slug, quantity: 7 },
      { rm_slug: rmA.slug, quantity: 40, expected_work_order_id: created!.work_order_id, expected_version: 9 },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(await ordersOf(projection.id)).toHaveLength(1);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(1);
  });

  test("a new row that meets an existing Work Order, or an expected row that is gone, returns STALE_VERSION", async () => {
    const { rmA, projection } = await seed();
    const [created] = (await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]), actor())).results;

    await expect(upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 11 }]), actor()))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    await expect(upsert(projection.id, upsertBody([
      { rm_slug: rmA.slug, quantity: 11, month: 9, expected_work_order_id: created!.work_order_id, expected_version: 1 },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
  });

  test("BR18: an APPROVED row returns 409 CONFLICT and keeps its quantity", async () => {
    const { rmA, projection } = await seed();
    const approved = await createProdevWorkOrder({ rmId: rmA.id, projectionId: projection.id, quantity: 10, status: "APPROVED" });

    await expect(upsert(projection.id, upsertBody([
      { rm_slug: rmA.slug, quantity: 99, expected_work_order_id: approved.id, expected_version: approved.version },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });

    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: approved.id } })).quantity)).toBe(10);
  });

  test("a Work Order of another Projection is never changed", async () => {
    const { rmA, projection } = await seed();
    const other = await seedProjection("Wo-other", [{ key: "WO9", bom: [{ rm: rmA, quantity: 1 }] }]);
    const foreign = await createProdevWorkOrder({ rmId: rmA.id, projectionId: other.projection.id, quantity: 3 });

    await expect(upsert(projection.id, upsertBody([
      { rm_slug: rmA.slug, quantity: 99, expected_work_order_id: foreign.id, expected_version: foreign.version },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: foreign.id } })).quantity)).toBe(3);
  });

  test("returns 404 for an unknown RM or Projection, and 409 for a FINISHED Projection (BR16)", async () => {
    const { rmA, projection } = await seed();

    await expect(upsert(projection.id, upsertBody([{ rm_slug: "prdv-missing", quantity: 1 }]), actor()))
      .rejects.toMatchObject({ statusCode: 404 });
    await expect(upsert(UNKNOWN_ID, upsertBody([{ rm_slug: rmA.slug, quantity: 1 }]), actor()))
      .rejects.toMatchObject({ statusCode: 404 });
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
    await expect(upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 1 }]), actor()))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(await ordersOf(projection.id)).toHaveLength(0);
  });
});

describe("idempotency (AC15, S11, BR18)", () => {
  test("a replay with the same key and payload returns the first result and writes nothing again", async () => {
    const { rmA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]);

    const first = await upsert(projection.id, body, who);
    const replay = await upsert(projection.id, body, who);

    expect(replay).toEqual(first);
    expect(await ordersOf(projection.id)).toHaveLength(1);
    expect(await prisma.rMWorkOrderChange.count({ where: { rm_id: rmA.id } })).toBe(1);
    const batch = await prisma.prodevWorkOrderBatch.findFirstOrThrow({ where: { projection_id: projection.id } });
    expect(batch.idempotency_scope).toBe(`PRODEV_WORK_ORDER_UPSERT:${who.id}`);
  });

  test("the replay runs before the Projection guard: it still returns the first result after the finish", async () => {
    const { rmA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]);
    const first = await upsert(projection.id, body, who);
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    expect(await upsert(projection.id, body, who)).toEqual(first);
    await expect(upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]), who))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  test("the same key with another payload returns 409 IDEMPOTENCY_CONFLICT", async () => {
    const { rmA, projection } = await seed();
    const who = actor();
    const key = randomUUID();
    await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }], key), who);

    await expect(upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 11 }], key), who))
      .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
  });

  test("another actor with the same key gets its own effect", async () => {
    const { rmA, rmB, projection } = await seed();
    const key = randomUUID();
    await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }], key), actor());

    const second = await upsert(projection.id, upsertBody([{ rm_slug: rmB.slug, quantity: 5 }], key), actor());

    expect(second.results[0]).toMatchObject({ rm_slug: rmB.slug, action: "CREATED" });
    expect(await ordersOf(projection.id)).toHaveLength(2);
  });

  test("two identical parallel requests make one effect and return the same result (T08)", async () => {
    const { rmA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]);

    const [one, two] = await Promise.all([
      upsert(projection.id, body, who),
      upsert(projection.id, body, who),
    ]);

    expect(one).toEqual(two);
    expect(await ordersOf(projection.id)).toHaveLength(1);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(1);
  });
});

describe("replayed flag (Fix A)", () => {
  test("is false for the first call and true for a replay and a replay after the finish", async () => {
    const { rmA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]);

    const first = await workOrderService.upsert(projection.id, body, who);
    const replay = await workOrderService.upsert(projection.id, body, who);
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
    const afterFinish = await workOrderService.upsert(projection.id, body, who);

    expect(first.replayed).toBe(false);
    expect(replay).toEqual({ result: first.result, replayed: true });
    expect(afterFinish.replayed).toBe(true);
  });

  test("two identical parallel requests: exactly one is not a replay", async () => {
    const { rmA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]);

    const outcomes = await Promise.all([workOrderService.upsert(projection.id, body, who), workOrderService.upsert(projection.id, body, who)]);

    expect(outcomes.filter((outcome) => !outcome.replayed)).toHaveLength(1);
  });
});

describe("RM outside the Projection (Fix B)", () => {
  test("a row for an RM in no member BOM and with no Prodev Work Order returns 400 and writes nothing", async () => {
    const { rmA, projection } = await seed();
    const outsider = await createRm("wo-out");

    await expect(upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }, { rm_slug: outsider.slug, quantity: 5 }]), actor()))
      .rejects.toMatchObject({ statusCode: 400 });

    expect(await ordersOf(projection.id)).toHaveLength(0);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(0);
    expect(await prisma.rMWorkOrderChange.count({ where: { rm_id: { in: [rmA.id, outsider.id] } } })).toBe(0);
  });

  test("an RM that left the BOM but still has a Prodev Work Order of the Projection is accepted", async () => {
    const { rmA, projection } = await seed();
    const created = await upsert(projection.id, upsertBody([{ rm_slug: rmA.slug, quantity: 10 }]), actor());
    await prisma.fGRecipeItem.deleteMany({ where: { rm_id: rmA.id } });

    const result = await upsert(projection.id, upsertBody([{
      rm_slug: rmA.slug, quantity: 12, expected_work_order_id: created.results[0]!.work_order_id, expected_version: created.results[0]!.version,
    }]), actor());

    expect(result.results[0]).toMatchObject({ action: "UPDATED", quantity: 12 });
  });

  test("a Prodev Work Order of another Projection does not open the RM", async () => {
    const { projection } = await seed();
    const outsider = await createRm("wo-out2");
    const { projection: other } = await seedProjection("Wo2", [{ key: "WO2", bom: [{ rm: outsider, quantity: 1 }] }]);
    await upsert(other.id, upsertBody([{ rm_slug: outsider.slug, quantity: 1 }]), actor());

    await expect(upsert(projection.id, upsertBody([{ rm_slug: outsider.slug, quantity: 5 }]), actor()))
      .rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("discard", () => {
  test("AC16: deletes a DRAFT, writes a RESET history row with the before values, and reports the ids", async () => {
    const { rmA, projection } = await seed();
    const draft = await createProdevWorkOrder({ rmId: rmA.id, projectionId: projection.id, quantity: 12 });

    const result = ResponseProdevWorkOrderDiscardSchema.parse(await workOrderService.discard(
      projection.id, { rows: [{ work_order_id: draft.id, expected_version: draft.version }] }, ACTOR,
    ));

    expect(result).toEqual({ discarded_count: 1, work_order_ids: [draft.id] });
    expect(await prisma.rMWorkOrder.count({ where: { id: draft.id } })).toBe(0);
    const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: draft.id } });
    expect(change).toMatchObject({ type: "RESET", rm_id: rmA.id, month: LAUNCH.month, year: LAUNCH.year, created_by: ACTOR });
    expect(change.before).toMatchObject({ quantity: 12, status: "DRAFT", version: 1 });
  });

  test("AC16: an APPROVED row returns 409 and nothing is deleted", async () => {
    const { rmA, rmB, projection } = await seed();
    const draft = await createProdevWorkOrder({ rmId: rmA.id, projectionId: projection.id, quantity: 12 });
    const approved = await createProdevWorkOrder({ rmId: rmB.id, projectionId: projection.id, quantity: 5, status: "APPROVED" });

    await expect(workOrderService.discard(projection.id, {
      rows: [{ work_order_id: draft.id, expected_version: 1 }, { work_order_id: approved.id, expected_version: 1 }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });

    expect(await ordersOf(projection.id)).toHaveLength(2);
    expect(await prisma.rMWorkOrderChange.count({ where: { rm_id: rmA.id } })).toBe(0);
  });

  test("a stale version returns STALE_VERSION", async () => {
    const { rmA, projection } = await seed();
    const draft = await createProdevWorkOrder({ rmId: rmA.id, projectionId: projection.id, quantity: 12 });

    await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 4 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(await ordersOf(projection.id)).toHaveLength(1);
  });

  test("returns 404 for an unknown id, a General Work Order, or another Projection's Work Order", async () => {
    const { rmA, projection } = await seed();
    const general = await prisma.rMWorkOrder.create({
      data: { rm_id: rmA.id, month: LAUNCH.month, year: LAUNCH.year, quantity: 5, created_by: ACTOR },
    });
    const other = await seedProjection("Wo-other2", [{ key: "WO8", bom: [{ rm: rmA, quantity: 1 }] }]);
    const foreign = await createProdevWorkOrder({ rmId: rmA.id, projectionId: other.projection.id, quantity: 3 });

    const { order: itemOrder } = await createItemWorkOrder("discard", 4);

    for (const id of [general.id, foreign.id, itemOrder.id, 987654321]) {
      await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: id, expected_version: 1 }] }, ACTOR))
        .rejects.toMatchObject({ statusCode: 404 });
    }
    await expect(workOrderService.discard(UNKNOWN_ID, { rows: [{ work_order_id: general.id, expected_version: 1 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(await prisma.rMWorkOrder.count({ where: { id: { in: [general.id, foreign.id, itemOrder.id] } } })).toBe(3);
  });

  test("BR16: refuses a FINISHED Projection with 409", async () => {
    const { rmA, projection } = await seed();
    const draft = await createProdevWorkOrder({ rmId: rmA.id, projectionId: projection.id, quantity: 12 });
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 1 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });
  });
});
