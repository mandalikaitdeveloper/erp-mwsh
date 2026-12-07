import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import {
    PREFIX,
    READ_PERMS,
    WRITE_PERMS,
    cleanup,
    deleteRecipe,
    lineOf,
    lineWithUnit,
    mint,
    saveBody,
    saveRecipe,
    seedConversionTree,
    seedConvertedRm,
    seedFg,
    seedRecipe,
    seedRm,
    seedUnitConversion,
    storedLines,
    unitByName,
} from "./recipe.fixture.js";

// Route level of the recipe save and delete: auth, permission keys, body limit (T02, S01, S06, AB8).

let readOnly: string;
let writer: string;

beforeAll(async () => {
    readOnly = await mint(READ_PERMS);
    writer = await mint(WRITE_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

describe("AC14, AB8: the save and the delete need production:recipe:write", () => {
    test("AC14: a read-only token answers 403 to the save and keeps the recipe", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);

        const response = await saveRecipe(readOnly, fg.id, saveBody(fg.version, [lineOf(fo.id, 2)]));

        expect(response.status).toBe(403);
        expect(((await response.json()) as { code: string }).code).toBe("FORBIDDEN");
        expect((await storedLines(fg.id))[0]?.quantity.toString()).toBe("1");
    });

    test("AC14: a read-only token answers 403 to the delete and keeps the recipe", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);

        const response = await deleteRecipe(readOnly, fg.id);

        expect(response.status).toBe(403);
        expect(await storedLines(fg.id)).toHaveLength(1);
    });

    test("AC14: no token answers 401 to the save and to the delete", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const unauthenticated = { version: fg.version, items: [lineOf(fo.id, 1)] };

        const save = await app.request(`/api/app/production/recipe/${fg.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(unauthenticated),
        });
        const remove = await app.request(`/api/app/production/recipe/${fg.id}`, { method: "DELETE" });

        expect(save.status).toBe(401);
        expect(remove.status).toBe(401);
    });

    test("AB8: a write token reaches the save and the delete (the routes are mounted under /api/app/production/recipe)", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);

        const saved = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));
        expect(saved.status).toBe(200);

        const removed = await deleteRecipe(writer, fg.id);
        expect(removed.status).toBe(200);
    });
});

describe("S06: the save body limit of 512 KiB answers 413 before validation", () => {
    test("a save body over 512 KiB answers 413 PAYLOAD_TOO_LARGE and changes nothing", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const oversized = JSON.stringify({ version: fg.version, description: "a".repeat(600 * 1024), items: [lineOf(fo.id, 1)] });

        const response = await app.request(`/api/app/production/recipe/${fg.id}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${writer}`, "Content-Type": "application/json" },
            body: oversized,
        });

        expect(response.status).toBe(413);
        expect(((await response.json()) as { code: string }).code).toBe("PAYLOAD_TOO_LARGE");
        expect(await storedLines(fg.id)).toHaveLength(0);
    });
});

// F1: a unit outside the conversion of the component is refused (BR38, AC90, AC91, AB20).
const invalidUnit = async (response: Response) => {
    expect(response.status).toBe(400);
    const body = (await response.json()) as { code: string; message: string; details: { lines: unknown[] } };
    expect(body.code).toBe("INVALID_RECIPE_UNIT");
    expect(body.message).toBe("Satuan tidak ada di konversi bahan");
    return body;
};

describe("AC90, AB20: a unit that is not in the conversion of the component", () => {
    test("AC90: the units ML and PCS KTB (of another conversion) answer 400 with the line index and change no line", async () => {
        const conversion = await seedUnitConversion();
        const other = await seedConversionTree("Absorb 0.4MM", "KG", [
            ["KG", 5000, "PACK", 200],
            ["PACK", 1, "LEMBAR", 100],
            ["LEMBAR", 1, "PCS KTB", 144],
        ]);
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(fg.id, [{ component_item_id: ka.id, quantity: 1 }]);
        const ml = await unitByName("ML");

        for (const unitId of [ml, other.unit_ids["PCS KTB"] ?? 0]) {
            const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(ka.id, 3), lineWithUnit(ka.id, 1, unitId)]));

            expect((await invalidUnit(response)).details.lines).toEqual([{ index: 1 }]);
        }
        const lines = await storedLines(fg.id);
        expect(lines.map((line) => [Number(line.quantity), line.unit_id])).toEqual([[1, null]]);
    });

    test("AB20: an unknown unit id answers 400 and a computed field answers 422; no line changes", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(fg.id, [{ component_item_id: ka.id, quantity: 1 }]);

        const unknown = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(ka.id, 1, 2_000_000_000)]));
        const computed = await saveRecipe(writer, fg.id, saveBody(fg.version, [
            { ...lineWithUnit(ka.id, 1, conversion.ktp), quantity_in_item_unit: "0.000001" },
        ]));
        const options = await saveRecipe(writer, fg.id, saveBody(fg.version, [
            { ...lineWithUnit(ka.id, 1, conversion.ktp), unit_options: [] },
        ]));

        await invalidUnit(unknown);
        expect(computed.status).toBe(422);
        expect(options.status).toBe(422);
        expect((await storedLines(fg.id)).map((line) => [Number(line.quantity), line.unit_id])).toEqual([[1, null]]);
    });

    test("the component check runs first: an invalid component answers INVALID_RECIPE_COMPONENT", async () => {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);

        const response = await saveRecipe(writer, fg.id, saveBody(fg.version, [
            lineWithUnit(ka.id, 1, 2_000_000_000),
            lineWithUnit(crypto.randomUUID(), 1, null),
        ]));

        expect(response.status).toBe(400);
        expect(((await response.json()) as { code: string }).code).toBe("INVALID_RECIPE_COMPONENT");
    });
});

describe("AC91: a component without a conversion takes only its item unit", () => {
    test("BTL-30 saves with its own unit id or without a unit; the unit ROLL answers 400", async () => {
        const btl = await seedRm(`${PREFIX}BTL-30`);
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const own = await unitByName("UNIT");
        const roll = await unitByName("ROLL");

        const sameUnit = await saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(btl.id, 1, own)]));
        const noUnit = await saveRecipe(writer, fg.id, saveBody(fg.version + 1, [lineOf(btl.id, 1)]));
        const refused = await saveRecipe(writer, fg.id, saveBody(fg.version + 2, [lineWithUnit(btl.id, 1, roll)]));

        expect(sameUnit.status).toBe(200);
        expect(noUnit.status).toBe(200);
        const body = (await noUnit.json()) as { data: { lines: Array<{ unit: string; quantity_in_item_unit: string }> } };
        expect(body.data.lines[0]).toMatchObject({ unit: `${PREFIX}UNIT`, quantity_in_item_unit: "1" });
        await invalidUnit(refused);
    });
});
