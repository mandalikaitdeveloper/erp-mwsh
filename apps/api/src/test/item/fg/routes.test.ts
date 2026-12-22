import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { holdLock } from "../../fixtures/race.js";
import { lineOf, seedRecipe } from "../../production/recipe/recipe.fixture.js";

const PREFIX = "IFR-";
const URL = "/api/app/item/fg";
const UNIT = `${PREFIX}UNIT`;
const OTHER_UNIT = `${PREFIX}OTHER-UNIT`;
const SIZES = [9911, 9912];
const WRITER_EMAIL = "item-fg-writer@test.local";

const tokens: Record<"fgRead" | "fgWrite" | "rmRead" | "rmWrite" | "none", string> = {
    fgRead: "",
    fgWrite: "",
    rmRead: "",
    rmWrite: "",
    none: "",
};

const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "Content-Type": "application/json" });

const fgBody = (sku: string, overrides: Record<string, unknown> = {}) => ({
    sku,
    name: `${PREFIX}GORGEOUS TUBEROSE 30ML`,
    category: `${PREFIX}Parfum`,
    unit: UNIT,
    size: SIZES[0]!,
    gender: "WOMEN",
    ...overrides,
});
// BR20: the update body has no `sku`.
const fgUpdate = (overrides: Record<string, unknown> = {}) => {
    const { sku: _sku, ...rest } = fgBody("unused", overrides);
    return rest;
};

async function cleanup(): Promise<void> {
    // Lines and recipes go before their items (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({ where: { recipe: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    // Conversions go after their items and before their units (Restrict FKs).
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: { in: [UNIT, OTHER_UNIT] } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: SIZES } } });
    await prisma.loggingActivity.deleteMany({ where: { email: WRITER_EMAIL } });
}

const seedFg = (sku: string) =>
    createItem(
        { type: "FG", data: { ...fgBody(sku), gender: "WOMEN" as const } },
        "seed@test.local",
    );
const seedRm = (sku: string) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT } }, "seed@test.local");

beforeAll(async () => {
    tokens.fgRead = await mint(["item:fg:read"], "item-fg-reader@test.local");
    tokens.fgWrite = await mint(["item:fg:read", "item:fg:write"], WRITER_EMAIL);
    tokens.rmRead = await mint(["item:rm:read"], "item-rm-reader@test.local");
    tokens.rmWrite = await mint(["item:rm:read", "item:rm:write"], "item-rm-writer@test.local");
    tokens.none = await mint([], "item-none@test.local");
});

beforeEach(cleanup);
afterAll(cleanup);

describe("FG item routes: 401 and 403", () => {
    test("AC16 answers 401 without a token on every route", async () => {
        const calls = [
            app.request(URL),
            app.request(`${URL}/00000000-0000-4000-8000-000000000000`),
            app.request(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }),
            app.request(`${URL}/00000000-0000-4000-8000-000000000000`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" }),
            app.request(`${URL}/plan-purchase`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" }),
        ];

        const statuses = (await Promise.all(calls)).map((response) => response.status);

        expect(statuses).toEqual([401, 401, 401, 401, 401]);
    });

    test("AC17 answers 403 for item:fg:read only on the bulk plan-purchase route and on the setting field", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const ids = [fg.id];

        const onBulk = await app.request(`${URL}/plan-purchase`, {
            method: "PATCH",
            headers: json(tokens.fgRead),
            body: JSON.stringify({ ids, plan_purchase: true }),
        });
        const onEdit = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.fgRead),
            body: JSON.stringify(fgUpdate({ plan_purchase: true, version: fg.version })),
        });

        expect([onBulk.status, onEdit.status]).toEqual([403, 403]);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(stored).toMatchObject({ plan_purchase: false, version: 1 });
    });

    test("AC15 answers 403 on the FG list for a token with item:rm:read only", async () => {
        const response = await app.request(URL, { headers: auth(tokens.rmRead) });

        expect(response.status).toBe(403);
    });

    test("answers 403 on the FG detail for a token with no key", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, { headers: auth(tokens.none) });

        expect(response.status).toBe(403);
    });

    test("answers 403 on FG create for a token with item:fg:read only, and stores nothing", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.fgRead),
            body: JSON.stringify(fgBody(`${PREFIX}NOPE`)),
        });

        expect(response.status).toBe(403);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}NOPE` } })).toBe(0);
    });

    test("answers 403 when only item:rm:write is held and the FG update is called, and the row stays", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify(fgUpdate({ version: fg.version })),
        });

        expect(response.status).toBe(403);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(row.sku).toBe(`${PREFIX}GOR-30`);
        expect(row.version).toBe(1);
    });
});

describe("FG item routes: Trash with the recipe delete (BR36, AB18)", () => {
    let trashOnly = "";
    let trashAndRead = "";
    beforeAll(async () => {
        trashOnly = await mint(["item:fg:delete"], "item-fg-trasher@test.local");
        trashAndRead = await mint(["item:fg:delete", "production:recipe:read"], "item-fg-trasher@test.local");
    });

    test("answers 401 for the Trash with the recipe delete without a token, and the item stays live", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}?delete_recipe=true&version=${fg.version}`, { method: "DELETE" });

        expect(response.status).toBe(401);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
    });

    test("AC79 answers 403 for the recipe delete without production:recipe:write, and the item and its recipe stay", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [lineOf(component.id, 2)]);
        await prisma.item.update({ where: { id: fg.id }, data: { version: 3 } });

        const response = await app.request(`${URL}/${fg.id}?delete_recipe=true&version=3`, {
            method: "DELETE",
            headers: auth(trashAndRead),
        });

        expect(response.status).toBe(403);
        expect(await response.json()).toMatchObject({ code: "FORBIDDEN" });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ deleted_at: null, version: 3 });
        expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: fg.id } })).toBe(1);
    });

    test("AB18 answers 403 before the transaction: a held item lock does not delay the refusal", async () => {
        const fg = await seedFg(`${PREFIX}GOR-31`);
        const component = await seedRm(`${PREFIX}FO-BBB`);
        await seedRecipe(fg.id, [lineOf(component.id, 2)]);
        const hold = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE`;
        });
        try {
            const refused = (async () => {
                const response = await app.request(`${URL}/${fg.id}?delete_recipe=true&version=${fg.version}`, {
                    method: "DELETE",
                    headers: auth(trashOnly),
                });
                return response.status;
            })();
            const outcome = await Promise.race([refused, Bun.sleep(3000).then(() => "waiting for the item lock")]);

            expect(outcome).toBe(403);
        } finally {
            await hold.release();
        }
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ deleted_at: null, version: fg.version });
        expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: fg.id } })).toBe(1);
    });
});

describe("FG item routes: list and detail", () => {
    test("lists only FG items as a paginated response and parses every row", async () => {
        await seedFg(`${PREFIX}GOR-30`);
        await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}?search=${PREFIX}`, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { items: unknown[]; total: number; page: number; take: number } };
        const items = z.array(ResponseItemSchema).parse(body.data.items);
        expect(items.map((item) => [item.sku, item.type])).toEqual([[`${PREFIX}GOR-30`, "FG"]]);
        expect(body.data).toMatchObject({ total: 1, page: 1, take: 25 });
    });

    test("AC1: answers 200 at take 500 with all 30 rows and the take in the meta", async () => {
        await seedFg(`${PREFIX}GOR-00`);
        await Promise.all(Array.from({ length: 29 }, (_, index) => seedFg(`${PREFIX}GOR-${String(index + 1).padStart(2, "0")}`)));

        const response = await app.request(`${URL}?take=500&search=${PREFIX}`, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { items: unknown[]; total: number; take: number } };
        expect(body.data.items).toHaveLength(30);
        expect(body.data.total).toBe(30);
        expect(body.data.take).toBe(500);
    });

    test("answers 422 for a take above 500", async () => {
        const response = await app.request(`${URL}?take=501`, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(422);
    });

    test("returns one FG item by id", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data)).toMatchObject({ id: fg.id, sku: `${PREFIX}GOR-30`, type: "FG", size: SIZES[0] });
    });

    test("answers 404 for an RM id on the FG detail route with item:fg:read", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(404);
    });

    test("answers 422 for an id that is not a guid", async () => {
        const response = await app.request(`${URL}/not-a-guid`, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(422);
    });
});

describe("FG item routes: create", () => {
    test("AC1 creates an FG item with 201 and writes one CREATE activity row", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgBody(`${PREFIX}GOR-30`)),
        });

        expect(response.status).toBe(201);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data)).toMatchObject({
            sku: `${PREFIX}GOR-30`,
            type: "FG",
            updated_by: WRITER_EMAIL,
            version: 1,
        });
        const logs = await prisma.loggingActivity.findMany({ where: { email: WRITER_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ activity: "CREATE" });
        expect(logs[0]!.description).toContain(`${PREFIX}GOR-30`);
    });

    test("AB2 answers 422 for a body type field and stores nothing", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgBody(`${PREFIX}TYPE`, { type: "RM" })),
        });

        expect(response.status).toBe(422);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}TYPE` } })).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });

    test("AC2 answers 422 for an RM field on FG create", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgBody(`${PREFIX}MIN`, { min_stock: 5 })),
        });

        expect(response.status).toBe(422);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}MIN` } })).toBe(0);
    });

    test("answers 409 SKU_TAKEN for a duplicate SKU and writes no second activity row", async () => {
        await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgBody(`${PREFIX}GOR-30`)),
        });

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("SKU_TAKEN");
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });
});

describe("FG item routes: update", () => {
    test("L6: a create with plan_purchase true, 2 supplier rows, and no preferred row answers 422 on suppliers, and stores no item", async () => {
        const sku = `${PREFIX}NOPREF`;
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgBody(sku, {
                plan_purchase: true,
                suppliers: [
                    { supplier_slug: "ifr-kj-01", unit_price: 2500, currency: "IDR", is_preferred: false },
                    { supplier_slug: "ifr-ap-01", unit_price: 900, currency: "IDR", is_preferred: false },
                ],
            })),
        });

        expect(response.status).toBe(422);
        const body = (await response.json()) as { details: Array<{ path: string[]; message: string }> };
        expect(body.details).toContainEqual(expect.objectContaining({ path: ["suppliers"], message: "Pilih satu supplier utama" }));
        expect(await prisma.item.count({ where: { sku } })).toBe(0);
    });

    test("AC20 updates an FG item and writes one UPDATE row with the old and new values", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgUpdate({ name: `${PREFIX}RENAMED`, version: fg.version })),
        });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data)).toMatchObject({ name: `${PREFIX}RENAMED`, version: 2, type: "FG" });
        const logs = await prisma.loggingActivity.findMany({ where: { email: WRITER_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ activity: "UPDATE" });
        expect(logs[0]!.description).toContain(`name "${PREFIX}GORGEOUS TUBEROSE 30ML" -> "${PREFIX}RENAMED"`);
    });

    test("AC3 and AB2 answer 422 for a body type of RM and the stored type stays FG", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgUpdate({ type: "RM", version: fg.version })),
        });

        expect(response.status).toBe(422);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(row).toMatchObject({ type: "FG", version: 1 });
    });

    test("AB2 answers 422 for an RM field on FG update", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgUpdate({ min_stock: 5, version: fg.version })),
        });

        expect(response.status).toBe(422);
    });

    test("answers 404 for an RM id on the FG update route with item:fg:write, and the RM row stays", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await app.request(`${URL}/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgUpdate({ version: rm.version })),
        });

        expect(response.status).toBe(404);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(row).toMatchObject({ type: "RM", version: 1 });
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });

    test("AB6 answers 409 STALE_VERSION for an old version and writes no activity row", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgUpdate({ version: 7 })),
        });

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("STALE_VERSION");
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });
});

// Unit conversion on an item (unit-conversion BR7, BR14): the status and the field of each 422.
describe("FG item routes: unit conversion", () => {
    const seedConversion = async (name: string, baseUnitName: string) => {
        const unit = await prisma.unit.upsert({
            where: { slug: baseUnitName.toLowerCase() },
            update: {},
            create: { name: baseUnitName, slug: baseUnitName.toLowerCase() },
        });
        return prisma.unitConversion.create({ data: { name: `${PREFIX}${name}`, base_unit_id: unit.id } });
    };
    const send = (method: "POST" | "PUT", path: string, body: Record<string, unknown>) =>
        app.request(`${URL}${path}`, { method, headers: json(tokens.fgWrite), body: JSON.stringify(body) });
    const fieldOf = async (response: Response) =>
        ((await response.json()) as { details: Array<{ path: string[] }> }).details.map((detail) => detail.path.join("."));

    test("AC10 creates an FG item with a conversion that has the item unit as base, and answers the conversion", async () => {
        const conversion = await seedConversion("KTP", UNIT);

        const response = await send("POST", "", fgBody(`${PREFIX}KTP-GOR`, { unit_conversion_id: conversion.id }));

        expect(response.status).toBe(201);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data).unit_conversion).toEqual({ id: conversion.id, name: conversion.name });
    });

    test("AC9 answers 422 on unit_conversion_id for a conversion with another base unit, and stores no item", async () => {
        const conversion = await seedConversion("KG-BASE", OTHER_UNIT);

        const response = await send("POST", "", fgBody(`${PREFIX}KTP-BAD`, { unit_conversion_id: conversion.id }));

        expect(response.status).toBe(422);
        expect(await fieldOf(response)).toEqual(["unit_conversion_id"]);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}KTP-BAD` } })).toBe(0);
    });

    test("AC17 answers 422 on unit for a unit change away from the base of the stored conversion, and the row stays", async () => {
        const conversion = await seedConversion("KTP", UNIT);
        const created = await seedFg(`${PREFIX}KTP-EDIT`);
        const withConversion = await send("PUT", `/${created.id}`, fgUpdate({ unit_conversion_id: conversion.id, version: created.version }));
        expect(withConversion.status).toBe(200);

        const response = await send("PUT", `/${created.id}`, fgUpdate({ unit: OTHER_UNIT, version: created.version + 1 }));

        expect(response.status).toBe(422);
        expect(await fieldOf(response)).toEqual(["unit"]);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: created.id } });
        expect(stored).toMatchObject({ unit_conversion_id: conversion.id, version: created.version + 1 });
    });
});

// F5 (security checkpoint, S06): the body limit runs before `validate`, so an oversized body
// answers 413 and writes nothing.
describe("S06: the body limit of the item writes", () => {
    const OVERSIZED = "x".repeat(600 * 1024);

    test("F5 answers 413 for an oversized create body and stores no item", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgBody(`${PREFIX}BIG-1`, { description: OVERSIZED })),
        });

        expect(response.status).toBe(413);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}BIG-1` } })).toBe(0);
    });

    test("F5 answers 413 for an oversized update body and keeps the row", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await app.request(`${URL}/${fg.id}`, {
            method: "PUT",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgUpdate({ version: fg.version, description: OVERSIZED })),
        });

        expect(response.status).toBe(413);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(row).toMatchObject({ version: 1 });
    });
});
