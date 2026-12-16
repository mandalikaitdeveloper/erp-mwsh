import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

// S11 wire baseline (BR19) of the integration endpoints that S11 must NOT change, taken on the `staging` code:
// GET /outlets, GET /outlets/{code}, GET /warehouses, GET /warehouses/{slug}.
// The JSON files are frozen and edited by hand only; this test never writes them.
// It compares status, keys, types, and null-ness, never values. A union such as "string|null" means the
// fixture holds rows of both kinds. An array shows as "array" and its items are checked as their own shape.

type Shape = string | { [key: string]: Shape };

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

// Merges the shapes of flat rows: a key with several types becomes "a|b" (sorted).
function unionShape(rows: Record<string, unknown>[]): Shape {
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].sort((a, b) => a.localeCompare(b));
    return Object.fromEntries(keys.map((key) => [key, [...new Set(rows.map((row) => shapeOf(row[key]) as string))].sort().join("|")]));
}

type PageBaseline = { status: number; body: Shape; item: Shape; nested?: Shape };
type DetailBaseline = { status: number; body: Shape; nested: Shape };

const PREFIX = "blun-";
const at = (seconds: number) => new Date(Date.UTC(2097, 0, 1, 0, 0, seconds));
const OUTLET_BASE = "/api/integration/v1/outlets";
const WAREHOUSE_BASE = "/api/integration/v1/warehouses";

let auth: { Authorization: string } = { Authorization: "" };

type Body = { data: Record<string, unknown> & { items?: Record<string, unknown>[] } } & Record<string, unknown>;
const get = async (url: string) => {
    const res = await app.request(url, { headers: auth });
    return { status: res.status, body: (await res.json()) as Body };
};
const nestedOf = (rows: Record<string, unknown>[], key: string) =>
    rows.flatMap((row) => row[key] as Record<string, unknown>[]);

const cleanup = async () => {
    await prisma.outletWarehouse.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({
        code: "unchanged", scopes: ["integration:outlet:read", "integration:warehouse:read"],
    })).authHeader;

    // A full outlet and a bare one (every nullable field empty); a full warehouse and a bare one.
    await prisma.outlet.create({
        data: { slug: `${PREFIX}out-1`, code: "BLUN-1", name: "BLUN Outlet 1", type: "RETAIL", phone: "021555", address: "Jl. Baseline 1", latitude: -6.2, longitude: 106.8, updated_at: at(1) },
    });
    await prisma.outlet.create({ data: { slug: `${PREFIX}out-2`, code: "BLUN-2", name: "BLUN Outlet 2", updated_at: at(2) } });
    const full = await prisma.warehouse.create({
        data: { slug: `${PREFIX}wh-1`, name: "BLUN Warehouse 1", type: ["FINISH_GOODS"], address: "Jl. Gudang 1", latitude: 106.8, longitude: -6.2, updated_at: at(1) },
    });
    await prisma.warehouse.create({ data: { slug: `${PREFIX}wh-2`, name: "BLUN Warehouse 2", type: ["RAW_MATERIAL"], updated_at: at(2) } });
    const outlet = await prisma.outlet.findUniqueOrThrow({ where: { slug: `${PREFIX}out-1` } });
    await prisma.outletWarehouse.create({ data: { outlet_id: outlet.id, warehouse_id: full.id, priority: 1 } });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("unchanged integration endpoints wire baseline (S11 BR19)", () => {
    test("GET /outlets keeps its page envelope, row shape, and supplier shape", async () => {
        const expected = readBaseline<PageBaseline>("outlets-list");
        const { status, body } = await get(`${OUTLET_BASE}?search=BLUN`);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        const items = body.data.items!;
        expect(items).toHaveLength(2);
        expect(unionShape(items)).toEqual(expected.item);
        const suppliers = nestedOf(items, "suppliers");
        expect(suppliers.length).toBeGreaterThan(0);
        expect(unionShape(suppliers)).toEqual(expected.nested!);
    });

    test("GET /outlets/{code} keeps its detail envelope and supplier shape", async () => {
        const expected = readBaseline<DetailBaseline>("outlet-detail");
        const { status, body } = await get(`${OUTLET_BASE}/BLUN-1`);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        const suppliers = body.data.suppliers as Record<string, unknown>[];
        expect(suppliers.length).toBeGreaterThan(0);
        expect(unionShape(suppliers)).toEqual(expected.nested);
    });

    test("GET /warehouses keeps its page envelope and row shape", async () => {
        const expected = readBaseline<PageBaseline>("warehouses-page");
        const { status, body } = await get(`${WAREHOUSE_BASE}?search=BLUN`);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        const items = body.data.items!;
        expect(items).toHaveLength(2);
        expect(unionShape(items)).toEqual(expected.item);
    });

    test("GET /warehouses/{slug} keeps its detail envelope and outlet shape", async () => {
        const expected = readBaseline<DetailBaseline>("warehouse-detail");
        const { status, body } = await get(`${WAREHOUSE_BASE}/${PREFIX}wh-1`);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        const outlets = body.data.outlets as Record<string, unknown>[];
        expect(outlets.length).toBeGreaterThan(0);
        expect(unionShape(outlets)).toEqual(expected.nested);
    });
});
