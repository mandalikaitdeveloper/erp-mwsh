import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { hashRequest } from "../../../lib/idempotency.js";
import * as workOrderService from "../../../modules/application/prodev/work-order/work-order.service.js";
import {
  ResponseProdevWorkOrderDiscardSchema,
  ResponseProdevWorkOrderUpsertSchema,
} from "../../../modules/application/prodev/work-order/work-order.schema.js";
import { ACTOR, PRDV, cleanupProdev, createFgItem, createRmItem, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection } from "../prodev.seed.js";
import { createLegacyFg, createLegacyRm, createLegacyWorkOrder } from "../../production/legacy-rows.fixture.js";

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

const WAIT_MS = 300;

// Most tests read the result only; the replay flag has its own tests below.
const upsert = async (...args: Parameters<typeof workOrderService.upsert>) => (await workOrderService.upsert(...args)).result;

const actor = () => ({ id: randomUUID(), email: ACTOR });

type Row = { item_id: string; quantity: number; month?: number; year?: number; expected_work_order_id?: number | null; expected_version?: number | null };
const rowsOf = (rows: Row[]) => rows.map((row) => ({
  item_id: row.item_id,
  month: row.month ?? LAUNCH.month,
  year: row.year ?? LAUNCH.year,
  quantity: row.quantity,
  expected_work_order_id: row.expected_work_order_id ?? null,
  expected_version: row.expected_version ?? null,
}));
const upsertBody = (rows: Row[], key: string = randomUUID()) => ({ idempotency_key: key, rows: rowsOf(rows) });

async function seed() {
  const itemA = await createRmItem("wo1");
  const itemB = await createRmItem("wo2");
  const { projection } = await seedProjection("Wo", [{ key: "WO1", bom: [{ component: itemA, quantity: 1 }, { component: itemB, quantity: 1 }] }]);
  return { itemA, itemB, projection };
}

const ordersOf = (projectionId: string) =>
  prisma.rMWorkOrder.findMany({ where: { prodev_projection_id: projectionId }, orderBy: [{ item_id: "asc" }, { year: "asc" }, { month: "asc" }] });

describe("upsert", () => {
  test("AC14: creates a DRAFT Prodev Work Order with item_id, PRODEV, the Projection id, and no rm_id, with a CREATED history row each", async () => {
    const { itemA, itemB, projection } = await seed();

    const result = ResponseProdevWorkOrderUpsertSchema.parse(await upsert(projection.id, upsertBody([
      { item_id: itemB.id, quantity: 20 },
      { item_id: itemA.id, quantity: 10.5, month: 7 },
    ]), actor()));

    expect(result.results.map((row) => [row.item_id, row.month, row.quantity, row.version, row.status, row.action])).toEqual([
      [itemB.id, 6, 20, 1, "DRAFT", "CREATED"],
      [itemA.id, 7, 10.5, 1, "DRAFT", "CREATED"],
    ]);
    const orders = await ordersOf(projection.id);
    expect(orders).toHaveLength(2);
    expect(orders.every((order) => order.source === "PRODEV" && order.prodev_projection_id === projection.id && order.rm_id === null)).toBe(true);
    expect(orders.every((order) => order.status === "DRAFT" && order.created_by === ACTOR && order.item_type === "RM")).toBe(true);
    const history = await prisma.rMWorkOrderChange.findMany({ where: { work_order_id: { in: orders.map((order) => order.id) } } });
    expect(history.map((row) => row.type)).toEqual(["CREATED", "CREATED"]);
    expect(history.every((row) => row.rm_id === null && row.item_id !== null && row.item_type === "RM")).toBe(true);
  });

  test("a Prodev Work Order lives next to the General one of the same item and month (BR11)", async () => {
    const { itemA, projection } = await seed();
    const general = await prisma.rMWorkOrder.create({
      data: { item_id: itemA.id, item_type: "RM", month: LAUNCH.month, year: LAUNCH.year, quantity: 5, created_by: ACTOR },
    });

    await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }]), actor());

    expect(await prisma.rMWorkOrder.count({ where: { item_id: itemA.id } })).toBe(2);
    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: general.id } })).quantity)).toBe(5);
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: general.id } })).toMatchObject({ source: "GENERAL", version: 1 });
  });

  test("the Prodev Work Order of an FG component that is bought saves with item_type FG", async () => {
    const bought = await createFgItem({ sku: `BOUGHT-${PRDV}`, name: `${PRDV} bought`, plan_purchase: true });
    const { projection } = await seedProjection("Wo-fg", [{ key: "WOFG", bom: [{ component: bought, quantity: 1 }] }]);

    await upsert(projection.id, upsertBody([{ item_id: bought.id, quantity: 4 }]), actor());

    expect((await ordersOf(projection.id))[0]).toMatchObject({ item_id: bought.id, item_type: "FG" });
  });

  test("updates a DRAFT with its id and version: version +1 and a QUANTITY_UPDATED row with the before values", async () => {
    const { itemA, projection } = await seed();
    const [created] = (await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }]), actor())).results;

    const result = await upsert(projection.id, upsertBody([
      { item_id: itemA.id, quantity: 40, expected_work_order_id: created!.work_order_id, expected_version: created!.version },
    ]), actor());

    expect(result.results[0]).toMatchObject({ work_order_id: created!.work_order_id, version: 2, quantity: 40, action: "UPDATED" });
    const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: created!.work_order_id, type: "QUANTITY_UPDATED" } });
    expect(change.before).toMatchObject({ quantity: 10, version: 1 });
    expect(change.after).toMatchObject({ quantity: 40, version: 2 });
    expect(change).toMatchObject({ item_id: itemA.id, rm_id: null });
  });

  test("D12: a stale row returns STALE_VERSION and the whole batch writes nothing", async () => {
    const { itemA, itemB, projection } = await seed();
    const [created] = (await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }]), actor())).results;

    await expect(upsert(projection.id, upsertBody([
      { item_id: itemB.id, quantity: 7 },
      { item_id: itemA.id, quantity: 40, expected_work_order_id: created!.work_order_id, expected_version: 9 },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(await ordersOf(projection.id)).toHaveLength(1);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(1);
  });

  test("a new row that meets an existing Work Order, or an expected row that is gone, returns STALE_VERSION", async () => {
    const { itemA, projection } = await seed();
    const [created] = (await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }]), actor())).results;

    await expect(upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 11 }]), actor()))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    await expect(upsert(projection.id, upsertBody([
      { item_id: itemA.id, quantity: 11, month: 9, expected_work_order_id: created!.work_order_id, expected_version: 1 },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
  });

  test("BR11: an APPROVED row returns 409 CONFLICT and keeps its quantity", async () => {
    const { itemA, projection } = await seed();
    const approved = await createProdevWorkOrder({ itemId: itemA.id, projectionId: projection.id, quantity: 10, status: "APPROVED" });

    await expect(upsert(projection.id, upsertBody([
      { item_id: itemA.id, quantity: 99, expected_work_order_id: approved.id, expected_version: approved.version },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });

    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: approved.id } })).quantity)).toBe(10);
  });

  test("a Work Order of another Projection is never changed", async () => {
    const { itemA, projection } = await seed();
    const other = await seedProjection("Wo-other", [{ key: "WO9", bom: [{ component: itemA, quantity: 1 }] }]);
    const foreign = await createProdevWorkOrder({ itemId: itemA.id, projectionId: other.projection.id, quantity: 3 });

    await expect(upsert(projection.id, upsertBody([
      { item_id: itemA.id, quantity: 99, expected_work_order_id: foreign.id, expected_version: foreign.version },
    ]), actor())).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(Number((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: foreign.id } })).quantity)).toBe(3);
  });

  test("returns 404 for an unknown item or Projection, and 409 for a FINISHED Projection (BR15)", async () => {
    const { itemA, projection } = await seed();

    await expect(upsert(projection.id, upsertBody([{ item_id: UNKNOWN_ID, quantity: 1 }]), actor()))
      .rejects.toMatchObject({ statusCode: 404 });
    await expect(upsert(UNKNOWN_ID, upsertBody([{ item_id: itemA.id, quantity: 1 }]), actor()))
      .rejects.toMatchObject({ statusCode: 404 });
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
    await expect(upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 1 }]), actor()))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(await ordersOf(projection.id)).toHaveLength(0);
  });

  test("AC28: an old Projection (fg_id members only) returns 404 and writes nothing", async () => {
    const { itemA } = await seed();
    const group = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old Wo`, name_key: `${PRDV} OLD WO`, created_by: ACTOR } });
    const reference = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old Wo Ref`, name_key: `${PRDV} OLD WO REF`, created_by: ACTOR } });
    const fg = await createLegacyFg("OLDWO", { status: "NEW_LAUNCHING" });
    const old = await prisma.prodevProjection.create({
      data: {
        forecast_group_id: group.id, reference_group_id: reference.id, launch_month: LAUNCH.month, launch_year: LAUNCH.year, horizon: 3, created_by: ACTOR,
        members: { create: { fg_id: fg.id, reference_fg_id: fg.id } },
      },
    });

    await expect(upsert(old.id, upsertBody([{ item_id: itemA.id, quantity: 1 }]), actor())).rejects.toMatchObject({ statusCode: 404 });
    await expect(workOrderService.discard(old.id, { rows: [{ work_order_id: 1, expected_version: 1 }] }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });

    expect(await ordersOf(old.id)).toHaveLength(0);
  });
});

describe("idempotency (AB3, S11, BR11)", () => {
  test("a replay with the same key and payload returns the first result and writes nothing again", async () => {
    const { itemA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ item_id: itemA.id, quantity: 10 }]);

    const first = await upsert(projection.id, body, who);
    const replay = await upsert(projection.id, body, who);

    expect(replay).toEqual(first);
    expect(await ordersOf(projection.id)).toHaveLength(1);
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemA.id } })).toBe(1);
    const batch = await prisma.prodevWorkOrderBatch.findFirstOrThrow({ where: { projection_id: projection.id } });
    expect(batch.idempotency_scope).toBe(`PRODEV_WORK_ORDER_UPSERT:${who.id}`);
  });

  test("the replay runs before the Projection guard: it still returns the first result after the finish", async () => {
    const { itemA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ item_id: itemA.id, quantity: 10 }]);
    const first = await upsert(projection.id, body, who);
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    expect(await upsert(projection.id, body, who)).toEqual(first);
    await expect(upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }]), who))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  test("the same key with another payload returns 409 IDEMPOTENCY_CONFLICT", async () => {
    const { itemA, projection } = await seed();
    const who = actor();
    const key = randomUUID();
    await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }], key), who);

    await expect(upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 11 }], key), who))
      .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
  });

  test("another actor with the same key gets its own effect", async () => {
    const { itemA, itemB, projection } = await seed();
    const key = randomUUID();
    await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }], key), actor());

    const second = await upsert(projection.id, upsertBody([{ item_id: itemB.id, quantity: 5 }], key), actor());

    expect(second.results[0]).toMatchObject({ item_id: itemB.id, action: "CREATED" });
    expect(await ordersOf(projection.id)).toHaveLength(2);
  });

  test("two identical parallel requests make one effect and return the same result (T08)", async () => {
    const { itemA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ item_id: itemA.id, quantity: 10 }]);

    const [one, two] = await Promise.all([
      upsert(projection.id, body, who),
      upsert(projection.id, body, who),
    ]);

    expect(one).toEqual(two);
    expect(await ordersOf(projection.id)).toHaveLength(1);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(1);
  });

  // N7 (rule 11): the first request holds the idempotency key (its batch row is written, not committed). The same request waits on
  // that unique key, then returns the stored first result and writes no second Work Order.
  test("N7: a request whose key is held by an uncommitted identical request waits, then replays the first result", async () => {
    const { itemA, projection } = await seed();
    const who = actor();
    const key = randomUUID();
    const body = upsertBody([{ item_id: itemA.id, quantity: 10 }], key);
    const stored = {
      results: [{ item_id: itemA.id, month: LAUNCH.month, year: LAUNCH.year, work_order_id: 123456, version: 1, status: "DRAFT" as const, quantity: 10, action: "CREATED" as const }],
    };
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let held!: () => void;
    const heldSignal = new Promise<void>((resolve) => { held = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.prodevWorkOrderBatch.create({
        data: {
          projection_id: projection.id,
          idempotency_scope: `PRODEV_WORK_ORDER_UPSERT:${who.id}`,
          idempotency_key: key,
          request_hash: hashRequest({ projection_id: projection.id, rows: rowsOf([{ item_id: itemA.id, quantity: 10 }]) }),
          result: stored,
          created_by: ACTOR,
        },
      });
      held();
      await released;
    }, { maxWait: 10_000, timeout: 30_000 });
    await heldSignal;

    const outcome = workOrderService.upsert(projection.id, body, who).then((value) => value, (error: { statusCode?: number }) => `failed:${error.statusCode ?? "?"}`);
    try {
      expect(await Promise.race([outcome, Bun.sleep(WAIT_MS).then(() => "blocked")])).toBe("blocked");
    } finally {
      release();
      await holder;
    }

    expect(await outcome).toEqual({ result: stored, replayed: true });
    expect(await ordersOf(projection.id)).toHaveLength(0);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(1);
  });
});

describe("replayed flag (Fix A)", () => {
  test("is false for the first call and true for a replay and a replay after the finish", async () => {
    const { itemA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ item_id: itemA.id, quantity: 10 }]);

    const first = await workOrderService.upsert(projection.id, body, who);
    const replay = await workOrderService.upsert(projection.id, body, who);
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
    const afterFinish = await workOrderService.upsert(projection.id, body, who);

    expect(first.replayed).toBe(false);
    expect(replay).toEqual({ result: first.result, replayed: true });
    expect(afterFinish.replayed).toBe(true);
  });

  test("two identical parallel requests: exactly one is not a replay", async () => {
    const { itemA, projection } = await seed();
    const who = actor();
    const body = upsertBody([{ item_id: itemA.id, quantity: 10 }]);

    const outcomes = await Promise.all([workOrderService.upsert(projection.id, body, who), workOrderService.upsert(projection.id, body, who)]);

    expect(outcomes.filter((outcome) => !outcome.replayed)).toHaveLength(1);
  });
});

describe("item outside the Projection (Fix B)", () => {
  test("a row for an item in no member recipe and with no Prodev Work Order returns 400 and writes nothing", async () => {
    const { itemA, projection } = await seed();
    const outsider = await createRmItem("wo-out");

    await expect(upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }, { item_id: outsider.id, quantity: 5 }]), actor()))
      .rejects.toMatchObject({ statusCode: 400 });

    expect(await ordersOf(projection.id)).toHaveLength(0);
    expect(await prisma.prodevWorkOrderBatch.count({ where: { projection_id: projection.id } })).toBe(0);
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: { in: [itemA.id, outsider.id] } } })).toBe(0);
  });

  test("an item that left the recipe but still has a Prodev Work Order of the Projection is accepted", async () => {
    const { itemA, projection } = await seed();
    const created = await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }]), actor());
    await prisma.productionRecipeLine.deleteMany({ where: { component_item_id: itemA.id } });

    const result = await upsert(projection.id, upsertBody([{
      item_id: itemA.id, quantity: 12, expected_work_order_id: created.results[0]!.work_order_id, expected_version: created.results[0]!.version,
    }]), actor());

    expect(result.results[0]).toMatchObject({ action: "UPDATED", quantity: 12 });
  });

  test("a Prodev Work Order of another Projection does not open the item", async () => {
    const { projection } = await seed();
    const outsider = await createRmItem("wo-out2");
    const { projection: other } = await seedProjection("Wo2", [{ key: "WO2", bom: [{ component: outsider, quantity: 1 }] }]);
    await upsert(other.id, upsertBody([{ item_id: outsider.id, quantity: 1 }]), actor());

    await expect(upsert(projection.id, upsertBody([{ item_id: outsider.id, quantity: 5 }]), actor()))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  test("an old rm_id Work Order of the Projection does not open or hide an item, and an FG component that is not bought is refused", async () => {
    const { itemA, projection } = await seed();
    // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
    const oldRm = await createLegacyRm("old-wo");
    await createLegacyWorkOrder(oldRm.id, 9, { month: LAUNCH.month, year: LAUNCH.year, source: "PRODEV", projectionId: projection.id });
    const notBought = await createFgItem({ sku: `NOTBUY-${PRDV}`, name: `${PRDV} not bought`, plan_purchase: false });

    await expect(upsert(projection.id, upsertBody([{ item_id: notBought.id, quantity: 1 }]), actor())).rejects.toMatchObject({ statusCode: 404 });
    const created = await upsert(projection.id, upsertBody([{ item_id: itemA.id, quantity: 10 }]), actor());

    expect(created.results[0]).toMatchObject({ item_id: itemA.id, action: "CREATED" });
  });
});

describe("discard", () => {
  test("AC14: deletes a DRAFT, writes a RESET history row with the before values and the item key, and reports the ids", async () => {
    const { itemA, projection } = await seed();
    const draft = await createProdevWorkOrder({ itemId: itemA.id, projectionId: projection.id, quantity: 12 });

    const result = ResponseProdevWorkOrderDiscardSchema.parse(await workOrderService.discard(
      projection.id, { rows: [{ work_order_id: draft.id, expected_version: draft.version }] }, ACTOR,
    ));

    expect(result).toEqual({ discarded_count: 1, work_order_ids: [draft.id] });
    expect(await prisma.rMWorkOrder.count({ where: { id: draft.id } })).toBe(0);
    const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: draft.id } });
    expect(change).toMatchObject({ type: "RESET", item_id: itemA.id, item_type: "RM", rm_id: null, month: LAUNCH.month, year: LAUNCH.year, created_by: ACTOR });
    expect(change.before).toMatchObject({ quantity: 12, status: "DRAFT", version: 1 });
  });

  test("an APPROVED row returns 409 and nothing is deleted", async () => {
    const { itemA, itemB, projection } = await seed();
    const draft = await createProdevWorkOrder({ itemId: itemA.id, projectionId: projection.id, quantity: 12 });
    const approved = await createProdevWorkOrder({ itemId: itemB.id, projectionId: projection.id, quantity: 5, status: "APPROVED" });

    await expect(workOrderService.discard(projection.id, {
      rows: [{ work_order_id: draft.id, expected_version: 1 }, { work_order_id: approved.id, expected_version: 1 }],
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });

    expect(await ordersOf(projection.id)).toHaveLength(2);
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemA.id } })).toBe(0);
  });

  test("a stale version returns STALE_VERSION", async () => {
    const { itemA, projection } = await seed();
    const draft = await createProdevWorkOrder({ itemId: itemA.id, projectionId: projection.id, quantity: 12 });

    await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 4 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    expect(await ordersOf(projection.id)).toHaveLength(1);
  });

  test("returns 404 for an unknown id, a General Work Order, another Projection's Work Order, or an old rm_id Work Order", async () => {
    const { itemA, projection } = await seed();
    const general = await prisma.rMWorkOrder.create({
      data: { item_id: itemA.id, item_type: "RM", month: LAUNCH.month, year: LAUNCH.year, quantity: 5, created_by: ACTOR },
    });
    const other = await seedProjection("Wo-other2", [{ key: "WO8", bom: [{ component: itemA, quantity: 1 }] }]);
    const foreign = await createProdevWorkOrder({ itemId: itemA.id, projectionId: other.projection.id, quantity: 3 });
    const oldRm = await createLegacyRm("old-wo2");
    const old = await createLegacyWorkOrder(oldRm.id, 4, { month: LAUNCH.month, year: LAUNCH.year, source: "PRODEV", projectionId: projection.id });

    for (const id of [general.id, foreign.id, old.id, 987654321]) {
      await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: id, expected_version: 1 }] }, ACTOR))
        .rejects.toMatchObject({ statusCode: 404 });
    }
    await expect(workOrderService.discard(UNKNOWN_ID, { rows: [{ work_order_id: general.id, expected_version: 1 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(await prisma.rMWorkOrder.count({ where: { id: { in: [general.id, foreign.id, old.id] } } })).toBe(3);
  });

  test("BR15: refuses a FINISHED Projection with 409", async () => {
    const { itemA, projection } = await seed();
    const draft = await createProdevWorkOrder({ itemId: itemA.id, projectionId: projection.id, quantity: 12 });
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 1 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409 });
  });
});
