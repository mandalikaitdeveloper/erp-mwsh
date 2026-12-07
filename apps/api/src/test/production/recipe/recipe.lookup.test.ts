import { beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { ResponseProductionRecipeLookupListSchema } from "@erp/shared/production/recipe/recipe.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import {
    PREFIX,
    RECIPE_URL,
    READ_PERMS,
    WRITE_PERMS,
    bearer,
    cleanup,
    mint,
    seedConvertedRm,
    seedFg,
    seedRm,
    seedUnitConversion,
    setItem,
} from "./recipe.fixture.js";

// GET /api/app/production/recipe/lookup/components: the component combobox of the recipe sheet (BR6, BR12).
// `search=PRD-` keeps the rows of this file apart from the rows of other test files.

const LOOKUP_URL = `${RECIPE_URL}/lookup/components`;
const SCOPE = `search=${PREFIX}`;

let writer: string;
let reader: string;

beforeAll(async () => {
    writer = await mint(WRITE_PERMS);
    reader = await mint(READ_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

const lookup = (token: string | null, query: string) =>
    app.request(`${LOOKUP_URL}?${query}`, { headers: token ? bearer(token) : {} });

async function lookupBody(query: string) {
    const response = await lookup(writer, query);
    expect(response.status).toBe(200);
    return ResponseProductionRecipeLookupListSchema.parse(((await response.json()) as { data: unknown }).data);
}

const skus = (body: { items: Array<{ sku: string }> }) => body.items.map((item) => item.sku);

// The eligible set of the tests: FO-AAA (RM), KEM-GIF (bought FG), GS15-B (bought FG). The others are excluded.
async function seedLookupItems() {
    const fo = await seedRm(`${PREFIX}FO-AAA`);
    const kem = await seedFg(`${PREFIX}KEM-GIF`);
    await setItem(kem.id, { plan_purchase: true });
    const gs = await seedFg(`${PREFIX}GS15-B`);
    await setItem(gs.id, { plan_purchase: true });
    const unflaggedFg = await seedFg(`${PREFIX}FG-X`);
    const others = await seedRm(`${PREFIX}ATM-10`);
    await setItem(others.id, { is_others: true });
    const trashed = await seedRm(`${PREFIX}OLD-01`);
    await setItem(trashed.id, { deleted_at: new Date() });
    return { fo, kem, gs, unflaggedFg, others, trashed };
}

describe("S01, BR12: the lookup needs production:recipe:write", () => {
    test("no token answers 401", async () => {
        expect((await lookup(null, SCOPE)).status).toBe(401);
    });

    test("a token with production:recipe:read only answers 403 FORBIDDEN", async () => {
        await seedLookupItems();

        const response = await lookup(reader, SCOPE);

        expect(response.status).toBe(403);
        expect(((await response.json()) as { code: string }).code).toBe("FORBIDDEN");
    });
});

describe("BR6: the eligible components are live, Others off, and RM or bought FG items", () => {
    test("lists the RM item and the flagged FG item in SKU order, and no other item", async () => {
        await seedLookupItems();

        const body = await lookupBody(SCOPE);

        expect(skus(body)).toEqual([`${PREFIX}FO-AAA`, `${PREFIX}GS15-B`, `${PREFIX}KEM-GIF`]);
        expect(body.total).toBe(3);
        expect(body.items.map((item) => item.type)).toEqual(["RM", "FG", "FG"]);
    });

    test("each row carries the item id, the name, and the unit of the item", async () => {
        const { fo } = await seedLookupItems();

        const body = await lookupBody(`search=${PREFIX}FO-AAA`);

        expect(body.items).toEqual([{
            item_id: fo.id,
            sku: `${PREFIX}FO-AAA`,
            name: `${PREFIX}FO-AAA uji`,
            unit: `${PREFIX}UNIT`,
            type: "RM",
            // BR43: an item without a conversion has its item unit as the only option.
            unit_options: [expect.objectContaining({ name: `${PREFIX}UNIT`, ratio: { n: "1", d: "1" } })],
        }]);
    });

    test("recipe_item_id excludes the FG item of the recipe itself", async () => {
        const { gs } = await seedLookupItems();

        const body = await lookupBody(`${SCOPE}&recipe_item_id=${gs.id}`);

        expect(skus(body)).toEqual([`${PREFIX}FO-AAA`, `${PREFIX}KEM-GIF`]);
    });
});

describe("BR13-like search: by SKU and by name", () => {
    test("a SKU part finds the one item that holds it", async () => {
        await seedLookupItems();

        const body = await lookupBody(`search=${PREFIX}FO-A`);

        expect(skus(body)).toEqual([`${PREFIX}FO-AAA`]);
    });

    test("a name part finds the item case-insensitively", async () => {
        const { fo } = await seedLookupItems();
        await prisma.item.update({ where: { id: fo.id }, data: { name: `${PREFIX}Botol Kaca` } });

        const body = await lookupBody(`search=botol kaca`);

        expect(skus(body)).toEqual([`${PREFIX}FO-AAA`]);
    });

    test("a % or _ in the search text matches itself, not any text", async () => {
        const pct = await seedRm(`${PREFIX}P1`);
        await prisma.item.update({ where: { id: pct.id }, data: { name: `${PREFIX}50% murni` } });
        const plain = await seedRm(`${PREFIX}P2`);
        await prisma.item.update({ where: { id: plain.id }, data: { name: `${PREFIX}50 murni` } });
        const under = await seedRm(`${PREFIX}P3`);
        await prisma.item.update({ where: { id: under.id }, data: { name: `${PREFIX}a_b uji` } });
        const dash = await seedRm(`${PREFIX}P4`);
        await prisma.item.update({ where: { id: dash.id }, data: { name: `${PREFIX}axb uji` } });

        expect(skus(await lookupBody(`search=${encodeURIComponent(`${PREFIX}50%`)}`))).toEqual([`${PREFIX}P1`]);
        expect(skus(await lookupBody(`search=${encodeURIComponent(`${PREFIX}a_b`)}`))).toEqual([`${PREFIX}P3`]);
    });
});

describe("api.md: the window of the lookup (take at most 50, offset pages, exact total)", () => {
    test("take 51 answers 422", async () => {
        const response = await lookup(writer, `${SCOPE}&take=51`);

        expect(response.status).toBe(422);
    });

    test("a page past the last row answers no items and keeps the total", async () => {
        await seedLookupItems();
        for (let index = 0; index < 45; index += 1) {
            await seedRm(`${PREFIX}RM${String(index).padStart(2, "0")}`);
        }

        const third = await lookupBody(`${SCOPE}&take=20&page=3`);
        const beyond = await lookupBody(`${SCOPE}&take=20&page=4`);

        expect(third.items).toHaveLength(8);
        expect(third.total).toBe(48);
        expect(beyond.items).toEqual([]);
        expect(beyond.total).toBe(48);
    });
});

describe("D09: one statement per page, whatever the number of rows", () => {
    const countStatements = async (query: string) => {
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        const response = await lookup(writer, query);
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        expect(response.status).toBe(200);
        return { calls, body: ResponseProductionRecipeLookupListSchema.parse(((await response.json()) as { data: unknown }).data) };
    };

    test("a page of 1 row and a page of 40 rows send the same number of statements", async () => {
        await seedLookupItems();
        for (let index = 0; index < 40; index += 1) {
            await seedRm(`${PREFIX}RM${String(index).padStart(2, "0")}`);
        }

        const small = await countStatements(`${SCOPE}&take=1`);
        const large = await countStatements(`${SCOPE}&take=40`);

        expect(small.body.items).toHaveLength(1);
        expect(large.body.items).toHaveLength(40);
        expect(small.calls).toBeGreaterThan(0);
        expect(large.calls).toBe(small.calls);
    });
});

// F1: each item carries the units a line can pick (BR43).
describe("BR43: the lookup item carries unit_options", () => {
    test("a converted RM item lists the item unit first and then its conversion in tree order; a plain item lists its unit only", async () => {
        const conversion = await seedUnitConversion();
        await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        await seedRm(`${PREFIX}BTL-30`);

        const body = await lookupBody(SCOPE);

        const converted = body.items.find((item) => item.sku === `${PREFIX}KA-0.6MM`);
        const plain = body.items.find((item) => item.sku === `${PREFIX}BTL-30`);
        expect(converted?.unit_options?.map((option) => [option.unit_id, option.name])).toEqual([
            [conversion.kg, `${PREFIX}KG`],
            [conversion.pack, `${PREFIX}PACK`],
            [conversion.ktl, `${PREFIX}PCS KTL`],
            [conversion.ktp, `${PREFIX}PCS KTP`],
        ]);
        expect(converted?.unit_options?.[3]?.ratio).toEqual({ n: "1", d: "696" });
        expect(plain?.unit_options).toEqual([expect.objectContaining({ name: `${PREFIX}UNIT`, ratio: { n: "1", d: "1" } })]);
    });

    test("D09: a page of 1 row and a page of 40 rows with a converted item send the same number of statements", async () => {
        const conversion = await seedUnitConversion();
        await seedConvertedRm(`${PREFIX}A-CONV`, conversion);
        for (let index = 0; index < 40; index += 1) {
            await seedRm(`${PREFIX}RM${String(index).padStart(2, "0")}`);
        }
        const count = async (take: number) => {
            const spy = spyOn(pg.Client.prototype, "query");
            spy.mockClear();
            const response = await lookup(writer, `${SCOPE}&take=${take}`);
            const calls = spy.mock.calls.length;
            spy.mockRestore();
            expect(response.status).toBe(200);
            return { calls, body: ResponseProductionRecipeLookupListSchema.parse(((await response.json()) as { data: unknown }).data) };
        };

        const small = await count(1);
        const large = await count(40);

        expect(small.body.items[0]?.unit_options).toHaveLength(4);
        expect(large.body.items[0]?.unit_options).toHaveLength(4);
        expect(large.calls).toBe(small.calls);
    });
});
