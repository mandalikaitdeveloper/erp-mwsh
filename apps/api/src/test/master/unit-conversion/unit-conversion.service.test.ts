import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../lib/errors.js";
import * as conversionService from "../../../modules/application/master/unit-conversion/unit-conversion.service.js";
import {
    ResponseConvertUnitSchema,
    ResponseUnitConversionSchema,
    type RequestCreateUnitConversionDTO,
} from "../../../modules/application/master/unit-conversion/unit-conversion.schema.js";

const PREFIX = "UOM-CONV-SVC-";
const ACTOR = "unit-conversion-service@test.local";
const NAME = `${PREFIX}Absorb 0.6MM`;
const SLUG_PREFIX = PREFIX.toLowerCase();
const NOT_IN_CONVERSION_MESSAGE = "Satuan tidak ada di konversi ini";

type Ids = Record<"kg" | "pack" | "lembar" | "ktp" | "ktl" | "pel" | "ml" | "pcs", number>;
let ids: Ids;

async function cleanup(): Promise<void> {
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
}

const seedUnit = async (label: string): Promise<number> => {
    const unit = await prisma.unit.create({ data: { name: `${PREFIX}${label}`, slug: `${SLUG_PREFIX}${label.toLowerCase().replaceAll(" ", "-")}` } });
    return unit.id;
};

beforeEach(async () => {
    await cleanup();
    ids = {
        kg: await seedUnit("KG"),
        pack: await seedUnit("PACK"),
        lembar: await seedUnit("LEMBAR"),
        ktp: await seedUnit("PCS KTP"),
        ktl: await seedUnit("PCS KTL"),
        pel: await seedUnit("PCS KTP-PEL"),
        ml: await seedUnit("ML"),
        pcs: await seedUnit("PCS"),
    };
});
afterEach(cleanup);

const level = (parent: number, parentQuantity: number, child: number, childQuantity: number) => ({
    parent_unit_id: parent,
    parent_quantity: parentQuantity,
    child_unit_id: child,
    child_quantity: childQuantity,
});

// README → Acceptance criteria: 5000 KG = 150 PACK, 1 PACK = 100 LEMBAR, 1 LEMBAR = 232 PCS KTP, 256 PCS KTL, 580 PCS KTP-PEL.
const absorbBody = (name = NAME): RequestCreateUnitConversionDTO => ({
    name,
    base_unit_id: ids.kg,
    levels: [
        level(ids.kg, 5000, ids.pack, 150),
        level(ids.pack, 1, ids.lembar, 100),
        level(ids.lembar, 1, ids.ktp, 232),
        level(ids.lembar, 1, ids.ktl, 256),
        level(ids.lembar, 1, ids.pel, 580),
    ],
});

const createAbsorb = (name = NAME) => conversionService.create(absorbBody(name), ACTOR);

const unitName = (label: string) => `${PREFIX}${label}`;

const seedItem = async (unitId: number, conversionId: number | null, sku = `${PREFIX}RM-1`) => {
    const category = await prisma.itemCategory.upsert({
        where: { slug: `${SLUG_PREFIX}cat` },
        update: {},
        create: { slug: `${SLUG_PREFIX}cat`, name: `${PREFIX}Category` },
    });
    return prisma.item.create({
        data: { sku, type: "RM", name: `${PREFIX}Item`, category_id: category.id, unit_id: unitId, unit_conversion_id: conversionId },
    });
};

const failureOf = async (run: () => Promise<unknown>): Promise<unknown> =>
    run().then(
        () => null,
        (caught: unknown) => caught,
    );

const validationOf = async (run: () => Promise<unknown>): Promise<ValidationError> => {
    const error = await failureOf(run);
    expect(error).toBeInstanceOf(ValidationError);
    return error as ValidationError;
};

const conflictOf = async (run: () => Promise<unknown>): Promise<ConflictError> => {
    const error = await failureOf(run);
    expect(error).toBeInstanceOf(ConflictError);
    return error as ConflictError;
};

const detailPaths = (error: ValidationError | ConflictError): string[] =>
    (error.details as Array<{ path: Array<string | number> }>).map((issue) => issue.path.join("."));

const conversionCount = () => prisma.unitConversion.count({ where: { name: { startsWith: PREFIX } } });
const levelCount = () => prisma.unitConversionLevel.count({ where: { conversion: { name: { startsWith: PREFIX } } } });

describe("unit conversion service: create and detail", () => {
    test("AC1: stores the five levels as entered and shows them in the detail", async () => {
        const created = await createAbsorb();

        expect(ResponseUnitConversionSchema.safeParse(created).success).toBe(true);
        expect(created.name).toBe(NAME);
        expect(created.base_unit).toEqual({ id: ids.kg, name: unitName("KG") });
        expect(created.version).toBe(1);
        expect(created.updated_by).toBe(ACTOR);
        expect(created.item_count).toBe(0);
        expect(created.levels).toHaveLength(5);
        expect(created.levels[0]).toEqual({
            parent_unit: { id: ids.kg, name: unitName("KG") },
            parent_quantity: 5000,
            child_unit: { id: ids.pack, name: unitName("PACK") },
            child_quantity: 150,
        });
        expect(created.levels.map((row) => row.child_unit.id)).toEqual([ids.pack, ids.lembar, ids.ktp, ids.ktl, ids.pel]);
        expect(await conversionService.detail(created.id)).toEqual(created);
    });

    test("BR5: the detail lists every unit but the base unit with its exact value in the base unit", async () => {
        const created = await createAbsorb();

        expect(created.units.map((row) => [row.unit.id, row.value_in_base])).toEqual([
            [ids.pack, "33.333333"],
            [ids.lembar, "0.333333"],
            [ids.ktp, "0.001437"],
            [ids.ktl, "0.001302"],
            [ids.pel, "0.000575"],
        ]);
    });

    test("BR4: units[] follows the tree depth first, in row order, when branches interleave", async () => {
        const created = await conversionService.create({
            name: `${PREFIX}Branches`,
            base_unit_id: ids.kg,
            levels: [
                level(ids.kg, 1, ids.pack, 10),
                level(ids.kg, 1, ids.ml, 4),
                level(ids.pack, 1, ids.lembar, 2),
            ],
        }, ACTOR);

        expect(created.units.map((row) => row.unit.id)).toEqual([ids.pack, ids.lembar, ids.ml]);
        expect(created.units.map((row) => row.value_in_base)).toEqual(["0.1", "0.05", "0.25"]);
    });

    test("BR2: a conversion with no level lists no unit and no row", async () => {
        const created = await conversionService.create({ name: `${PREFIX}Solo`, base_unit_id: ids.kg, levels: [] }, ACTOR);

        expect(created.levels).toEqual([]);
        expect(created.units).toEqual([]);
    });

    test("AC2: a second conversion with the same name answers 409 on name and stores nothing", async () => {
        await createAbsorb();

        const error = await conflictOf(() => createAbsorb(NAME.toLowerCase()));

        expect(error.statusCode).toBe(409);
        expect(detailPaths(error)).toEqual(["name"]);
        expect(await conversionCount()).toBe(1);
        expect(await levelCount()).toBe(5);
    });

    test("AB2: the same create sent twice in parallel gives one success and one 409", async () => {
        const results = await Promise.allSettled([createAbsorb(), createAbsorb()]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(ConflictError);
        expect(await conversionCount()).toBe(1);
        expect(await levelCount()).toBe(5);
    });

    test("AC3: a parent that is not in the conversion answers 422 on that row and stores nothing", async () => {
        const body = absorbBody();
        body.levels[2] = level(ids.ml, 1, ids.ktp, 232);

        const error = await validationOf(() => conversionService.create(body, ACTOR));

        expect(error.statusCode).toBe(422);
        expect(detailPaths(error)).toEqual(["levels.2.parent_unit_id"]);
        expect(await conversionCount()).toBe(0);
    });

    test("AC3: a child that repeats a unit or is the base unit answers 422 and stores nothing", async () => {
        const repeated = absorbBody();
        repeated.levels.push(level(ids.pack, 1, ids.lembar, 5));
        const underBase = absorbBody();
        underBase.levels.push(level(ids.pack, 1, ids.kg, 5));

        const repeatedError = await validationOf(() => conversionService.create(repeated, ACTOR));
        const baseError = await validationOf(() => conversionService.create(underBase, ACTOR));

        expect(detailPaths(repeatedError)).toEqual(["levels.5.child_unit_id"]);
        expect(detailPaths(baseError)).toEqual(["levels.5.child_unit_id"]);
        expect(await conversionCount()).toBe(0);
    });

    test("BR2: a row that names a child before its parent answers 422 on the parent", async () => {
        const body = absorbBody();
        body.levels = [body.levels[1]!, body.levels[0]!];

        const error = await validationOf(() => conversionService.create(body, ACTOR));

        expect(detailPaths(error)).toEqual(["levels.0.parent_unit_id"]);
        expect(await conversionCount()).toBe(0);
    });

    test("an unknown unit id answers 422 on its field and stores nothing", async () => {
        const body = absorbBody();
        body.base_unit_id = 999_999_999;
        body.levels[1] = level(ids.pack, 1, 999_999_998, 100);

        const error = await validationOf(() => conversionService.create(body, ACTOR));

        expect(detailPaths(error)).toContain("base_unit_id");
        expect(detailPaths(error)).toContain("levels.1.child_unit_id");
        expect(await conversionCount()).toBe(0);
    });

    test("AC19: a database CHECK still refuses a number out of bounds when the schema is bypassed", async () => {
        const body = absorbBody();
        body.levels[0] = level(ids.kg, 0, ids.pack, 150);

        await expect(conversionService.create(body, ACTOR)).rejects.toBeDefined();
        expect(await conversionCount()).toBe(0);
        expect(await levelCount()).toBe(0);
    });

    test("detail answers 404 for a missing conversion", async () => {
        await expect(conversionService.detail(999_999_999)).rejects.toBeInstanceOf(NotFoundError);
    });
});

describe("unit conversion service: convert (Cek hitung)", () => {
    // Each call creates the example conversion: a test calls it once.
    const convert = async (quantity: number, from: number, to: number) => {
        const created = await createAbsorb();
        return conversionService.convert(created.id, { quantity, from_unit_id: from, to_unit_id: to });
    };

    test("AC4: 1 PCS KTP to KG is 0.001437 and 1 PACK to KG is 33.333333", async () => {
        const created = await createAbsorb();

        const piece = await conversionService.convert(created.id, { quantity: 1, from_unit_id: ids.ktp, to_unit_id: ids.kg });
        const pack = await conversionService.convert(created.id, { quantity: 1, from_unit_id: ids.pack, to_unit_id: ids.kg });

        expect(ResponseConvertUnitSchema.safeParse(piece).success).toBe(true);
        expect(piece).toEqual({
            quantity: 1,
            from_unit: { id: ids.ktp, name: unitName("PCS KTP") },
            to_unit: { id: ids.kg, name: unitName("KG") },
            value: "0.001437",
        });
        expect(pack.value).toBe("33.333333");
    });

    test("AC5: 562500 PCS KTL is 2197.265625 LEMBAR and 732.421875 KG", async () => {
        const created = await createAbsorb();

        const sheets = await conversionService.convert(created.id, { quantity: 562_500, from_unit_id: ids.ktl, to_unit_id: ids.lembar });
        const kilos = await conversionService.convert(created.id, { quantity: 562_500, from_unit_id: ids.ktl, to_unit_id: ids.kg });

        expect(sheets.value).toBe("2197.265625");
        expect(kilos.value).toBe("732.421875");
    });

    test("AC6: 1 PCS KTL to PCS KTP crosses two branches and gives 0.90625", async () => {
        expect((await convert(1, ids.ktl, ids.ktp)).value).toBe("0.90625");
    });

    test("BR5: the same unit on both sides gives the quantity", async () => {
        expect((await convert(2.5, ids.pack, ids.pack)).value).toBe("2.5");
    });

    test("BR5: a result drops trailing zeros and a result below half of the 6th decimal shows 0", async () => {
        const created = await createAbsorb();

        const rounded = await conversionService.convert(created.id, { quantity: 1, from_unit_id: ids.kg, to_unit_id: ids.pack });
        const tiny = await conversionService.convert(created.id, { quantity: 0.000001, from_unit_id: ids.ktp, to_unit_id: ids.kg });

        expect(rounded.value).toBe("0.03");
        expect(tiny.value).toBe("0");
    });

    test("AC7: a unit outside the conversion answers 422 on the field with the message", async () => {
        const created = await createAbsorb();

        const error = await validationOf(() =>
            conversionService.convert(created.id, { quantity: 1, from_unit_id: ids.ml, to_unit_id: ids.kg }));

        expect(error.statusCode).toBe(422);
        expect(error.code).toBe("VALIDATION_ERROR");
        expect(error.message).toBe(NOT_IN_CONVERSION_MESSAGE);
        expect(error.details).toEqual([{ code: "custom", path: ["from_unit_id"], message: NOT_IN_CONVERSION_MESSAGE }]);
    });

    test("AC7: the target unit outside the conversion answers 422 on to_unit_id", async () => {
        const created = await createAbsorb();

        const error = await validationOf(() =>
            conversionService.convert(created.id, { quantity: 1, from_unit_id: ids.kg, to_unit_id: ids.ml }));

        expect(detailPaths(error)).toEqual(["to_unit_id"]);
    });

    test("convert answers 404 for a missing conversion and saves nothing", async () => {
        await expect(conversionService.convert(999_999_999, { quantity: 1, from_unit_id: ids.kg, to_unit_id: ids.pack }))
            .rejects.toBeInstanceOf(NotFoundError);
    });
});

describe("unit conversion service: update", () => {
    const changedBody = (version: number, overrides: Partial<RequestCreateUnitConversionDTO> = {}) =>
        ({ ...absorbBody(), version, ...overrides });

    test("AC12: a used conversion changes its number, the next read shows it, and the change keeps old and new values", async () => {
        const created = await createAbsorb();
        await seedItem(ids.kg, created.id);
        const body = changedBody(created.version);
        body.levels[0] = level(ids.kg, 5000, ids.pack, 140);

        const change = await conversionService.update(created.id, body, ACTOR);

        expect(change.before.levels[0]!.child_quantity).toBe(150);
        expect(change.after.levels[0]!.child_quantity).toBe(140);
        expect(change.before.version).toBe(1);
        expect(change.after.version).toBe(2);
        expect(change.after.item_count).toBe(1);
        const next = await conversionService.convert(created.id, { quantity: 1, from_unit_id: ids.lembar, to_unit_id: ids.kg });
        expect(next.value).toBe("0.357143");
        expect(await conversionService.detail(created.id)).toEqual(change.after);
    });

    test("D12: a stale version answers 409 STALE_VERSION and changes nothing", async () => {
        const created = await createAbsorb();
        await conversionService.update(created.id, changedBody(created.version, { name: `${PREFIX}Renamed` }), ACTOR);
        const afterFirst = await conversionService.detail(created.id);

        const error = await conflictOf(() =>
            conversionService.update(created.id, changedBody(created.version, { name: `${PREFIX}Late` }), ACTOR));

        expect(error.code).toBe("STALE_VERSION");
        expect(await conversionService.detail(created.id)).toEqual(afterFirst);
    });

    test("D12: two parallel saves with the same version give one success and one STALE_VERSION", async () => {
        const created = await createAbsorb();

        const results = await Promise.allSettled([
            conversionService.update(created.id, changedBody(created.version, { name: `${PREFIX}Parallel A` }), ACTOR),
            conversionService.update(created.id, changedBody(created.version, { name: `${PREFIX}Parallel B` }), ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected[0]!.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect((await conversionService.detail(created.id)).version).toBe(2);
        expect(await levelCount()).toBe(5);
    });

    test("BR1: a rename to the name of another conversion answers 409 on name and changes nothing", async () => {
        await createAbsorb(`${PREFIX}Other`);
        const created = await createAbsorb();

        const error = await conflictOf(() =>
            conversionService.update(created.id, changedBody(created.version, { name: `${PREFIX}OTHER` }), ACTOR));

        expect(detailPaths(error)).toEqual(["name"]);
        expect(await conversionService.detail(created.id)).toEqual(created);
    });

    test("an update of a missing conversion answers 404", async () => {
        await expect(conversionService.update(999_999_999, changedBody(1), ACTOR)).rejects.toBeInstanceOf(NotFoundError);
    });

    test("AC13: removing the LEMBAR level while its child rows stay answers 422 on the orphan row and changes nothing", async () => {
        const created = await createAbsorb();
        const body = changedBody(created.version);
        body.levels = body.levels.filter((row) => row.child_unit_id !== ids.lembar);

        const error = await validationOf(() => conversionService.update(created.id, body, ACTOR));

        expect(detailPaths(error)).toEqual(["levels.1.parent_unit_id", "levels.2.parent_unit_id", "levels.3.parent_unit_id"]);
        expect(await conversionService.detail(created.id)).toEqual(created);
    });

    test("AC13: removing the children first, then LEMBAR, succeeds in both saves", async () => {
        const created = await createAbsorb();
        const childless = changedBody(created.version);
        childless.levels = childless.levels.slice(0, 2);

        const first = await conversionService.update(created.id, childless, ACTOR);
        const second = await conversionService.update(created.id, { ...childless, levels: childless.levels.slice(0, 1), version: first.after.version }, ACTOR);

        expect(first.after.levels.map((row) => row.child_unit.id)).toEqual([ids.pack, ids.lembar]);
        expect(second.after.levels.map((row) => row.child_unit.id)).toEqual([ids.pack]);
        expect(await levelCount()).toBe(1);
    });

    test("BR9: the levels are replaced as a set, in the order of the body", async () => {
        const created = await createAbsorb();
        const body = changedBody(created.version);
        body.levels = [level(ids.kg, 1, ids.ml, 10), level(ids.ml, 2, ids.pcs, 5)];

        const change = await conversionService.update(created.id, body, ACTOR);

        expect(change.after.levels.map((row) => [row.parent_unit.id, row.child_unit.id])).toEqual([
            [ids.kg, ids.ml],
            [ids.ml, ids.pcs],
        ]);
        expect(await levelCount()).toBe(2);
    });

    test("AC14: a used conversion refuses a new base unit with 409 on base_unit_id and changes nothing", async () => {
        const created = await createAbsorb();
        await seedItem(ids.kg, created.id);
        const before = await conversionService.detail(created.id);
        const body = changedBody(created.version, { base_unit_id: ids.ml });
        body.levels = [level(ids.ml, 1, ids.pack, 10)];

        const error = await conflictOf(() => conversionService.update(created.id, body, ACTOR));

        expect(error.statusCode).toBe(409);
        expect(detailPaths(error)).toEqual(["base_unit_id"]);
        expect(await conversionService.detail(created.id)).toEqual(before);
    });

    test("AB3 / D14: a base unit change that races an item save selecting the conversion answers 409 on base_unit_id and the item keeps its conversion", async () => {
        const created = await createAbsorb();
        let release: () => void = () => undefined;
        const hold = new Promise<void>((resolve) => { release = resolve; });
        let inserted: () => void = () => undefined;
        const insertedSignal = new Promise<void>((resolve) => { inserted = resolve; });
        // The item insert is not committed, so the update below reads zero items and passes its own check.
        const assigning = prisma.$transaction(async (tx) => {
            const category = await tx.itemCategory.create({ data: { slug: `${SLUG_PREFIX}race`, name: `${PREFIX}Race` } });
            await tx.item.create({
                data: { sku: `${PREFIX}RACE`, type: "RM", name: `${PREFIX}Race`, category_id: category.id, unit_id: ids.kg, unit_conversion_id: created.id },
            });
            inserted();
            await hold;
        });
        await insertedSignal;
        const body = changedBody(created.version, { base_unit_id: ids.ml });
        body.levels = [level(ids.ml, 1, ids.pack, 10)];

        const updating = failureOf(() => conversionService.update(created.id, body, ACTOR));
        await waitForLockWaiter();
        release();
        await assigning;

        const error = await updating;
        expect(error).toBeInstanceOf(ConflictError);
        expect((error as ConflictError).statusCode).toBe(409);
        expect(detailPaths(error as ConflictError)).toEqual(["base_unit_id"]);
        const item = await prisma.item.findFirstOrThrow({ where: { sku: `${PREFIX}RACE` } });
        expect(item).toMatchObject({ unit_id: ids.kg, unit_conversion_id: created.id });
        expect(await conversionService.detail(created.id)).toMatchObject({ id: created.id, version: created.version, base_unit: { id: ids.kg } });
    });

    test("BR11: an unused conversion changes its base unit", async () => {
        const created = await createAbsorb();
        const body = changedBody(created.version, { base_unit_id: ids.ml });
        body.levels = [level(ids.ml, 1, ids.pack, 10)];

        const change = await conversionService.update(created.id, body, ACTOR);

        expect(change.after.base_unit.id).toBe(ids.ml);
    });
});

describe("unit conversion service: delete", () => {
    test("AC15: a conversion that an item uses answers 409 with the count, then deletes after the item clears it", async () => {
        const created = await createAbsorb();
        const item = await seedItem(ids.kg, created.id);

        const error = await conflictOf(() => conversionService.remove(created.id));

        expect(error.message).toBe("Konversi masih digunakan oleh 1 item");
        expect(await conversionService.detail(created.id)).toEqual({ ...created, item_count: 1 });

        await prisma.item.update({ where: { id: item.id }, data: { unit_conversion_id: null } });
        const result = await conversionService.remove(created.id);

        expect(result.deleted).toBe(1);
        expect(result.before.id).toBe(created.id);
        expect(result.before.levels).toHaveLength(5);
        await expect(conversionService.detail(created.id)).rejects.toBeInstanceOf(NotFoundError);
        expect(await levelCount()).toBe(0);
    });

    test("a delete of a missing conversion answers 404", async () => {
        await expect(conversionService.remove(999_999_999)).rejects.toBeInstanceOf(NotFoundError);
    });

    test("AB3: a delete that races an item save selecting the conversion answers 409 and no item loses its conversion", async () => {
        const created = await createAbsorb();
        let release: () => void = () => undefined;
        const hold = new Promise<void>((resolve) => { release = resolve; });
        let inserted: () => void = () => undefined;
        const insertedSignal = new Promise<void>((resolve) => { inserted = resolve; });
        const assigning = prisma.$transaction(async (tx) => {
            const category = await tx.itemCategory.create({ data: { slug: `${SLUG_PREFIX}race`, name: `${PREFIX}Race` } });
            await tx.item.create({
                data: { sku: `${PREFIX}RACE`, type: "RM", name: `${PREFIX}Race`, category_id: category.id, unit_id: ids.kg, unit_conversion_id: created.id },
            });
            inserted();
            await hold;
        });
        await insertedSignal;

        const removal = failureOf(() => conversionService.remove(created.id));
        await waitForLockWaiter();
        release();
        await assigning;

        const error = await removal;
        expect(error).toBeInstanceOf(ConflictError);
        expect((error as ConflictError).statusCode).toBe(409);
        expect((error as ConflictError).message).toBe("Konversi masih digunakan oleh 1 item");
        const item = await prisma.item.findFirstOrThrow({ where: { sku: `${PREFIX}RACE` } });
        expect(item.unit_conversion_id).toBe(created.id);
        expect(await conversionService.detail(created.id)).toMatchObject({ id: created.id, item_count: 1 });
    });
});

const waitForLockWaiter = async (): Promise<void> => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        if ((row?.waiting ?? 0) > 0) return;
        await Bun.sleep(50);
    }
    throw new Error("no statement waits for a lock");
};

describe("unit conversion service: list", () => {
    const seedMany = async (count: number, offset = 0) => {
        for (let index = offset; index < offset + count; index += 1) {
            await conversionService.create({
                name: `${PREFIX}List ${String(index).padStart(2, "0")}`,
                base_unit_id: index % 2 === 0 ? ids.kg : ids.ml,
                levels: index % 3 === 0 ? [level(index % 2 === 0 ? ids.kg : ids.ml, 1, ids.pack, 10)] : [],
            }, ACTOR);
        }
    };

    test("lists by name then id with the base unit and both counts, and pages with the total", async () => {
        const absorb = await createAbsorb(`${PREFIX}A Absorb`);
        await seedItem(ids.kg, absorb.id);
        await seedItem(ids.kg, absorb.id, `${PREFIX}RM-2`);
        await conversionService.create({ name: `${PREFIX}B Solo`, base_unit_id: ids.ml, levels: [] }, ACTOR);

        const result = await conversionService.list({ search: PREFIX, page: 1, take: 1 });

        expect(result.total).toBe(2);
        expect(result.page).toBe(1);
        expect(result.take).toBe(1);
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({
            id: absorb.id,
            name: `${PREFIX}A Absorb`,
            base_unit: { id: ids.kg, name: unitName("KG") },
            unit_count: 6,
            item_count: 2,
        });
        const second = await conversionService.list({ search: PREFIX, page: 2, take: 1 });
        expect(second.items[0]).toMatchObject({ name: `${PREFIX}B Solo`, unit_count: 1, item_count: 0 });
    });

    test("BR17: searches by name without case and filters by base unit", async () => {
        await seedMany(6);

        const byName = await conversionService.list({ search: `${PREFIX.toLowerCase()}list 03` });
        const byBase = await conversionService.list({ search: PREFIX, base_unit_id: ids.ml, take: 100 });

        expect(byName.items.map((row) => row.name)).toEqual([`${PREFIX}List 03`]);
        expect(byBase.items.map((row) => row.name)).toEqual([`${PREFIX}List 01`, `${PREFIX}List 03`, `${PREFIX}List 05`]);
        expect(byBase.total).toBe(3);
    });

    test("D09: the number of statements does not grow with the number of rows", async () => {
        await seedMany(3);
        const small = await countStatements(() => conversionService.list({ search: PREFIX, take: 100 }));
        await seedMany(12, 3);
        const large = await countStatements(() => conversionService.list({ search: PREFIX, take: 100 }));

        expect((await conversionService.list({ search: PREFIX, take: 100 })).items).toHaveLength(15);
        expect(large).toBe(small);
        expect(large).toBeLessThanOrEqual(4);
    });
});

const countStatements = async (run: () => Promise<unknown>): Promise<number> => {
    const spy = spyOn(Client.prototype, "query");
    spy.mockClear();
    try {
        await run();
        return spy.mock.calls.length;
    } finally {
        spy.mockRestore();
    }
};
