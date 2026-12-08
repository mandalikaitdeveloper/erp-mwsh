import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem, listItems } from "../../modules/application/item/shared/item.shared.js";
import { TEST_STAFF_ID } from "../setup.js";
import { lineOf, seedRecipe } from "../production/recipe/recipe.fixture.js";

// T27: list search, filters, and sort (BR27, AC29, D09).

const PREFIX = "ILS-";
const PCS = `${PREFIX}PCS`;
const BOX = `${PREFIX}BOX`;
const SIZES = [9951, 9952];
const SUPPLIER_SLUG = `${PREFIX}kaca-jaya`.toLowerCase();

const tokens: Record<"fg" | "rm" | "fgSupplier", string> = { fg: "", rm: "", fgSupplier: "" };
const mint = (perms: string[], email = "item-list@test.local") =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

const list = async (type: "fg" | "rm", query: string, token = tokens[type]) => {
    const response = await app.request(`/api/app/item/${type}?${query}`, { headers: { Authorization: `Bearer ${token}` } });
    const body = (await response.json()) as { data?: { items: unknown[]; total: number; page: number } };
    return { status: response.status, items: body.data ? body.data.items.map((item) => ResponseItemSchema.parse(item)) : [], body };
};
const skus = (items: Array<{ sku: string }>) => items.map((item) => item.sku).sort();

type Row = { supplier_slug: string; unit_price: number; currency: "IDR"; is_preferred?: boolean };
type Fg = {
    sku: string; unit: string; category: string; size?: number; gender?: "WOMEN" | "MEN" | "UNISEX"; is_others?: boolean;
    plan_purchase?: boolean; suppliers?: Row[];
};
const seedFg = (item: Fg) =>
    createItem(
        {
            type: "FG",
            data: {
                sku: item.sku, name: `${PREFIX}Item`, category: item.category, unit: item.unit,
                size: item.size ?? SIZES[0]!, gender: item.gender ?? "WOMEN", is_others: item.is_others ?? false,
                plan_purchase: item.plan_purchase ?? false, ...(item.suppliers ? { suppliers: item.suppliers } : {}),
            },
        },
        "seed@test.local",
    );
const seedRm = (sku: string, unit = PCS, category = `${PREFIX}Botol`) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Item`, category, unit } }, "seed@test.local");

async function cleanup(): Promise<void> {
    // Lines and recipes go before their items (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({ where: { recipe: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: { in: [PCS, BOX] } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: SIZES } } });
}

beforeAll(async () => {
    tokens.fg = await mint(["item:fg:read"]);
    tokens.rm = await mint(["item:rm:read"]);
    tokens.fgSupplier = await mint(["item:fg:read", "supplier:read"], "item-list-supplier@test.local");
});
beforeEach(cleanup);
afterAll(cleanup);

describe("AC29 FG list filters and search (BR27)", () => {
    const seedMix = async () => {
        await seedFg({ sku: `${PREFIX}A`, unit: PCS, category: `${PREFIX}Parfum` });
        await seedFg({ sku: `${PREFIX}B`, unit: BOX, category: `${PREFIX}Parfum`, size: SIZES[1]!, gender: "MEN", is_others: true });
        await seedFg({ sku: `${PREFIX}C`, unit: BOX, category: `${PREFIX}Lotion`, gender: "UNISEX" });
        await seedRm(`${PREFIX}R`, BOX, `${PREFIX}Parfum`);
    };

    test("the unit filter shows only items with that unit", async () => {
        await seedMix();
        const box = await prisma.unit.findFirstOrThrow({ where: { name: BOX } });

        const result = await list("fg", `search=${PREFIX}&unit_id=${box.id}`);

        expect(skus(result.items)).toEqual([`${PREFIX}B`, `${PREFIX}C`]);
        expect(result.body.data?.total).toBe(2);
    });

    test("the search matches the unit name and the category name, case-insensitive", async () => {
        await seedMix();

        const byUnit = await list("fg", `search=${PREFIX.toLowerCase()}box`);
        const byCategory = await list("fg", `search=${PREFIX.toLowerCase()}lotion`);

        expect(skus(byUnit.items)).toEqual([`${PREFIX}B`, `${PREFIX}C`]);
        expect(skus(byCategory.items)).toEqual([`${PREFIX}C`]);
    });

    test("unit filter and category search work together", async () => {
        await seedMix();
        const box = await prisma.unit.findFirstOrThrow({ where: { name: BOX } });

        const result = await list("fg", `unit_id=${box.id}&search=${PREFIX}Parfum`);

        expect(skus(result.items)).toEqual([`${PREFIX}B`]);
    });

    test("the Others, size, and gender filters narrow the FG list", async () => {
        await seedMix();
        const size = await prisma.finishGoodSize.findFirstOrThrow({ where: { size: SIZES[1]! } });

        const others = await list("fg", `search=${PREFIX}&is_others=true`);
        const bySize = await list("fg", `search=${PREFIX}&size=${size.size}`);
        const byGender = await list("fg", `search=${PREFIX}&gender=UNISEX`);

        expect(skus(others.items)).toEqual([`${PREFIX}B`]);
        expect(skus(bySize.items)).toEqual([`${PREFIX}B`]);
        expect(skus(byGender.items)).toEqual([`${PREFIX}C`]);
    });

    test("the search matches the name of a readable supplier only (BR12)", async () => {
        await prisma.supplier.create({
            data: { code: `${PREFIX}SUP`, name: `${PREFIX}PT Kaca Jaya`, slug: SUPPLIER_SLUG, country: "Indonesia" },
        });
        await seedFg({
            sku: `${PREFIX}S`, unit: PCS, category: `${PREFIX}Parfum`,
            plan_purchase: true, suppliers: [{ supplier_slug: SUPPLIER_SLUG, unit_price: 1000, currency: "IDR", is_preferred: true }],
        });

        const withoutSupplierRead = await list("fg", "search=kaca");
        const withSupplierRead = await list("fg", "search=kaca", tokens.fgSupplier);

        expect(skus(withoutSupplierRead.items)).toEqual([]);
        expect(skus(withSupplierRead.items)).toEqual([`${PREFIX}S`]);
    });

    test("sortBy category orders by the category name, then by id", async () => {
        await seedMix();

        const asc = await list("fg", `search=${PREFIX}&sortBy=category&sortOrder=asc`);
        const desc = await list("fg", `search=${PREFIX}&sortBy=category&sortOrder=desc`);

        expect(asc.items.map((item) => item.category.name)).toEqual([`${PREFIX}Lotion`, `${PREFIX}Parfum`, `${PREFIX}Parfum`]);
        expect(desc.items.map((item) => item.category.name)).toEqual([`${PREFIX}Parfum`, `${PREFIX}Parfum`, `${PREFIX}Lotion`]);
    });

    test("the RM list refuses the FG-only filters size and gender with 422", async () => {
        const statuses = [(await list("rm", "gender=WOMEN")).status, (await list("rm", "size=1")).status];

        expect(statuses).toEqual([422, 422]);
    });

    test("the RM list filters Others and unit", async () => {
        const first = await seedRm(`${PREFIX}R1`, PCS);
        await seedRm(`${PREFIX}R2`, BOX);
        await prisma.item.update({ where: { id: first.id }, data: { is_others: true } });
        const box = await prisma.unit.findFirstOrThrow({ where: { name: BOX } });

        const others = await list("rm", `search=${PREFIX}&is_others=true`);
        const byUnit = await list("rm", `search=${PREFIX}&unit_id=${box.id}`);

        expect(skus(others.items)).toEqual([`${PREFIX}R1`]);
        expect(skus(byUnit.items)).toEqual([`${PREFIX}R2`]);
    });

    test("page=abc answers 422 (the web route falls back to page 1)", async () => {
        expect((await list("fg", "page=abc")).status).toBe(422);
    });
});

describe("AC80: recipe_line_count on the FG list and detail (BR36, D09)", () => {
    test("AC80 answers null without production:recipe:read, 2 with it, and the read adds one grouped query", async () => {
        const gift = await seedFg({ sku: `${PREFIX}GOR-30`, unit: PCS, category: `${PREFIX}Parfum` });
        const first = await seedRm(`${PREFIX}FO-AAA`);
        const second = await seedRm(`${PREFIX}FO-BBB`);
        await seedRecipe(gift.id, [lineOf(first.id, 2), lineOf(second.id, 1)]);
        const withRecipeRead = await mint(["item:fg:read", "production:recipe:read"], "item-list-recipe@test.local");
        const search = `search=${PREFIX}Parfum`;

        const without = await list("fg", search, tokens.fg);
        const read = await list("fg", search, withRecipeRead);
        const detailWithout = await app.request(`/api/app/item/fg/${gift.id}`, { headers: { Authorization: `Bearer ${tokens.fg}` } });
        const detailRead = await app.request(`/api/app/item/fg/${gift.id}`, { headers: { Authorization: `Bearer ${withRecipeRead}` } });

        expect(without.items[0]).toMatchObject({ sku: `${PREFIX}GOR-30`, recipe_line_count: null });
        expect(read.items[0]).toMatchObject({ sku: `${PREFIX}GOR-30`, recipe_line_count: 2 });
        expect(((await detailWithout.json()) as { data: { recipe_line_count: unknown } }).data.recipe_line_count).toBeNull();
        expect(((await detailRead.json()) as { data: { recipe_line_count: unknown } }).data.recipe_line_count).toBe(2);

        const countStatements = async (readRecipe: boolean) => {
            const spy = spyOn(pg.Client.prototype, "query");
            spy.mockClear();
            await listItems("FG", { search: `${PREFIX}Parfum`, take: 100 }, undefined, readRecipe);
            const calls = spy.mock.calls.length;
            spy.mockRestore();
            return calls;
        };
        expect((await countStatements(true)) - (await countStatements(false))).toBe(1);
    });
});

describe("D09 list query count", () => {
    const countStatements = async (query: Parameters<typeof listItems>[1]) => {
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        const result = await listItems("FG", query);
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        return { calls, result };
    };

    test("a list of 50 rows sends as many statements as a list of 5 rows, with search joining unit and category", async () => {
        for (let index = 0; index < 5; index += 1) {
            await seedFg({ sku: `${PREFIX}Q${index}`, unit: PCS, category: `${PREFIX}Parfum` });
        }
        const small = await countStatements({ search: `${PREFIX}pcs`, take: 100 });
        for (let index = 5; index < 50; index += 1) {
            await prisma.item.create({
                data: {
                    sku: `${PREFIX}Q${index}`, type: "FG", name: `${PREFIX}Item`, gender: "WOMEN",
                    category_id: small.result.items[0]!.category.id,
                    unit_id: (await prisma.unit.findFirstOrThrow({ where: { name: PCS } })).id,
                    size_id: (await prisma.finishGoodSize.findFirstOrThrow({ where: { size: SIZES[0]! } })).id,
                },
            });
        }

        const large = await countStatements({ search: `${PREFIX}pcs`, take: 100 });

        expect(small.result.items).toHaveLength(5);
        expect(large.result.items).toHaveLength(50);
        expect(large.calls).toBe(small.calls);
        expect(small.calls).toBeGreaterThan(0);
        // One statement for the rows, one for the count, one per relation of the include
        // (category, unit, size, unit conversion, suppliers, supplier; S8: forecast parameter row and its group): fixed, never one per row.
        expect(small.calls).toBeLessThanOrEqual(10);
    });
});
