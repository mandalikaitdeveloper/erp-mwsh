import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as clientService from "../../../modules/application/integration-client/integration-client.service.js";
import { postStockDocument } from "../../../modules/integration/stock-document/stock-document.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import {
    ISD, SEED_QTY, type IsdFixture, balanceQty, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture,
    itemMovementsOf, seedStock, stockDocument, stockLine,
    FIXED_NOW,
} from "./stock-document.fixture.js";

// Races of POST /stock-documents on the item ledger (AC6, AB2, T07, T08; plan N5; flow.md → Lock order).
let fx: IsdFixture;
const item = (code: string) => fx.fgIds.get(code)!;
const good = (code: string) => balanceQty(item(code), fx.outletId, "GOOD");
const [FG1, FG2, FG3, FG4] = ISD.fg;
const scope = () => `integration:${fx.client.id}`;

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

describe("postStockDocument — races (AC6, AB2, T07, T08)", () => {
    test("10 parallel identical requests post once: one applied, nine replayed", async () => {
        const body = stockDocument({ kind: "adjust", lines: [stockLine(FG1, -1), stockLine(FG2, 2)] });

        const results = await Promise.allSettled(Array.from({ length: 10 }, () => postStockDocument(fx.client, body)));

        const statuses = results.map((r) => (r.status === "fulfilled" ? r.value.status : `rejected:${String(r.reason)}`));
        expect(statuses.filter((s) => s === "applied")).toHaveLength(1);
        expect(statuses.filter((s) => s === "replayed")).toHaveLength(9);
        expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(1);
        expect(await prisma.itemStockMovement.count({ where: { idempotency_scope: scope() } })).toBe(2);
        expect(await good(FG1)).toBe(SEED_QTY - 1);
    }, 30_000);

    test("two documents with overlapping FG apply in parallel without a lost update", async () => {
        const first = stockDocument({ lines: [stockLine(FG1, -1), stockLine(FG2, -2)] });
        const second = stockDocument({ lines: [stockLine(FG2, -3), stockLine(FG1, -4)] });

        const results = await Promise.all([postStockDocument(fx.client, first), postStockDocument(fx.client, second)]);

        expect(results.map((r) => r.status)).toEqual(["applied", "applied"]);
        expect(await good(FG1)).toBe(SEED_QTY - 5);
        expect(await good(FG2)).toBe(SEED_QTY - 5);
    }, 30_000);

    test("two parallel sales that together exceed the balance: one applies, one gets 400, the balance never goes below 0", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: item(FG1), outlet_id: fx.outletId, stock_condition: "GOOD" }, data: { qty: 5 } });
        const first = stockDocument({ lines: [stockLine(FG1, -3)] });
        const second = stockDocument({ lines: [stockLine(FG1, -3)] });

        const results = await Promise.allSettled([postStockDocument(fx.client, first), postStockDocument(fx.client, second)]);

        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const refused = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(refused[0]!.reason).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await good(FG1)).toBe(2);
        expect(await prisma.integrationStockDocument.count({ where: { client_id: fx.client.id } })).toBe(1);
    }, 30_000);

    test("two documents with one movement_id on different FG: one applies, one gets 422 with a full rollback", async () => {
        const reused = crypto.randomUUID();
        const first = stockDocument({ lines: [stockLine(FG1, -1, reused)] });
        const second = stockDocument({ lines: [stockLine(FG2, -1, reused)] });

        const results = await Promise.allSettled([postStockDocument(fx.client, first), postStockDocument(fx.client, second)]);

        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const refused = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(refused[0]!.reason).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await prisma.integrationStockDocument.count({ where: { client_id: fx.client.id } })).toBe(1);
        expect(await itemMovementsOf(fx.client.id, [reused])).toHaveLength(1);
        expect((await good(FG1)) === SEED_QTY - 1 || (await good(FG2)) === SEED_QTY - 1).toBe(true);
        expect([await good(FG1), await good(FG2)].filter((qty) => qty === SEED_QTY)).toHaveLength(1);
    }, 30_000);

    test("movement ids [a, b] versus [b, a] on different FG end without a deadlock: one applies, one gets 422 with a full rollback", async () => {
        const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
        const first = stockDocument({ lines: [stockLine(FG1, -1, a), stockLine(FG2, -1, b)] });
        const second = stockDocument({ lines: [stockLine(FG3, -1, b), stockLine(FG4, -1, a)] });

        const results = await Promise.allSettled([postStockDocument(fx.client, first), postStockDocument(fx.client, second)]);

        const applied = results.filter((r) => r.status === "fulfilled");
        const refused = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(applied).toHaveLength(1);
        expect(refused).toHaveLength(1);
        expect(refused[0]!.reason).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await prisma.integrationStockDocument.count({ where: { client_id: fx.client.id } })).toBe(1);
        expect(await prisma.itemStockMovement.count({ where: { idempotency_scope: scope() } })).toBe(2);
        const loserFgs = applied[0]!.status === "fulfilled" && applied[0]!.value.document_id === first.document_id ? [FG3, FG4] : [FG1, FG2];
        for (const code of loserFgs) expect(await good(code)).toBe(SEED_QTY);
    }, 30_000);

    test("the same ids in mixed case, [a, B] versus [b, A], end without a deadlock: one applies, one gets 422 (CODE review r1 A-F1)", async () => {
        const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
        const first = stockDocument({ lines: [stockLine(FG1, -1, a), stockLine(FG2, -1, b.toUpperCase())] });
        const second = stockDocument({ lines: [stockLine(FG3, -1, b), stockLine(FG4, -1, a.toUpperCase())] });

        const results = await Promise.allSettled([postStockDocument(fx.client, first), postStockDocument(fx.client, second)]);

        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const refused = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(refused).toHaveLength(1);
        expect(refused[0]!.reason).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await prisma.itemStockMovement.count({ where: { idempotency_scope: scope() } })).toBe(2);
    }, 30_000);

    test("a posting and the client save that removes its outlet finish without a deadlock and agree (AC17)", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1), stockLine(FG2, -1)] });

        const [posting, save] = await Promise.allSettled([
            postStockDocument(fx.client, body),
            clientService.update(fx.client.code, { stock_outlet_codes: [] }, "race@test.local"),
        ]);

        expect(save.status).toBe("fulfilled");
        const header = await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } });
        if (posting.status === "fulfilled") {
            expect(header).toBe(1);
            expect(await good(FG1)).toBe(SEED_QTY - 1);
        } else {
            expect(posting.reason).toMatchObject({ statusCode: 422 });
            expect(header).toBe(0);
            expect(await good(FG1)).toBe(SEED_QTY);
        }
        expect(await prisma.integrationStockLocation.count({ where: { client_id: fx.client.id, removed_at: null } })).toBe(0);
        await prisma.integrationStockLocation.updateMany({ where: { client_id: fx.client.id, outlet_id: fx.outletId }, data: { removed_at: null, removed_by: null } });
    }, 30_000);

    test("N5, L381: a client save that removes the outlet waits for a post that holds the outlet share lock; the post applies, the next one is refused", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1)] });
        // The test holds the item lock, so the post takes the outlet share lock and then waits for the item.
        const itemLock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${item(FG1)} FOR UPDATE`; });
        const posting = postStockDocument(fx.client, body).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        let saved = false;
        const save = clientService.update(fx.client.code, { stock_outlet_codes: [] }, "race@test.local").then(() => { saved = true; });
        await waitForLockWaiters(2);
        expect(saved).toBe(false);

        await itemLock.release();
        const result = await posting;
        await save;

        expect("value" in result).toBe(true);
        expect(await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } })).toBe(1);
        expect(await good(FG1)).toBe(SEED_QTY - 1);
        await expect(postStockDocument(fx.client, stockDocument({ lines: [stockLine(FG1, -1)] }))).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["location", "code"] }] });
        await prisma.integrationStockLocation.updateMany({ where: { client_id: fx.client.id, outlet_id: fx.outletId }, data: { removed_at: null, removed_by: null } });
    }, 30_000);
});
