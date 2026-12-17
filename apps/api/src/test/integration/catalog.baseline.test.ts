import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

// S11 wire baseline (BR19) of the catalog reads, taken on the `staging` code before the S11 contract change:
// GET /catalog/finished-goods (feed), /page, /filter-options, and GET /catalog/outlets.
// The JSON files are frozen and edited by hand only; this test never writes them.
// It compares status, keys, types, and null-ness, never values. A field that is null in one row and a value in
// another shows as a union such as "number|null"; the fixture below has rows for both. An array shows as "array"
// and its items are checked as their own shape.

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

// Merges the shapes of many rows: a key with several types becomes "a|b" (sorted).
function unionShape(rows: unknown[]): Shape {
    const shapes = rows.map(shapeOf);
    const keys = [...new Set(shapes.flatMap((shape) => (typeof shape === "object" ? Object.keys(shape) : [])))].sort((a, b) => a.localeCompare(b));
    return Object.fromEntries(keys.map((key) => {
        const inner = shapes.flatMap((shape) => (typeof shape === "object" && key in shape ? [shape[key]!] : []));
        const objects = inner.filter((item): item is { [key: string]: Shape } => typeof item === "object");
        if (objects.length === inner.length) return [key, unionShape(rows.map((row) => (row as Record<string, unknown>)[key]).filter((item) => item !== null && typeof item === "object"))];
        const names = [...new Set(inner.map((item) => (typeof item === "string" ? item : "object")))].sort();
        return [key, names.join("|")];
    }));
}

// ID4: an item cannot hold the null size, category, or unit that the old FG fixture held. The saved baseline keeps
// "null|X" (the wire type, api.md); the live shape of these three keys is the non-null "X".
const NON_NULL_ON_ITEMS = ["size", "category", "unit"];
const itemShape = (shape: Shape): Shape =>
    typeof shape === "string" ? shape : Object.fromEntries(Object.entries(shape).map(([key, inner]) => [
        key, NON_NULL_ON_ITEMS.includes(key) && typeof inner === "string" ? inner.replace(/^null\|/, "") : inner,
    ]));

type FeedBaseline ={ status: number; body_with_cursor: Shape; body_last_page: Shape; item: Shape };
type PageBaseline = { status: number; body: Shape; item: Shape };
type OptionsBaseline = { status: number; body: Shape; category: Shape; size: string };
type OutletsBaseline = FeedBaseline;

const FG_PREFIX = "blfg-";
const SKU_PREFIX = "BLFG-"; // S11: the FG catalog reads items, keyed by SKU
const OUTLET_PREFIX = "blout-";
const CAT = `${FG_PREFIX}cat`;
const UNIT = `${FG_PREFIX}unit`;
const SIZE = 7101;
const SINCE = "2098-12-31T00:00:00.000Z";
const at = (seconds: number) => new Date(Date.UTC(2099, 0, 1, 0, 0, seconds));
const FG_BASE = "/api/integration/v1/catalog/finished-goods";
const OUTLET_BASE = "/api/integration/v1/catalog/outlets";

let auth: { Authorization: string } = { Authorization: "" };

type Envelope = { data: { items: Record<string, unknown>[]; next_cursor: string | null } & Record<string, unknown> } & Record<string, unknown>;
const get = async (url: string) => {
    const res = await app.request(url, { headers: auth });
    return { status: res.status, body: (await res.json()) as Envelope };
};

const cleanup = async () => {
    await prisma.item.deleteMany({ where: { sku: { startsWith: SKU_PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: FG_PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.unit.deleteMany({ where: { slug: UNIT } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "catbaseline" })).authHeader;

    const [category, size, unit] = await Promise.all([
        prisma.itemCategory.create({ data: { slug: CAT, name: "BL Cat" } }),
        prisma.finishGoodSize.create({ data: { size: SIZE } }),
        prisma.unit.create({ data: { slug: UNIT, name: "BL PCS" } }),
    ]);
    // A full row, a row with every nullable field empty, and a deleted row (tombstone in the incremental feed).
    // An FG item always has a category, a unit, a size, and a gender (NOT NULL and items_type_fields_check): only
    // description and deleted_at stay nullable, so the row with empty fields differs from the old FG fixture (ID4).
    const base = { type: "FG" as const, category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN" as const };
    await prisma.item.create({
        data: { ...base, sku: "BLFG-1", name: "BL FG 1", status: "ACTIVE", description: "BL description", updated_at: at(1) },
    });
    await prisma.item.create({ data: { ...base, sku: "BLFG-2", name: "BL FG 2", updated_at: at(2) } });
    await prisma.item.create({ data: { ...base, sku: "BLFG-DEL", name: "BL FG deleted", deleted_at: at(3), updated_at: at(3) } });
    await prisma.outlet.create({
        data: { code: "BLOUT-1", slug: `${OUTLET_PREFIX}1`, name: "BL Outlet 1", type: "RETAIL", phone: "021555", address: "Jl. Baseline 1", latitude: -6.2, longitude: 106.8, updated_at: at(1) },
    });
    await prisma.outlet.create({ data: { code: "BLOUT-2", slug: `${OUTLET_PREFIX}2`, name: "BL Outlet 2", updated_at: at(2) } });
    await prisma.outlet.create({ data: { code: "BLOUT-DEL", slug: `${OUTLET_PREFIX}del`, name: "BL Outlet deleted", deleted_at: at(3), updated_at: at(3) } });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("catalog wire baseline (S11 BR19)", () => {
    test("GET /catalog/finished-goods keeps its feed envelope and row shape", async () => {
        const expected = readBaseline<FeedBaseline>("catalog-fg-feed");
        const codes = "codes=BLFG-1,BLFG-2";

        // Full mode, first page of one row: a next_cursor string.
        const first = await get(`${FG_BASE}?${codes}&take=1`);
        expect(first.status).toBe(expected.status);
        expect(shapeOf(first.body)).toEqual(expected.body_with_cursor);

        // Full mode, last page: next_cursor is null.
        const last = await get(`${FG_BASE}?${codes}&take=500`);
        expect(last.status).toBe(expected.status);
        expect(shapeOf(last.body)).toEqual(expected.body_last_page);

        // Incremental mode returns the deleted row too: deleted_at is a string there.
        const incremental = await get(`${FG_BASE}?updated_since=${SINCE}&take=500`);
        expect(incremental.status).toBe(expected.status);
        const rows = incremental.body.data.items.filter((row) => String(row.code).startsWith(SKU_PREFIX));
        expect(rows).toHaveLength(3);
        expect(rows.some((row) => row.deleted_at === null)).toBe(true);
        expect(rows.some((row) => row.deleted_at !== null)).toBe(true);
        expect(unionShape([...rows, ...first.body.data.items])).toEqual(itemShape(expected.item));
    });

    test("GET /catalog/finished-goods/page keeps its page envelope and row shape", async () => {
        const expected = readBaseline<PageBaseline>("catalog-fg-page");
        const { status, body } = await get(`${FG_BASE}/page?search=BLFG`);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        expect(body.data.items).toHaveLength(2);
        expect(unionShape(body.data.items)).toEqual(itemShape(expected.item));
    });

    test("GET /catalog/finished-goods/filter-options keeps its shape", async () => {
        const expected = readBaseline<OptionsBaseline>("catalog-fg-filter-options");
        const { status, body } = await get(`${FG_BASE}/filter-options`);

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
        const data = body.data as unknown as { categories: Record<string, unknown>[]; sizes: unknown[] };
        const own = data.categories.filter((category) => String(category.slug).startsWith(FG_PREFIX));
        expect(own).toHaveLength(1);
        expect(unionShape(own)).toEqual(expected.category);
        expect(data.sizes.length).toBeGreaterThan(0);
        for (const size of data.sizes) expect(shapeOf(size)).toBe(expected.size);
    });

    test("GET /catalog/outlets keeps its feed envelope and row shape", async () => {
        const expected = readBaseline<OutletsBaseline>("catalog-outlets");

        const first = await get(`${OUTLET_BASE}?codes=BLOUT-1,BLOUT-2&take=1`);
        expect(first.status).toBe(expected.status);
        expect(shapeOf(first.body)).toEqual(expected.body_with_cursor);

        const last = await get(`${OUTLET_BASE}?codes=BLOUT-1,BLOUT-2&take=500`);
        expect(last.status).toBe(expected.status);
        expect(shapeOf(last.body)).toEqual(expected.body_last_page);

        const incremental = await get(`${OUTLET_BASE}?updated_since=${SINCE}&take=500`);
        expect(incremental.status).toBe(expected.status);
        const rows = incremental.body.data.items.filter((row) => String(row.slug).startsWith(OUTLET_PREFIX));
        expect(rows).toHaveLength(3);
        expect(rows.some((row) => row.deleted_at !== null)).toBe(true);
        expect(unionShape([...rows, ...first.body.data.items])).toEqual(expected.item);
    });
});
