import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { flushRedis } from "../setup.js";
import {
    FIXED_NOW, ISD, SEED_QTY, type IsdFixture, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture,
    rawStockDocument, seedStock, stockLine,
} from "./stock-document/stock-document.fixture.js";

// S11 wire baseline (BR19) of POST /api/integration/v1/stock-documents, taken on the `staging` code:
// an applied document, a replayed document, and a 422 for an unknown FG code. T13 (S11 BR19) keeps the three shape files unchanged:
// ID7–ID11 change values and refusals (a 400 STOCK_INSUFFICIENT is a new error case, tested in the routes test), not these shapes.
// The fixture now holds item stock (seedStock), so the applied sale does not meet a shortage.
// The JSON files are frozen and edited by hand only; this test never writes them.
// It compares status, keys, types, and null-ness, never values. An array shows as "array".

type Shape = string | { [key: string]: Shape };
type Baseline = { status: number; body: Shape };
type Baseline422 = Baseline & { detail: Shape };

const readBaseline = <T>(name: string): T =>
    JSON.parse(readFileSync(new URL(`./baseline/${name}.shape.json`, import.meta.url), "utf8")) as T;

function shapeOf(value: unknown): Shape {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    if (typeof value === "object") {
        const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
        return Object.fromEntries(entries.map(([key, inner]) => [key, shapeOf(inner)]));
    }
    return typeof value;
}

const PATH = "/api/integration/v1/stock-documents";
let fx: IsdFixture;

const send = async (body: Record<string, unknown>) => {
    const text = JSON.stringify(body);
    const res = await app.request(PATH, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "content-length": String(Buffer.byteLength(text)),
            ...fx.client.authHeader,
            "Idempotency-Key": String(body.document_id),
        },
        body: text,
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeAll(async () => {
    setSystemTime(FIXED_NOW);
    fx = await createStockDocumentFixture();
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

describe("stock document wire baseline (S11 BR19)", () => {
    test("200 applied keeps its status and envelope", async () => {
        const expected = readBaseline<Baseline>("stock-document-applied");
        const { status, body } = await send(rawStockDocument({ lines: [stockLine(ISD.fg[0], -2)] }));

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect((body.data as { status: string }).status).toBe("applied");
    });

    test("200 replayed keeps its status and envelope", async () => {
        const expected = readBaseline<Baseline>("stock-document-replayed");
        const document = rawStockDocument();
        await send(document);

        const { status, body } = await send(document);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect((body.data as { status: string }).status).toBe("replayed");
    });

    test("400 for a shortage (ID8) has the STOCK_INSUFFICIENT envelope and one detail per refused line", async () => {
        const expected = readBaseline<Baseline422>("stock-document-400");
        const { status, body } = await send(rawStockDocument({ lines: [stockLine(ISD.fg[0], -(SEED_QTY + 1))] }));

        expect(status).toBe(expected.status);
        expect(body.code).toBe("STOCK_INSUFFICIENT");
        expect(shapeOf(body)).toEqual(expected.body);
        const details = body.details as unknown[];
        expect(details).toHaveLength(1);
        for (const detail of details) expect(shapeOf(detail)).toEqual(expected.detail);
    });

    test("422 for an unknown FG code keeps its status, envelope, and detail item", async () => {
        const expected = readBaseline<Baseline422>("stock-document-422");
        const { status, body } = await send(rawStockDocument({ lines: [stockLine("ISD-NOPE", -1)] }));

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        const details = body.details as unknown[];
        expect(details.length).toBeGreaterThan(0);
        for (const detail of details) expect(shapeOf(detail)).toEqual(expected.detail);
    });
});
