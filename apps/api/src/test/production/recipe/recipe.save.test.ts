import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseProductionRecipeSchema } from "@erp/shared/production/recipe/recipe.schema";
import prisma from "../../../config/prisma.js";
import {
    PREFIX,
    WRITE_PERMS,
    cleanup,
    lineOf,
    lineWithUnit,
    mint,
    saveBody,
    saveRecipe,
    seedConversionTree,
    seedConvertedRm,
    seedFg,
    seedLegacyFg,
    seedLegacyRecipe,
    seedRm,
    seedRmWithUnit,
    seedUnitConversion,
    setItem,
    storedLines,
    storedRecipeCount,
    writerActivity,
} from "./recipe.fixture.js";

// PUT /api/app/production/recipe/:item_id (docs/modules/production/recipe/api.md, README AC and BR rows).

// The legacy recipe tables with their lines, in a fixed order, for the AC37 snapshot.
const legacyRecipes = () =>
    prisma.fGRecipe.findMany({ include: { items: { orderBy: { id: "asc" } } }, orderBy: { fg_id: "asc" } });

let writer: string;

beforeAll(async () => {
    writer = await mint(WRITE_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

describe("AC1, AC2, AC39: a save creates and then replaces the lines", () => {
    test("AC1: the first save creates the recipe with 2 lines in saved order and one CREATE activity row", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-30`);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [
            lineOf(fo.id, 0.9, true),
            lineOf(btl.id, 1),
        ]));

        expect(response.status).toBe(200);
        const body = ResponseProductionRecipeSchema.parse(((await response.json()) as { data: unknown }).data);
        expect(body.line_count).toBe(2);
        expect(body.lines.map((line) => line.component_sku)).toEqual([`${PREFIX}FO-AAA`, `${PREFIX}BTL-30`]);
        expect(body.version).toBe(fg.version + 1);
        expect(await storedLines(fg.id)).toHaveLength(2);
        expect(await writerActivity("CREATE")).toHaveLength(1);
    });

    test("AC2: a save with one line removes the other line and writes one UPDATE activity row", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 0.9), lineOf(btl.id, 1)]));

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version + 1, [lineOf(fo.id, 1.2)]));

        expect(response.status).toBe(200);
        const lines = await storedLines(fg.id);
        expect(lines.map((line) => line.component_item_id)).toEqual([fo.id]);
        expect(Number(lines[0]?.quantity)).toBe(1.2);
        expect(await writerActivity("UPDATE")).toHaveLength(1);
        expect(await writerActivity("CREATE")).toHaveLength(1);
    });
});

describe("AC3, AC4, AC5, AC6, AB1: the shared schema refuses a bad body", () => {
    test("AC3: a save without a line answers 422 with the message of the rule and changes nothing", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, []));

        expect(response.status).toBe(422);
        const body = (await response.json()) as { code: string; details: Array<{ message: string }> };
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details.map((issue) => issue.message)).toContain("Resep minimal punya 1 bahan baku");
        expect(await storedRecipeCount(fg.id)).toBe(0);
    });

    test("AC5: a line without the flag is stored with the flag off", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));

        expect(response.status).toBe(200);
        expect((await storedLines(fg.id))[0]?.use_size_calc).toBe(false);
    });

    test("AC6: a description of 500 characters saves; 501 answers 422", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const longOk = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)], "a".repeat(500)));
        expect(longOk.status).toBe(200);
        const shown = ResponseProductionRecipeSchema.parse(((await longOk.json()) as { data: unknown }).data);
        expect(shown.description).toHaveLength(500);

        const tooLong = await saveRecipe(writer, fg.id, saveBody(shown.version, [lineOf(fo.id, 1)], "a".repeat(501)));
        expect(tooLong.status).toBe(422);
    });

    test("AB1: a negative quantity, 7 decimals, or a flag as a string answers 422 and changes no line", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const bad = [
            lineOf(fo.id, -1),
            lineOf(fo.id, 0.1234567),
            { component_item_id: fo.id, quantity: 1, use_size_calc: "true" },
        ];

        for (const line of bad) {
            const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [line]));
            expect(response.status).toBe(422);
        }
        expect(await storedRecipeCount(fg.id)).toBe(0);
    });

    test("AC4: quantity 0.000001 saves; 0.0000001, 0, 1,000,000,000,000, and the string \"1\" answer 422 and change no line", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const first = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 0.000001)]));

        expect(first.status).toBe(200);
        expect(Number((await storedLines(fg.id))[0]?.quantity)).toBe(0.000001);
        const shown = ResponseProductionRecipeSchema.parse(((await first.json()) as { data: unknown }).data);
        const linesBefore = await storedLines(fg.id);

        const bad = [
            lineOf(fo.id, 0.0000001),
            lineOf(fo.id, 0),
            lineOf(fo.id, 1_000_000_000_000),
            { component_item_id: fo.id, quantity: "1" },
        ];
        for (const line of bad) {
            const response = await saveRecipe(writer, fg.id, saveBody(shown.version, [line]));
            expect(response.status).toBe(422);
            const body = (await response.json()) as { code: string; details: Array<{ path: unknown[] }> };
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(body.details.some((issue) => issue.path.includes("quantity"))).toBe(true);
        }

        expect(await storedLines(fg.id)).toEqual(linesBefore);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).version).toBe(shown.version);
    });
});

describe("AC7, AC8, AC9, AC13, AC43, AC46, AC70: the FG item and the components", () => {
    test("AC7: a save for an FG item in Trash answers 404 and no recipe exists", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await setItem(fg.id, { deleted_at: new Date() });

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));

        expect(response.status).toBe(404);
        expect(((await response.json()) as { code: string }).code).toBe("ITEM_NOT_FOUND");
        expect(await storedRecipeCount(fg.id)).toBe(0);
    });

    test("AC43: a save for an FG item with NEW_LAUNCHING answers 404", async () => {
        const fg = await seedFg(`${PREFIX}NEW-01`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await setItem(fg.id, { status: "NEW_LAUNCHING" });

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));

        expect(response.status).toBe(404);
        expect(await storedRecipeCount(fg.id)).toBe(0);
    });

    test("AC44, AC73: a DISCONTINUE FG item without a recipe takes the first recipe", async () => {
        const fg = await seedFg(`${PREFIX}MYS-50`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await setItem(fg.id, { status: "DISCONTINUE" });

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));

        expect(response.status).toBe(200);
        expect(await storedLines(fg.id)).toHaveLength(1);
    });

    test("AC8: an Others, a Trash, or an unknown component refuses the save and keeps the stored lines", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const others = await seedRm(`${PREFIX}ATM-10`);
        await setItem(others.id, { is_others: true });
        const trashed = await seedRm(`${PREFIX}OLD-01`);
        await setItem(trashed.id, { deleted_at: new Date() });
        const unknown = crypto.randomUUID();
        const first = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));
        expect(first.status).toBe(200);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version + 1, [
            lineOf(others.id, 1),
            lineOf(trashed.id, 1),
            lineOf(unknown, 1),
        ]));

        expect(response.status).toBe(400);
        const body = (await response.json()) as { code: string; message: string; details: { lines: unknown[] } };
        expect(body.code).toBe("INVALID_RECIPE_COMPONENT");
        expect(body.message).toBe("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
        expect(body.details.lines).toEqual([
            { index: 0, reason: "OTHERS" },
            { index: 1, reason: "TRASHED" },
            { index: 2, reason: "UNKNOWN" },
        ]);
        expect((await storedLines(fg.id)).map((line) => line.component_item_id)).toEqual([fo.id]);
    });

    test("AC9: a bought FG item is a valid component; the FG item itself is refused as its own component", async () => {
        const gift = await seedFg(`${PREFIX}GS15-B`);
        const kemGif = await seedFg(`${PREFIX}KEM-GIF`);
        await setItem(kemGif.id, { plan_purchase: true });

        const ok = await saveRecipe(writer, gift.id, saveBody(gift.version, [lineOf(kemGif.id, 1)]));
        expect(ok.status).toBe(200);

        const own = await saveRecipe(writer, gift.id, saveBody(gift.version + 1, [lineOf(gift.id, 1)]));
        expect(own.status).toBe(400);
        const body = (await own.json()) as { code: string; details: { lines: unknown[] } };
        expect(body.code).toBe("INVALID_RECIPE_COMPONENT");
        expect(body.details.lines).toEqual([{ index: 0, reason: "SELF" }]);
    });

    test("AC46: an FG item with the setting off cannot be a component", async () => {
        const gift = await seedFg(`${PREFIX}GS15-B`);
        const fgX = await seedFg(`${PREFIX}FG-X`);

        const response = await saveRecipe(writer, gift.id, saveBody(gift.version, [lineOf(fgX.id, 1)]));

        expect(response.status).toBe(400);
        expect(((await response.json()) as { details: { lines: unknown[] } }).details.lines).toEqual([{ index: 0, reason: "NOT_BOUGHT" }]);
        expect(await storedRecipeCount(gift.id)).toBe(0);
    });

    test("AC70: a bought FG item with Others on cannot be a component", async () => {
        const gift = await seedFg(`${PREFIX}GS15-B`);
        const kemGif = await seedFg(`${PREFIX}KEM-GIF`);
        await setItem(kemGif.id, { plan_purchase: true, is_others: true });

        const response = await saveRecipe(writer, gift.id, saveBody(gift.version, [lineOf(kemGif.id, 1)]));

        expect(response.status).toBe(400);
        expect(((await response.json()) as { details: { lines: unknown[] } }).details.lines).toEqual([{ index: 0, reason: "OTHERS" }]);
    });

    test("AC13: a line whose component moved to Trash answers 400 until the user removes the line", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1), lineOf(btl.id, 1)]));
        await setItem(fo.id, { deleted_at: new Date() });
        const version = (await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).version;

        const refused = await saveRecipe(writer, fg.id, saveBody(version, [lineOf(fo.id, 1), lineOf(btl.id, 1)]));
        expect(refused.status).toBe(400);
        expect(((await refused.json()) as { details: { lines: unknown[] } }).details.lines).toEqual([{ index: 0, reason: "TRASHED" }]);

        const removed = await saveRecipe(writer, fg.id, saveBody(version, [lineOf(btl.id, 1)]));
        expect(removed.status).toBe(200);
    });
});

describe("AC37, AC57, AC63, AC65: version, the bought FG item and the lines", () => {
    test("AC65: a save with an old version answers 409 STALE_VERSION and keeps the first save", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        const first = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));
        expect(first.status).toBe(200);

        const stale = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(btl.id, 2)]));

        expect(stale.status).toBe(409);
        expect(((await stale.json()) as { code: string }).code).toBe("STALE_VERSION");
        expect((await storedLines(fg.id)).map((line) => line.component_item_id)).toEqual([fo.id]);
    });

    test("AC37: a save of the item recipe does not change the current recipe table fg_recipes", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        // One legacy recipe with one line exists before the save, so the snapshot is not empty (BR23).
        const legacyFgId = await seedLegacyFg("GOR-30");
        await seedLegacyRecipe(legacyFgId, "fo-aaa");
        const before = await legacyRecipes();
        expect(before).toHaveLength(1);
        expect(before[0]?.items).toHaveLength(1);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)], "Baru"));

        expect(response.status).toBe(200);
        expect(await legacyRecipes()).toEqual(before);
    });

    test("AC57: a bought FG item (setting on) keeps its own recipe with a line of 0.006944 and the flag on", async () => {
        const ktbGor = await seedFg(`${PREFIX}KTB-GOR`);
        await setItem(ktbGor.id, { plan_purchase: true });
        const ka = await seedRm(`${PREFIX}KA-0.4MM`);

        const response = await saveRecipe(writer, ktbGor.id, saveBody(ktbGor.version, [lineOf(ka.id, 0.006944, true)]));

        expect(response.status).toBe(200);
        const [line] = await storedLines(ktbGor.id);
        expect(Number(line?.quantity)).toBe(0.006944);
        expect(line?.use_size_calc).toBe(true);
    });

    test("AC63: two lines of one component are saved in order, one with the flag off and one with it on", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const alk = await seedRm(`${PREFIX}FO-ALK`);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [
            lineOf(alk.id, 10.85, false),
            lineOf(alk.id, 0.7, true),
        ]));

        expect(response.status).toBe(200);
        const lines = await storedLines(fg.id);
        expect(lines.map((line) => [line.component_item_id, Number(line.quantity), line.use_size_calc])).toEqual([
            [alk.id, 10.85, false],
            [alk.id, 0.7, true],
        ]);
    });

    test("FT08: the save response gives each line its stored id; two lines of one component have different ids", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const alk = await seedRm(`${PREFIX}FO-ALK`);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [
            lineOf(alk.id, 10.85, false),
            lineOf(alk.id, 0.7, true),
        ]));

        const body = ResponseProductionRecipeSchema.parse(((await response.json()) as { data: unknown }).data);
        const stored = await storedLines(fg.id);
        expect(body.lines.map((line) => line.id)).toEqual(stored.map((line) => line.id));
        expect(body.lines.every((line) => typeof line.id === "number")).toBe(true);
        expect(new Set(body.lines.map((line) => line.id)).size).toBe(2);
    });
});

// F1: the unit of a line (README BR37–BR42, AC86–AC92, AC96, AC97). The detail comes back from the save response.
const savedDetail = async (response: Response) => {
    expect(response.status).toBe(200);
    return ResponseProductionRecipeSchema.parse(((await response.json()) as { data: unknown }).data);
};

// The conversion of AC87: one LEMBAR holds 232 PCS KTP, 256 PCS KTL, and 580 PCS KTP-PEL.
const LEMBAR_LEVELS = [
    ["KG", 5000, "PACK", 150],
    ["PACK", 1, "LEMBAR", 100],
    ["LEMBAR", 1, "PCS KTP", 232],
    ["LEMBAR", 1, "PCS KTL", 256],
    ["LEMBAR", 1, "PCS KTP-PEL", 580],
] as const;

describe("AC86, AC89, AC96, AC97: a line saved with a unit of the conversion", () => {
    test("AC86: 1 PCS KTP saves with its unit and the detail shows 0.001437 in the item unit with the unit list", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);

        const detail = await savedDetail(await saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(ka.id, 1, conversion.ktp)])));

        const [line] = detail.lines;
        expect(line).toMatchObject({
            quantity: 1,
            unit_id: conversion.ktp,
            unit: `${PREFIX}PCS KTP`,
            component_unit: `${PREFIX}KG`,
            quantity_in_item_unit: "0.001437",
        });
        expect(line?.unit_options?.map((option) => option.name)).toEqual([
            `${PREFIX}KG`,
            `${PREFIX}PACK`,
            `${PREFIX}PCS KTL`,
            `${PREFIX}PCS KTP`,
        ]);
        expect(line?.unit_options?.[0]).toEqual({ unit_id: conversion.kg, name: `${PREFIX}KG`, ratio: { n: "1", d: "1" } });
        expect(line?.unit_options?.[3]?.ratio).toEqual({ n: "1", d: "696" });
        expect((await storedLines(fg.id))[0]?.unit_id).toBe(conversion.ktp);
    });

    test("AC87: PCS KTL and PCS KTP-PEL give 0.001302 and 0.000575 in the item unit", async () => {
        const conversion = await seedConversionTree("Absorb 0.6MM", "KG", LEMBAR_LEVELS);
        const ka = await seedRmWithUnit(`${PREFIX}KA-0.6MM`, "KG", conversion.conversion_id);
        const ktl = await seedFg(`${PREFIX}KTL-GOR`);
        const ktpPel = await seedFg(`${PREFIX}KTPPEL-GOR`);

        const first = await savedDetail(await saveRecipe(writer, ktl.id, saveBody(ktl.version, [
            lineWithUnit(ka.id, 1, conversion.unit_ids["PCS KTL"] ?? 0),
        ])));
        const second = await savedDetail(await saveRecipe(writer, ktpPel.id, saveBody(ktpPel.version, [
            lineWithUnit(ka.id, 1, conversion.unit_ids["PCS KTP-PEL"] ?? 0),
        ])));

        expect(first.lines[0]?.quantity_in_item_unit).toBe("0.001302");
        expect(second.lines[0]?.quantity_in_item_unit).toBe("0.000575");
    });

    test("AC88: the conversion Absorb 0.4MM gives 0.001736 for 1 PCS KTB", async () => {
        const conversion = await seedConversionTree("Absorb 0.4MM", "KG", [
            ["KG", 5000, "PACK", 200],
            ["PACK", 1, "LEMBAR", 100],
            ["LEMBAR", 1, "PCS KTB", 144],
        ]);
        const ka = await seedRmWithUnit(`${PREFIX}KA-0.4MM`, "KG", conversion.conversion_id);
        const fg = await seedFg(`${PREFIX}KTB-GOR`);

        const detail = await savedDetail(await saveRecipe(writer, fg.id, saveBody(fg.version, [
            lineWithUnit(ka.id, 1, conversion.unit_ids["PCS KTB"] ?? 0),
        ])));

        expect(detail.lines[0]?.quantity_in_item_unit).toBe("0.001736");
    });

    test("AC89: 1000 PCS KTP is the exact 1.436782 KG, not 1000 times the rounded 0.001437", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);

        const detail = await savedDetail(await saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(ka.id, 1000, conversion.ktp)])));

        expect(detail.lines[0]?.quantity_in_item_unit).toBe("1.436782");
    });

    test("AC96: 0.000001 PCS KTP saves; 0.0000001 answers 422 and keeps the stored line", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);

        const ok = await savedDetail(await saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(ka.id, 0.000001, conversion.ktp)])));
        const refused = await saveRecipe(writer, fg.id, saveBody(fg.version + 1, [lineWithUnit(ka.id, 0.0000001, conversion.ktp)]));

        expect(ok.lines[0]).toMatchObject({ quantity: 0.000001, unit_id: conversion.ktp, quantity_in_item_unit: "0" });
        expect(refused.status).toBe(422);
        expect(Number((await storedLines(fg.id))[0]?.quantity)).toBe(0.000001);
    });

    test("AC97: two lines of one component with different units keep their order and their values", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);

        const detail = await savedDetail(await saveRecipe(writer, fg.id, saveBody(fg.version, [
            lineWithUnit(ka.id, 1, conversion.ktp),
            lineOf(ka.id, 0.002),
        ])));

        expect(detail.lines.map((line) => [line.unit, line.quantity_in_item_unit])).toEqual([
            [`${PREFIX}PCS KTP`, "0.001437"],
            [`${PREFIX}KG`, "0.002"],
        ]);
    });
});

describe("AC92: units of components with and without a conversion in one recipe", () => {
    test("SHR-A 2 PCS shows 0.004 ROLL; SHR-B 2 with the default unit shows 2 PCS and no second value", async () => {
        const shrink = await seedConversionTree("Shrink A", "ROLL", [["ROLL", 1, "PCS", 500]]);
        const shrA = await seedRmWithUnit(`${PREFIX}SHR-A`, "ROLL", shrink.conversion_id);
        const shrB = await seedRmWithUnit(`${PREFIX}SHR-B`, "PCS");
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const detail = await savedDetail(await saveRecipe(writer, fg.id, saveBody(fg.version, [
            lineWithUnit(shrA.id, 2, shrink.unit_ids.PCS ?? 0),
            lineOf(shrB.id, 2),
        ])));

        expect(detail.lines[0]).toMatchObject({ unit: `${PREFIX}PCS`, component_unit: `${PREFIX}ROLL`, quantity_in_item_unit: "0.004" });
        expect(detail.lines[1]).toMatchObject({ unit_id: null, unit: `${PREFIX}PCS`, component_unit: `${PREFIX}PCS`, quantity_in_item_unit: "2" });
        expect(detail.lines[1]?.unit_options).toHaveLength(1);
    });
});

describe("BR37: a unit id equal to the item unit is stored as the item unit", () => {
    test("the line keeps no unit id and the item unit follows a change of the item unit (BR7)", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);

        const detail = await savedDetail(await saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(ka.id, 2, conversion.kg)])));

        expect(detail.lines[0]).toMatchObject({ unit_id: null, unit: `${PREFIX}KG`, quantity_in_item_unit: "2" });
        expect((await storedLines(fg.id))[0]?.unit_id).toBeNull();
    });
});
