import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseProductionRecipeSchema } from "@erp/shared/production/recipe/recipe.schema";
import app from "../../../app.js";
import { createItem, updateItem } from "../../../modules/application/item/shared/item.shared.js";
import { update as updateUnitConversion } from "../../../modules/application/master/unit-conversion/unit-conversion.service.js";
import {
    PREFIX,
    RECIPE_URL,
    READ_PERMS,
    bearer,
    cleanup,
    lineOf,
    mint,
    seedConvertedRm,
    seedFg,
    seedRecipe,
    seedRm,
    seedUnitConversion,
    setItem,
    storedLines,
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

describe("FT08: the read gives each line its stored id", () => {
    test("two lines of one component have different ids, equal to the stored line ids in order", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const alk = await seedRm(`${PREFIX}FO-ALK`);
        await seedRecipe(fg.id, [
            { component_item_id: alk.id, quantity: 10.85, use_size_calc: false },
            { component_item_id: alk.id, quantity: 0.7, use_size_calc: true },
        ]);

        const body = await detailBody(fg.id);

        const stored = await storedLines(fg.id);
        expect(body.lines.map((line) => line.id)).toEqual(stored.map((line) => line.id));
        expect(body.lines.every((line) => typeof line.id === "number")).toBe(true);
        expect(new Set(body.lines.map((line) => line.id)).size).toBe(2);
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

// F1: the detail shows the line unit and the value in the item unit (BR37, BR39, BR40, AC94, AC95).
describe("BR37, BR39: the detail carries the unit fields and the unit list of each line", () => {
    test("a line with a unit of the conversion shows its unit, its value in the item unit, and the options", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(fg.id, [
            { component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp },
            { component_item_id: btl.id, quantity: 3 },
        ]);

        const body = await detailBody(fg.id);

        expect(body.lines[0]).toMatchObject({ unit_id: conversion.ktp, unit: `${PREFIX}PCS KTP`, quantity_in_item_unit: "0.001437" });
        expect(body.lines[0]?.unit_options).toHaveLength(4);
        expect(body.lines[1]).toMatchObject({ unit_id: null, unit: `${PREFIX}UNIT`, quantity_in_item_unit: "3" });
        expect(body.lines[1]?.unit_options).toEqual([
            expect.objectContaining({ name: `${PREFIX}UNIT`, ratio: { n: "1", d: "1" } }),
        ]);
    });

    test("a line whose component left the rules keeps its unit fields and its reason", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(fg.id, [{ component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp }]);
        await setItem(ka.id, { is_others: true });

        const body = await detailBody(fg.id);

        expect(body.lines[0]).toMatchObject({ valid: false, invalid_reason: "OTHERS", unit: `${PREFIX}PCS KTP`, quantity_in_item_unit: "0.001437" });
    });
});

describe("AC95, BR40: a change of a conversion factor changes the value at the next read", () => {
    test("5000 KG = 150 PACK becomes 5000 KG = 140 PACK: the line keeps 1 PCS KTP and shows 0.001539 KG", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(fg.id, [{ component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp }]);
        expect((await detailBody(fg.id)).lines[0]?.quantity_in_item_unit).toBe("0.001437");

        await updateUnitConversion(conversion.conversion_id, {
            name: `${PREFIX}Absorb 0.6MM`,
            base_unit_id: conversion.kg,
            version: 1,
            levels: [
                { parent_unit_id: conversion.kg, parent_quantity: 5000, child_unit_id: conversion.pack, child_quantity: 140 },
                { parent_unit_id: conversion.pack, parent_quantity: 1, child_unit_id: conversion.ktl, child_quantity: 100 },
                { parent_unit_id: conversion.ktl, parent_quantity: 1, child_unit_id: conversion.ktp, child_quantity: 232 },
            ],
        }, "prd-seed@test.local");

        const line = (await detailBody(fg.id)).lines[0];
        expect(line).toMatchObject({ quantity: 1, unit: `${PREFIX}PCS KTP`, quantity_in_item_unit: "0.001539" });
    });
});

describe("AC94: a line with the default unit follows a change of the item unit", () => {
    test("BTL-30 changes its unit to BOX and the line shows 1 BOX", async () => {
        const btl = await createItem({ type: "RM", data: { sku: `${PREFIX}BTL-30`, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: `${PREFIX}UNIT` } }, "prd-seed@test.local");
        const gor = await seedFg(`${PREFIX}GOR-30`);
        await seedRecipe(gor.id, [{ component_item_id: btl.id, quantity: 1 }]);

        await updateItem({
            type: "RM",
            id: btl.id,
            data: { name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: `${PREFIX}BOX`, version: btl.version },
        }, "prd-seed@test.local");

        const line = (await detailBody(gor.id)).lines[0];
        expect(line).toMatchObject({ unit_id: null, unit: `${PREFIX}BOX`, component_unit: `${PREFIX}BOX`, quantity_in_item_unit: "1" });
        expect(line?.unit_options?.[0]?.name).toBe(`${PREFIX}BOX`);
    });
});
