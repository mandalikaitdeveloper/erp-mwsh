import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { lockStockWarehouse, postStockEntries } from "../../../lib/stock-ledger.js";
import * as stockService from "../../../modules/application/inventory/fg/stock/stock.service.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, lockWaiters, month, waitUntil, type Person } from "./fixtures.js";

const PREFIX = "socr";
const WH = "socr-wh-";
const all: WarehouseScope = { all: true };
const NOV20 = new Date("2026-11-20T03:00:00.000Z");
const ids = { wh: "", wh2: "", fg: "" };
let pj: Person;

async function clean() {
    await cleanupOpnames(WH);
    await prisma.stockMovement.deleteMany({ where: { created_by: { startsWith: PREFIX } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "SOCR-" } } } });
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SOCR-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.wh = (await prisma.warehouse.create({ data: { slug: `${WH}a`, name: "SOCR A", type: ["FINISH_GOODS"] } })).id;
    ids.wh2 = (await prisma.warehouse.create({ data: { slug: `${WH}b`, name: "SOCR B", type: ["FINISH_GOODS"] } })).id;
    ids.fg = (await prisma.finishGood.create({ data: { code: "SOCR-F1", slug: "socr-f1", name: "Race FG" } })).id;
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SOCR-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

const plan = (extra: Partial<Parameters<typeof createPlanRow>[0]> = {}) => createPlanRow({ warehouseId: ids.wh, pjId: pj.id, ...extra });
const posting = (tx: Parameters<typeof postStockEntries>[0], delta: number) => postStockEntries(tx, [
    { entity_type: "FG", entity_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: month("2026-11"), delta },
], { posting_group_id: crypto.randomUUID(), actor: `${PREFIX}@test.local`, reason: "Race posting" });

describe("start races (BR6, AB3)", () => {
  test("two plans of one Warehouse start at the same time: one starts, the other gets 409 (AC8)", async () => {
    const a = await plan();
    const b = await plan();

    const results = await Promise.allSettled([
      countService.start(a.slug, actorOf(pj), all, NOV20),
      countService.start(b.slug, actorOf(pj), all, NOV20),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_ACTIVE_EXISTS" });
    expect(await prisma.stockOpname.count({ where: { warehouse_id: ids.wh, status: "COUNTING" } })).toBe(1);
    const loser = await prisma.stockOpname.findFirstOrThrow({ where: { warehouse_id: ids.wh, status: "PLANNED" } });
    expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: loser.id } })).toBe(0);
  });

  test("a posting that holds the Warehouse share lock commits before the snapshot and is in it (AB3)", async () => {
    const row = await plan();
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let posted!: () => void;
    const postingDone = new Promise<void>((resolve) => { posted = resolve; });
    const writer = prisma.$transaction(async (tx) => {
      await lockStockWarehouse(tx, ids.wh);
      await posting(tx, 30);
      posted();
      await released;
    }, { timeout: 20_000 });
    await postingDone;

    let settled = false;
    const starting = countService.start(row.slug, actorOf(pj), all, NOV20).finally(() => { settled = true; });
    await waitUntil(async () => (await lockWaiters()) >= 1);
    expect(settled).toBe(false);
    release();
    await writer;
    await starting;

    const item = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: row.id, entity_id: ids.fg } });
    expect(item.system_qty.toNumber()).toBe(30);
  }, 30_000);

  test("a posting that waits behind the start sees the active opname and gets 409 (AB3)", async () => {
    const row = await plan();
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
    // The start: Warehouse FOR NO KEY UPDATE, the active row, then commit after the writer waits.
    const starter = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${ids.wh} FOR NO KEY UPDATE`;
      await tx.stockOpname.update({ where: { id: row.id }, data: { status: "COUNTING", count_month: month("2026-11") } });
      locked();
      await released;
    }, { timeout: 20_000 });
    await lockTaken;

    const writer = prisma.$transaction(async (tx) => {
      await lockStockWarehouse(tx, ids.wh);
      return posting(tx, 5);
    }, { timeout: 20_000 }).then(() => null, (err: unknown) => err);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    release();
    await starter;

    expect(await writer).toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN", message: expect.stringContaining(row.document_number) });
    expect(await prisma.fGStock.count({ where: { fg_id: ids.fg, location_id: ids.wh } })).toBe(0);
  }, 30_000);
});

describe("freeze through a real caller (AC12)", () => {
  test("the FG adjust into the frozen Warehouse gets 409 with the opname number; another Warehouse still adjusts", async () => {
    const row = await plan();
    await countService.start(row.slug, actorOf(pj), all, NOV20);
    const actor = { id: pj.id, email: `${PREFIX}-pj@test.local` };
    const adjust = (location_slug: string) =>
      stockService.adjust({ fg_slug: "socr-f1", location_slug, mode: "IN", qty: 5, reason: "Freeze test", idempotency_key: crypto.randomUUID() }, actor);

    await expect(adjust(`${WH}a`)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN", message: expect.stringContaining(row.document_number) });
    await expect(adjust(`${WH}b`)).resolves.toMatchObject({ qty: 5 });
  });
});
