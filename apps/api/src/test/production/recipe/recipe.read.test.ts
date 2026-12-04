import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseProductionRecipeSchema } from "@erp/shared/production/recipe/recipe.schema";
import app from "../../../app.js";
import {
    PREFIX,
    RECIPE_URL,
    READ_PERMS,
    bearer,
    cleanup,
    lineOf,
    mint,
    seedFg,
    seedRecipe,
    seedRm,
    setItem,
} from "./recipe.fixture.js";

// GET /api/app/production/recipe/:item_id: the recipe of one FG item for the edit sheet (T9, api.md).

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let reader: string;

beforeAll(async () => {
    reader = await mint(READ_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

const detail = (token: string | null, itemId: string) =>
    app.request(`${RECIPE_URL}/${itemId}`, { headers: token ? bearer(token) : {} });

async function detailBody(itemId: string) {
    const response = await detail(reader, itemId);
    expect(response.status).toBe(200);
    return ResponseProductionRecipeSchema.parse(((await response.json()) as { data: unknown }).data);
}

describe("AC11: the read shows the flag of each line", () => {
    test("the line FO-AAA 0.9 with the flag on reads back with use_size_calc true and quantity 0.9", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        await seedRecipe(fg.id, [
            { component_item_id: fo.id, quantity: 0.9, use_size_calc: true },
            { component_item_id: btl.id, quantity: 1, use_size_calc: false },
        ]);

        const body = await detailBody(fg.id);

        expect(body.lines.map((line) => [line.component_sku, line.quantity, line.use_size_calc])).toEqual([
            [`${PREFIX}FO-AAA`, 0.9, true],
            [`${PREFIX}BTL-30`, 1, false],
        ]);
        expect(body.line_count).toBe(2);
        expect(body.version).toBe(fg.version);
    });
});

describe("BR11: a stored line whose component left the rules is flagged in the read", () => {
    test("a trashed component, an Others component, and an FG component with the setting off each show their reason", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const trashed = await seedRm(`${PREFIX}FO-AAA`);
        const others = await seedRm(`${PREFIX}ATM-10`);
        const notBought = await seedFg(`${PREFIX}A10M-GOR`);
        await setItem(trashed.id, { deleted_at: new Date() });
        await setItem(others.id, { is_others: true });
        await seedRecipe(fg.id, [lineOf(trashed.id, 1), lineOf(others.id, 2), lineOf(notBought.id, 3)]);

        const body = await detailBody(fg.id);

        expect(body.lines.map((line) => [line.component_sku, line.valid, line.invalid_reason])).toEqual([
            [`${PREFIX}FO-AAA`, false, "TRASHED"],
            [`${PREFIX}ATM-10`, false, "OTHERS"],
            [`${PREFIX}A10M-GOR`, false, "NOT_BOUGHT"],
        ]);
    });
});

describe("the read of an FG item without a recipe", () => {
    test("an active FG item without a recipe answers 200 with no lines, for the first save of the sheet", async () => {
        const fg = await seedFg(`${PREFIX}MYS-50`);

        const body = await detailBody(fg.id);

        expect(body.lines).toEqual([]);
        expect(body.line_count).toBe(0);
        expect(body.description).toBeNull();
        expect(body.version).toBe(fg.version);
    });
});

describe("AC43, AC44: which FG items have a detail", () => {
    test("AC43: NEW_LAUNCHING, an RM item, a trashed FG item, and an unknown id answer 404", async () => {
        const newItem = await seedFg(`${PREFIX}NEW-01`);
        await setItem(newItem.id, { status: "NEW_LAUNCHING" });
        const rm = await seedRm(`${PREFIX}FO-AAA`);
        const trashedFg = await seedFg(`${PREFIX}GOR-30`);
        await setItem(trashedFg.id, { deleted_at: new Date() });

        for (const id of [newItem.id, rm.id, trashedFg.id, UNKNOWN_ID]) {
            const response = await detail(reader, id);
            expect(response.status).toBe(404);
            expect(((await response.json()) as { code: string }).code).toBe("ITEM_NOT_FOUND");
        }
    });

    test("AC44: an FG item in DISCONTINUE has a detail with its status", async () => {
        const mys = await seedFg(`${PREFIX}MYS-50`);
        await setItem(mys.id, { status: "DISCONTINUE" });

        const body = await detailBody(mys.id);

        expect(body.status).toBe("DISCONTINUE");
    });
});

describe("AC14, AB8: the read routes need production:recipe:read", () => {
    test("AC14: a read-only token reads the detail and answers 200", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        expect((await detail(reader, fg.id)).status).toBe(200);
    });

    test("AB8: no token answers 401 and a token without the key answers 403", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const noKey = await mint([]);

        expect((await detail(null, fg.id)).status).toBe(401);
        expect((await detail(noKey, fg.id)).status).toBe(403);
    });
});
