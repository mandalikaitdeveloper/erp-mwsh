import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

// S11 wire baseline (BR19) of GET /api/integration/v1/outlets/{code}/stock, taken on the `staging` code.
// The JSON file is frozen and edited by hand only; this test never writes it.
// It compares status, keys, types, and null-ness, never values. A union such as "string|null" means the
// fixture holds rows of both kinds. An array shows as "array" and its items are checked as their own shape.

type Shape = string | { [key: string]: Shape };

const baseline = JSON.parse(readFileSync(new URL("./baseline/outlet-stock.shape.json", import.meta.url), "utf8")) as {
    page_with_cursor: { status: number; body: Shape; item: Shape };
    last_page: { status: number; body: Shape };
    by_fg_codes: { status: number; body: Shape; item: Shape };
    unknown_fg_code_422: { status: number; body: Shape; detail: Shape };
    empty_outlet: { status: number; body: Shape };
};

function shapeOf(value: unknown): Shape {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    if (typeof value === "object") {
        const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
        return Object.fromEntries(entries.map(([key, inner]) => [key, shapeOf(inner)]));
    }
    return typeof value;
}

// Merges the shapes of flat rows: a key with several types becomes "a|b" (sorted).
function unionShape(rows: Record<string, unknown>[]): Shape {
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].sort((a, b) => a.localeCompare(b));
    return Object.fromEntries(keys.map((key) => [key, [...new Set(rows.map((row) => shapeOf(row[key]) as string))].sort().join("|")]));
}

const PREFIX = "blstk-";
const OUTLET_CODE = "BLSTK-1";
const EMPTY_OUTLET_CODE = "BLSTK-2";
const businessMonth = new Date(`${currentPeriodMonth()}-01T00:00:00.000Z`);
const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));

let auth: { Authorization: string } = { Authorization: "" };
let outletId = "";

type Body = { data: { items: Record<string, unknown>[]; next_cursor: string | null } & Record<string, unknown>; details?: unknown[] } & Record<string, unknown>;
const get = async (code: string, query = "") => {
    const res = await app.request(`/api/integration/v1/outlets/${encodeURIComponent(code)}/stock${query ? `?${query}` : ""}`, { headers: auth });
    return { status: res.status, body: (await res.json()) as Body };
};

const cleanup = async () => {
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "stkbaseline", scopes: ["integration:outlet-stock:read"] })).authHeader;
    outletId = (await prisma.outlet.create({ data: { code: OUTLET_CODE, slug: `${PREFIX}outlet`, name: "BL Stock Outlet" } })).id;
    await prisma.outlet.create({ data: { code: EMPTY_OUTLET_CODE, slug: `${PREFIX}empty`, name: "BL Empty Outlet" } });
    const a = await prisma.finishGood.create({ data: { code: "BLSTK-A", slug: `${PREFIX}a`, name: "BL Stock a" } });
    const b = await prisma.finishGood.create({ data: { code: "BLSTK-B", slug: `${PREFIX}b`, name: "BL Stock b" } });
    await prisma.finishGood.create({ data: { code: "BLSTK-C", slug: `${PREFIX}c`, name: "BL Stock c" } }); // no stock row
    await prisma.fGStock.create({ data: { fg_id: a.id, location_id: outletId, period_month: businessMonth, qty: 5, updated_at: at(1), stock_condition: "GOOD" } });
    await prisma.fGStock.create({ data: { fg_id: b.id, location_id: outletId, period_month: businessMonth, qty: 3, updated_at: at(2), stock_condition: "GOOD" } });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("outlet stock wire baseline (S11 BR19)", () => {
    test("200 page with a next_cursor keeps its envelope and item shape", async () => {
        const expected = baseline.page_with_cursor;
        const { status, body } = await get(OUTLET_CODE, "take=1");

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect(body.data.items).toHaveLength(1);
        expect(unionShape(body.data.items)).toEqual(expected.item);
    });

    test("200 last page has a null next_cursor", async () => {
        const expected = baseline.last_page;
        const { status, body } = await get(OUTLET_CODE);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect(body.data.items).toHaveLength(2);
    });

    test("200 by fg_codes keeps its item shape, with a value and a null updated_at", async () => {
        const expected = baseline.by_fg_codes;
        const { status, body } = await get(OUTLET_CODE, "fg_codes=BLSTK-A,BLSTK-C");

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect(body.data.items.map((item) => item.updated_at === null)).toEqual([false, true]);
        expect(unionShape(body.data.items)).toEqual(expected.item);
    });

    test("200 for an outlet without stock has a null last_updated_at", async () => {
        const expected = baseline.empty_outlet;
        const { status, body } = await get(EMPTY_OUTLET_CODE);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect(body.data.items).toHaveLength(0);
    });

    test("422 for an unknown fg code keeps its envelope and detail item", async () => {
        const expected = baseline.unknown_fg_code_422;
        const { status, body } = await get(OUTLET_CODE, "fg_codes=BLSTK-Z");

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect(body.details?.length).toBeGreaterThan(0);
        for (const detail of body.details ?? []) expect(shapeOf(detail)).toEqual(expected.detail);
    });
});
