import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, lockWaiters, month, waitUntil, type Person } from "./fixtures.js";

const PREFIX = "sodr";
const WH = "sodr-wh-";
const all: WarehouseScope = { all: true };
const ids = { wh: "", fg: "" };
let pj: Person;
let approver: Person;

async function clean() {
    await cleanupOpnames(WH);
    await prisma.stockMovement.deleteMany({ where: { location_id: ids.wh } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "SODR-" } } } });
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SODR-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.wh = (await prisma.warehouse.create({ data: { slug: `${WH}a`, name: "SODR A", type: ["FINISH_GOODS"] } })).id;
    ids.fg = (await prisma.finishGood.create({ data: { code: "SODR-F1", slug: "sodr-f1", name: "Race" } })).id;
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    approver = await createPerson(PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SODR-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

// A COUNTED opname: FG system 100, counted 90, tolerance 20, with the November balance 100.
async function counted(status: "COUNTED" | "WAITING_APPROVAL" = "COUNTED") {
    const row = await createPlanRow({ warehouseId: ids.wh, pjId: pj.id, status, tolerance: 20 });
    await prisma.stockOpnameItem.create({ data: { stock_opname_id: row.id, entity_type: "FG", entity_id: ids.fg, system_qty: 100, counted_qty: 90 } });
    await prisma.fGStock.create({ data: { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: month("2026-11"), qty: 100 } });
    return row;
}

const balance = async () => (await prisma.fGStock.findFirstOrThrow({ where: { fg_id: ids.fg, location_id: ids.wh, period_month: month("2026-11") } })).qty;
const movementCount = () => prisma.stockMovement.count({ where: { location_id: ids.wh } });

describe("posting races (AB2)", () => {
  test("parallel identical posts move the balance once: one result, the rest replay", async () => {
    const row = await counted();
    const idempotency_key = crypto.randomUUID();

    const results = await Promise.all(Array.from({ length: 5 }, () => decisionService.post(row.slug, { idempotency_key }, actorOf(pj), all)));

    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(results.every((r) => r.status === "POSTED")).toBe(true);
    expect(await balance()).toBe(90);
    expect(await movementCount()).toBe(1);
  });

  test("parallel posts with different keys: one posts, the others get 409 and the balance moves once", async () => {
    const row = await counted();

    const results = await Promise.allSettled(Array.from({ length: 4 }, () => decisionService.post(row.slug, { idempotency_key: crypto.randomUUID() }, actorOf(pj), all)));

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const result of results.filter((r): r is PromiseRejectedResult => r.status === "rejected")) {
      expect(result.reason).toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    }
    expect(await balance()).toBe(90);
    expect(await movementCount()).toBe(1);
  });

  test("parallel identical approves move the balance once", async () => {
    const row = await counted("WAITING_APPROVAL");
    const idempotency_key = crypto.randomUUID();

    const results = await Promise.all(Array.from({ length: 4 }, () => decisionService.approve(row.slug, { idempotency_key }, actorOf(approver), all)));

    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await balance()).toBe(90);
    expect(await prisma.stockOpnameDecision.count({ where: { stock_opname_id: row.id, type: "APPROVE" } })).toBe(1);
  });

  test("a post and a cancel at the same time end in one consistent state", async () => {
    const row = await counted();

    const [posted, cancelled] = await Promise.allSettled([
      decisionService.post(row.slug, { idempotency_key: crypto.randomUUID() }, actorOf(pj), all),
      decisionService.cancel(row.slug, { reason: "Batal" }, actorOf(pj), all),
    ]);

    expect([posted.status, cancelled.status].filter((s) => s === "fulfilled")).toHaveLength(1);
    const status = (await prisma.stockOpname.findUniqueOrThrow({ where: { id: row.id } })).status;
    expect(status).toBe(posted.status === "fulfilled" ? "POSTED" : "CANCELLED");
    expect(await balance()).toBe(status === "POSTED" ? 90 : 100);
    expect(await movementCount()).toBe(status === "POSTED" ? 1 : 0);
  });

  test("a post waits behind the opname row lock and then replays the committed result (held-lock race)", async () => {
    const row = await counted();
    const idempotency_key = crypto.randomUUID();
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM stock_opnames WHERE id = ${row.id}::uuid FOR UPDATE`;
      locked();
      await released;
    }, { timeout: 20_000 });
    await lockTaken;

    const first = decisionService.post(row.slug, { idempotency_key }, actorOf(pj), all);
    const second = decisionService.post(row.slug, { idempotency_key }, actorOf(pj), all);
    await waitUntil(async () => (await lockWaiters()) >= 2);
    release();
    await holder;
    const results = await Promise.all([first, second]);

    expect(results.filter((r) => r.replayed)).toHaveLength(1);
    expect(await balance()).toBe(90);
  }, 30_000);
});
