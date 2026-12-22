import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test, setSystemTime } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { postStockDocument } from "../../../modules/integration/stock-document/stock-document.service.js";
import {
    ISD, SEED_QTY, type IsdFixture, balanceQty, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture,
    itemMovementsOf, rawStockDocument, seedStock, stockDocument, stockLine,
    FIXED_NOW,
} from "./stock-document.fixture.js";
import { RequestIntegrationStockDocumentSchema } from "../../../modules/integration/stock-document/stock-document.schema.js";
import { holdLock, waitForLockWaiters, waitUntil, lockWaiters } from "../../fixtures/race.js";
import { createLegacyStockMovement, removeLegacyStockMovements } from "../../fixtures/legacy-rows.js";

// POST /stock-documents on the item stock ledger (S11 BR10–BR15). Every test starts from GOOD 20 of FG1–FG4 at both outlets (seedStock).
// The cases of BR13 (sign per kind, occurred_at window, outlet check) stay from plan 2; the cases that depended on the old month ledger
// are replaced by the item ledger rules (ID7–ID11): a negative result is refused, a trashed FG is 422, the movement time is the posting time.

let fx: IsdFixture;
const item = (code: string) => fx.fgIds.get(code)!;
const [FG1, FG2, FG3] = ISD.fg;
const good = (code: string, outletId?: string) => balanceQty(item(code), outletId ?? fx.outletId, "GOOD");
const ret = (code: string) => balanceQty(item(code), fx.outletId, "RETURN");

beforeAll(async () => {
    setSystemTime(FIXED_NOW);
    fx = await createStockDocumentFixture();
});
beforeEach(async () => {
    await cleanupStockDocumentRows();
    await seedStock(fx);
});
afterEach(cleanupStockDocumentRows);
afterAll(async () => {
    setSystemTime();
    await cleanupStockDocumentFixture();
});

const post = (body = stockDocument(), client = fx.client) => postStockDocument(client, body);
const headersOf = (documentId: string) => prisma.integrationStockDocument.count({ where: { document_id: documentId, client_id: fx.client.id } });

describe("postStockDocument — apply (AC16, AC17, BR11)", () => {
    test("AC16: a sale posts one OUT item movement with the kind, the POS id, and the server actor at the outlet", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -2)] });

        const result = await post(body);

        expect(result).toEqual({ document_id: body.document_id, status: "applied", movement_ids: [body.lines[0]!.movement_id] });
        const [movement] = await itemMovementsOf(fx.client.id, [body.lines[0]!.movement_id]);
        expect(movement).toMatchObject({
            item_id: item(FG1), item_type: "FG", outlet_id: fx.outletId, warehouse_id: null, stock_condition: "GOOD", movement_type: "OUT",
            reason: "sale", idempotency_scope: `integration:${fx.client.id}`, idempotency_key: body.lines[0]!.movement_id,
            actor: `integration:${fx.client.code}`, condition_document_id: null, stock_transfer_id: null, sales_import_id: null,
        });
        expect(Number(movement!.qty)).toBe(2);
        expect([Number(movement!.qty_before), Number(movement!.qty_after)]).toEqual([SEED_QTY, SEED_QTY - 2]);
        expect(await good(FG1)).toBe(SEED_QTY - 2);
    });

    test("AC17: a refund posts RETURN in and leaves GOOD unchanged; every other kind posts GOOD", async () => {
        await post(stockDocument({ kind: "refund", lines: [stockLine(FG1, 1)] }));
        await post(stockDocument({ kind: "receipt", lines: [stockLine(FG2, 3)] }));

        expect(await ret(FG1)).toBe(1);
        expect(await good(FG1)).toBe(SEED_QTY);
        expect(await ret(FG2)).toBeNull();
        expect(await good(FG2)).toBe(SEED_QTY + 3);
    });

    test("the header stores the sent information and the server-set period and posting group; the movement time is the posting time (ID11)", async () => {
        const body = RequestIntegrationStockDocumentSchema.parse(rawStockDocument({
            created_by: "attacker", period_month: "2020-01-01",
            part: { index: 1, count: 2 }, source: { system: "pos", brand: "mandalika" },
            ref: { type: "order", id: "ord-1", number: "KMG-1" }, tenders: [{ method: "qris", amount: 25000 }], customer_ref: "cust-1",
            recorded_at: "2026-11-02T03:00:05Z",
        }));
        const before = Date.now();

        await post(body);

        const header = await prisma.integrationStockDocument.findFirstOrThrow({ where: { document_id: body.document_id } });
        expect(header).toMatchObject({
            client_id: fx.client.id, kind: "sale", outlet_id: fx.outletId, period_month: new Date("2026-11-01T00:00:00.000Z"),
            ref_type: "order", ref_id: "ord-1", ref_number: "KMG-1", part_index: 1, part_count: 2, customer_ref: "cust-1",
            source: { system: "pos", brand: "mandalika" }, tenders: [{ method: "qris", amount: 25000 }], lines: body.lines,
        });
        expect(header.occurred_at.toISOString()).toBe("2026-11-02T03:00:00.000Z");
        expect(header.recorded_at?.toISOString()).toBe("2026-11-02T03:00:05.000Z");
        expect(header.request_hash).toMatch(/^[0-9a-f]{64}$/);
        const [movement] = await itemMovementsOf(fx.client.id, [body.lines[0]!.movement_id]);
        // occurred_at (2026-11-02) is information only: the movement carries the database clock of the posting.
        expect(movement!.created_at.getTime()).toBeGreaterThanOrEqual(before - 5_000);
    });

    test("occurred_at in another month still moves the one live balance, with no month key (ID11)", async () => {
        await post(stockDocument({ kind: "receipt", occurred_at: "2026-10-31T18:00:00Z", lines: [stockLine(FG1, 4)] }));
        await post(stockDocument({ occurred_at: "2026-10-20T09:00:00+07:00", lines: [stockLine(FG1, -3)] }));

        expect(await good(FG1)).toBe(SEED_QTY + 1);
        expect(await prisma.itemStockBalance.count({ where: { item_id: item(FG1), outlet_id: fx.outletId, stock_condition: "GOOD" } })).toBe(1);
    });
});

describe("postStockDocument — item rules (AC14, AC15, BR10, AB1)", () => {
    test("AC14: a trashed FG item answers 422 on lines.0.fg_code and writes no header", async () => {
        const body = stockDocument({ kind: "receipt", lines: [stockLine(ISD.trashedFg, 2)] });

        await expect(post(body)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["lines", 0, "fg_code"] }] });

        expect(await headersOf(body.document_id)).toBe(0);
    });

    test("AC15: an RM SKU answers 422 on lines.0.fg_code and posts no movement", async () => {
        const body = stockDocument({ kind: "receipt", lines: [stockLine(ISD.rm, 2)] });
        const movementsBefore = await prisma.itemStockMovement.count({ where: { outlet_id: fx.outletId } });

        await expect(post(body)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["lines", 0, "fg_code"] }] });

        expect(await headersOf(body.document_id)).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { outlet_id: fx.outletId } })).toBe(movementsBefore);
    });

    test("an unknown fg_code gets 422 with the path of each line", async () => {
        const body = stockDocument({ kind: "adjust", lines: [stockLine(FG1, -1), stockLine("ISD-NOPE", -1), stockLine("ISD-NOPE", 2)] });

        await expect(post(body)).rejects.toMatchObject({
            statusCode: 422, details: [{ path: ["lines", 1, "fg_code"] }, { path: ["lines", 2, "fg_code"] }],
        });
        expect(await good(FG1)).toBe(SEED_QTY);
    });
});

describe("postStockDocument — shortage (AC18, AC19, BR12, AB4)", () => {
    test("AC18: a sale that makes balances negative answers 400 STOCK_INSUFFICIENT with a detail per refused line and writes nothing", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG1), outlet_id: fx.outletId }, data: { qty: 1 } });
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG3), outlet_id: fx.outletId }, data: { qty: 0 } });
        const body = stockDocument({ lines: [stockLine(FG1, -2), stockLine(FG2, -1), stockLine(FG3, -1)] });
        const movementsBefore = await prisma.itemStockMovement.count({ where: { outlet_id: fx.outletId } });

        const error = await post(body).then(() => null, (caught: unknown) => caught as { statusCode: number; code: string; details: Array<{ path: Array<string | number> }> });

        expect(error).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(error!.details.map((detail) => detail.path).sort()).toEqual([["lines", 0, "qty"], ["lines", 2, "qty"]]);
        expect([await good(FG1), await good(FG2), await good(FG3)]).toEqual([1, SEED_QTY, 0]);
        expect(await headersOf(body.document_id)).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { outlet_id: fx.outletId } })).toBe(movementsBefore);
    });

    test("AC19: after a refused document, a receipt makes the same document_id apply as a new attempt, not a replay", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG1), outlet_id: fx.outletId }, data: { qty: 1 } });
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG2), outlet_id: fx.outletId }, data: { qty: 5 } });
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG3), outlet_id: fx.outletId }, data: { qty: 0 } });
        const body = stockDocument({ lines: [stockLine(FG1, -2), stockLine(FG2, -1), stockLine(FG3, -1)] });
        await expect(post(body)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        await post(stockDocument({ kind: "receipt", lines: [stockLine(FG1, 5), stockLine(FG3, 1)] }));
        const result = await post(body);

        expect(result.status).toBe("applied");
        expect([await good(FG1), await good(FG2), await good(FG3)]).toEqual([4, 4, 0]);
        expect(await headersOf(body.document_id)).toBe(1);
    });

    test("the order of documents matters: a sale before its receipt is refused, after it applies (ID9)", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG1), outlet_id: fx.outletId }, data: { qty: 0 } });
        const sale = stockDocument({ lines: [stockLine(FG1, -4)] });

        await expect(post(sale)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        await post(stockDocument({ kind: "receipt", lines: [stockLine(FG1, 4)] }));

        expect((await post(sale)).status).toBe("applied");
        expect(await good(FG1)).toBe(0);
    });

    test("a refund before its sale applies (RETURN), and part 2 applies before part 1", async () => {
        const sale = stockLine(FG1, -1);
        await post(stockDocument({ kind: "refund", lines: [{ ...stockLine(FG1, 1), refund_of_movement_id: sale.movement_id }] }));
        await post(stockDocument({ lines: [sale] }));
        await post(stockDocument({ part: { index: 2, count: 2 }, ref: { type: "order", id: "big-1" }, lines: [stockLine(FG2, -2)] }));
        await post(stockDocument({ part: { index: 1, count: 2 }, ref: { type: "order", id: "big-1" }, lines: [stockLine(FG2, -3)] }));

        expect(await ret(FG1)).toBe(1);
        expect(await good(FG1)).toBe(SEED_QTY - 1);
        expect(await good(FG2)).toBe(SEED_QTY - 5);
    });

    test("a balance beyond the item ledger limit answers 400 STOCK_QTY_OUT_OF_RANGE and writes nothing", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG1), outlet_id: fx.outletId, stock_condition: "GOOD" }, data: { qty: "9999999999999.00" } });
        const body = stockDocument({ kind: "receipt", lines: [stockLine(FG1, 1_000_000_000)] });

        await expect(post(body)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });

        expect(await headersOf(body.document_id)).toBe(0);
    });
});

describe("postStockDocument — one posting group per line (AC26, BR11)", () => {
    test("AC26: two lines of one SKU chain 5→4→2, each with its own posting group", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG1), outlet_id: fx.outletId, stock_condition: "GOOD" }, data: { qty: 5 } });
        const body = stockDocument({ lines: [stockLine(FG1, -1), stockLine(FG1, -2)] });

        const result = await post(body);

        expect(result.status).toBe("applied");
        expect(await good(FG1)).toBe(2);
        const movements = await itemMovementsOf(fx.client.id, body.lines.map((line) => line.movement_id));
        const byKey = new Map(movements.map((row) => [row.idempotency_key, row]));
        const [first, second] = body.lines.map((line) => byKey.get(line.movement_id.toLowerCase())!);
        expect([[first!.qty_before, first!.qty_after], [second!.qty_before, second!.qty_after]].map((pair) => pair.map(Number))).toEqual([[5, 4], [4, 2]]);
        expect(first!.posting_group_id).not.toBe(second!.posting_group_id);
        const header = await prisma.integrationStockDocument.findFirstOrThrow({ where: { document_id: body.document_id } });
        expect([first!.posting_group_id, second!.posting_group_id]).not.toContain(header.posting_group_id);
    });
});

describe("postStockDocument — zero lines (BR9)", () => {
    test("a zero line writes no movement but keeps its id in the answer", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, 0), stockLine(FG2, -2)] });

        const result = await post(body);

        expect(result.movement_ids).toEqual(body.lines.map((line) => line.movement_id));
        const movements = await itemMovementsOf(fx.client.id, body.lines.map((line) => line.movement_id));
        expect(movements.map((m) => m.idempotency_key)).toEqual([body.lines[1]!.movement_id.toLowerCase()]);
        expect(await good(FG1)).toBe(SEED_QTY);
    });

    test("an all-zero document stores its header, posts nothing, replays, and conflicts", async () => {
        const body = stockDocument({ kind: "count", lines: [stockLine(FG1, 0)] });

        expect((await post(body)).status).toBe("applied");
        expect((await post(body)).status).toBe("replayed");
        await expect(post({ ...body, lines: [stockLine(FG1, 0)] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await headersOf(body.document_id)).toBe(1);
        expect(await itemMovementsOf(fx.client.id, [body.lines[0]!.movement_id])).toEqual([]);
    });
});

describe("postStockDocument — replay and conflict (AC21, BR15, AB3, T08)", () => {
    test("AC21: the same body replays with the stored ids and posts once", async () => {
        const body = stockDocument({ kind: "adjust", lines: [stockLine(FG1, -1), stockLine(FG2, 3)] });
        await post(body);

        const replay = await post(body);

        expect(replay).toEqual({ document_id: body.document_id, status: "replayed", movement_ids: body.lines.map((line) => line.movement_id) });
        expect(await good(FG1)).toBe(SEED_QTY - 1);
        expect(await itemMovementsOf(fx.client.id, body.lines.map((line) => line.movement_id))).toHaveLength(2);
    });

    test("the same document with keys reordered at every depth replays", async () => {
        const raw = rawStockDocument({ ref: { type: "order", id: "o-1" }, lines: [{ ...stockLine(FG1, -1), reason: "sale" }] });
        await post(RequestIntegrationStockDocumentSchema.parse(raw));
        const reversed = (value: unknown): unknown => {
            if (Array.isArray(value)) return value.map(reversed);
            if (typeof value !== "object" || value === null) return value;
            return Object.fromEntries(Object.entries(value).reverse().map(([key, nested]) => [key, reversed(nested)]));
        };

        const replay = await post(RequestIntegrationStockDocumentSchema.parse(reversed(raw)));

        expect(replay.status).toBe("replayed");
    });

    test("AC21: the same document_id with other lines gets 409 and changes nothing (AB3)", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });
        await post(body);

        await expect(post({ ...body, lines: [stockLine(FG1, -5)] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await good(FG1)).toBe(SEED_QTY - 1);
    });

    test("a document applied before S11 replays from its header alone (BR15)", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });
        await post(body);
        // A document of the old ledger has a header and no item movement: remove the item movement to model it.
        await prisma.itemStockMovement.deleteMany({ where: { idempotency_scope: `integration:${fx.client.id}`, idempotency_key: body.lines[0]!.movement_id.toLowerCase() } });
        const balanceBefore = await good(FG1);

        const replay = await post(body);

        expect(replay).toEqual({ document_id: body.document_id, status: "replayed", movement_ids: [body.lines[0]!.movement_id] });
        expect(await itemMovementsOf(fx.client.id, [body.lines[0]!.movement_id])).toEqual([]);
        expect(await good(FG1)).toBe(balanceBefore);
        await expect(post({ ...body, lines: [stockLine(FG1, -2, body.lines[0]!.movement_id)] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("two clients send the same document_id and movement_id; both apply", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });

        await post(body, fx.client);
        const other = await post({ ...body, location: { type: "outlet", code: ISD.otherOutletCode } }, fx.otherClient);

        expect(other.status).toBe("applied");
        expect(await good(FG1)).toBe(SEED_QTY - 1);
        expect(await good(FG1, fx.otherOutletId)).toBe(SEED_QTY - 1);
    });

    test("a retry that sends the UUIDs in another letter case answers replayed (S11, review F7)", async () => {
        const line = stockLine(FG1, -1);
        const upper = stockDocument({
            document_id: crypto.randomUUID().toUpperCase(),
            lines: [{ ...line, movement_id: line.movement_id.toUpperCase() }],
        });
        const lower = stockDocument({
            document_id: upper.document_id.toLowerCase(),
            lines: [{ ...line, movement_id: line.movement_id.toLowerCase() }],
        });

        expect((await post(upper)).status).toBe("applied");
        expect((await post(lower)).status).toBe("replayed");

        expect(await good(FG1)).toBe(SEED_QTY - 1);
    });

    test("a header committed between the two replay checks answers replayed, not 422", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });
        // Same key as the service: hashtextextended(client id || ':' || document_id).
        const holder = await holdLock(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${fx.client.id}:${body.document_id}`}::text, 0))`;
        });

        const calls = [post(body), post(body)];
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await holder.release();
        const results = await Promise.all(calls);

        expect(results.map((r) => r.status).sort()).toEqual(["applied", "replayed"]);
        expect(await good(FG1)).toBe(SEED_QTY - 1);
    }, 30_000);
});

describe("postStockDocument — parallel retries in another letter case (S11, D14, argon review)", () => {
    test("a retry with the document_id in another case waits on the same key lock and answers replayed, not 422", async () => {
        const line = stockLine(FG1, -1);
        const lower = stockDocument({ lines: [{ ...line, movement_id: line.movement_id.toLowerCase() }] });
        const upper = stockDocument({
            document_id: lower.document_id.toUpperCase(),
            lines: [{ ...line, movement_id: line.movement_id.toUpperCase() }],
        });
        // The service key: hashtextextended(client id || ':' || lowercase document_id).
        const holder = await holdLock(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${fx.client.id}:${lower.document_id}`}::text, 0))`;
        });

        const calls = [post(lower), post(upper)];
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await holder.release();
        const results = await Promise.all(calls);

        expect(results.map((result) => result.status).sort()).toEqual(["applied", "replayed"]);
        expect(await good(FG1)).toBe(SEED_QTY - 1);
    }, 30_000);
});

describe("postStockDocument — refusals (BR4, BR14, AB5, AB6)", () => {
    test("an unknown, trashed, or foreign outlet gets the same 422 on location.code and writes nothing (S05, review F8)", async () => {
        const messages = new Set<string>();
        for (const code of ["ISD-NOPE", ISD.trashedOutletCode, ISD.otherOutletCode]) {
            const body = stockDocument({ location: { type: "outlet", code } });
            const error = await post(body).then(() => null, (caught: unknown) => caught);
            expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["location", "code"] }] });
            messages.add((error as { details: Array<{ message: string }> }).details[0]!.message);
            expect(await headersOf(body.document_id)).toBe(0);
        }
        // One message: a client cannot tell an outlet of another client from an unknown one.
        expect(messages.size).toBe(1);
    });

    test("a reused movement_id gets 422 and leaves no header, movement, or balance change (AB5)", async () => {
        const reused = crypto.randomUUID();
        await post(stockDocument({ kind: "receipt", lines: [stockLine(FG1, 5, reused)] }));
        const body = stockDocument({ lines: [stockLine(FG2, -1), stockLine(FG1, -1, reused)] });

        await expect(post(body)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["lines", 1, "movement_id"] }] });

        expect(await headersOf(body.document_id)).toBe(0);
        expect(await good(FG1)).toBe(SEED_QTY + 5);
        expect(await good(FG2)).toBe(SEED_QTY);
    });

    // S12f BR34: the key check reads the history rows (copies of the pre-cutover movements) and the item ledger, never the frozen table.
    const createHistoryMovement = (id: number, key: string) => prisma.itemStockHistoryMovement.create({
        data: {
            id, item_id: item(FG1), item_type: "FG", source_type: "FG", outlet_id: fx.outletId, stock_condition: "GOOD", movement_type: "OUT",
            qty: 1, qty_before: 1, qty_after: 0, reason: "sale", period_month: new Date("2026-11-01T00:00:00.000Z"), actor: `integration:${fx.client.code}`,
            idempotency_scope: `integration:${fx.client.id}`, idempotency_key: key,
        },
    });

    test("AC55: a movement_id that a history row holds answers 422 at lines.0.movement_id, in any case", async () => {
        const reused = crypto.randomUUID();
        await createHistoryMovement(990_001, reused);
        const body = stockDocument({ lines: [stockLine(FG1, -1, reused.toUpperCase())] });

        const error = await post(body).catch((err: unknown) => err);

        expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["lines", 0, "movement_id"], message: "movement_id sudah dipakai dokumen lain" }] });
        expect(await headersOf(body.document_id)).toBe(0);
        expect(await good(FG1)).toBe(SEED_QTY);
    });

    test("BR34: a row of the frozen old ledger no longer blocks a movement_id", async () => {
        const reused = crypto.randomUUID();
        const oldEntityId = crypto.randomUUID();
        await createLegacyStockMovement({
            entityId: oldEntityId, locationId: fx.outletId, createdBy: `integration:${fx.client.code}`,
            idempotencyScope: `integration:${fx.client.id}`, idempotencyKey: reused,
        });
        const body = stockDocument({ lines: [stockLine(FG1, -1, reused)] });
        try {
            expect((await post(body)).status).toBe("applied");
        } finally {
            await removeLegacyStockMovements(oldEntityId);
        }
    });

    test("uppercase movement ids apply; a reuse in another case gets 422 on the line path (CODE review r1 A-F1)", async () => {
        const id = crypto.randomUUID();
        const first = stockDocument({ document_id: crypto.randomUUID().toUpperCase(), lines: [stockLine(FG1, -1, id.toUpperCase())] });

        expect((await post(first)).status).toBe("applied");
        expect((await post(first)).status).toBe("replayed");
        const reuse = stockDocument({ lines: [stockLine(FG2, -1), stockLine(FG1, -1, id)] });

        await expect(post(reuse)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["lines", 1, "movement_id"] }] });
        expect(await good(FG1)).toBe(SEED_QTY - 1);
    });

    test("a database pool timeout (P2028) answers 503 INTEGRATION_BUSY with Retry-After and writes nothing", async () => {
        const busy = new Prisma.PrismaClientKnownRequestError("Transaction API error: Unable to start a transaction in the given time.", {
            code: "P2028", clientVersion: Prisma.prismaVersion.client,
        });
        const body = stockDocument();
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction;
        const rejectOnce = mock(() => Promise.reject(busy));
        prisma.$transaction = rejectOnce;
        try {
            await expect(post(body)).rejects.toMatchObject({ statusCode: 503, code: "INTEGRATION_BUSY", retryAfterSeconds: 1 });
        } finally {
            prisma.$transaction = original;
        }
        expect(await headersOf(body.document_id)).toBe(0);
    });
});

describe("postStockDocument — plan 2: outlet of the client (BR4, AC12, AB4)", () => {
    test("an outlet that is not set on the client answers 422 on location.code and writes nothing", async () => {
        const body = stockDocument({ location: { type: "outlet", code: ISD.otherOutletCode } });

        await expect(post(body)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["location", "code"] }] });

        expect(await headersOf(body.document_id)).toBe(0);
    });

    test("a replay still answers after the outlet was removed from the client", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });
        await post(body);
        const row = await prisma.integrationStockLocation.findFirstOrThrow({ where: { client_id: fx.client.id, removed_at: null } });
        await prisma.integrationStockLocation.update({ where: { id: row.id }, data: { removed_at: new Date(), removed_by: "test@test.local" } });
        try {
            expect((await post(body)).status).toBe("replayed");
            await expect(post(stockDocument())).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["location", "code"] }] });
        } finally {
            await prisma.integrationStockLocation.update({ where: { id: row.id }, data: { removed_at: null, removed_by: null } });
        }
    });
});

describe("postStockDocument — plan 2: sign per kind (BR9, flow.md → Kinds)", () => {
    test("a wrong sign answers 422 on each line; zero is allowed; adjust, count, and opening take any sign", async () => {
        await expect(post(stockDocument({ kind: "sale", lines: [stockLine(FG1, -1), stockLine(FG2, 2)] })))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["lines", 1, "qty"] }] });
        for (const kind of ["refund", "transfer_in", "transfer_cancel", "receipt"]) {
            await expect(post(stockDocument({ kind, lines: [stockLine(FG1, -1)] }))).rejects.toMatchObject({ statusCode: 422 });
        }
        for (const kind of ["transfer_out", "write_off"]) {
            await expect(post(stockDocument({ kind, lines: [stockLine(FG1, 1)] }))).rejects.toMatchObject({ statusCode: 422 });
        }

        expect((await post(stockDocument({ kind: "sale", lines: [stockLine(FG1, 0)] }))).status).toBe("applied");
        for (const kind of ["adjust", "count", "opening"]) {
            expect((await post(stockDocument({ kind, lines: [stockLine(FG1, -1), stockLine(FG2, 1)] }))).status).toBe("applied");
        }
    });
});

describe("postStockDocument — plan 2: occurred_at window (BR12, AC15, AB11)", () => {
    test("older than 6 months or more than 24 hours ahead answers 422 on occurred_at", async () => {
        // Now = 2026-11-03 Jakarta: the earliest period is May 2026.
        await expect(post(stockDocument({ occurred_at: "2026-04-30T23:00:00+07:00" })))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["occurred_at"] }] });
        await expect(post(stockDocument({ occurred_at: "2026-11-04T01:00:00+07:00" })))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["occurred_at"] }] });

        expect((await post(stockDocument({ kind: "receipt", occurred_at: "2026-05-01T00:00:00+07:00", lines: [stockLine(FG1, 1)] }))).status).toBe("applied");
        expect(await good(FG1)).toBe(SEED_QTY + 1);
    });

    test("up to 24 hours ahead applies and keeps the server month in the header period", async () => {
        setSystemTime(new Date("2026-11-30T23:00:00+07:00"));
        let documentId = "";
        try {
            const body = stockDocument({ kind: "receipt", occurred_at: "2026-12-01T01:00:00+07:00", lines: [stockLine(FG1, 3)] });
            documentId = body.document_id;
            await post(body);
        } finally {
            setSystemTime(FIXED_NOW);
        }

        expect(await good(FG1)).toBe(SEED_QTY + 3);
        const header = await prisma.integrationStockDocument.findFirstOrThrow({ where: { document_id: documentId } });
        expect(header.period_month.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    });
});
