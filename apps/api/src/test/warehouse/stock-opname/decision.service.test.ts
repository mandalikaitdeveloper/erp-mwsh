import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { StockOpnameStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { postStockEntries } from "../../../lib/stock-ledger.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, month, systemActor, type Person } from "./fixtures.js";

// S12b: the old FG/RM posting of a LEGACY opname is gone, so this file keeps the decisions that post nothing: the approver
// rules, return, cancel, and the key check of S14. The ITEM post and approve have their own tests (item-opname.decision.test.ts).
// A LEGACY opname that tries to post answers 409 (stock-opname.legacy-history.test.ts).

const PREFIX = "sode";
const WH = "sode-wh-";
const all: WarehouseScope = { all: true };
const people = {} as Record<"pj" | "approver" | "other" | "both", Person>;
const ids = { wh: "", wh2: "", f1: "", f2: "", f3: "" };
const fgIds = () => [ids.f1, ids.f2, ids.f3];

async function clean() {
    await cleanupOpnames(WH);
    await prisma.stockMovement.deleteMany({ where: { location_id: { in: [ids.wh, ids.wh2] } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "SODE-" } } } });
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SODE-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.wh = (await prisma.warehouse.create({ data: { slug: `${WH}a`, name: "SODE A", type: ["FINISH_GOODS"] } })).id;
    ids.wh2 = (await prisma.warehouse.create({ data: { slug: `${WH}b`, name: "SODE B", type: ["FINISH_GOODS"] } })).id;
    ids.f1 = (await prisma.finishGood.create({ data: { code: "SODE-F1", slug: "sode-f1", name: "Satu" } })).id;
    ids.f2 = (await prisma.finishGood.create({ data: { code: "SODE-F2", slug: "sode-f2", name: "Dua" } })).id;
    ids.f3 = (await prisma.finishGood.create({ data: { code: "SODE-F3", slug: "sode-f3", name: "Tiga" } })).id;
    people.pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    people.approver = await createPerson(PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
    people.other = await createPerson(PREFIX, "other", ["warehouse:read", PERM.read, PERM.write]);
    people.both = await createPerson(PREFIX, "both", ["warehouse:read", PERM.read, PERM.write, PERM.approve]);
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SODE-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

type Row = [system: number, counted: number | null];
type Seed = { status?: StockOpnameStatus; rows: Row[]; period?: string; tolerance?: number; pjId?: string; round?: number; extraBalances?: Array<[number, string, number]> };

// An opname with its items, and the ledger balance of every item in November equal to its system quantity.
async function seed({ status = "COUNTED", rows, period = "2026-11", tolerance = 2, pjId = people.pj.id, round = 1, extraBalances = [] }: Seed) {
    const row = await createPlanRow({ warehouseId: ids.wh, pjId, status, period, tolerance, countRound: round });
    await prisma.stockOpnameItem.createMany({
        data: rows.map(([system, counted], index) => ({ stock_opname_id: row.id, entity_type: "FG" as const, entity_id: fgIds()[index]!, system_qty: system, counted_qty: counted })),
    });
    for (const [index, [system]] of rows.entries()) {
        if (system > 0) await prisma.fGStock.create({ data: { fg_id: fgIds()[index]!, location_id: ids.wh, stock_condition: "GOOD", period_month: month("2026-11"), qty: system } });
    }
    for (const [index, periodMonth, qty] of extraBalances) {
        await prisma.fGStock.create({ data: { fg_id: fgIds()[index]!, location_id: ids.wh, stock_condition: "GOOD", period_month: month(periodMonth), qty } });
    }
    return row;
}

const key = () => crypto.randomUUID();
const pj = () => actorOf(people.pj);
const approver = () => actorOf(people.approver);
const balance = async (fg: string, period: string) =>
    (await prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id: fg, location_id: ids.wh, stock_condition: "GOOD", period_month: month(period) } } }))?.qty ?? null;
const statusOf = async (id: string) => (await prisma.stockOpname.findUniqueOrThrow({ where: { id } })).status;
const outsidePost = (tx: Parameters<typeof postStockEntries>[0], fg: string, delta: number, period = "2026-11") => postStockEntries(tx, [
    { entity_type: "FG", entity_id: fg, location_id: ids.wh, stock_condition: "GOOD", period_month: month(period), delta },
], { posting_group_id: crypto.randomUUID(), actor: `${PREFIX}@test.local`, reason: "Outside posting" });

describe("post (BR17)", () => {
  test("answers 409 while the opname waits for approval and the PJ posts (AC25)", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [50, 50], [0, 0]] });

    await expect(decisionService.post(row.slug, { idempotency_key: key() }, pj(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    expect(await balance(ids.f1, "2026-11")).toBe(200);
  });
});

describe("approve (BR18, AB5)", () => {
  test("the PJ never approves its own opname, with the approve key or as a system position (AC26)", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]], pjId: people.both.id });

    await expect(decisionService.approve(row.slug, { idempotency_key: key() }, actorOf(people.both), all)).rejects.toMatchObject({ statusCode: 403 });
    expect(await statusOf(row.id)).toBe("WAITING_APPROVAL");
    await clean();
    const systemPj = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]], pjId: systemActor.id });
    await expect(decisionService.approve(systemPj.slug, { idempotency_key: key() }, systemActor, all)).rejects.toMatchObject({ statusCode: 403 });
    expect(await statusOf(systemPj.id)).toBe("WAITING_APPROVAL");
  });

  test("answers 403 without the approve key, 409 for another status, and 404 outside the scope", async () => {
    const counted = await seed({ rows: [[1, 1], [0, 0], [0, 0]] });

    await expect(decisionService.approve(counted.slug, { idempotency_key: key() }, approver(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    await expect(decisionService.approve(counted.slug, { idempotency_key: key() }, actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
    await expect(decisionService.approve(counted.slug, { idempotency_key: key() }, approver(), { all: false, slugs: [`${WH}b`] })).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("return (BR19)", () => {
  test("returns to counting with the note, the next round, and the freeze stays (AC28)", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]] });

    const result = await decisionService.returnToCounting(row.slug, { note: "Hitung ulang rak B" }, approver(), all);

    expect(result).toMatchObject({ status: "COUNTING", count_round: 2, decisions: [{ type: "RETURN", note: "Hitung ulang rak B", round: 1, decided_by: { id: people.approver.id } }] });
    // Round 2 shows the result to the PJ (A2).
    expect(result.summary.outside_count).toBe(1);
    await expect(prisma.$transaction((tx) => outsidePost(tx, ids.f2, 5))).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
  });

  test("the PJ counts again and finishes after a return", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]] });
    await decisionService.returnToCounting(row.slug, { note: "Cek ulang" }, approver(), all);
    const item = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: row.id, entity_id: ids.f1 } });
    await countService.saveCounts(row.slug, { items: [{ item_id: item.id, entity_type: "FG", counted_qty: 200 }] }, pj(), all);

    expect(await countService.finish(row.slug, pj(), all)).toMatchObject({ status: "COUNTED", count_round: 2 });
  });

  test("answers 403 for the PJ, 409 outside WAITING_APPROVAL, and 404 outside the scope", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]], pjId: people.both.id });

    await expect(decisionService.returnToCounting(row.slug, { note: "x" }, actorOf(people.both), all)).rejects.toMatchObject({ statusCode: 403 });
    await expect(decisionService.returnToCounting(row.slug, { note: "x" }, actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
    await expect(decisionService.returnToCounting(row.slug, { note: "x" }, approver(), { all: false, slugs: [`${WH}b`] })).rejects.toMatchObject({ statusCode: 404 });
    await prisma.stockOpname.update({ where: { id: row.id }, data: { status: "COUNTED" } });
    await expect(decisionService.returnToCounting(row.slug, { note: "x" }, approver(), all)).rejects.toMatchObject({ statusCode: 409 });
  });
});

// The token still holds the key, but the Role lost it: the decision reads the database (S14, L2).
async function withoutKey<T>(person: Person, key: string, run: () => Promise<T>): Promise<T> {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: person.id }, select: { role_id: true } });
  const role = await prisma.role.findUniqueOrThrow({ where: { id: account.role_id }, select: { permissions: true } });
  await prisma.role.update({ where: { id: account.role_id }, data: { permissions: role.permissions.filter((permission) => permission !== key) } });
  try {
    return await run();
  } finally {
    await prisma.role.update({ where: { id: account.role_id }, data: { permissions: role.permissions } });
  }
}

describe("decisions read the actor's key from the database (S14, L2)", () => {
  test("approve, return, and cancel of a started opname answer 403 when the Role lost the approve key", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]] });
    expect(approver().perms).toContain(PERM.approve);

    await withoutKey(people.approver, PERM.approve, async () => {
      await expect(decisionService.approve(row.slug, { idempotency_key: key() }, approver(), all)).rejects.toMatchObject({ statusCode: 403 });
      await expect(decisionService.returnToCounting(row.slug, { note: "x" }, approver(), all)).rejects.toMatchObject({ statusCode: 403 });
      await expect(decisionService.cancel(row.slug, { reason: "x" }, approver(), all)).rejects.toMatchObject({ statusCode: 403 });
    });

    expect(await statusOf(row.id)).toBe("WAITING_APPROVAL");
  });

  test("cancel of a plan answers 403 when the Role lost the write key", async () => {
    const row = await createPlanRow({ warehouseId: ids.wh, pjId: people.pj.id });

    await withoutKey(people.other, PERM.write, async () => {
      await expect(decisionService.cancel(row.slug, { reason: "x" }, actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
    });

    expect(await statusOf(row.id)).toBe("PLANNED");
  });

  test("a suspended Account answers 403 even with the key in its token", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]] });
    await prisma.account.update({ where: { id: people.approver.id }, data: { status: "SUSPENDED" } });
    try {
      await expect(decisionService.approve(row.slug, { idempotency_key: key() }, approver(), all)).rejects.toMatchObject({ statusCode: 403 });
    } finally {
      await prisma.account.update({ where: { id: people.approver.id }, data: { status: "ACTIVE" } });
    }
  });
});

describe("cancel (BR5, BR23)", () => {
  test("the PJ cancels a started opname with a reason: no balance changes and the freeze ends (AC32)", async () => {
    const row = await seed({ status: "COUNTING", rows: [[200, 196], [0, null], [0, null]] });

    const result = await decisionService.cancel(row.slug, { reason: "Salah gudang" }, pj(), all);

    expect(result).toMatchObject({ status: "CANCELLED", cancel_reason: "Salah gudang" });
    expect(result.cancelled_at).not.toBeNull();
    expect(await balance(ids.f1, "2026-11")).toBe(200);
    expect(await prisma.stockMovement.count({ where: { location_id: ids.wh } })).toBe(0);
    await expect(prisma.$transaction((tx) => outsidePost(tx, ids.f2, 5))).resolves.toBeDefined();
  });

  test("an approver cancels a waiting opname; a write-key holder who is not the PJ does not", async () => {
    const row = await seed({ status: "WAITING_APPROVAL", rows: [[200, 195], [0, 0], [0, 0]] });

    await expect(decisionService.cancel(row.slug, { reason: "x" }, actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
    await expect(decisionService.cancel(row.slug, { reason: "x" }, approver(), all)).resolves.toMatchObject({ status: "CANCELLED" });
  });

  test("a write-key holder cancels a plan before the start (BR5)", async () => {
    const row = await createPlanRow({ warehouseId: ids.wh, pjId: people.pj.id });

    await expect(decisionService.cancel(row.slug, { reason: "x" }, approver(), all)).rejects.toMatchObject({ statusCode: 403 });
    await expect(decisionService.cancel(row.slug, { reason: "Batal rencana" }, actorOf(people.other), all)).resolves.toMatchObject({ status: "CANCELLED" });
  });

  test("a posted or cancelled opname cannot be cancelled or edited (AC31)", async () => {
    const row = await seed({ status: "POSTED", rows: [[1, 1], [0, 0], [0, 0]] });
    const item = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: row.id } });

    await expect(decisionService.cancel(row.slug, { reason: "x" }, pj(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    await expect(countService.saveCounts(row.slug, { items: [{ item_id: item.id, entity_type: "FG", counted_qty: 5 }] }, pj(), all)).rejects.toMatchObject({ statusCode: 409 });
    const other = await createPlanRow({ warehouseId: ids.wh2, pjId: people.pj.id, status: "CANCELLED" });
    await expect(decisionService.cancel(other.slug, { reason: "x" }, pj(), all)).rejects.toMatchObject({ statusCode: 409 });
  });

  test("answers 404 outside the scope", async () => {
    const row = await seed({ status: "COUNTING", rows: [[1, null], [0, null], [0, null]] });

    await expect(decisionService.cancel(row.slug, { reason: "x" }, pj(), { all: false, slugs: [`${WH}b`] })).rejects.toMatchObject({ statusCode: 404 });
  });
});
