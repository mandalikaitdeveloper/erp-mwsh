import { afterAll, afterEach, beforeAll, describe, expect, test, setSystemTime } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as clientService from "../../../modules/application/integration-client/integration-client.service.js";
import { postStockDocument } from "../../../modules/integration/stock-document/stock-document.service.js";
import {
    ISD, type IsdFixture, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture, goodQty, stockDocument, stockLine,
    FIXED_NOW,
} from "./stock-document.fixture.js";

let fx: IsdFixture;
const fg = (code: string) => fx.fgIds.get(code)!;
const [FG1, FG2, FG3, FG4] = ISD.fg;

beforeAll(async () => {
    setSystemTime(FIXED_NOW);
    fx = await createStockDocumentFixture();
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
        expect(await prisma.stockMovement.count({ where: { idempotency_scope: `integration:${fx.client.id}` } })).toBe(2);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
    }, 30_000);

    test("two documents with overlapping FG apply in parallel without a lost update", async () => {
        const first = stockDocument({ lines: [stockLine(FG1, -1), stockLine(FG2, -2)] });
        const second = stockDocument({ lines: [stockLine(FG2, -3), stockLine(FG1, -4)] });

        const results = await Promise.all([postStockDocument(fx.client, first), postStockDocument(fx.client, second)]);

        expect(results.map((r) => r.status)).toEqual(["applied", "applied"]);
        expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-5);
        expect(await goodQty(fg(FG2), fx.outletId, "2026-11")).toBe(-5);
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
        expect(await prisma.stockMovement.count({ where: { idempotency_scope: `integration:${fx.client.id}` } })).toBe(2);
        const loserFgs = applied[0]!.status === "fulfilled" && applied[0]!.value.document_id === first.document_id ? [FG3, FG4] : [FG1, FG2];
        for (const code of loserFgs) expect(await goodQty(fg(code), fx.outletId, "2026-11")).toBeNull();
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
        expect(await prisma.stockMovement.count({ where: { idempotency_scope: `integration:${fx.client.id}` } })).toBe(2);
    }, 30_000);

    test("a posting and the client save that removes its outlet finish without a deadlock and agree (AC17)", async () => {
        const body = stockDocument({ lines: [stockLine(FG1, -1), stockLine(FG2, -1)] });

        const [posting, save] = await Promise.allSettled([
            postStockDocument(fx.client, body),
            clientService.update(fx.client.code, { stock_outlet_slugs: [] }, "race@test.local"),
        ]);

        expect(save.status).toBe("fulfilled");
        const header = await prisma.integrationStockDocument.count({ where: { document_id: body.document_id } });
        if (posting.status === "fulfilled") {
            expect(header).toBe(1);
            expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBe(-1);
        } else {
            expect(posting.reason).toMatchObject({ statusCode: 422 });
            expect(header).toBe(0);
            expect(await goodQty(fg(FG1), fx.outletId, "2026-11")).toBeNull();
        }
        expect(await prisma.integrationStockLocation.count({ where: { client_id: fx.client.id, removed_at: null } })).toBe(0);
        await prisma.integrationStockLocation.updateMany({ where: { client_id: fx.client.id, outlet_id: fx.outletId }, data: { removed_at: null, removed_by: null } });
    }, 30_000);
});
