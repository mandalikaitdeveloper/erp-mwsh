import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import prisma from "../../config/prisma.js";
import { ConflictError, ValidationError } from "../../lib/errors.js";
import * as conversionService from "../../modules/application/master/unit-conversion/unit-conversion.service.js";
import { createItem, getItem, listItems, updateItem } from "../../modules/application/item/shared/item.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";

// Unit conversion on an item (docs/modules/master/unit-conversion): BR7, BR8, BR14, BR16, AB3.

const PREFIX = "ITUC-";
const SLUG_PREFIX = PREFIX.toLowerCase();
const ACTOR = "item-unit-conversion@test.local";
const KG = `${PREFIX}KG`;
const PCS = `${PREFIX}PCS`;
const PACK = `${PREFIX}PACK`;
const ABSORB = `${PREFIX}Absorb 0.6MM`;
const PCS_BASED = `${PREFIX}Kartu Pcs`;
const SIZE = 9921;

type Ids = Record<"kg" | "pcs" | "pack", number>;
let ids: Ids;
let absorbId: number;
let pcsBasedId: number;

async function cleanup(): Promise<void> {
    await prisma.productionRecipeLine.deleteMany({ where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] } });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
}

const seedUnit = async (name: string): Promise<number> =>
    (await prisma.unit.create({ data: { name, slug: name.toLowerCase() } })).id;

beforeEach(async () => {
    await cleanup();
    ids = { kg: await seedUnit(KG), pcs: await seedUnit(PCS), pack: await seedUnit(PACK) };
    absorbId = (await conversionService.create({
        name: ABSORB,
        base_unit_id: ids.kg,
        levels: [{ parent_unit_id: ids.kg, parent_quantity: 5000, child_unit_id: ids.pack, child_quantity: 150 }],
    }, ACTOR)).id;
    pcsBasedId = (await conversionService.create({ name: PCS_BASED, base_unit_id: ids.pcs, levels: [] }, ACTOR)).id;
});
afterEach(cleanup);

const rmBody = (sku: string, overrides: Record<string, unknown> = {}) => ({
    sku,
    name: `${PREFIX}Absorb Kertas`,
    category: `${PREFIX}Kertas`,
    unit: KG,
    ...overrides,
});

const fgBody = (sku: string, overrides: Record<string, unknown> = {}) => ({
    sku,
    name: `${PREFIX}KTP GOR`,
    category: `${PREFIX}Parfum`,
    unit: PCS,
    size: SIZE,
    gender: "WOMEN" as const,
    ...overrides,
});

const rmUpdate = (version: number, overrides: Record<string, unknown> = {}) => {
    const { sku: _sku, ...rest } = rmBody("unused", overrides);
    return { ...rest, version };
};

const failureOf = async (run: () => Promise<unknown>): Promise<unknown> => {
    try {
        await run();
    } catch (error) {
        return error;
    }
    throw new Error("expected the call to fail");
};

const expectInvalidField = (error: unknown, field: string) => {
    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: [field] }] });
};

describe("item unit conversion: create", () => {
    test("AC8 saves an RM item with unit KG and the conversion with base KG, and answers the conversion", async () => {
        const created = await createItem(
            { type: "RM", data: rmBody(`${PREFIX}KA-06`, { unit_conversion_id: absorbId }) },
            ACTOR,
        );

        expect(ResponseItemSchema.safeParse(created).success).toBe(true);
        expect(created.unit_conversion).toEqual({ id: absorbId, name: ABSORB });
        const row = await prisma.item.findFirstOrThrow({ where: { sku: `${PREFIX}KA-06` } });
        expect(row.unit_conversion_id).toBe(absorbId);
        expect((await getItem("RM", created.id)).unit_conversion).toEqual({ id: absorbId, name: ABSORB });
    });

    test("AC9 refuses an RM item with unit Pcs and a conversion with base KG, with 422 on the conversion field", async () => {
        const error = await failureOf(() =>
            createItem({ type: "RM", data: rmBody(`${PREFIX}KA-PCS`, { unit: PCS, unit_conversion_id: absorbId }) }, ACTOR),
        );

        expectInvalidField(error, "unit_conversion_id");
        expect(await prisma.item.count({ where: { sku: `${PREFIX}KA-PCS` } })).toBe(0);
    });

    test("AC10 saves an FG item with unit Pcs and a conversion with base Pcs", async () => {
        const created = await createItem(
            { type: "FG", data: fgBody(`${PREFIX}KTP-GOR`, { unit_conversion_id: pcsBasedId }) },
            ACTOR,
        );

        expect(created.unit_conversion).toEqual({ id: pcsBasedId, name: PCS_BASED });
    });

    test("refuses a conversion id that does not exist, with 422 on the conversion field", async () => {
        const error = await failureOf(() =>
            createItem({ type: "RM", data: rmBody(`${PREFIX}KA-NONE`, { unit_conversion_id: 999_999_999 }) }, ACTOR),
        );

        expectInvalidField(error, "unit_conversion_id");
        expect(await prisma.item.count({ where: { sku: `${PREFIX}KA-NONE` } })).toBe(0);
    });

    test("AC11 an item without a conversion saves as before and answers a null conversion", async () => {
        const omitted = await createItem({ type: "RM", data: rmBody(`${PREFIX}PLAIN-1`, { unit: PCS }) }, ACTOR);
        const cleared = await createItem(
            { type: "RM", data: rmBody(`${PREFIX}PLAIN-2`, { unit: PCS, unit_conversion_id: null }) },
            ACTOR,
        );

        expect(omitted.unit_conversion).toBeNull();
        expect(cleared.unit_conversion).toBeNull();
    });

    test("AC11 an item that is created in a new unit and without a conversion keeps working", async () => {
        const created = await createItem({ type: "RM", data: rmBody(`${PREFIX}NEW-UNIT`, { unit: `${PREFIX}NEW` }) }, ACTOR);

        expect(created.unit).toBe(`${PREFIX}NEW`);
        expect(created.unit_conversion).toBeNull();
    });

    test("a new unit name never equals the base unit, so a conversion on it is refused and the new unit is not kept", async () => {
        const error = await failureOf(() =>
            createItem({ type: "RM", data: rmBody(`${PREFIX}NEW-2`, { unit: `${PREFIX}OTHER`, unit_conversion_id: absorbId }) }, ACTOR),
        );

        expectInvalidField(error, "unit_conversion_id");
        expect(await prisma.unit.count({ where: { name: `${PREFIX}OTHER` } })).toBe(0);
    });
});

describe("item unit conversion: edit", () => {
    const seedWithConversion = (sku = `${PREFIX}KA-06`) =>
        createItem({ type: "RM", data: rmBody(sku, { unit_conversion_id: absorbId }) }, ACTOR);

    test("an omitted conversion id keeps the stored conversion", async () => {
        const created = await seedWithConversion();

        const updated = await updateItem(
            { type: "RM", id: created.id, data: rmUpdate(created.version, { name: `${PREFIX}Renamed` }) },
            ACTOR,
        );

        expect(updated.unit_conversion).toEqual({ id: absorbId, name: ABSORB });
        expect(updated.version).toBe(created.version + 1);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: created.id } })).unit_conversion_id).toBe(absorbId);
    });

    test("a null conversion id clears the stored conversion", async () => {
        const created = await seedWithConversion();

        const updated = await updateItem(
            { type: "RM", id: created.id, data: rmUpdate(created.version, { unit_conversion_id: null }) },
            ACTOR,
        );

        expect(updated.unit_conversion).toBeNull();
        expect((await prisma.item.findUniqueOrThrow({ where: { id: created.id } })).unit_conversion_id).toBeNull();
    });

    test("a conversion id sets the conversion on an item that has none", async () => {
        const created = await createItem({ type: "RM", data: rmBody(`${PREFIX}KA-SET`) }, ACTOR);

        const updated = await updateItem(
            { type: "RM", id: created.id, data: rmUpdate(created.version, { unit_conversion_id: absorbId }) },
            ACTOR,
        );

        expect(updated.unit_conversion).toEqual({ id: absorbId, name: ABSORB });
    });

    test("AC17 refuses a unit change when the stored conversion has another base unit, with 422 on the unit field", async () => {
        const created = await seedWithConversion();

        const error = await failureOf(() =>
            updateItem({ type: "RM", id: created.id, data: rmUpdate(created.version, { unit: PCS }) }, ACTOR),
        );

        expectInvalidField(error, "unit");
        const row = await prisma.item.findUniqueOrThrow({ where: { id: created.id } });
        expect(row).toMatchObject({ unit_id: ids.kg, unit_conversion_id: absorbId, version: created.version });
    });

    test("AC17 reports the unit field when the body repeats the stored conversion id", async () => {
        const created = await seedWithConversion();

        const error = await failureOf(() =>
            updateItem(
                { type: "RM", id: created.id, data: rmUpdate(created.version, { unit: PCS, unit_conversion_id: absorbId }) },
                ACTOR,
            ),
        );

        expectInvalidField(error, "unit");
    });

    test("AC17 allows the unit change when the same request clears the conversion", async () => {
        const created = await seedWithConversion();

        const updated = await updateItem(
            { type: "RM", id: created.id, data: rmUpdate(created.version, { unit: PCS, unit_conversion_id: null }) },
            ACTOR,
        );

        expect(updated).toMatchObject({ unit: PCS, unit_conversion: null });
    });

    test("AC9 refuses a conversion id with another base unit than the item unit, with 422 on the conversion field", async () => {
        const created = await createItem({ type: "RM", data: rmBody(`${PREFIX}KA-PCS`, { unit: PCS }) }, ACTOR);

        const error = await failureOf(() =>
            updateItem({ type: "RM", id: created.id, data: rmUpdate(created.version, { unit: PCS, unit_conversion_id: absorbId }) }, ACTOR),
        );

        expectInvalidField(error, "unit_conversion_id");
        expect((await prisma.item.findUniqueOrThrow({ where: { id: created.id } })).version).toBe(created.version);
    });

    test("refuses a conversion id that does not exist, with 422 on the conversion field", async () => {
        const created = await createItem({ type: "RM", data: rmBody(`${PREFIX}KA-NONE`) }, ACTOR);

        const error = await failureOf(() =>
            updateItem({ type: "RM", id: created.id, data: rmUpdate(created.version, { unit_conversion_id: 999_999_999 }) }, ACTOR),
        );

        expectInvalidField(error, "unit_conversion_id");
    });

    test("AC11 an edit of an item without a conversion behaves as before, including a unit change", async () => {
        const created = await createItem({ type: "RM", data: rmBody(`${PREFIX}PLAIN`) }, ACTOR);

        const updated = await updateItem({ type: "RM", id: created.id, data: rmUpdate(created.version, { unit: PCS }) }, ACTOR);

        expect(updated).toMatchObject({ unit: PCS, unit_conversion: null });
    });
});

// F1 (BR47): the item edit refuses a conversion change that drops a unit which a recipe line of the component uses.
describe("item unit conversion: edit with a recipe line unit (BR47)", () => {
    const seedRmWithLine = async (unitId: number | null, sku = `${PREFIX}KA-0.6MM`, fgSku = `${PREFIX}KTP-GOR`, trashed = false) => {
        const rm = await createItem({ type: "RM", data: rmBody(sku, { unit_conversion_id: absorbId }) }, ACTOR);
        const fg = await createItem({ type: "FG", data: fgBody(fgSku) }, ACTOR);
        await prisma.productionRecipe.create({
            data: { item_id: fg.id, item_type: "FG", created_by: ACTOR, lines: { create: [{ component_item_id: rm.id, quantity: 1, unit_id: unitId }] } },
        });
        if (trashed) await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });
        return rm;
    };

    test("AC105 refuses to clear the conversion while a line uses PACK, names the recipe, and the item is unchanged", async () => {
        const rm = await seedRmWithLine(ids.pack);

        const error = await failureOf(() =>
            updateItem({ type: "RM", id: rm.id, data: rmUpdate(rm.version, { unit_conversion_id: null }) }, ACTOR),
        );

        expect(error).toBeInstanceOf(ConflictError);
        expect(error).toMatchObject({
            statusCode: 409,
            code: "UNIT_IN_RECIPE_LINE",
            message: `Satuan ${PACK} masih dipakai di resep: ${PREFIX}KTP-GOR. Ubah baris resep itu dulu.`,
            details: { units: [{ unit_id: ids.pack, name: PACK, recipes: [`${PREFIX}KTP-GOR`], recipes_total: 1 }] },
        });
        const row = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(row).toMatchObject({ unit_conversion_id: absorbId, version: rm.version });
    });

    test("AC105 the clear succeeds when every line uses the item unit", async () => {
        const rm = await seedRmWithLine(null);

        const updated = await updateItem({ type: "RM", id: rm.id, data: rmUpdate(rm.version, { unit_conversion_id: null }) }, ACTOR);

        expect(updated.unit_conversion).toBeNull();
    });

    test("AC106 a second conversion with the same unit keeps the line, and a conversion without it is refused", async () => {
        const rm = await seedRmWithLine(ids.pack);
        const secondId = (await conversionService.create({
            name: `${ABSORB} B`,
            base_unit_id: ids.kg,
            levels: [{ parent_unit_id: ids.kg, parent_quantity: 4000, child_unit_id: ids.pack, child_quantity: 100 }],
        }, ACTOR)).id;

        const updated = await updateItem({ type: "RM", id: rm.id, data: rmUpdate(rm.version, { unit_conversion_id: secondId }) }, ACTOR);

        expect(updated.unit_conversion).toEqual({ id: secondId, name: `${ABSORB} B` });
        const kgOnlyId = (await conversionService.create({ name: `${PREFIX}KG only`, base_unit_id: ids.kg, levels: [] }, ACTOR)).id;
        const error = await failureOf(() =>
            updateItem({ type: "RM", id: rm.id, data: rmUpdate(updated.version, { unit_conversion_id: kgOnlyId }) }, ACTOR),
        );
        expect(error).toMatchObject({ statusCode: 409, code: "UNIT_IN_RECIPE_LINE" });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).unit_conversion_id).toBe(secondId);
    });

    test("a recipe of an FG item in Trash still blocks the clear (A-F1-2)", async () => {
        const rm = await seedRmWithLine(ids.pack, `${PREFIX}KA-T`, `${PREFIX}KTP-TRASH`, true);

        const error = await failureOf(() =>
            updateItem({ type: "RM", id: rm.id, data: rmUpdate(rm.version, { unit_conversion_id: null }) }, ACTOR),
        );

        expect(error).toMatchObject({ statusCode: 409, code: "UNIT_IN_RECIPE_LINE" });
    });

    test("an edit that keeps the conversion runs no guard and saves although a line uses PACK", async () => {
        const rm = await seedRmWithLine(ids.pack);

        const updated = await updateItem({ type: "RM", id: rm.id, data: rmUpdate(rm.version, { name: `${PREFIX}Renamed` }) }, ACTOR);

        expect(updated.unit_conversion).toEqual({ id: absorbId, name: ABSORB });
    });
});

describe("item unit conversion: reads", () => {
    test("BR16 the list answers the conversion of each item from the same query", async () => {
        await createItem({ type: "RM", data: rmBody(`${PREFIX}L-1`, { unit_conversion_id: absorbId }) }, ACTOR);
        await createItem({ type: "RM", data: rmBody(`${PREFIX}L-2`, { unit: PCS }) }, ACTOR);

        const page = await listItems("RM", { search: PREFIX, take: 25 } as never);

        const bySku = new Map(page.items.map((item) => [item.sku, item]));
        expect(bySku.get(`${PREFIX}L-1`)?.unit_conversion).toEqual({ id: absorbId, name: ABSORB });
        expect(bySku.get(`${PREFIX}L-2`)?.unit_conversion).toBeNull();
    });
});

describe("item unit conversion: AB3 a conversion delete races an item save", () => {
    // The delete holds the conversion row. The item save passes its check on the committed row, then
    // waits at the composite FK. When the delete commits, the FK refuses the item (D14).
    const raceWithDelete = async <T>(save: () => Promise<T>): Promise<unknown> => {
        const held = await holdLock(async (tx) => {
            await tx.unitConversion.delete({ where: { id: absorbId } });
        });
        const saving = save().then(() => null, (error: unknown) => error);
        await waitForLockWaiters(1);
        await held.release();
        return saving;
    };

    test("AB3 a create that selects the deleted conversion answers 422 and no item is written", async () => {
        const error = await raceWithDelete(() =>
            createItem({ type: "RM", data: rmBody(`${PREFIX}RACE-C`, { unit_conversion_id: absorbId }) }, ACTOR),
        );

        expectInvalidField(error, "unit_conversion_id");
        expect(await prisma.item.count({ where: { sku: `${PREFIX}RACE-C` } })).toBe(0);
    });

    test("AB3 an edit that selects the deleted conversion answers 422 and the item keeps no conversion", async () => {
        const created = await createItem({ type: "RM", data: rmBody(`${PREFIX}RACE-E`) }, ACTOR);

        const error = await raceWithDelete(() =>
            updateItem({ type: "RM", id: created.id, data: rmUpdate(created.version, { unit_conversion_id: absorbId }) }, ACTOR),
        );

        expectInvalidField(error, "unit_conversion_id");
        const row = await prisma.item.findUniqueOrThrow({ where: { id: created.id } });
        expect(row).toMatchObject({ unit_conversion_id: null, version: created.version });
    });
});
