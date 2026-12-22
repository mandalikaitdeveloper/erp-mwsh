import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { TEST_STAFF_ID } from "../../setup.js";

const PREFIX = "IRR-";
const URL = "/api/app/item/rm";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9921;
const WRITER_EMAIL = "item-rm-writer-route@test.local";

const tokens: Record<"rmRead" | "rmWrite" | "fgRead" | "fgWrite" | "none", string> = {
    rmRead: "",
    rmWrite: "",
    fgRead: "",
    fgWrite: "",
    none: "",
};

const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "Content-Type": "application/json" });

const rmBody = (sku: string, overrides: Record<string, unknown> = {}) => ({
    sku,
    name: `${PREFIX}Botol Kaca`,
    category: `${PREFIX}Botol`,
    unit: UNIT,
    ...overrides,
});
// BR20: the update body has no `sku`.
const rmUpdate = (overrides: Record<string, unknown> = {}) => {
    const { sku: _sku, ...rest } = rmBody("unused", overrides);
    return rest;
};

async function cleanup(): Promise<void> {
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: WRITER_EMAIL } });
}

const seedRm = (sku: string, overrides: Record<string, unknown> = {}) =>
    createItem({ type: "RM", data: rmBody(sku, overrides) }, "seed@test.local");
const seedFg = (sku: string) =>
    createItem(
        { type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "MEN" } },
        "seed@test.local",
    );

beforeAll(async () => {
    tokens.rmRead = await mint(["item:rm:read"], "item-rm-reader-route@test.local");
    tokens.rmWrite = await mint(["item:rm:read", "item:rm:write"], WRITER_EMAIL);
    tokens.fgRead = await mint(["item:fg:read"], "item-fg-reader-route@test.local");
    tokens.fgWrite = await mint(["item:fg:read", "item:fg:write"], "item-fg-writer-route@test.local");
    tokens.none = await mint([], "item-none-route@test.local");
});

beforeEach(cleanup);
afterAll(cleanup);

describe("RM item routes: 401 and 403", () => {
    test("AC16 answers 401 without a token on every route", async () => {
        const id = "00000000-0000-4000-8000-000000000000";
        const headers = { "Content-Type": "application/json" };
        const calls = [
            app.request(URL),
            app.request(`${URL}/${id}`),
            app.request(URL, { method: "POST", headers, body: "{}" }),
            app.request(`${URL}/${id}`, { method: "PUT", headers, body: "{}" }),
        ];

        const statuses = (await Promise.all(calls)).map((response) => response.status);

        expect(statuses).toEqual([401, 401, 401, 401]);
    });

    test("answers 403 on the RM list for a token with item:fg:read only", async () => {
        const response = await app.request(URL, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(403);
    });

    test("answers 403 on the RM detail for a token with no key", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, { headers: auth(tokens.none) });

        expect(response.status).toBe(403);
    });

    test("answers 403 on RM create for a token with item:rm:read only, and stores nothing", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmRead),
            body: JSON.stringify(rmBody(`${PREFIX}NOPE`)),
        });

        expect(response.status).toBe(403);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}NOPE` } })).toBe(0);
    });

    test("answers 403 when only item:fg:write is held and the RM update is called, and the row stays", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(rmUpdate({ version: rm.version })),
        });

        expect(response.status).toBe(403);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(row).toMatchObject({ sku: `${PREFIX}BTL-1`, version: 1 });
    });
});

describe("RM item routes: list and detail", () => {
    test("lists only RM items as a paginated response and parses every row", async () => {
        await seedRm(`${PREFIX}BTL-1`, { min_stock: 4 });
        await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}?search=${PREFIX}`, { headers: auth(tokens.rmRead) });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { items: unknown[]; total: number; page: number; take: number } };
        const items = z.array(ResponseItemSchema).parse(body.data.items);
        expect(items.map((item) => [item.sku, item.type, item.min_stock])).toEqual([[`${PREFIX}BTL-1`, "RM", 4]]);
        expect(body.data).toMatchObject({ total: 1, page: 1, take: 25 });
    });

    test("BR1: answers 200 at take 500 with the take in the meta", async () => {
        await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}?take=500&search=${PREFIX}`, { headers: auth(tokens.rmRead) });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { items: unknown[]; take: number } };
        expect(body.data.items).toHaveLength(1);
        expect(body.data.take).toBe(500);
    });

    test("AC2: answers 422 for a take above 500", async () => {
        const response = await app.request(`${URL}?take=501`, { headers: auth(tokens.rmRead) });

        expect(response.status).toBe(422);
    });

    test("returns one RM item by id", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, { headers: auth(tokens.rmRead) });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data)).toMatchObject({ id: rm.id, type: "RM", is_others: false, size: null });
    });

    test("answers 404 for an FG id on the RM detail route with item:rm:read", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, { headers: auth(tokens.rmRead) });

        expect(response.status).toBe(404);
    });
});

describe("RM item routes: create", () => {
    test("creates an RM item with 201 and writes one CREATE activity row", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmBody(`${PREFIX}BTL-1`, { min_stock: 12.5, is_others: true })),
        });

        expect(response.status).toBe(201);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data)).toMatchObject({
            sku: `${PREFIX}BTL-1`,
            type: "RM",
            min_stock: 12.5,
            is_others: true,
            updated_by: WRITER_EMAIL,
        });
        const logs = await prisma.loggingActivity.findMany({ where: { email: WRITER_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ activity: "CREATE" });
        expect(logs[0]!.description).toContain(`${PREFIX}BTL-1`);
    });

    test("AB2 answers 422 for a body type field and for an FG field, and stores nothing", async () => {
        const withType = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmBody(`${PREFIX}TYPE`, { type: "FG" })),
        });
        const withSize = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmBody(`${PREFIX}SIZE`, { size: 30, gender: "MEN" })),
        });

        expect([withType.status, withSize.status]).toEqual([422, 422]);
        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}TYPE` } } })).toBe(0);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}SIZE` } })).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });

    test("answers 409 SKU_TAKEN for a duplicate SKU", async () => {
        await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmBody(`${PREFIX}BTL-1`)),
        });

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("SKU_TAKEN");
    });
});

describe("RM item routes: update", () => {
    test("L6: a create with 2 supplier rows and no preferred row answers 422 on suppliers, and stores no item", async () => {
        const sku = `${PREFIX}NOPREF`;
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmBody(sku, {
                suppliers: [
                    { supplier_slug: "irr-kj-01", unit_price: 2500, currency: "IDR", is_preferred: false },
                    { supplier_slug: "irr-ap-01", unit_price: 900, currency: "IDR", is_preferred: false },
                ],
            })),
        });

        expect(response.status).toBe(422);
        const body = (await response.json()) as { details: Array<{ path: string[]; message: string }> };
        expect(body.details).toContainEqual(expect.objectContaining({ path: ["suppliers"], message: "Pilih satu supplier utama" }));
        expect(await prisma.item.count({ where: { sku } })).toBe(0);
    });

    test("AC20 updates an RM item and writes one UPDATE row with the old and new values", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`, { min_stock: 4 });

        const response = await app.request(`${URL}/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmUpdate({ min_stock: 9, version: rm.version })),
        });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data)).toMatchObject({ min_stock: 9, version: 2, type: "RM" });
        const logs = await prisma.loggingActivity.findMany({ where: { email: WRITER_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ activity: "UPDATE" });
        expect(logs[0]!.description).toContain("min_stock 4 -> 9");
    });

    test("AB2 answers 422 for a body type of FG and the stored type stays RM", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmUpdate({ type: "FG", version: rm.version })),
        });

        expect(response.status).toBe(422);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(row).toMatchObject({ type: "RM", version: 1 });
    });

    test("answers 404 for an FG id on the RM update route with item:rm:write, and the FG row stays", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmUpdate({ version: fg.version })),
        });

        expect(response.status).toBe(404);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(row).toMatchObject({ type: "FG", version: 1 });
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });

    test("AB6 answers 409 STALE_VERSION for an old version and writes no activity row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmUpdate({ version: 7 })),
        });

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("STALE_VERSION");
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });
});

describe("RM item routes: no Rencanakan Pembelian", () => {
    test("AB6 answers 404 for PATCH /rm/plan-purchase and 422 for plan_purchase on RM create and update", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const bulk = await app.request(`${URL}/plan-purchase`, {
            method: "PATCH",
            headers: json(tokens.rmWrite),
            body: JSON.stringify({ ids: [rm.id], plan_purchase: true }),
        });
        const create = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmBody(`${PREFIX}SET`, { plan_purchase: true })),
        });
        const update = await app.request(`${URL}/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmUpdate({ plan_purchase: true, version: rm.version })),
        });

        expect([bulk.status, create.status, update.status]).toEqual([404, 422, 422]);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(stored).toMatchObject({ plan_purchase: false, version: 1 });
        expect(await prisma.item.count({ where: { sku: `${PREFIX}SET` } })).toBe(0);
    });
});

// F5 (security checkpoint, S06): the body limit runs before `validate`, so an oversized body
// answers 413 and writes nothing.
describe("S06: the body limit of the item writes", () => {
    const OVERSIZED = "x".repeat(600 * 1024);

    test("F5 answers 413 for an oversized create body and stores no item", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmBody(`${PREFIX}BIG-1`, { description: OVERSIZED })),
        });

        expect(response.status).toBe(413);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}BIG-1` } })).toBe(0);
    });

    test("F5 answers 413 for an oversized update body and keeps the row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(rmUpdate({ version: rm.version, description: OVERSIZED })),
        });

        expect(response.status).toBe(413);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(row).toMatchObject({ version: 1 });
    });
});
