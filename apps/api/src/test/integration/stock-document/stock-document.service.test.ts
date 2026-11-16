import { afterAll, afterEach, beforeAll, describe, expect, mock, test, setSystemTime } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { postStockDocument } from "../../../modules/integration/stock-document/stock-document.service.js";
import {
    ISD, type IsdFixture, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture,
    goodQty, rawStockDocument, stockDocument, stockLine,
    FIXED_NOW,
} from "./stock-document.fixture.js";
import { RequestIntegrationStockDocumentSchema } from "../../../modules/integration/stock-document/stock-document.schema.js";

let fx: IsdFixture;
const fg = (code: string) => fx.fgIds.get(code)!;
const [FG1, FG2] = ISD.fg;

beforeAll(async () => {
    setSystemTime(FIXED_NOW);
    fx = await createStockDocumentFixture();
});
afterEach(cleanupStockDocumentRows);
afterAll(async () => {
    setSystemTime();
    await cleanupStockDocumentFixture();
});

const post = (body = stockDocument(), client = fx.client) => postStockDocument(client, body);

async function movementsOf(documentId: string) {
    const header = await prisma.integrationStockDocument.findFirst({ where: { document_id: documentId, client_id: fx.client.id } });
    if (!header) return [];
    return prisma.stockMovement.findMany({ where: { posting_group_id: header.posting_group_id }, orderBy: { id: "asc" } });
}

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

describe("postStockDocument — apply (AC1, BR11, BR15)", () => {
    test("a sale posts one OUT movement with the kind, the POS id, and the server actor, and may go negative", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });

        const result = await post(body);

        expect(result).toEqual({ document_id: body.document_id, status: "applied", movement_ids: [body.lines[0]!.movement_id] });
        const [movement] = await movementsOf(body.document_id);
        expect(movement).toMatchObject({
            entity_type: "FG", entity_id: fg(FG1), location_id: fx.outletId, stock_condition: "GOOD", type: "OUT",
            reason: "sale", idempotency_scope: `integration:${fx.client.id}`, idempotency_key: body.lines[0]!.movement_id,
            created_by: `integration:${fx.client.code}`,
        });
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
    });

    test("the header stores the sent information and the server-set period and posting group", async () => {
        const body = RequestIntegrationStockDocumentSchema.parse(rawStockDocument({
            created_by: "attacker", period_month: "2020-01-01",
            part: { index: 1, count: 2 }, source: { system: "pos", brand: "mandalika" },
            ref: { type: "order", id: "ord-1", number: "KMG-1" }, tenders: [{ method: "qris", amount: 25000 }], customer_ref: "cust-1",
            recorded_at: "2026-11-02T03:00:05Z",
        }));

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
        const movements = await movementsOf(body.document_id);
        expect(movements.every((m) => m.posting_group_id === header.posting_group_id)).toBe(true);
    });

    test("occurred_at 2026-10-31T18:00Z posts in November, Asia/Jakarta (BR12)", async () => {
        await post(stockDocument({ kind: "receipt", occurred_at: "2026-10-31T18:00:00Z", lines: [stockLine(FG1, 4)] }));

        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(4);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-10")).toBeNull();
    });

    test("an October sale lowers October and November (AC5)", async () => {
        await post(stockDocument({ kind: "receipt", occurred_at: "2026-11-01T09:00:00+07:00", lines: [stockLine(FG1, 10)] }));

        await post(stockDocument({ occurred_at: "2026-10-20T09:00:00+07:00", lines: [stockLine(FG1, -3)] }));

        expect(await goodQty(fg(FG1), fx.outletId, "2026-10")).toBe(-3);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(7);
    });

    test("a trashed FG applies (BR7)", async () => {
        await post(stockDocument({ kind: "receipt", lines: [stockLine(ISD.trashedFg, 2)] }));

        expect(await goodQty(fg(ISD.trashedFg), fx.outletId, "2026-11")).toBe(2);
    });
});

describe("postStockDocument — zero lines (BR9)", () => {
    test("a zero line writes no movement but keeps its id in the answer", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, 0), stockLine(FG2, -2)] });

        const result = await post(body);

        expect(result.movement_ids).toEqual(body.lines.map((line) => line.movement_id));
        const movements = await movementsOf(body.document_id);
        expect(movements.map((m) => m.idempotency_key)).toEqual([body.lines[1]!.movement_id]);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBeNull();
    });

    test("an all-zero document stores its header, posts nothing, replays, and conflicts", async () => {
        const body = stockDocument({ kind: "count", lines: [stockLine(FG1, 0)] });

        expect((await post(body)).status).toBe("applied");
        expect((await post(body)).status).toBe("replayed");
        await expect(post({ ...body, lines: [stockLine(FG1, 0)] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(1);
        expect(await movementsOf(body.document_id)).toEqual([]);
    });
});

describe("postStockDocument — replay and conflict (BR2, BR3, AB3, T08)", () => {
    test("the same body replays with the stored ids and posts once", async () => {
        const body = stockDocument({ kind: "adjust", lines: [stockLine(FG1, -1), stockLine(FG2, 3)] });
        await post(body);

        const replay = await post(body);

        expect(replay).toEqual({ document_id: body.document_id, status: "replayed", movement_ids: body.lines.map((line) => line.movement_id) });
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
        expect(await movementsOf(body.document_id)).toHaveLength(2);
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

    test("the same document_id with other lines gets 409 and changes nothing (AB3)", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });
        await post(body);

        await expect(post({ ...body, lines: [stockLine(FG1, -5)] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
    });

    test("two clients send the same document_id and movement_id; both apply", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });

        await post(body, fx.client);
        const other = await post({ ...body, location: { type: "outlet", code: ISD.otherOutletCode } }, fx.otherClient);

        expect(other.status).toBe("applied");
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
        expect(await goodQty(fg(FG1), fx.otherOutletId, "2026-11")).toBe(-1);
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

        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
    });

    test("a header committed between the two replay checks answers replayed, not 422", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        // Same key as the service: hashtextextended(client id || ':' || document_id).
        const holder = prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${fx.client.id}:${body.document_id}`}::text, 0))`;
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const calls = [post(body), post(body)];
        await waitUntil(async () => (await lockWaiters()) >= 2);
        release();
        await holder;
        const results = await Promise.all(calls);

        expect(results.map((r) => r.status).sort()).toEqual(["applied", "replayed"]);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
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
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        // The service key: hashtextextended(client id || ':' || lowercase document_id).
        const holder = prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${fx.client.id}:${lower.document_id}`}::text, 0))`;
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const calls = [post(lower), post(upper)];
        await waitUntil(async () => (await lockWaiters()) >= 2);
        release();
        await holder;
        const results = await Promise.all(calls);

        expect(results.map((result) => result.status).sort()).toEqual(["applied", "replayed"]);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
    }, 30_000);
});

describe("postStockDocument — refusals (BR4, BR7, BR8, AB5)", () => {
    test("an unknown, trashed, or foreign outlet gets the same 422 on location.code and writes nothing (S05, review F8)", async () => {
        const messages = new Set<string>();
        for (const code of ["ISD-NOPE", ISD.trashedOutletCode, ISD.otherOutletCode]) {
            const body = stockDocument({ location: { type: "outlet", code } });
            const error = await post(body).then(() => null, (caught: unknown) => caught);
            expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["location", "code"] }] });
            messages.add((error as { details: Array<{ message: string }> }).details[0]!.message);
            expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(0);
        }
        // One message: a client cannot tell an outlet of another client from an unknown one.
        expect(messages.size).toBe(1);
    });

    test("an unknown fg_code gets 422 with the path of each line", async () => {
        const body = stockDocument({ kind: "adjust", lines: [stockLine(FG1, -1), stockLine("ISD-NOPE", -1), stockLine("ISD-NOPE", 2)] });

        await expect(post(body)).rejects.toMatchObject({
            statusCode: 422, details: [{ path: ["lines", 1, "fg_code"] }, { path: ["lines", 2, "fg_code"] }],
        });
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBeNull();
    });

    test("a reused movement_id gets 422 and leaves no header, movement, or balance change (AB5)", async () => {
        const reused = crypto.randomUUID();
        await post(stockDocument({ kind: "receipt", lines: [stockLine(FG1, 5, reused)] }));
        const body = stockDocument({ lines: [stockLine(FG2, -1), stockLine(FG1, -1, reused)] });

        await expect(post(body)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["lines", 1, "movement_id"] }] });

        expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(0);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(5);
        expect(await goodQty(fg(FG2), fx.outletId, "2026-11")).toBeNull();
    });

    test("uppercase movement ids apply; a reuse in another case gets 422 on the line path (CODE review r1 A-F1)", async () => {
        const id = crypto.randomUUID();
        const first = stockDocument({ document_id: crypto.randomUUID().toUpperCase(), lines: [stockLine(FG1, -1, id.toUpperCase())] });

        expect((await post(first)).status).toBe("applied");
        expect((await post(first)).status).toBe("replayed");
        const reuse = stockDocument({ lines: [stockLine(FG2, -1), stockLine(FG1, -1, id)] });

        await expect(post(reuse)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["lines", 1, "movement_id"] }] });
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
    });

    // The balance column is item_stocks.qty Decimal(18,2) (IM8, D07): the 32-bit bound of fg_stocks is gone,
    // the guard moved to the column bound. A balance past it answers 400 and writes nothing (security review F1).
    test("a balance above the Decimal(18,2) bound answers 400 STOCK_QTY_OUT_OF_RANGE and writes nothing (security review F1)", async () => {
        const near = new Prisma.Decimal("9999999999999999.00");
        await prisma.itemStock.create({ data: { item_id: fg(FG1), location_id: fx.outletId, stock_condition: "GOOD", period_month: new Date("2026-11-01T00:00:00.000Z"), qty: near } });
        const over = stockDocument({ kind: "receipt", lines: [stockLine(FG1, 1_000_000_000)] });

        await expect(post(over)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });

        expect(await prisma.integrationStockDocument.count({ where: { document_id: over.document_id } })).toBe(0);
        const row = await prisma.itemStock.findFirstOrThrow({ where: { item_id: fg(FG1), location_id: fx.outletId, stock_condition: "GOOD" } });
        expect(row.qty.toString()).toBe(near.toString());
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
        expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(0);
    });
});

describe("postStockDocument — order independence (BR10, BR13, AC4)", () => {
    const permutations = <T>(items: T[]): T[][] =>
        items.length <= 1 ? [items] : items.flatMap((item, index) =>
            permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]));

    test("import 0, a sale of 10 before the opening, opening +60, and a sale of 1 give 49 in every order", async () => {
        const documents = [
            { kind: "sale", occurred_at: "2026-10-28T10:00:00+07:00", lines: [stockLine(FG1, -10)] },
            { kind: "opening", occurred_at: "2026-11-01T08:00:00+07:00", lines: [stockLine(FG1, 60)] },
            { kind: "sale", occurred_at: "2026-11-02T10:00:00+07:00", lines: [stockLine(FG1, -1)] },
        ];
        for (const order of permutations(documents)) {
            await cleanupStockDocumentRows();
            await prisma.itemStock.create({ data: { item_id: fg(FG1), location_id: fx.outletId, stock_condition: "GOOD", period_month: new Date("2026-11-01T00:00:00.000Z"), qty: 0 } });
            for (const document of order) await post(stockDocument({ ...document, lines: document.lines.map((line) => ({ ...line, movement_id: crypto.randomUUID() })) }));
            expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(49);
        }
    }, 30_000);

    test("without the earlier sale the balance is 59", async () => {
        await prisma.itemStock.create({ data: { item_id: fg(FG1), location_id: fx.outletId, stock_condition: "GOOD", period_month: new Date("2026-11-01T00:00:00.000Z"), qty: 0 } });

        await post(stockDocument({ kind: "opening", occurred_at: "2026-11-01T08:00:00+07:00", lines: [stockLine(FG1, 60)] }));
        await post(stockDocument({ occurred_at: "2026-11-02T10:00:00+07:00", lines: [stockLine(FG1, -1)] }));

        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(59);
    });

    test("a refund before its sale applies, and part 2 applies before part 1", async () => {
        const sale = stockLine(FG1, -1);
        await post(stockDocument({ kind: "refund", lines: [{ ...stockLine(FG1, 1), refund_of_movement_id: sale.movement_id }] }));
        await post(stockDocument({ lines: [sale] }));
        await post(stockDocument({ part: { index: 2, count: 2 }, ref: { type: "order", id: "big-1" }, lines: [stockLine(FG2, -2)] }));
        await post(stockDocument({ part: { index: 1, count: 2 }, ref: { type: "order", id: "big-1" }, lines: [stockLine(FG2, -3)] }));

        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(0);
        expect(await goodQty(fg(FG2), fx.outletId, "2026-11")).toBe(-5);
    });
});

describe("postStockDocument — plan 2: outlet of the client (BR4, AC12, AB4)", () => {
    test("an outlet that is not set on the client answers 422 on location.code and writes nothing", async () => {
        const body = stockDocument({ location: { type: "outlet", code: ISD.otherOutletCode } });

        await expect(post(body)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["location", "code"] }] });

        expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(0);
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

describe("postStockDocument — plan 2: period window (BR12, AC15, AB11)", () => {
    test("older than 6 months or more than 24 hours ahead answers 422 on occurred_at", async () => {
        // Now = 2026-11-03 Jakarta: the earliest period is May 2026.
        await expect(post(stockDocument({ occurred_at: "2026-04-30T23:00:00+07:00" })))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["occurred_at"] }] });
        await expect(post(stockDocument({ occurred_at: "2026-11-04T01:00:00+07:00" })))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["occurred_at"] }] });

        expect((await post(stockDocument({ kind: "receipt", occurred_at: "2026-05-01T00:00:00+07:00", lines: [stockLine(FG1, 1)] }))).status).toBe("applied");
        expect(await goodQty(fg(FG1), fx.outletId, "2026-05")).toBe(1);
    });

    test("up to 24 hours ahead posts in the month of the server time", async () => {
        setSystemTime(new Date("2026-11-30T23:00:00+07:00"));
        try {
            await post(stockDocument({ kind: "receipt", occurred_at: "2026-12-01T01:00:00+07:00", lines: [stockLine(FG1, 3)] }));
        } finally {
            setSystemTime(FIXED_NOW);
        }

        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(3);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-12")).toBeNull();
    });
});
