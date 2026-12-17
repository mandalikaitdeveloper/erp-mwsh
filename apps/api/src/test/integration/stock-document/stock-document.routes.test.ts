import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test, setSystemTime } from "bun:test";
import { ResponseIntegrationStockDocumentSchema } from "@erp/shared/integration/stock-document/stock-document.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { logger } from "../../../lib/logger.js";
import { flushRedis, TEST_SUPERADMIN_ID } from "../../setup.js";
import { createIntegrationClientWithKey } from "../integration.fixture.js";
import {
    ISD, SEED_QTY, type IsdFixture, balanceQty, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture,
    rawStockDocument, seedStock, stockLine,
    FIXED_NOW,
} from "./stock-document.fixture.js";

const PATH = "/api/integration/v1/stock-documents";
let fx: IsdFixture;
const auth = { noScope: { Authorization: "" }, suspended: { Authorization: "" }, revoked: { Authorization: "" } };

type ErrorBody = { status: string; code?: string; details?: Array<{ path: Array<string | number>; message: string }> };

const send = (body: Record<string, unknown>, headers: Record<string, string> = {}, idempotencyKey: string | null = String(body.document_id)) => {
    const text = JSON.stringify(body);
    return app.request(PATH, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "content-length": String(Buffer.byteLength(text)),
            ...fx.client.authHeader,
            ...(idempotencyKey === null ? {} : { "Idempotency-Key": idempotencyKey }),
            ...headers,
        },
        body: text,
    });
};

const logRows = () => prisma.loggingActivity.findMany({ where: { email: `integration:${fx.client.code}` } });

beforeAll(async () => {
    setSystemTime(FIXED_NOW);
    fx = await createStockDocumentFixture();
    auth.noScope = (await createIntegrationClientWithKey({ code: "isd_noscope", scopes: ["integration:catalog:read"] })).authHeader;
    auth.suspended = (await createIntegrationClientWithKey({ code: "isd_susp", scopes: ["integration:stock:write"], status: "SUSPENDED" })).authHeader;
    auth.revoked = (await createIntegrationClientWithKey({ code: "isd_revoked", scopes: ["integration:stock:write"], revoked: true })).authHeader;
    await flushRedis();
});
beforeEach(async () => {
    await cleanupStockDocumentRows();
    await seedStock(fx);
});
afterEach(async () => {
    await cleanupStockDocumentRows();
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "integration:it_isd" } } });
});
afterAll(async () => {
    setSystemTime();
    await cleanupStockDocumentFixture();
});

describe("POST /stock-documents — success (AC1, BR18)", () => {
    test("applies a document, answers 200 with the shared response, and writes one activity log row", async () => {
        const body = rawStockDocument({ lines: [stockLine(ISD.fg[0], -2)] });

        const res = await send(body);

        expect(res.status).toBe(200);
        const json = (await res.json()) as { status: string; data: unknown };
        expect(json.status).toBe("success");
        const data = ResponseIntegrationStockDocumentSchema.parse(json.data);
        expect(data).toMatchObject({ document_id: body.document_id, status: "applied" });
        expect(await balanceQty(fx.fgIds.get(ISD.fg[0])!, fx.outletId)).toBe(SEED_QTY - 2);
        const rows = await logRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ activity: "CREATE" });
        expect(rows[0]!.description).toContain(String(body.document_id));
    });

    test("a replay answers 200 replayed and writes no second log row", async () => {
        const body = rawStockDocument();
        await send(body);

        const res = await send(body);

        expect(res.status).toBe(200);
        expect(ResponseIntegrationStockDocumentSchema.parse(((await res.json()) as { data: unknown }).data).status).toBe("replayed");
        expect(await logRows()).toHaveLength(1);
    });

    test("another body with the same document_id is 409 IDEMPOTENCY_CONFLICT", async () => {
        const body = rawStockDocument();
        await send(body);

        const res = await send({ ...body, lines: [stockLine(ISD.fg[1], -1)] });

        expect(res.status).toBe(409);
        expect(((await res.json()) as ErrorBody).code).toBe("IDEMPOTENCY_CONFLICT");
    });
});

describe("POST /stock-documents — item rules (AC14, AC15, AC18, AC19, AC21; BR10, BR12)", () => {
    const fgId = (code: string) => fx.fgIds.get(code)!;

    test("AC14, AC15: a trashed FG item and an RM SKU answer 422 on lines.0.fg_code and store no header", async () => {
        for (const code of [ISD.trashedFg, ISD.rm]) {
            const body = rawStockDocument({ kind: "receipt", lines: [stockLine(code, 1)] });

            const res = await send(body);

            expect(res.status).toBe(422);
            expect(((await res.json()) as ErrorBody).details?.[0]?.path).toEqual(["lines", 0, "fg_code"]);
            expect(await prisma.integrationStockDocument.count({ where: { document_id: String(body.document_id) } })).toBe(0);
        }
    });

    test("AC18: a shortage answers 400 STOCK_INSUFFICIENT with a detail per refused line; nothing is stored", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: fgId(ISD.fg[0]), outlet_id: fx.outletId }, data: { qty: 1 } });
        await prisma.itemStockBalance.updateMany({ where: { item_id: fgId(ISD.fg[2]), outlet_id: fx.outletId }, data: { qty: 0 } });
        const body = rawStockDocument({ lines: [stockLine(ISD.fg[0], -2), stockLine(ISD.fg[1], -1), stockLine(ISD.fg[2], -1)] });

        const res = await send(body);

        expect(res.status).toBe(400);
        const json = (await res.json()) as ErrorBody;
        expect(json.code).toBe("STOCK_INSUFFICIENT");
        expect(json.details?.map((detail) => detail.path).sort()).toEqual([["lines", 0, "qty"], ["lines", 2, "qty"]]);
        // S05, API3: only path, fg_code, available_qty, and requested_qty; no internal id and no reservation data.
        const byLine = new Map((json.details as unknown as Array<Record<string, unknown>>).map((detail) => [(detail.path as number[])[1], detail]));
        expect(byLine.get(0)).toEqual({ path: ["lines", 0, "qty"], fg_code: ISD.fg[0], available_qty: 1, requested_qty: 2 });
        expect(byLine.get(2)).toEqual({ path: ["lines", 2, "qty"], fg_code: ISD.fg[2], available_qty: 0, requested_qty: 1 });
        const text = JSON.stringify(json);
        for (const key of ["item_id", "outlet_id", "reserved_qty", "on_hand_qty", "stock_condition"]) expect(text).not.toContain(key);
        expect(await prisma.integrationStockDocument.count({ where: { document_id: String(body.document_id) } })).toBe(0);
        expect(await balanceQty(fgId(ISD.fg[1]), fx.outletId)).toBe(SEED_QTY);
    });

    test("AC19, AC21: the refused document applies later as a new attempt, then replays, and another body conflicts", async () => {
        await prisma.itemStockBalance.updateMany({ where: { item_id: fgId(ISD.fg[0]), outlet_id: fx.outletId }, data: { qty: 1 } });
        const body = rawStockDocument({ lines: [stockLine(ISD.fg[0], -2)] });
        expect((await send(body)).status).toBe(400);
        await send(rawStockDocument({ kind: "receipt", lines: [stockLine(ISD.fg[0], 5)] }));

        const applied = await send(body);
        const replayed = await send(body);
        const conflict = await send({ ...body, lines: [stockLine(ISD.fg[0], -3)] });

        expect(((await applied.json()) as { data: { status: string } }).data.status).toBe("applied");
        expect(((await replayed.json()) as { data: { status: string } }).data.status).toBe("replayed");
        expect(conflict.status).toBe(409);
        expect(await balanceQty(fgId(ISD.fg[0]), fx.outletId)).toBe(4);
    });
});

describe("POST /stock-documents — auth (AB4, AB6, BR1)", () => {
    test("no key, a revoked key, and a user token are 401", async () => {
        const user = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "x@test.local" });
        const body = rawStockDocument();

        expect((await send(body, { Authorization: "" })).status).toBe(401);
        expect((await send(body, auth.revoked)).status).toBe(401);
        expect((await send(body, { Authorization: `Bearer ${user}` })).status).toBe(401);
        expect(await prisma.integrationStockDocument.count()).toBe(0);
    });

    test("a client without the scope is 403 INTEGRATION_FORBIDDEN_SCOPE; a suspended client is 403", async () => {
        const body = rawStockDocument();

        const noScope = await send(body, auth.noScope);
        const suspended = await send(body, auth.suspended);

        expect(noScope.status).toBe(403);
        expect(((await noScope.json()) as ErrorBody).code).toBe("INTEGRATION_FORBIDDEN_SCOPE");
        expect(suspended.status).toBe(403);
        expect(((await suspended.json()) as ErrorBody).code).toBe("INTEGRATION_CLIENT_SUSPENDED");
        expect(await prisma.integrationStockDocument.count()).toBe(0);
    });
});

describe("POST /stock-documents — refusals (N3, BR16, AB7)", () => {
    test("an Idempotency-Key that differs from document_id, or no header, is 422 and writes nothing", async () => {
        const body = rawStockDocument();

        const other = await send(body, {}, crypto.randomUUID());
        const missing = await send(body, {}, null);

        for (const res of [other, missing]) {
            expect(res.status).toBe(422);
            const json = (await res.json()) as ErrorBody;
            expect(json.code).toBe("VALIDATION_ERROR");
            expect(json.details?.[0]?.path).toEqual(["Idempotency-Key"]);
        }
        expect(await prisma.integrationStockDocument.count()).toBe(0);
    });

    test("an Idempotency-Key that equals document_id in another letter case is accepted (a UUID is case-insensitive)", async () => {
        const body = rawStockDocument({ lines: [stockLine(ISD.fg[0], -1)] });

        const res = await send(body, {}, String(body.document_id).toUpperCase());

        expect(res.status).toBe(200);
        expect(await balanceQty(fx.fgIds.get(ISD.fg[0])!, fx.outletId)).toBe(SEED_QTY - 1);
    });

    test("201 lines is 422 with an array path", async () => {
        const lines = Array.from({ length: 201 }, () => stockLine(ISD.fg[0], -1));

        const res = await send(rawStockDocument({ lines }));

        expect(res.status).toBe(422);
        expect(((await res.json()) as ErrorBody).details?.[0]?.path).toEqual(["lines"]);
    });

    // The global error handler answers every malformed JSON body with 400 HTTP_EXCEPTION (api.md corrected in T9).
    test("malformed JSON is 400 HTTP_EXCEPTION", async () => {
        const res = await app.request(PATH, {
            method: "POST",
            headers: { "content-type": "application/json", ...fx.client.authHeader, "Idempotency-Key": crypto.randomUUID() },
            body: "{\"document_id\":",
        });

        expect(res.status).toBe(400);
        expect(((await res.json()) as ErrorBody).code).toBe("HTTP_EXCEPTION");
    });

    test("a body above 512 KB is 413 PAYLOAD_TOO_LARGE and the logger reads no raw body", async () => {
        const warn = spyOn(logger, "warn");
        try {
            const res = await send(rawStockDocument({ padding: "x".repeat(530 * 1024) }));

            expect(res.status).toBe(413);
            expect(((await res.json()) as ErrorBody).code).toBe("PAYLOAD_TOO_LARGE");
            const entry = (warn.mock.calls as unknown[][]).find(([message]) => String(message).startsWith(`POST ${PATH} 413`));
            expect(entry).toBeDefined();
            expect(entry![1]).not.toHaveProperty("body");
        } finally {
            warn.mockRestore();
        }
        expect(await prisma.integrationStockDocument.count()).toBe(0);
    });
});
