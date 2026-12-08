import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import {
    bearer,
    cleanup as recipeFixtureCleanup,
    ITEM_UNIT_NAME,
    lineOf,
    lineWithUnit,
    mint,
    PREFIX,
    saveBody,
    saveRecipe,
    seedConvertedRm,
    seedFg,
    seedRecipe,
    seedRm,
    seedUnitConversion,
    setItem,
    storedLines,
    WRITE_PERMS,
} from "../../production/recipe/recipe.fixture.js";

// Route tests of the FG Builder save with a recipe (F2: BR27, BR50–BR55; api.md → F2 delta). Real Postgres and real routes (T02).
// The fixture of the recipe feature seeds the items; the Builder routes under test write the rest.

const URL = "/api/app/item/fg";
const BUILDER_EMAIL = "prd-builder@test.local";
// The fixture cleanup removes the size 9961 and every row with the PRD- prefix.
const SIZE = 9961;

const FULL_PERMS = ["item:fg:read", "item:fg:write", "item:rm:read", "item:rm:write", "production:recipe:read", "production:recipe:write"];
const NO_RECIPE_KEY = ["item:fg:read", "item:fg:write", "item:rm:write"];
const NO_RM_KEY = ["item:fg:read", "item:fg:write", "production:recipe:read", "production:recipe:write"];
const FG_ONLY = ["item:fg:read", "item:fg:write"];

const tokens = { full: "", noRecipeKey: "", noRmKey: "", fgOnly: "", sheet: "" };

beforeAll(async () => {
    tokens.full = await mint(FULL_PERMS, BUILDER_EMAIL);
    tokens.noRecipeKey = await mint(NO_RECIPE_KEY, BUILDER_EMAIL);
    tokens.noRmKey = await mint(NO_RM_KEY, BUILDER_EMAIL);
    tokens.fgOnly = await mint(FG_ONLY, BUILDER_EMAIL);
    tokens.sheet = await mint(WRITE_PERMS);
});

// S8 BR6: the forecast parameter row of an FG item holds a Restrict key. The recipe fixture cleanup (outside this folder)
// deletes the items, so the rows go first.
const cleanup = async (): Promise<void> => {
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await recipeFixtureCleanup();
};

beforeEach(cleanup);
afterAll(cleanup);

const jsonHeaders = (token: string) => ({ ...bearer(token), "Content-Type": "application/json" });
const post = (token: string, body: unknown) =>
    app.request(URL, { method: "POST", headers: jsonHeaders(token), body: JSON.stringify(body) });
const put = (token: string, id: string, body: unknown) =>
    app.request(`${URL}/${id}`, { method: "PUT", headers: jsonHeaders(token), body: JSON.stringify(body) });

type Recipe = { description?: string; items: unknown[] };

const createBody = (sku: string, recipe?: Recipe, extra: Record<string, unknown> = {}) => ({
    sku,
    name: `${sku} baru`,
    category: `${PREFIX}Parfum`,
    unit: ITEM_UNIT_NAME,
    size: SIZE,
    gender: "WOMEN",
    ...(recipe ? { recipe } : {}),
    ...extra,
});
// BR20: the update body has no `sku`.
const updateBody = (version: number, recipe?: Recipe, extra: Record<string, unknown> = {}) => ({
    name: `${PREFIX}NAMA BARU`,
    category: `${PREFIX}Parfum`,
    unit: ITEM_UNIT_NAME,
    size: SIZE,
    gender: "WOMEN",
    version,
    ...(recipe ? { recipe } : {}),
    ...extra,
});
const newItem = (sku: string, name: string, extra: Record<string, unknown> = {}) => ({
    sku,
    name,
    category: `${PREFIX}Botol`,
    unit: `${PREFIX}PCS`,
    ...extra,
});
const newLine = (sku: string, name: string, quantity = 1) => ({ new_item: newItem(sku, name), quantity });

type ErrorBody = { code: string; message?: string; details?: unknown };
const errorOf = async (response: Response) => (await response.json()) as ErrorBody;

const itemBySku = (sku: string) => prisma.item.findUnique({ where: { sku } });

// BR27, AB13: a refused save leaves no FG item, no new RM item, and no recipe for these SKUs.
async function expectNothingSaved(skus: string[]): Promise<void> {
    expect(await prisma.item.count({ where: { sku: { in: skus } } })).toBe(0);
    expect(await prisma.productionRecipe.count({ where: { item: { sku: { in: skus } } } })).toBe(0);
}

const builderLogs = async (activity: "CREATE" | "UPDATE") =>
    (await prisma.loggingActivity.findMany({ where: { email: BUILDER_EMAIL, activity }, orderBy: { id: "asc" } })).map((row) => row.description);

// A stored recipe line without its id, for a comparison that ignores the generated key.
const lineShape = (line: { component_item_id: string; quantity: unknown; unit_id: number | null; use_size_calc: boolean }) => ({
    component_item_id: line.component_item_id,
    quantity: Number(line.quantity),
    unit_id: line.unit_id,
    use_size_calc: line.use_size_calc,
});

describe("Builder create with a recipe: 401", () => {
    test("answers 401 without a token on create and edit with a recipe, and saves nothing", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const rm = await seedRm(`${PREFIX}FO-AAA`);
        const recipe = { items: [lineOf(rm.id, 1)] };

        const created = await app.request(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(createBody(`${PREFIX}NEW-FG-1`, recipe)) });
        const edited = await app.request(`${URL}/${fg.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(updateBody(fg.version, recipe)) });

        expect([created.status, edited.status]).toEqual([401, 401]);
        await expectNothingSaved([`${PREFIX}NEW-FG-1`]);
        expect(await storedLines(fg.id)).toHaveLength(0);
    });
});

describe("Builder create with a recipe (BR27, BR50, BR51)", () => {
    test("AC54: the FG item, the new RM item, and the recipe exist together; the category and the unit are created on the fly", async () => {
        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, {
            description: "Resep baru",
            items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")],
        }));

        expect(response.status).toBe(201);
        const body = (await response.json()) as { data: { id: string; sku: string; version: number } };
        expect(body.data).toMatchObject({ sku: `${PREFIX}NEW-FG-1`, version: 1 });
        const rm = await prisma.item.findUniqueOrThrow({ where: { sku: `${PREFIX}BTL-NEW` }, include: { category: true, unit: true } });
        expect(rm).toMatchObject({ type: "RM", name: "BOTOL BARU", status: "ACTIVE", is_others: false, unit_conversion_id: null, version: 1, plan_purchase: false, min_stock: null });
        expect([rm.category.name, rm.unit.name]).toEqual([`${PREFIX}Botol`, `${PREFIX}PCS`]);
        const header = await prisma.productionRecipe.findUniqueOrThrow({ where: { item_id: body.data.id } });
        expect(header.description).toBe("Resep baru");
        expect((await storedLines(body.data.id)).map(lineShape)).toEqual([
            { component_item_id: rm.id, quantity: 1, unit_id: null, use_size_calc: false },
        ]);
    });

    test("AC54: the new RM item and an existing component save in one recipe, in the sent order", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, {
            items: [lineOf(fo.id, 0.9, true), newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU", 2)],
        }));

        expect(response.status).toBe(201);
        const created = (await response.json()) as { data: { id: string } };
        const rm = await prisma.item.findUniqueOrThrow({ where: { sku: `${PREFIX}BTL-NEW` } });
        expect((await storedLines(created.data.id)).map(lineShape)).toEqual([
            { component_item_id: fo.id, quantity: 0.9, unit_id: null, use_size_calc: true },
            { component_item_id: rm.id, quantity: 2, unit_id: null, use_size_calc: false },
        ]);
    });

    test("AC109: a create without `recipe` saves the FG item and no recipe", async () => {
        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-2`));

        expect(response.status).toBe(201);
        expect(await itemBySku(`${PREFIX}NEW-FG-2`)).not.toBeNull();
        expect(await prisma.productionRecipe.count({ where: { item: { sku: `${PREFIX}NEW-FG-2` } } })).toBe(0);
    });

    test("AC71: a repeated component with the flag off and on saves both lines (BR35)", async () => {
        const alk = await seedRm(`${PREFIX}FO-ALK`);

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, {
            items: [lineOf(alk.id, 10.85, false), lineOf(alk.id, 0.7, true)],
        }));

        expect(response.status).toBe(201);
        const created = (await response.json()) as { data: { id: string } };
        expect((await storedLines(created.data.id)).map(lineShape)).toEqual([
            { component_item_id: alk.id, quantity: 10.85, unit_id: null, use_size_calc: false },
            { component_item_id: alk.id, quantity: 0.7, unit_id: null, use_size_calc: true },
        ]);
    });

    test("AC114: the line of a component with a conversion keeps the chosen unit PCS KTP and the quantity 1", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);

        const response = await post(tokens.full, createBody(`${PREFIX}KTP-NEW`, {
            items: [lineWithUnit(ka.id, 1, conversion.ktp)],
        }));

        expect(response.status).toBe(201);
        const created = (await response.json()) as { data: { id: string } };
        expect((await storedLines(created.data.id)).map(lineShape)).toEqual([
            { component_item_id: ka.id, quantity: 1, unit_id: conversion.ktp, use_size_calc: false },
        ]);
    });

    test("a unit equal to the item unit of the component is stored as null (BR37)", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const unit = await prisma.unit.findFirstOrThrow({ where: { name: ITEM_UNIT_NAME } });

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, { items: [lineWithUnit(fo.id, 1, unit.id)] }));

        expect(response.status).toBe(201);
        const created = (await response.json()) as { data: { id: string } };
        expect((await storedLines(created.data.id)).map((line) => line.unit_id)).toEqual([null]);
    });

    test("A-F2-2: the activity log holds the item row, one CREATE row per new RM item, and one recipe row", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, {
            items: [lineOf(fo.id, 1), newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU"), newLine(`${PREFIX}CAP-NEW`, "TUTUP BARU")],
        }));

        expect(response.status).toBe(201);
        expect(await builderLogs("CREATE")).toEqual([
            `Created FG item "${PREFIX}NEW-FG-1"`,
            `Created RM item "${PREFIX}BTL-NEW"`,
            `Created RM item "${PREFIX}CAP-NEW"`,
            `Resep ${PREFIX}NEW-FG-1: 3 bahan`,
        ]);
        expect(await builderLogs("UPDATE")).toEqual([]);
    });

    test("S26, L139: a FG SKU with a line break writes a recipe row with no control character", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const response = await post(tokens.full, createBody(`${PREFIX}AB\nCD`, { items: [lineOf(fo.id, 1)] }));

        expect(response.status).toBe(201);
        const logs = await builderLogs("CREATE");
        const recipeRow = logs.find((line) => line.startsWith("Resep "));
        expect(recipeRow).toBe(`Resep ${PREFIX}ABCD: 1 bahan`);
        // eslint-disable-next-line no-control-regex
        expect(recipeRow).not.toMatch(/[\u0000-\u001f\u007f]/);
    });
});

describe("Builder create with a recipe: refusals save nothing (AB13)", () => {
    test("AC55: a new RM SKU that exists answers 409 SKU_TAKEN at the SKU of the line; no FG item, RM item, or recipe, and no new category or unit", async () => {
        await seedRm(`${PREFIX}FO-AAA`);
        const line = { new_item: newItem(`${PREFIX}FO-AAA`, "BOTOL BARU", { category: `${PREFIX}Kategori Baru`, unit: `${PREFIX}SATUAN BARU` }), quantity: 1 };

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, { items: [line] }));

        expect(response.status).toBe(409);
        const body = await errorOf(response);
        expect(body.code).toBe("SKU_TAKEN");
        expect(body.details).toEqual([{ code: "custom", path: ["recipe", "items", 0, "new_item", "sku"], message: "SKU sudah dipakai item lain" }]);
        await expectNothingSaved([`${PREFIX}NEW-FG-1`]);
        expect(await prisma.item.count({ where: { sku: { startsWith: PREFIX }, type: "FG" } })).toBe(0);
        // The category and the unit of the new line roll back with the save (flow.md → Guarantees).
        expect(await prisma.itemCategory.count({ where: { name: `${PREFIX}Kategori Baru` } })).toBe(0);
        expect(await prisma.unit.count({ where: { name: `${PREFIX}SATUAN BARU` } })).toBe(0);
        expect(await builderLogs("CREATE")).toEqual([]);
    });

    test("AC55: a taken FG SKU and a taken new RM SKU answer one issue per taken SKU, each with its path", async () => {
        await seedFg(`${PREFIX}GOR-30`);
        await seedRm(`${PREFIX}FO-AAA`);
        const lines = [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU"), newLine(`${PREFIX}FO-AAA`, "FO BARU")];

        const response = await post(tokens.full, createBody(`${PREFIX}GOR-30`, { items: lines }));

        expect(response.status).toBe(409);
        const body = await errorOf(response);
        expect(body.code).toBe("SKU_TAKEN");
        const paths = (body.details as Array<{ path: unknown[] }>).map((issue) => issue.path);
        expect(paths).toEqual([["sku"], ["recipe", "items", 1, "new_item", "sku"]]);
        expect(await itemBySku(`${PREFIX}BTL-NEW`)).toBeNull();
    });

    test("AB13: a line that fails BR6 answers 400 INVALID_RECIPE_COMPONENT and saves nothing, also the new RM item", async () => {
        const atm = await seedRm(`${PREFIX}ATM-10`);
        await setItem(atm.id, { is_others: true });

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-4`, {
            items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU"), lineOf(atm.id, 1)],
        }));

        expect(response.status).toBe(400);
        const body = await errorOf(response);
        expect(body.code).toBe("INVALID_RECIPE_COMPONENT");
        // The index is the index in `recipe.items`, also when a new-item line comes before it (N4).
        expect(body.details).toEqual({ lines: [{ index: 1, reason: "OTHERS" }] });
        await expectNothingSaved([`${PREFIX}NEW-FG-4`, `${PREFIX}BTL-NEW`]);
    });

    test("AC116: a component with Others on answers 400 INVALID_RECIPE_COMPONENT and the FG item does not exist", async () => {
        const atm = await seedRm(`${PREFIX}ATM-10`);
        await setItem(atm.id, { is_others: true });

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-4`, { items: [lineOf(atm.id, 1)] }));

        expect(response.status).toBe(400);
        expect((await errorOf(response)).code).toBe("INVALID_RECIPE_COMPONENT");
        await expectNothingSaved([`${PREFIX}NEW-FG-4`]);
    });

    test("a component that does not exist or sits in Trash answers 400 with the reason of its line", async () => {
        const trashed = await seedRm(`${PREFIX}FO-OLD`);
        await setItem(trashed.id, { deleted_at: new Date() });

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, {
            items: [lineOf("00000000-0000-4000-8000-000000000000", 1), lineOf(trashed.id, 1)],
        }));

        expect(response.status).toBe(400);
        expect((await errorOf(response)).details).toEqual({ lines: [{ index: 0, reason: "UNKNOWN" }, { index: 1, reason: "TRASHED" }] });
        await expectNothingSaved([`${PREFIX}NEW-FG-1`]);
    });

    test("a unit outside the conversion of the component answers 400 INVALID_RECIPE_UNIT and saves nothing", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-1`, {
            items: [lineOf(fo.id, 1), lineWithUnit(fo.id, 1, conversion.ktp), lineOf(ka.id, 1)],
        }));

        expect(response.status).toBe(400);
        const body = await errorOf(response);
        expect(body.code).toBe("INVALID_RECIPE_UNIT");
        expect(body.details).toEqual({ lines: [{ index: 1 }] });
        await expectNothingSaved([`${PREFIX}NEW-FG-1`]);
    });

    test("AC112: two new RM items with the SKU BTL-NEW answer 422 at the path of the second, and nothing is saved", async () => {
        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-3`, {
            items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL A"), newLine(`${PREFIX}BTL-NEW`, "BOTOL B")],
        }));

        expect(response.status).toBe(422);
        const body = await errorOf(response);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(body.details)).toContain("new_item");
        await expectNothingSaved([`${PREFIX}NEW-FG-3`, `${PREFIX}BTL-NEW`]);
    });

    test("AC112: two new RM items with the same name answer 422 and nothing is saved", async () => {
        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-3`, {
            items: [newLine(`${PREFIX}BTL-1`, "BOTOL BARU"), newLine(`${PREFIX}BTL-2`, "  botol baru ")],
        }));

        expect(response.status).toBe(422);
        await expectNothingSaved([`${PREFIX}NEW-FG-3`, `${PREFIX}BTL-1`, `${PREFIX}BTL-2`]);
    });

    test("AC113: a `unit_id` on a new-item line answers 422 VALIDATION_ERROR and nothing is saved", async () => {
        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-3`, {
            items: [{ ...newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU"), unit_id: 1 }],
        }));

        expect(response.status).toBe(422);
        expect((await errorOf(response)).code).toBe("VALIDATION_ERROR");
        await expectNothingSaved([`${PREFIX}NEW-FG-3`, `${PREFIX}BTL-NEW`]);
    });

    test("AB25: a new RM item with suppliers, a conversion, Others, or a status answers 422 and saves nothing", async () => {
        for (const extra of [{ suppliers: [] }, { unit_conversion_id: 1 }, { is_others: true }, { status: "ACTIVE" }, { min_stock: 1 }]) {
            const line = { new_item: newItem(`${PREFIX}BTL-NEW`, "BOTOL BARU", extra), quantity: 1 };

            const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-3`, { items: [line] }));

            expect(response.status).toBe(422);
        }
        await expectNothingSaved([`${PREFIX}NEW-FG-3`, `${PREFIX}BTL-NEW`]);
    });

    test("AC119: `recipe` with the status NEW_LAUNCHING answers 422 and the FG item does not exist", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-5`, { items: [lineOf(fo.id, 1)] }, { status: "NEW_LAUNCHING" }));

        expect(response.status).toBe(422);
        expect(JSON.stringify((await errorOf(response)).details)).toContain("recipe");
        await expectNothingSaved([`${PREFIX}NEW-FG-5`]);
    });

    test("AC119: a create with the status NEW_LAUNCHING and no recipe still saves", async () => {
        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-5`, undefined, { status: "NEW_LAUNCHING" }));

        expect(response.status).toBe(201);
    });

    test("AC110: `recipe` with `items: []` answers 422 and saves nothing", async () => {
        const response = await post(tokens.full, createBody(`${PREFIX}NEW-FG-2`, { items: [] }));

        expect(response.status).toBe(422);
        await expectNothingSaved([`${PREFIX}NEW-FG-2`]);
    });
});

describe("Builder permissions (BR12, BR51, S01)", () => {
    test("AC72: without production:recipe:write a recipe step answers 403 and nothing is saved; a save without the step succeeds", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const refused = await post(tokens.noRecipeKey, createBody(`${PREFIX}NEW-FG-1`, { items: [lineOf(fo.id, 1)] }));
        const allowed = await post(tokens.noRecipeKey, createBody(`${PREFIX}NEW-FG-2`));

        expect(refused.status).toBe(403);
        await expectNothingSaved([`${PREFIX}NEW-FG-1`]);
        expect(allowed.status).toBe(201);
    });

    test("AC72: the edit with a recipe step answers 403; the item, its version, and its recipe stay; an edit without the step succeeds", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [lineOf(fo.id, 2)]);
        const before = (await storedLines(fg.id)).map(lineShape);

        const refused = await put(tokens.noRecipeKey, fg.id, updateBody(fg.version, { items: [lineOf(fo.id, 5)] }));

        expect(refused.status).toBe(403);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ name: `${PREFIX}GOR-30 uji`, version: fg.version });
        expect((await storedLines(fg.id)).map(lineShape)).toEqual(before);
        const allowed = await put(tokens.noRecipeKey, fg.id, updateBody(fg.version));
        expect(allowed.status).toBe(200);
    });

    test("AB17: a user with item:fg:write only sends a recipe with a new RM item and gets 403; no FG item, no RM item, no recipe", async () => {
        const response = await post(tokens.fgOnly, createBody(`${PREFIX}NEW-FG-1`, { items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")] }));

        expect(response.status).toBe(403);
        await expectNothingSaved([`${PREFIX}NEW-FG-1`, `${PREFIX}BTL-NEW`]);
    });

    test("AC111: without item:rm:write a new RM item answers 403 and nothing is saved; existing components still save", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const refused = await post(tokens.noRmKey, createBody(`${PREFIX}NEW-FG-3`, { items: [lineOf(fo.id, 1), newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")] }));
        const allowed = await post(tokens.noRmKey, createBody(`${PREFIX}NEW-FG-1`, { items: [lineOf(fo.id, 1)] }));

        expect(refused.status).toBe(403);
        await expectNothingSaved([`${PREFIX}NEW-FG-3`, `${PREFIX}BTL-NEW`]);
        expect(allowed.status).toBe(201);
    });

    test("AB24: a user with item:fg:write and production:recipe:write only sends a new RM item on edit and gets 403; nothing is saved", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await put(tokens.noRmKey, fg.id, updateBody(fg.version, { items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")] }));

        expect(response.status).toBe(403);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ name: `${PREFIX}GOR-30 uji`, version: fg.version });
        expect(await itemBySku(`${PREFIX}BTL-NEW`)).toBeNull();
        expect(await storedLines(fg.id)).toHaveLength(0);
    });

    test("the 403 answers before the validation of the item rows and writes no activity log", async () => {
        await post(tokens.fgOnly, createBody(`${PREFIX}NEW-FG-1`, { items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")] }));

        expect(await builderLogs("CREATE")).toEqual([]);
    });
});

describe("Builder edit with a recipe (BR33, BR50, BR53)", () => {
    test("AC45: the edit with the step replaces the description and every line with the result of the recipe save (AC1)", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-100`);
        await seedRecipe(fg.id, [lineOf(foA.id, 5)]);

        const response = await put(tokens.full, fg.id, updateBody(fg.version, {
            description: "Resep GOR",
            items: [lineOf(foA.id, 0.9, true), lineOf(btl.id, 1)],
        }));

        expect(response.status).toBe(200);
        expect((await prisma.productionRecipe.findUniqueOrThrow({ where: { item_id: fg.id } })).description).toBe("Resep GOR");
        expect((await storedLines(fg.id)).map(lineShape)).toEqual([
            { component_item_id: foA.id, quantity: 0.9, unit_id: null, use_size_calc: true },
            { component_item_id: btl.id, quantity: 1, unit_id: null, use_size_calc: false },
        ]);
    });

    test("AC45: an edit without the step keeps the recipe", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [lineOf(fo.id, 2)]);
        const before = await storedLines(fg.id);

        const response = await put(tokens.full, fg.id, updateBody(fg.version));

        expect(response.status).toBe(200);
        expect(await storedLines(fg.id)).toEqual(before);
    });

    test("AC74: the edit of the existing steps with the current version keeps the recipe lines and gives the next version", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-100`);
        await seedRecipe(fg.id, [lineOf(foA.id, 0.9, true), lineOf(btl.id, 1)]);
        await prisma.item.update({ where: { id: fg.id }, data: { version: 3 } });
        const before = await storedLines(fg.id);

        const response = await put(tokens.full, fg.id, updateBody(3));

        expect(response.status).toBe(200);
        expect(await storedLines(fg.id)).toEqual(before);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ name: `${PREFIX}NAMA BARU`, version: 4 });
    });

    test("AC117: a new name and a changed recipe with version 3 give version 4, the new name, and the new recipe; one bump only (BR53)", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-100`);
        await seedRecipe(fg.id, [lineOf(foA.id, 5)]);
        await prisma.item.update({ where: { id: fg.id }, data: { version: 3 } });

        const response = await put(tokens.full, fg.id, updateBody(3, { items: [lineOf(btl.id, 2)] }));

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { version: number; name: string } };
        expect(body.data).toMatchObject({ version: 4, name: `${PREFIX}NAMA BARU` });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ version: 4, name: `${PREFIX}NAMA BARU` });
        expect((await storedLines(fg.id)).map(lineShape)).toEqual([{ component_item_id: btl.id, quantity: 2, unit_id: null, use_size_calc: false }]);
    });

    test("AC45: the edit adds the first recipe and a new RM item to an FG item without a recipe", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await put(tokens.full, fg.id, updateBody(fg.version, { items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU", 3)] }));

        expect(response.status).toBe(200);
        const rm = await prisma.item.findUniqueOrThrow({ where: { sku: `${PREFIX}BTL-NEW` } });
        expect((await storedLines(fg.id)).map(lineShape)).toEqual([{ component_item_id: rm.id, quantity: 3, unit_id: null, use_size_calc: false }]);
    });

    test("AC75: the sheet saves with version 3 and gets version 4; the Builder with version 3 answers 409 STALE_VERSION and the recipe stays as the sheet saved it", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-100`);
        await prisma.item.update({ where: { id: fg.id }, data: { version: 3 } });

        const sheet = await saveRecipe(tokens.sheet, fg.id, saveBody(3, [lineOf(foA.id, 1)]));
        const builder = await put(tokens.full, fg.id, updateBody(3, { items: [lineOf(btl.id, 2), newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")] }));

        expect(sheet.status).toBe(200);
        expect(builder.status).toBe(409);
        expect((await errorOf(builder)).code).toBe("STALE_VERSION");
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ version: 4, name: `${PREFIX}GOR-30 uji` });
        expect((await storedLines(fg.id)).map(lineShape)).toEqual([{ component_item_id: foA.id, quantity: 1, unit_id: null, use_size_calc: false }]);
        // The new RM item of the refused save rolls back with it.
        expect(await itemBySku(`${PREFIX}BTL-NEW`)).toBeNull();
    });

    test("AC110: `recipe` with `items: []` answers 422 and the recipe keeps its 2 lines", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const foA = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-100`);
        await seedRecipe(fg.id, [lineOf(foA.id, 0.9), lineOf(btl.id, 1)]);

        const response = await put(tokens.full, fg.id, updateBody(fg.version, { items: [] }));

        expect(response.status).toBe(422);
        expect(await storedLines(fg.id)).toHaveLength(2);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).version).toBe(fg.version);
    });

    test("AC119: `recipe` with the status NEW_LAUNCHING answers 422 and the item and its recipe do not change", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [lineOf(fo.id, 2)]);

        const response = await put(tokens.full, fg.id, updateBody(fg.version, { items: [lineOf(fo.id, 5)] }, { status: "NEW_LAUNCHING" }));

        expect(response.status).toBe(422);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ status: "ACTIVE", version: fg.version });
        expect((await storedLines(fg.id)).map((line) => Number(line.quantity))).toEqual([2]);
    });

    test("AC115: lines that close a loop answer 400 RECIPE_LOOP with the chain; the name and the recipe do not change", async () => {
        const ktb = await seedFg(`${PREFIX}KTB-GOR`);
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        await setItem(ktb.id, { plan_purchase: true });
        await setItem(kem.id, { plan_purchase: true });
        await seedRecipe(kem.id, [lineOf(ktb.id, 1)]);

        const response = await put(tokens.full, ktb.id, updateBody(ktb.version, { items: [lineOf(kem.id, 1)] }));

        expect(response.status).toBe(400);
        const body = await errorOf(response);
        expect(body.code).toBe("RECIPE_LOOP");
        expect(body.message).toBe(`Resep berputar: ${PREFIX}KTB-GOR → ${PREFIX}KEM-GIF → ${PREFIX}KTB-GOR`);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: ktb.id } })).toMatchObject({ name: `${PREFIX}KTB-GOR uji`, version: ktb.version });
        expect(await storedLines(ktb.id)).toHaveLength(0);
    });

    test("AC116: an edit line that fails BR6 answers 400, and the name, the version, and the recipe stay", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const atm = await seedRm(`${PREFIX}ATM-10`);
        await setItem(atm.id, { is_others: true });
        await seedRecipe(fg.id, [lineOf(fo.id, 2)]);

        const response = await put(tokens.full, fg.id, updateBody(fg.version, { items: [lineOf(atm.id, 1)] }));

        expect(response.status).toBe(400);
        expect((await errorOf(response)).code).toBe("INVALID_RECIPE_COMPONENT");
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ name: `${PREFIX}GOR-30 uji`, version: fg.version });
        expect((await storedLines(fg.id)).map(lineShape)).toEqual([{ component_item_id: fo.id, quantity: 2, unit_id: null, use_size_calc: false }]);
    });

    test("AB13: an edit with a new RM SKU that exists answers 409 SKU_TAKEN at its line and saves nothing: the name, the version, and the recipe stay", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [lineOf(fo.id, 2)]);

        const response = await put(tokens.full, fg.id, updateBody(fg.version, {
            items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU"), newLine(`${PREFIX}FO-AAA`, "FO BARU")],
        }));

        expect(response.status).toBe(409);
        const body = await errorOf(response);
        expect(body.code).toBe("SKU_TAKEN");
        expect(body.details).toEqual([{ code: "custom", path: ["recipe", "items", 1, "new_item", "sku"], message: "SKU sudah dipakai item lain" }]);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ name: `${PREFIX}GOR-30 uji`, version: fg.version });
        expect((await storedLines(fg.id)).map(lineShape)).toEqual([{ component_item_id: fo.id, quantity: 2, unit_id: null, use_size_calc: false }]);
        expect(await itemBySku(`${PREFIX}BTL-NEW`)).toBeNull();
        expect(await builderLogs("UPDATE")).toEqual([]);
    });

    test("an edit of an item that does not exist or sits in Trash answers 404 and creates no new RM item", async () => {
        const trashed = await seedFg(`${PREFIX}GOR-30`);
        await setItem(trashed.id, { deleted_at: new Date() });
        const line = newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU");

        const missing = await put(tokens.full, "00000000-0000-4000-8000-000000000000", updateBody(1, { items: [line] }));
        const inTrash = await put(tokens.full, trashed.id, updateBody(trashed.version, { items: [line] }));

        expect([missing.status, inTrash.status]).toEqual([404, 404]);
        expect(await itemBySku(`${PREFIX}BTL-NEW`)).toBeNull();
    });

    test("an edit on the RM route id answers 404: an RM item takes no recipe", async () => {
        const rm = await seedRm(`${PREFIX}FO-AAA`);

        const response = await put(tokens.full, rm.id, updateBody(rm.version, { items: [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")] }));

        expect(response.status).toBe(404);
        expect(await itemBySku(`${PREFIX}BTL-NEW`)).toBeNull();
    });

    test("A-F2-2: the edit logs the item row, the new RM item, and one recipe row; CREATE for a first recipe, UPDATE for a replaced one", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const first = await put(tokens.full, fg.id, updateBody(fg.version, { items: [lineOf(fo.id, 1), newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")] }));
        const second = await put(tokens.full, fg.id, updateBody(2, { items: [lineOf(fo.id, 3)] }));

        expect([first.status, second.status]).toEqual([200, 200]);
        const creates = await builderLogs("CREATE");
        const updates = await builderLogs("UPDATE");
        expect(creates).toEqual([`Created RM item "${PREFIX}BTL-NEW"`, `Resep ${PREFIX}GOR-30: 2 bahan`]);
        expect(updates.filter((line) => line.startsWith("Updated FG item"))).toHaveLength(2);
        expect(updates.filter((line) => line.startsWith("Resep"))).toEqual([`Resep ${PREFIX}GOR-30: 1 bahan`]);
    });
});
