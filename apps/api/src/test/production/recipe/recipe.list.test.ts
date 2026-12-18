import { beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { ResponseProductionRecipeListSchema } from "@erp/shared/production/recipe/recipe.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { createLegacyFg } from "../../fixtures/legacy-rows.js";
import {
    PREFIX,
    RECIPE_URL,
    READ_PERMS,
    bearer,
    cleanup,
    mint,
    seedChannels,
    seedFg,
    seedConvertedRm,
    seedIssuance,
    seedRecipe,
    seedRm,
    seedUnitConversion,
    setItem,
    storedLines,
} from "./recipe.fixture.js";

// GET /api/app/production/recipe: the list of FG items with two tabs, search, sort, and the Sales block (T9).
// `search=PRD-` keeps the rows of this test file apart from the rows of other test files.

const ANCHOR = "start_month=11&start_year=2026&horizon=4";
const SCOPE = `search=${PREFIX}`;

let reader: string;

beforeAll(async () => {
    reader = await mint(READ_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

const list = (token: string | null, query: string) =>
    app.request(`${RECIPE_URL}?${query}`, { headers: token ? bearer(token) : {} });

async function listBody(query: string) {
    const response = await list(reader, query);
    expect(response.status).toBe(200);
    return ResponseProductionRecipeListSchema.parse(((await response.json()) as { data: unknown }).data);
}

const skus = (body: { items: Array<{ sku: string }> }) => body.items.map((item) => item.sku);

describe("AC16: the two tabs split the FG items by recipe", () => {
    test("GOR-30 with a recipe shows in with_recipe, and MYS-50 without one shows in without_recipe", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        await seedFg(`${PREFIX}MYS-50`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 1 }]);

        const withRecipe = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);
        const withoutRecipe = await listBody(`recipe_state=without_recipe&${SCOPE}&${ANCHOR}`);

        expect(skus(withRecipe)).toEqual([`${PREFIX}GOR-30`]);
        expect(skus(withoutRecipe)).toEqual([`${PREFIX}MYS-50`]);
    });
});

describe("AC17: search matches the FG SKU and the component SKU", () => {
    test("a search of a component SKU part shows the recipe that holds the component, and an unknown text shows no row", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 1 }]);

        const byComponent = await listBody(`recipe_state=with_recipe&search=${PREFIX}FO-A&${ANCHOR}`);
        const unknown = await listBody(`recipe_state=with_recipe&search=${PREFIX}ZZZ&${ANCHOR}`);

        expect(skus(byComponent)).toEqual([`${PREFIX}GOR-30`]);
        expect(skus(unknown)).toEqual([]);
    });

    test("a % in the search text matches a component name literally", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const lav = await seedFg(`${PREFIX}LAV-50`);
        const pct = await seedRm(`${PREFIX}FO-50`);
        await prisma.item.update({ where: { id: pct.id }, data: { name: `${PREFIX}50% murni` } });
        const plain = await seedRm(`${PREFIX}FO-51`);
        await prisma.item.update({ where: { id: plain.id }, data: { name: `${PREFIX}50 murni` } });
        await seedRecipe(gor.id, [{ component_item_id: pct.id, quantity: 1 }]);
        await seedRecipe(lav.id, [{ component_item_id: plain.id, quantity: 1 }]);

        const body = await listBody(`recipe_state=with_recipe&search=${encodeURIComponent(`${PREFIX}50%`)}&${ANCHOR}`);

        expect(skus(body)).toEqual([`${PREFIX}GOR-30`]);
    });
});

describe("AC18: the list loads in offset batches of 50 with a total", () => {
    test("120 recipes give 50, 50, and 20 rows, and the total stays 120 on each batch", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        for (let index = 0; index < 120; index += 1) {
            const fg = await seedFg(`${PREFIX}G${String(index).padStart(3, "0")}`);
            await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);
        }

        const first = await listBody(`recipe_state=with_recipe&take=50&page=1&${SCOPE}&${ANCHOR}`);
        const second = await listBody(`recipe_state=with_recipe&take=50&page=2&${SCOPE}&${ANCHOR}`);
        const third = await listBody(`recipe_state=with_recipe&take=50&page=3&${SCOPE}&${ANCHOR}`);

        expect(first.items).toHaveLength(50);
        expect(second.items).toHaveLength(50);
        expect(third.items).toHaveLength(20);
        expect([first.total, second.total, third.total]).toEqual([120, 120, 120]);
        expect(second.page).toBe(2);
        expect(new Set([...skus(first), ...skus(second), ...skus(third)]).size).toBe(120);
    });
});

describe("AC19: the default sort is the newest update first", () => {
    test("GOR-30 saved today is listed before MYS-50 saved last week", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const mys = await seedFg(`${PREFIX}MYS-50`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await seedRecipe(mys.id, [{ component_item_id: fo.id, quantity: 1 }]);
        const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        await prisma.productionRecipe.update({ where: { item_id: mys.id }, data: { updated_at: lastWeek } });

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);

        expect(skus(body)).toEqual([`${PREFIX}GOR-30`, `${PREFIX}MYS-50`]);
    });
});

describe("AC43, AC44: NEW_LAUNCHING is hidden, DISCONTINUE is listed", () => {
    test("AC43: an FG item in NEW_LAUNCHING shows in no tab and no search", async () => {
        const newItem = await seedFg(`${PREFIX}NEW-01`);
        await setItem(newItem.id, { status: "NEW_LAUNCHING" });
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(newItem.id, [{ component_item_id: fo.id, quantity: 1 }]);

        const all = await listBody(`recipe_state=all&${SCOPE}&${ANCHOR}`);
        const bySearch = await listBody(`recipe_state=all&search=${PREFIX}NEW-01&${ANCHOR}`);

        expect(skus(all)).toEqual([]);
        expect(skus(bySearch)).toEqual([]);
    });

    test("AC44: the status filter DISCONTINUE lists MYS-50 and the filter ACTIVE does not", async () => {
        const mys = await seedFg(`${PREFIX}MYS-50`);
        await setItem(mys.id, { status: "DISCONTINUE" });

        const discontinue = await listBody(`status=DISCONTINUE&${SCOPE}&${ANCHOR}`);
        const active = await listBody(`status=ACTIVE&${SCOPE}&${ANCHOR}`);

        expect(skus(discontinue)).toEqual([`${PREFIX}MYS-50`]);
        expect(skus(active)).toEqual([]);
    });
});

describe("AC49, AC50: the Sales block shows the four months before the anchor month", () => {
    test("AC49: 2026-07 to 2026-10 show 120, 90, 100, and 110, summed over two channels", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await seedChannels();
        await seedIssuance(gor.id, "SHOPEE", 2026, 7, 70);
        await seedIssuance(gor.id, "TOKO", 2026, 7, 50);
        await seedIssuance(gor.id, "SHOPEE", 2026, 8, 90);
        await seedIssuance(gor.id, "SHOPEE", 2026, 9, 100);
        await seedIssuance(gor.id, "SHOPEE", 2026, 10, 110);

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);
        const [item] = body.items;

        expect(item?.calculation.period).toEqual({ start_month: 11, start_year: 2026, horizon: 4 });
        expect(item?.calculation.history.map((month) => [month.year, month.month, month.amount])).toEqual([
            [2026, 7, { available: true, value: 120 }],
            [2026, 8, { available: true, value: 90 }],
            [2026, 9, { available: true, value: 100 }],
            [2026, 10, { available: true, value: 110 }],
        ]);
    });

    test("AC49: an anchor of 2026-02 takes its history from 2025-10 to 2026-01, across the year change", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await seedChannels();
        await seedIssuance(gor.id, "SHOPEE", 2025, 12, 40);
        await seedIssuance(gor.id, "SHOPEE", 2026, 1, 15);

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&start_month=2&start_year=2026&horizon=4`);

        expect(body.items[0]?.calculation.history.map((month) => [month.year, month.month, month.amount])).toEqual([
            [2025, 10, { available: true, value: 0 }],
            [2025, 11, { available: true, value: 0 }],
            [2025, 12, { available: true, value: 40 }],
            [2026, 1, { available: true, value: 15 }],
        ]);
    });

    test("AC50: a month without issuance rows shows 0", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await seedChannels();
        await seedIssuance(gor.id, "SHOPEE", 2026, 10, 110);

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);

        expect(body.items[0]?.calculation.history.map((month) => month.amount)).toEqual([
            { available: true, value: 0 },
            { available: true, value: 0 },
            { available: true, value: 0 },
            { available: true, value: 110 },
        ]);
    });
});

describe("AC52, AC53: the list reads no old forecast table and shows FG items out of rules as unavailable", () => {
    test("AC52: an old forecast row of GOR-30 does not reach Forecast or Safety Stock, which show unavailable", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 1 }]);
        // Guards the old-row rule that stays until S12d: an old forecast row (fg_id) never reaches the item list.
        const legacyFg = await createLegacyFg("GOR-30");
        await prisma.forecast.create({
            data: {
                fg_id: legacyFg.id, month: 10, year: 2026, base_forecast: 100, final_forecast: 100,
                forecast_for: new Date(Date.UTC(2026, 9, 1)), generated_in: new Date(Date.UTC(2026, 9, 1)),
            },
        });

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);

        expect(body.items[0]?.calculation.forecast).toEqual({ available: false, value: null });
        expect(body.items[0]?.calculation.safety_stock).toEqual({ available: false, value: null });
    });

    test("AC53: MYS-50 (DISCONTINUE) with a recipe shows eligible false and unavailable months", async () => {
        const mys = await seedFg(`${PREFIX}MYS-50`);
        await setItem(mys.id, { status: "DISCONTINUE" });
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(mys.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await seedChannels();
        await seedIssuance(mys.id, "SHOPEE", 2026, 10, 110);

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);
        const [item] = body.items;

        expect(item?.calculation.eligible).toBe(false);
        expect(item?.calculation.history.every((month) => month.amount.available === false)).toBe(true);
    });
});

describe("AC14, AB8: list permission", () => {
    test("AC14: a token with production:recipe:read lists the recipes and answers 200", async () => {
        const response = await list(reader, `${SCOPE}&${ANCHOR}`);

        expect(response.status).toBe(200);
    });

    test("AB8: no token answers 401 and a token without the key answers 403", async () => {
        const noKey = await mint([]);

        expect((await list(null, `${SCOPE}&${ANCHOR}`)).status).toBe(401);
        expect((await list(noKey, `${SCOPE}&${ANCHOR}`)).status).toBe(403);
    });
});

describe("D09: the list sends the same statements for one row and for 100 rows", () => {
    const countStatements = async (query: string) => {
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        const response = await list(reader, query);
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        expect(response.status).toBe(200);
        return { calls, body: ResponseProductionRecipeListSchema.parse(((await response.json()) as { data: unknown }).data) };
    };

    test("a page of 1 row and a page of 100 rows out of 120 recipes send the same number of statements", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const first = await seedFg(`${PREFIX}G000`);
        await seedRecipe(first.id, [{ component_item_id: fo.id, quantity: 1 }]);
        const small = await countStatements(`recipe_state=with_recipe&take=1&${SCOPE}&${ANCHOR}`);
        for (let index = 1; index < 120; index += 1) {
            const fg = await seedFg(`${PREFIX}G${String(index).padStart(3, "0")}`);
            await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);
        }

        const large = await countStatements(`recipe_state=with_recipe&take=100&${SCOPE}&${ANCHOR}`);

        expect(small.body.items).toHaveLength(1);
        expect(large.body.items).toHaveLength(100);
        expect(small.calls).toBeGreaterThan(0);
        expect(large.calls).toBe(small.calls);
    });
});

// F1: the list lines carry the unit fields and no unit_options (BR37, BR39, BR43).
describe("BR37, BR39: the list lines show the unit and the value in the item unit, without unit_options", () => {
    test("a converted line and a default line carry unit_id, unit, and quantity_in_item_unit", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(fg.id, [
            { component_item_id: ka.id, quantity: 1000, unit_id: conversion.ktp },
            { component_item_id: btl.id, quantity: 2 },
        ]);

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);

        const [item] = body.items;
        expect(item?.lines[0]).toMatchObject({ unit_id: conversion.ktp, unit: `${PREFIX}PCS KTP`, quantity_in_item_unit: "1.436782" });
        expect(item?.lines[1]).toMatchObject({ unit_id: null, unit: `${PREFIX}UNIT`, quantity_in_item_unit: "2" });
        expect(item?.lines.every((line) => !("unit_options" in line))).toBe(true);
    });
});

describe("FT08: the list gives each line its stored id", () => {
    test("two lines of one component have different ids, equal to the stored line ids in order", async () => {
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        const alk = await seedRm(`${PREFIX}FO-ALK`);
        await seedRecipe(fg.id, [
            { component_item_id: alk.id, quantity: 10.85, use_size_calc: false },
            { component_item_id: alk.id, quantity: 0.7, use_size_calc: true },
        ]);

        const body = await listBody(`recipe_state=with_recipe&${SCOPE}&${ANCHOR}`);

        const lines = body.items.find((item) => item.item_id === fg.id)?.lines ?? [];
        const stored = await storedLines(fg.id);
        expect(lines.map((line) => line.id)).toEqual(stored.map((line) => line.id));
        expect(lines.every((line) => typeof line.id === "number")).toBe(true);
        expect(new Set(lines.map((line) => line.id)).size).toBe(2);
    });
});

describe("D09: converted lines keep the statement count of the list", () => {
    test("a page of 1 row and a page of 30 rows with converted lines send the same number of statements", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const count = async (take: number) => {
            const spy = spyOn(pg.Client.prototype, "query");
            spy.mockClear();
            const response = await list(reader, `recipe_state=with_recipe&take=${take}&${SCOPE}&${ANCHOR}`);
            const calls = spy.mock.calls.length;
            spy.mockRestore();
            expect(response.status).toBe(200);
            return { calls, items: ResponseProductionRecipeListSchema.parse(((await response.json()) as { data: unknown }).data).items };
        };
        for (let index = 0; index < 30; index += 1) {
            const fg = await seedFg(`${PREFIX}G${String(index).padStart(3, "0")}`);
            await seedRecipe(fg.id, [{ component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp }]);
        }

        const small = await count(1);
        const large = await count(30);

        expect(small.items).toHaveLength(1);
        expect(large.items).toHaveLength(30);
        expect(large.items.every((item) => item.lines[0]?.quantity_in_item_unit === "0.001437")).toBe(true);
        expect(large.calls).toBe(small.calls);
    });
});
