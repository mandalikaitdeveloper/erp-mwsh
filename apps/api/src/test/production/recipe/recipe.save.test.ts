import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseProductionRecipeSchema } from "@erp/shared/production/recipe/recipe.schema";
import prisma from "../../../config/prisma.js";
import {
    PREFIX,
    WRITE_PERMS,
    cleanup,
    lineOf,
    mint,
    saveBody,
    saveRecipe,
    seedFg,
    seedLegacyFg,
    seedLegacyRecipe,
    seedRm,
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
});
