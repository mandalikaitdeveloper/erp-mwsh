import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as countModule from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import {
    ResponseAddStockOpnameItemSchema, ResponseStockOpnameCorrectionListSchema, ResponseStockOpnameCorrectionsSchema,
    ResponseStockOpnameItemOptionSchema, ResponseStockOpnameItemSchema, ResponseStockOpnameSchema,
    type QueryStockOpnameCorrectionDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { cleanupItemStock, newItem, newWarehouse, postStock, trashItem } from "../stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, createPlanRow, systemActor, type Person } from "./fixtures.js";

// Counts, add item, and corrections of an ITEM opname (BR13, BR59; AC15, AC34, AC115). Real Postgres; stock enters through the
// ledger and the opname runs through the services. `ioct-gfg-sby` plays FG-type gfg-sby and `ioct-grm-prd` plays RM-type grm-prd.

const P = "ioct-";
const SBY = `${P}gfg-sby`;
const PRD = `${P}grm-prd`;
const all: WarehouseScope = { all: true };
// add item and corrections answer `{ result, document_number }` for the activity log; these tests read the result.
// The replay flag of the count save is asserted through `countModule.saveCountsWithReplay`.
const countService = {
    ...countModule,
    addItem: async (...args: Parameters<typeof countModule.addItem>) => (await countModule.addItem(...args)).result,
    correct: async (...args: Parameters<typeof countModule.correct>) => (await countModule.correct(...args)).result,
};
const ids = { sby: "", prd: "" };
let pj: Person;
let other: Person;

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(async () => {
    await cleanupRbacFixtures("ioct");
    await cleanup();
    pj = await createPerson("ioct", "pj", ["warehouse:read", PERM.read, PERM.write]);
    other = await createPerson("ioct", "other", ["warehouse:read", PERM.read, PERM.write]);
});

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures("ioct");
});

async function warehouses() {
    ids.sby = await newWarehouse({ slug: SBY, name: "IOCT Gudang SBY", types: ["FINISH_GOODS"] });
    ids.prd = await newWarehouse({ slug: PRD, name: "IOCT Gudang PRD", types: ["RAW_MATERIAL"] });
}

type Stock = { sku: string; type: "FG" | "RM"; qty: number };

/** Items with GOOD stock at SBY, a PLANNED ITEM opname owned by `pj`, then the real start. */
async function started(stocks: Stock[], tolerance = 0) {
    await warehouses();
    const lines = [];
    for (const stock of stocks) {
        const itemId = await newItem(stock.type, `${P}${stock.sku}`, `IOCT ${stock.sku}`);
        lines.push({ itemId, itemType: stock.type, delta: stock.qty });
    }
    await postStock(ids.sby, lines);
    const opname = await createItemOpnameRow({ warehouseId: ids.sby, pjId: pj.id, status: "PLANNED", tolerance });
    await countService.start(opname.slug, actorOf(pj), all);
    return opname;
}

const lineOf = (opnameId: string, sku: string) =>
    prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opnameId, item: { sku: `${P}${sku}` } } });
const rowsOf = async (opnameId: string) => {
    const rows = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opnameId }, include: { item: { select: { sku: true } } } });
    return Object.fromEntries(rows.map((row) => [(row.item?.sku ?? "?").slice(P.length), {
        system: Number(row.system_qty),
        counted: row.counted_qty === null ? null : Number(row.counted_qty),
        initial: row.initial_counted_qty === null ? null : Number(row.initial_counted_qty),
    }]));
};
const statusOf = async (opnameId: string) => (await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } })).status;
const correctionRows = (opnameId: string) => prisma.stockOpnameCountCorrection.findMany({ where: { stock_opname_id: opnameId }, orderBy: [{ created_at: "asc" }, { id: "asc" }] });
const key = () => crypto.randomUUID();

async function countLines(opname: { id: string; slug: string }, counts: Record<string, number>, actor = actorOf(pj), extra: { reason?: string; idempotency_key?: string } = {}) {
    const items = [];
    for (const [sku, counted_qty] of Object.entries(counts)) items.push({ line_id: (await lineOf(opname.id, sku)).id, counted_qty });
    return countService.saveCounts(opname.slug, { items, ...extra }, actor, all);
}

/** Start, count every line, and finish: the opname ends WAITING_APPROVAL or COUNTED. */
async function finished(stocks: Stock[], counts: Record<string, number>, tolerance = 0) {
    const opname = await started(stocks, tolerance);
    await countLines(opname, counts);
    const detail = await countService.finish(opname.slug, actorOf(pj), all);
    return { opname, detail };
}

const correct = async (opname: { id: string; slug: string }, counts: Record<string, number>, reason = "Hitung ulang rak A", idempotency_key = key(), actor = actorOf(pj)) => {
    const items = [];
    for (const [sku, counted_qty] of Object.entries(counts)) items.push({ line_id: (await lineOf(opname.id, sku)).id, counted_qty });
    return countService.correct(opname.slug, { idempotency_key, reason, items }, actor, all);
};

describe("ITEM finish keeps the initial count (BR59, AC115)", () => {
    test("stores initial_counted_qty on each line and decides the status from the tolerance", async () => {
        const { opname, detail } = await finished([{ sku: "a", type: "FG", qty: 10 }, { sku: "b", type: "FG", qty: 4 }], { a: 8, b: 4 }, 5);

        expect(ResponseStockOpnameSchema.safeParse(detail).success).toBe(true);
        expect(detail).toMatchObject({ status: "WAITING_APPROVAL", summary: { item_count: 2, counted_count: 2, outside_count: 1 } });
        expect(detail.finished_at).not.toBeNull();
        expect(await rowsOf(opname.id)).toEqual({ a: { system: 10, counted: 8, initial: 8 }, b: { system: 4, counted: 4, initial: 4 } });
        expect(await correctionRows(opname.id)).toHaveLength(0);
    });

    test("an opname without a difference finishes COUNTED", async () => {
        const { detail } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 10 });

        expect(detail.status).toBe("COUNTED");
    });

    test("an uncounted line answers 422 STOCK_OPNAME_UNCOUNTED with its SKU and stores nothing", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }, { sku: "b", type: "FG", qty: 4 }]);
        await countLines(opname, { a: 10 });

        await expect(countService.finish(opname.slug, actorOf(pj), all)).rejects.toMatchObject({
            statusCode: 422, code: "STOCK_OPNAME_UNCOUNTED", details: [{ path: ["items", `${P}b`] }],
        });

        expect((await rowsOf(opname.id)).a?.initial).toBeNull();
        expect(await statusOf(opname.id)).toBe("COUNTING");
    });

    test("a second finish after a return keeps the first initial count", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", count_round: 2 } });
        const returned = key();

        await countLines(opname, { a: 10 }, actorOf(pj), { reason: "Hitung ulang", idempotency_key: returned });
        const detail = await countService.finish(opname.slug, actorOf(pj), all);

        expect(detail.status).toBe("COUNTED");
        expect((await rowsOf(opname.id)).a).toEqual({ system: 10, counted: 10, initial: 8 });
    });
});

describe("ITEM count save (BR11, BR12, BR59)", () => {
    test("round 1 names lines by line_id, the last value wins, and no history is written", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }, { sku: "rm", type: "RM", qty: 3 }]);

        await countLines(opname, { a: 7, rm: 2.5 });
        const detail = await countLines(opname, { a: 9 });

        expect(ResponseStockOpnameSchema.safeParse(detail).success).toBe(true);
        expect(await rowsOf(opname.id)).toEqual({ a: { system: 10, counted: 9, initial: null }, rm: { system: 3, counted: 2.5, initial: null } });
        expect(await correctionRows(opname.id)).toHaveLength(0);
        const stored = await lineOf(opname.id, "a");
        expect(stored.counted_by_id).toBe(pj.id);
        expect(stored.counted_at).not.toBeNull();
    });

    test("refuses a fractional FG count, a line of another opname, and a mixed body with 422 and writes nothing (IDOR)", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        const foreign = await createItemOpnameRow({
            warehouseId: ids.prd, pjId: pj.id, lines: [{ itemId: await newItem("RM", `${P}x`, "IOCT X"), itemType: "RM", systemQty: 1 }],
        });
        const foreignLine = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: foreign.id } });
        const own = (await lineOf(opname.id, "a")).id;

        await expect(countService.saveCounts(opname.slug, { items: [{ line_id: own, counted_qty: 1.5 }] }, actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        await expect(countService.saveCounts(opname.slug, { items: [{ line_id: own, counted_qty: 3 }, { line_id: foreignLine.id, counted_qty: 9 }] }, actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 422, code: "STOCK_OPNAME_ITEM_UNKNOWN" });
        await expect(countService.saveCounts(opname.slug, { items: [{ item_id: crypto.randomUUID(), entity_type: "FG", counted_qty: 1 }] }, actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 422 });

        expect((await rowsOf(opname.id)).a?.counted).toBeNull();
        expect((await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: foreignLine.id } })).counted_qty).toBeNull();
    });

    test("a LEGACY opname refuses every count save with 409 (S12b)", async () => {
        const legacy = await createPlanRow({ warehouseId: (await newWarehouse({ slug: `${P}gfg-old`, name: "IOCT old", types: ["FINISH_GOODS"] })), pjId: pj.id, status: "COUNTING" });

        await expect(countService.saveCounts(legacy.slug, { items: [{ line_id: crypto.randomUUID(), counted_qty: 1 }] }, actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    });

    test("refuses a save outside COUNTING with 409 and a non-PJ with 403", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 10 });

        await expect(countLines(opname, { a: 5 })).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING" } });
        await expect(countLines(opname, { a: 5 }, actorOf(other))).rejects.toMatchObject({ statusCode: 403 });
    });

    describe("a returned round", () => {
        async function returned() {
            const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }, { sku: "b", type: "FG", qty: 4 }], { a: 8, b: 4 }, 5);
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", count_round: 2 } });
            return opname;
        }

        test("a changed counted line needs a reason and an idempotency key (422 on reason, then on key)", async () => {
            const opname = await returned();

            await expect(countLines(opname, { a: 10 })).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["reason"] }] });
            await expect(countLines(opname, { a: 10 }, actorOf(pj), { reason: "Hitung ulang" })).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["idempotency_key"] }] });

            expect((await rowsOf(opname.id)).a).toEqual({ system: 10, counted: 8, initial: 8 });
            expect(await correctionRows(opname.id)).toHaveLength(0);
        });

        test("writes one correction row for each changed counted line, keeps the initial count, and leaves the status COUNTING", async () => {
            const opname = await returned();
            const replayKey = key();

            await countLines(opname, { a: 10, b: 4 }, actorOf(pj), { reason: "Hitung ulang", idempotency_key: replayKey });

            expect(await rowsOf(opname.id)).toEqual({ a: { system: 10, counted: 10, initial: 8 }, b: { system: 4, counted: 4, initial: 4 } });
            const rows = await correctionRows(opname.id);
            expect(rows).toHaveLength(1);
            expect([Number(rows[0]?.before_qty), Number(rows[0]?.corrected_qty)]).toEqual([8, 10]);
            expect(rows[0]).toMatchObject({ reason: "Hitung ulang", actor_id: pj.id, idempotency_key: replayKey });
            expect(await statusOf(opname.id)).toBe("COUNTING");
        });

        test("a replay of the same save writes no second row, and the same key with another payload is 409 (T08)", async () => {
            const opname = await returned();
            const replayKey = key();
            await countLines(opname, { a: 10 }, actorOf(pj), { reason: "Hitung ulang", idempotency_key: replayKey });

            await countLines(opname, { a: 10 }, actorOf(pj), { reason: "Hitung ulang", idempotency_key: replayKey });
            await expect(countLines(opname, { a: 9 }, actorOf(pj), { reason: "Hitung ulang", idempotency_key: replayKey })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

            expect(await correctionRows(opname.id)).toHaveLength(1);
            expect((await rowsOf(opname.id)).a?.counted).toBe(10);
        });

        test("the service flags a replay of a stored correction key and no first save (be r1 B5-F1)", async () => {
            const opname = await returned();
            const body = { items: [{ line_id: (await lineOf(opname.id, "a")).id, counted_qty: 10 }], reason: "Hitung ulang", idempotency_key: key() };

            const first = await countModule.saveCountsWithReplay(opname.slug, body, actorOf(pj), all);
            const replay = await countModule.saveCountsWithReplay(opname.slug, body, actorOf(pj), all);

            expect([first.replayed, replay.replayed]).toEqual([false, true]);
            expect(replay.result.slug).toBe(first.result.slug);
        });

        test("an unchanged value needs no reason and writes no row", async () => {
            const opname = await returned();

            await countLines(opname, { a: 8 });

            expect(await correctionRows(opname.id)).toHaveLength(0);
        });
    });
});

describe("ITEM corrections (BR59, AC115)", () => {
    test("AC115: tolerance 5%, system 10 counted 8 → correct to 10: initial 8, count 10, log 8 → 10, status COUNTED", async () => {
        const { opname, detail } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        expect(detail.status).toBe("WAITING_APPROVAL");

        const result = await correct(opname, { a: 10 }, "Salah hitung rak A");

        expect(ResponseStockOpnameCorrectionsSchema.safeParse(result).success).toBe(true);
        expect(result).toMatchObject({ status: "COUNTED", replayed: false });
        expect(result.corrections).toHaveLength(1);
        expect(result.corrections[0]).toMatchObject({
            sku: `${P}a`, before_qty: 8, corrected_qty: 10, reason: "Salah hitung rak A", actor: { id: pj.id },
        });
        expect(await rowsOf(opname.id)).toEqual({ a: { system: 10, counted: 10, initial: 8 } });
        expect(await statusOf(opname.id)).toBe("COUNTED");
        const [row] = await correctionRows(opname.id);
        expect(row).toMatchObject({ actor_id: pj.id, actor_email: pj.email, reason: "Salah hitung rak A" });
        expect(row?.actor_name).not.toBe("");
        expect(row?.created_at).toBeInstanceOf(Date);
    });

    test("a correction outside the tolerance moves COUNTED back to WAITING_APPROVAL", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 10 }, 5);

        const result = await correct(opname, { a: 7 });

        expect(result.status).toBe("WAITING_APPROVAL");
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
    });

    test("several lines of one request share the reason and the key", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }, { sku: "b", type: "RM", qty: 4 }], { a: 8, b: 3 }, 5);
        const replayKey = key();

        const result = await correct(opname, { a: 10, b: 4.5 }, "Hitung ulang", replayKey);

        expect(result.corrections).toHaveLength(2);
        const rows = await correctionRows(opname.id);
        expect(new Set(rows.map((row) => row.idempotency_key))).toEqual(new Set([replayKey]));
        expect(new Set(rows.map((row) => row.reason))).toEqual(new Set(["Hitung ulang"]));
        expect(new Set(rows.map((row) => row.request_hash)).size).toBe(1);
    });

    test("an unchanged line, an unknown line, a repeated check, a fractional FG count: 422, all or nothing", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }, { sku: "b", type: "FG", qty: 4 }], { a: 8, b: 4 }, 5);
        const a = (await lineOf(opname.id, "a")).id;
        const b = (await lineOf(opname.id, "b")).id;
        const attempt = (items: Array<{ line_id: string; counted_qty: number }>) => countService.correct(opname.slug, { idempotency_key: key(), reason: "x", items }, actorOf(pj), all);

        await expect(attempt([{ line_id: a, counted_qty: 10 }, { line_id: b, counted_qty: 4 }])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["items", b] }] });
        await expect(attempt([{ line_id: a, counted_qty: 10 }, { line_id: crypto.randomUUID(), counted_qty: 1 }])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        await expect(attempt([{ line_id: a, counted_qty: 9.5 }])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });

        expect(await correctionRows(opname.id)).toHaveLength(0);
        expect(await rowsOf(opname.id)).toEqual({ a: { system: 10, counted: 8, initial: 8 }, b: { system: 4, counted: 4, initial: 4 } });
    });

    test("a line of another opname answers 422 and is never touched (IDOR)", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        const foreign = await createItemOpnameRow({
            warehouseId: ids.prd, pjId: pj.id, status: "COUNTED", finishedAt: new Date(),
            lines: [{ itemId: await newItem("RM", `${P}x`, "IOCT X"), itemType: "RM", systemQty: 1, countedQty: 1, initialCountedQty: 1 }],
        });
        const foreignLine = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: foreign.id } });

        await expect(countService.correct(opname.slug, { idempotency_key: key(), reason: "x", items: [{ line_id: foreignLine.id, counted_qty: 9 }] }, actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });

        expect(Number((await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: foreignLine.id } })).counted_qty)).toBe(1);
        expect(await prisma.stockOpnameCountCorrection.count({ where: { stock_opname_item_id: foreignLine.id } })).toBe(0);
    });

    test("refuses a status outside COUNTED and WAITING_APPROVAL (POSTED, COUNTING) with 409", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);

        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });
        await expect(correct(opname, { a: 10 })).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", count_round: 2 } });
        await expect(correct(opname, { a: 10 })).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });

        expect(await correctionRows(opname.id)).toHaveLength(0);
    });

    test("a LEGACY opname answers 409 STOCK_OPNAME_DOMAIN_INVALID, a non-PJ 403, and a Warehouse outside the scope 404", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        const legacy = await createPlanRow({ warehouseId: ids.prd, pjId: pj.id, status: "COUNTED" });
        const body = { idempotency_key: key(), reason: "x", items: [{ line_id: (await lineOf(opname.id, "a")).id, counted_qty: 10 }] };

        await expect(countService.correct(legacy.slug, body, actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_DOMAIN_INVALID" });
        await expect(countService.correct(opname.slug, body, actorOf(other), all)).rejects.toMatchObject({ statusCode: 403 });
        await expect(countService.correct(opname.slug, body, actorOf(pj), { all: false, slugs: [PRD] })).rejects.toMatchObject({ statusCode: 404 });
    });

    test("replay: the same key and payload return the stored rows with replayed true, also after the status changed (S11, L232)", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        const replayKey = key();
        const first = await correct(opname, { a: 10 }, "Hitung ulang", replayKey);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });

        const replay = await correct(opname, { a: 10 }, "Hitung ulang", replayKey);

        expect(replay).toMatchObject({ status: "POSTED", replayed: true });
        expect(replay.corrections.map((row) => row.id)).toEqual(first.corrections.map((row) => row.id));
        expect(await correctionRows(opname.id)).toHaveLength(1);
        expect((await rowsOf(opname.id)).a?.counted).toBe(10);
    });

    test("the same key with another payload or another actor is 409 IDEMPOTENCY_CONFLICT (T08)", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        const replayKey = key();
        await correct(opname, { a: 10 }, "Hitung ulang", replayKey);

        await expect(correct(opname, { a: 9 }, "Hitung ulang", replayKey)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(correct(opname, { a: 10 }, "Alasan lain", replayKey)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(correct(opname, { a: 10 }, "Hitung ulang", replayKey, systemActor)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        const second = await createItemOpnameRow({ warehouseId: ids.prd, pjId: pj.id, status: "COUNTED", finishedAt: new Date(), lines: [{ itemId: await newItem("RM", `${P}y`, "IOCT Y"), itemType: "RM", systemQty: 1, countedQty: 1, initialCountedQty: 1 }] });
        const secondLine = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: second.id } });
        await expect(countService.correct(second.slug, { idempotency_key: replayKey, reason: "Hitung ulang", items: [{ line_id: secondLine.id, counted_qty: 2 }] }, actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await correctionRows(opname.id)).toHaveLength(1);
    });

    test("two parallel identical requests give one effect and one replay (T08)", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        const replayKey = key();

        const results = await Promise.all([correct(opname, { a: 10 }, "Hitung ulang", replayKey), correct(opname, { a: 10 }, "Hitung ulang", replayKey)]);

        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(await correctionRows(opname.id)).toHaveLength(1);
    });
});

describe("ITEM add item (BR13; AC15, AC34)", () => {
    const addBody = (itemId: string, counted_qty: number, idempotency_key = key()) => ({ idempotency_key, item_id: itemId, counted_qty });
    const itemIdOf = async (sku: string) => (await prisma.item.findUniqueOrThrow({ where: { sku: `${P}${sku}` } })).id;

    test("AC34: PB10M-GG at 0 is added with count 20 after the finish: system 0, outside tolerance, initial 20, WAITING_APPROVAL", async () => {
        const { opname, detail } = await finished([{ sku: "pb10m-bl", type: "RM", qty: 500 }], { "pb10m-bl": 500 });
        expect(detail.status).toBe("COUNTED");
        const gg = await newItem("RM", `${P}pb10m-gg`, "IOCT PB10M-GG");

        const result = await countService.addItem(opname.slug, addBody(gg, 20), actorOf(pj), all);

        expect(ResponseAddStockOpnameItemSchema.safeParse(result).success).toBe(true);
        expect(result).toMatchObject({
            status: "WAITING_APPROVAL", replayed: false,
            item: { item_id: gg, item_type: "RM", sku: `${P}pb10m-gg`, counted_qty: 20, system_qty: 0, difference: 20, difference_pct: null, within_tolerance: false, initial_counted_qty: 20 },
        });
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
        expect((await rowsOf(opname.id))["pb10m-gg"]).toEqual({ system: 0, counted: 20, initial: 20 });
        const stored = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opname.id, item_id: gg } });
        expect(stored).toMatchObject({ stock_domain: "ITEM", item_type: "RM", counted_by_id: pj.id });
        expect(stored.add_idempotency_key).not.toBeNull();
        expect(stored.add_request_hash).not.toBeNull();
    });

    test("AC15: item C with no balance is added in the first count: system 0, initial null, the response is masked, and the finish sets the initial count", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 12 }]);
        const c = await newItem("RM", `${P}c`, "IOCT C");

        const result = await countService.addItem(opname.slug, addBody(c, 20), actorOf(pj), all);

        expect(result.status).toBe("COUNTING");
        expect(result.item).toMatchObject({ counted_qty: 20, system_qty: null, difference: null, difference_pct: null, within_tolerance: null, initial_counted_qty: null });
        expect((await rowsOf(opname.id)).c).toEqual({ system: 0, counted: 20, initial: null });
        await countLines(opname, { a: 12 });
        const detail = await countService.finish(opname.slug, actorOf(pj), all);
        expect(detail.status).toBe("WAITING_APPROVAL");
        expect((await rowsOf(opname.id)).c).toEqual({ system: 0, counted: 20, initial: 20 });
    });

    test("the system quantity is the GOOD on hand of the Warehouse at the moment of the add", async () => {
        await warehouses();
        const x = await newItem("RM", `${P}x`, "IOCT X");
        await postStock(ids.prd, [{ itemId: x, itemType: "RM", delta: 5 }, { itemId: x, itemType: "RM", condition: "REJECT", delta: 2 }]);
        const opname = await createItemOpnameRow({ warehouseId: ids.prd, pjId: pj.id, status: "COUNTED", finishedAt: new Date(), tolerance: 50 });

        const result = await countService.addItem(opname.slug, addBody(x, 5), actorOf(pj), all);

        expect(result.item).toMatchObject({ system_qty: 5, difference: 0, within_tolerance: true });
        expect(result.status).toBe("COUNTED");
    });

    test("an add inside the tolerance keeps COUNTED", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 10 });
        const zero = await newItem("FG", `${P}zero`, "IOCT ZERO");

        const result = await countService.addItem(opname.slug, addBody(zero, 0), actorOf(pj), all);

        expect(result).toMatchObject({ status: "COUNTED", item: { system_qty: 0, within_tolerance: true } });
    });

    test("an item that is a line already answers 409 STOCK_OPNAME_ITEM_EXISTS and writes nothing", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);

        await expect(countService.addItem(opname.slug, addBody(await itemIdOf("a"), 3), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_ITEM_EXISTS" });

        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } })).toBe(1);
    });

    test("an item in the trash answers 400 STOCK_OPNAME_ITEM_INVALID, and an unknown item 404", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        const trashed = await newItem("FG", `${P}trashed`, "IOCT TRASHED");
        await trashItem(trashed);

        await expect(countService.addItem(opname.slug, addBody(trashed, 1), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_ITEM_INVALID" });
        await expect(countService.addItem(opname.slug, addBody(crypto.randomUUID(), 1), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 404 });

        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } })).toBe(1);
    });

    test("an FG count with a fraction answers 422 on counted_qty, and an RM count keeps two decimals", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        const fg = await newItem("FG", `${P}fg2`, "IOCT FG2");
        const rm = await newItem("RM", `${P}rm2`, "IOCT RM2");

        await expect(countService.addItem(opname.slug, addBody(fg, 1.5), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["counted_qty"] }] });
        const added = await countService.addItem(opname.slug, addBody(rm, 1.25), actorOf(pj), all);

        expect(added.item.counted_qty).toBe(1.25);
    });

    test("refuses a status outside the count statuses with 409, a LEGACY opname with 409 DOMAIN_INVALID, a non-PJ with 403, and 404 outside the scope", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        const extra = await newItem("RM", `${P}extra`, "IOCT EXTRA");
        const legacy = await createPlanRow({ warehouseId: ids.prd, pjId: pj.id, status: "COUNTED" });

        await expect(countService.addItem(opname.slug, addBody(extra, 1), actorOf(other), all)).rejects.toMatchObject({ statusCode: 403 });
        await expect(countService.addItem(opname.slug, addBody(extra, 1), actorOf(pj), { all: false, slugs: [PRD] })).rejects.toMatchObject({ statusCode: 404 });
        await expect(countService.addItem(legacy.slug, addBody(extra, 1), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_DOMAIN_INVALID" });
        for (const status of ["POSTED", "CANCELLED"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await expect(countService.addItem(opname.slug, addBody(extra, 1), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
        }
        const planned = await createItemOpnameRow({ warehouseId: ids.prd, pjId: pj.id, status: "PLANNED" });
        await expect(countService.addItem(planned.slug, addBody(extra, 1), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    });

    test("replay: the same key and payload return the stored line with the current status and replayed true", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 10 });
        const gg = await newItem("RM", `${P}gg`, "IOCT GG");
        const replayKey = key();
        const first = await countService.addItem(opname.slug, addBody(gg, 20, replayKey), actorOf(pj), all);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });

        const replay = await countService.addItem(opname.slug, addBody(gg, 20, replayKey), actorOf(pj), all);

        expect(replay).toMatchObject({ status: "POSTED", replayed: true, item: { id: first.item.id, sku: `${P}gg`, counted_qty: 20 } });
        expect(ResponseStockOpnameItemSchema.safeParse(replay.item).success).toBe(true);
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } })).toBe(2);
    });

    test("the same key with another payload or actor is 409 IDEMPOTENCY_CONFLICT, and two parallel identical adds give one line (T08)", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 10 });
        const gg = await newItem("RM", `${P}gg`, "IOCT GG");
        const hh = await newItem("RM", `${P}hh`, "IOCT HH");
        const replayKey = key();
        await countService.addItem(opname.slug, addBody(gg, 20, replayKey), actorOf(pj), all);

        await expect(countService.addItem(opname.slug, addBody(gg, 21, replayKey), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(countService.addItem(opname.slug, addBody(hh, 20, replayKey), actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(countService.addItem(opname.slug, addBody(gg, 20, replayKey), systemActor, all)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        const parallelKey = key();
        const results = await Promise.all([
            countService.addItem(opname.slug, addBody(hh, 5, parallelKey), actorOf(pj), all),
            countService.addItem(opname.slug, addBody(hh, 5, parallelKey), actorOf(pj), all),
        ]);
        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id, item_id: hh } })).toBe(1);
    });

    test("a line added in a returned round stores the supplied count as its initial count", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 10 });
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", count_round: 2 } });
        const gg = await newItem("RM", `${P}gg`, "IOCT GG");

        const result = await countService.addItem(opname.slug, addBody(gg, 20), actorOf(pj), all);

        expect(result).toMatchObject({ status: "COUNTING", item: { system_qty: 0, initial_counted_qty: 20, within_tolerance: false } });
    });
});

describe("ITEM item options (BR13)", () => {
    async function seedOptions(status: "COUNTING" | "COUNTED", round = 1) {
        await warehouses();
        const a = await newItem("FG", `${P}a`, "IOCT Alpha");
        const b = await newItem("RM", `${P}b`, "IOCT Botol");
        await newItem("FG", `${P}c`, "IOCT Charlie");
        const trashed = await newItem("FG", `${P}d`, "IOCT Trashed");
        await postStock(ids.sby, [{ itemId: b, itemType: "RM", delta: 5 }]);
        await trashItem(trashed);
        return createItemOpnameRow({
            warehouseId: ids.sby, pjId: pj.id, status, countRound: round, finishedAt: round > 1 || status === "COUNTED" ? new Date() : null,
            lines: [{ itemId: a, itemType: "FG", systemQty: 1, countedQty: 1 }],
        });
    }
    const query = (over: { search?: string; take?: number } = {}) => ({ take: 25, ...over });

    test("lists active items that are not a line, both types, with the GOOD on hand as cutoff_good_qty", async () => {
        const opname = await seedOptions("COUNTED");

        const options = await countService.itemOptions(opname.slug, query({ search: P }), all);

        expect(options.every((option) => ResponseStockOpnameItemOptionSchema.safeParse(option).success)).toBe(true);
        expect(options.map((option) => [option.sku.slice(P.length), option.item_type, option.cutoff_good_qty])).toEqual([["b", "RM", 5], ["c", "FG", 0]]);
    });

    test("searches by SKU or name and honors take", async () => {
        const opname = await seedOptions("COUNTED");

        expect((await countService.itemOptions(opname.slug, query({ search: "charlie" }), all)).map((option) => option.sku)).toEqual([`${P}c`]);
        expect((await countService.itemOptions(opname.slug, query({ search: `${P}b` }), all)).map((option) => option.sku)).toEqual([`${P}b`]);
        expect((await countService.itemOptions(opname.slug, query({ search: `${P}`, take: 1 }), all))).toHaveLength(1);
        expect(await countService.itemOptions(opname.slug, query({ search: "%" }), all)).toEqual([]);
    });

    test("masks cutoff_good_qty while the result is hidden (L414) and shows it in a returned round", async () => {
        const hidden = await seedOptions("COUNTING");

        const first = await countService.itemOptions(hidden.slug, query({ search: P }), all);

        expect(first.map((option) => option.sku)).toEqual([`${P}b`, `${P}c`]);
        expect(first.every((option) => option.cutoff_good_qty === null)).toBe(true);
        await prisma.stockOpname.update({ where: { id: hidden.id }, data: { count_round: 2, finished_at: new Date() } });
        expect((await countService.itemOptions(hidden.slug, query({ search: P }), all)).map((option) => option.cutoff_good_qty)).toEqual([5, 0]);
    });

    test("refuses a LEGACY opname with 409 DOMAIN_INVALID, a PLANNED or POSTED one with 409, and 404 outside the scope", async () => {
        const opname = await seedOptions("COUNTED");
        const legacy = await createPlanRow({ warehouseId: ids.prd, pjId: pj.id, status: "COUNTED" });

        await expect(countService.itemOptions(legacy.slug, query(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_DOMAIN_INVALID" });
        await expect(countService.itemOptions(opname.slug, query(), { all: false, slugs: [PRD] })).rejects.toMatchObject({ statusCode: 404 });
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });
        await expect(countService.itemOptions(opname.slug, query(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    });
});

describe("ITEM correction history (BR59)", () => {
    const page = (over: Partial<QueryStockOpnameCorrectionDTO> = {}): QueryStockOpnameCorrectionDTO => ({ page: 1, take: 25, ...over });

    test("pages the rows newest first, reads the actor from the stored snapshot, and joins the SKU and name", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }, { sku: "b", type: "FG", qty: 4 }], { a: 8, b: 1 }, 5);
        await correct(opname, { a: 9 }, "Pertama");
        await correct(opname, { a: 10, b: 4 }, "Kedua");
        await prisma.stockOpnameCountCorrection.updateMany({ where: { stock_opname_id: opname.id }, data: { actor_name: "Nama Snapshot" } });

        const first = await countService.listCorrections(opname.slug, page({ take: 2 }), all);
        const second = await countService.listCorrections(opname.slug, page({ take: 2, page: 2 }), all);

        expect(ResponseStockOpnameCorrectionListSchema.safeParse(first).success).toBe(true);
        expect(first).toMatchObject({ total: 3, page: 1, take: 2 });
        expect(first.items.map((row) => row.reason)).toEqual(["Kedua", "Kedua"]);
        expect(second.items.map((row) => [row.reason, row.sku, row.name, row.before_qty, row.corrected_qty])).toEqual([["Pertama", `${P}a`, "IOCT a", 8, 9]]);
        expect(second.items[0]).toMatchObject({ actor: { id: pj.id, name: "Nama Snapshot" }, line_id: (await lineOf(opname.id, "a")).id });
        expect(await countService.listCorrections(opname.slug, page({ page: 9 }), all)).toMatchObject({ total: 3, items: [] });
    });

    test("answers an empty page while the result is hidden (L414)", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        await correct(opname, { a: 10 });
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", count_round: 1, finished_at: null } });

        expect(await countService.listCorrections(opname.slug, page(), all)).toMatchObject({ total: 0, items: [] });
    });

    test("refuses a LEGACY opname with 409 DOMAIN_INVALID and a Warehouse outside the scope with 404", async () => {
        const { opname } = await finished([{ sku: "a", type: "FG", qty: 10 }], { a: 8 }, 5);
        const legacy = await createPlanRow({ warehouseId: ids.prd, pjId: pj.id, status: "COUNTED" });

        await expect(countService.listCorrections(legacy.slug, page(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_DOMAIN_INVALID" });
        await expect(countService.listCorrections(opname.slug, page(), { all: false, slugs: [PRD] })).rejects.toMatchObject({ statusCode: 404 });
    });
});
