import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { legacyFg } from "../../fixtures/legacy-rows.js";
import { ConflictError } from "../../../lib/errors.js";
import * as unitService from "../../../modules/application/master/unit/unit.service.js";

const PREFIX = "UNIT-SVC-";
const ACTOR = "unit-service@test.local";

async function cleanup(): Promise<void> {
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.unitConversionLevel.deleteMany({ where: { conversion: { name: { startsWith: PREFIX } } } });
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
    await legacyFg.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe("master unit service", () => {
    test("creates a unit with a normalized unique slug", async () => {
        const result = await unitService.create({ name: `${PREFIX} Kilogram ` }, ACTOR);

        expect(result.name).toBe(`${PREFIX} Kilogram`);
        expect(result.slug).toBe("unit-svc-kilogram");
    });

    describe("BR5 and BR6: unit name is unique by slug", () => {
        const expectNameTaken = async (promise: Promise<unknown>) => {
            const error = await promise.then(() => null, (e: unknown) => e);
            expect(error).toBeInstanceOf(ConflictError);
            const conflict = error as ConflictError;
            expect(conflict.statusCode).toBe(409);
            expect(conflict.code).toBe("UNIT_NAME_TAKEN");
            expect(conflict.message).toBe("Nama unit sudah ada");
            expect(conflict.details).toEqual([{ path: ["name"], message: "Nama unit sudah ada" }]);
        };

        test("AC3: refuses a create whose slug another unit has", async () => {
            await unitService.create({ name: `${PREFIX}KG` }, ACTOR);
            const before = await prisma.unit.count({ where: { name: { startsWith: PREFIX } } });

            await expectNameTaken(unitService.create({ name: ` ${PREFIX}kg ` }, ACTOR));

            expect(await prisma.unit.count({ where: { name: { startsWith: PREFIX } } })).toBe(before);
        });

        test("AC4: creates a different name with its plain slug", async () => {
            await unitService.create({ name: `${PREFIX}KG` }, ACTOR);

            const result = await unitService.create({ name: `${PREFIX}Liter` }, ACTOR);

            expect(result.slug).toBe("unit-svc-liter");
        });

        test("AC5: refuses a rename to a slug another unit has", async () => {
            await unitService.create({ name: `${PREFIX}KG` }, ACTOR);
            const liter = await unitService.create({ name: `${PREFIX}Liter` }, ACTOR);

            await expectNameTaken(unitService.update(liter.id, { name: `${PREFIX}Kg` }, ACTOR));

            const stored = await prisma.unit.findUniqueOrThrow({ where: { id: liter.id } });
            expect(stored.name).toBe(`${PREFIX}Liter`);
            expect(stored.slug).toBe("unit-svc-liter");
        });

        test("AC6: one of two parallel creates wins, the other gets 409", async () => {
            const results = await Promise.allSettled([
                unitService.create({ name: `${PREFIX}Box` }, ACTOR),
                unitService.create({ name: `${PREFIX}Box` }, ACTOR),
            ]);

            const fulfilled = results.filter((r) => r.status === "fulfilled");
            const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
            expect(fulfilled).toHaveLength(1);
            expect(rejected).toHaveLength(1);
            await expectNameTaken(Promise.reject(rejected[0]!.reason));
            expect(await prisma.unit.count({ where: { slug: "unit-svc-box" } })).toBe(1);
        });

        test("AC7: a case-only rename succeeds and keeps the slug", async () => {
            const created = await unitService.create({ name: `${PREFIX}KG` }, ACTOR);

            const updated = await unitService.update(created.id, { name: `${PREFIX}Kg` }, ACTOR);

            expect(updated.name).toBe(`${PREFIX}Kg`);
            expect(updated.slug).toBe("unit-svc-kg");
        });

        test("AC8: a unit with a legacy suffix slug stays editable", async () => {
            await unitService.create({ name: `${PREFIX}KG` }, ACTOR);
            const legacy = await prisma.unit.create({
                data: { name: `${PREFIX}KG`, slug: "unit-svc-kg-2" },
            });

            const same = await unitService.update(legacy.id, { name: `${PREFIX}KG` }, ACTOR);
            expect(same.slug).toBe("unit-svc-kg-2");

            const renamed = await unitService.update(legacy.id, { name: `${PREFIX}Kilogram` }, ACTOR);
            expect(renamed.slug).toBe("unit-svc-kilogram");
        });

        test("refuses a name without a valid slug", async () => {
            await expect(unitService.create({ name: "!!!" }, ACTOR)).rejects.toThrow(
                "Nama unit harus menghasilkan slug yang valid",
            );
        });
    });

    test("lists units using the requested sort and search", async () => {
        await unitService.create({ name: `${PREFIX} Zinc` }, ACTOR);
        await unitService.create({ name: `${PREFIX} Aluminum` }, ACTOR);

        const result = await unitService.list({
            search: PREFIX,
            sortBy: "name",
            sortOrder: "asc",
            page: 1,
            take: 20,
        });

        expect(result.total).toBe(2);
        expect(result.items.map((item) => item.name)).toEqual([
            `${PREFIX} Aluminum`,
            `${PREFIX} Zinc`,
        ]);
    });

    test("returns detail and throws when the unit does not exist", async () => {
        const created = await unitService.create({ name: `${PREFIX} Gram` }, ACTOR);

        await expect(unitService.detail(created.id)).resolves.toEqual(created);
        await expect(unitService.detail(999999999)).rejects.toThrow("Unit tidak ditemukan");
    });

    test("renames a unit and regenerates its slug", async () => {
        const created = await unitService.create({ name: `${PREFIX} Old Name` }, ACTOR);

        const updated = await unitService.update(
            created.id,
            { name: `${PREFIX} New Name` },
            ACTOR,
        );

        expect(updated.name).toBe(`${PREFIX} New Name`);
        expect(updated.slug).toBe("unit-svc-new-name");
    });

    test("deletes an unreferenced unit", async () => {
        const created = await unitService.create({ name: `${PREFIX} Delete Me` }, ACTOR);

        await expect(unitService.remove(created.id, ACTOR)).resolves.toEqual({ deleted: 1 });
        await expect(unitService.detail(created.id)).rejects.toThrow("Unit tidak ditemukan");
    });

    test("bulk deletes unreferenced units atomically", async () => {
        const first = await unitService.create({ name: `${PREFIX} Bulk One` }, ACTOR);
        const second = await unitService.create({ name: `${PREFIX} Bulk Two` }, ACTOR);

        await expect(unitService.bulkRemove([first.id, second.id], ACTOR)).resolves.toEqual({
            deleted: 2,
        });
        await expect(unitService.detail(first.id)).rejects.toThrow("Unit tidak ditemukan");
        await expect(unitService.detail(second.id)).rejects.toThrow("Unit tidak ditemukan");
    });

    test("rejects bulk delete when any unit is missing", async () => {
        const created = await unitService.create({ name: `${PREFIX} Bulk Missing` }, ACTOR);

        await expect(unitService.bulkRemove([created.id, 999999999], ACTOR)).rejects.toThrow(
            "Unit #999999999 tidak ditemukan",
        );
        await expect(unitService.detail(created.id)).resolves.toEqual(created);
    });

    // FK-GUARD (legacy-rows.ts): the Restrict FK of the frozen FG table keeps a used unit. It may outlive S12d.
    test("rejects deleting a unit referenced by finish goods", async () => {
        const created = await unitService.create({ name: `${PREFIX} Referenced` }, ACTOR);
        await legacyFg.create({
            data: {
                code: `${PREFIX}FG`,
                slug: `${PREFIX}fg`.toLowerCase(),
                name: `${PREFIX} Finished Good`,
                unit_id: created.id,
                updated_by: ACTOR,
            },
        });

        await expect(unitService.remove(created.id, ACTOR)).rejects.toThrow(
            "Unit masih digunakan",
        );
    });

    describe("BR13: a unit that an item or a conversion uses", () => {
        const USED_MESSAGE = "Unit masih digunakan oleh item, Finish Good, Raw Material, atau konversi";

        const seedUnit = (label: string) =>
            unitService.create({ name: `${PREFIX} ${label}` }, ACTOR);

        const seedItem = async (unitId: number, tx: Prisma.TransactionClient | typeof prisma = prisma) => {
            const category = await tx.itemCategory.upsert({
                where: { slug: `${PREFIX.toLowerCase()}cat` },
                update: {},
                create: { slug: `${PREFIX.toLowerCase()}cat`, name: `${PREFIX} Category` },
            });
            return tx.item.create({
                data: {
                    sku: `${PREFIX}RM-${unitId}`,
                    type: "RM",
                    name: `${PREFIX} Item`,
                    category_id: category.id,
                    unit_id: unitId,
                },
            });
        };

        const seedConversion = (baseUnitId: number, levels: { parent: number; child: number }[]) =>
            prisma.unitConversion.create({
                data: {
                    name: `${PREFIX} Conversion ${baseUnitId}`,
                    base_unit_id: baseUnitId,
                    levels: {
                        create: levels.map(({ parent, child }) => ({
                            parent_unit_id: parent,
                            child_unit_id: child,
                            parent_quantity: 1,
                            child_quantity: 10,
                        })),
                    },
                },
            });

        const conflictOf = async (run: () => Promise<unknown>): Promise<ConflictError> => {
            const error = await run().then(
                () => null,
                (caught: unknown) => caught,
            );
            expect(error).toBeInstanceOf(ConflictError);
            return error as ConflictError;
        };

        test("remove answers 409 for a unit that an item uses, and keeps the unit", async () => {
            const unit = await seedUnit("Roll");
            await seedItem(unit.id);

            const error = await conflictOf(() => unitService.remove(unit.id, ACTOR));

            expect(error.statusCode).toBe(409);
            expect(error.message).toBe(USED_MESSAGE);
            await expect(unitService.detail(unit.id)).resolves.toEqual(unit);
        });

        test("remove answers 409 for the base unit of a conversion", async () => {
            const base = await seedUnit("Base Kg");
            await seedConversion(base.id, []);

            const error = await conflictOf(() => unitService.remove(base.id, ACTOR));

            expect(error.message).toBe(USED_MESSAGE);
            await expect(unitService.detail(base.id)).resolves.toEqual(base);
        });

        test("remove answers 409 for a level unit, parent or child, that no item uses", async () => {
            const base = await seedUnit("Level Kg");
            const pack = await seedUnit("Level Pack");
            const sheet = await seedUnit("Level Sheet");
            // The tree base -> pack -> sheet (BR3): pack is a child and a parent, sheet is a leaf child.
            await seedConversion(base.id, [
                { parent: base.id, child: pack.id },
                { parent: pack.id, child: sheet.id },
            ]);

            expect((await conflictOf(() => unitService.remove(pack.id, ACTOR))).statusCode).toBe(409);
            expect((await conflictOf(() => unitService.remove(sheet.id, ACTOR))).statusCode).toBe(409);
            await expect(unitService.detail(pack.id)).resolves.toEqual(pack);
            await expect(unitService.detail(sheet.id)).resolves.toEqual(sheet);
        });

        test("remove deletes the unit after its conversion is gone", async () => {
            const base = await seedUnit("Gone Kg");
            const pack = await seedUnit("Gone Pack");
            const conversion = await seedConversion(base.id, [{ parent: base.id, child: pack.id }]);
            await prisma.unitConversion.delete({ where: { id: conversion.id } });

            await expect(unitService.remove(pack.id, ACTOR)).resolves.toEqual({ deleted: 1 });
        });

        test("bulkRemove answers 409 when any unit is used and deletes none", async () => {
            const free = await seedUnit("Bulk Free");
            const usedByItem = await seedUnit("Bulk Item");
            const base = await seedUnit("Bulk Base");
            const pack = await seedUnit("Bulk Pack");
            await seedItem(usedByItem.id);
            await seedConversion(base.id, [{ parent: base.id, child: pack.id }]);

            for (const used of [usedByItem.id, base.id, pack.id]) {
                const error = await conflictOf(() => unitService.bulkRemove([free.id, used], ACTOR));
                expect(error.statusCode).toBe(409);
            }
            await expect(unitService.detail(free.id)).resolves.toEqual(free);
        });

        const startItemInsertHolding = async (unitId: number) => {
            let release: () => void = () => undefined;
            const hold = new Promise<void>((resolve) => { release = resolve; });
            let inserted: () => void = () => undefined;
            const insertedSignal = new Promise<void>((resolve) => { inserted = resolve; });
            const transaction = prisma.$transaction(async (tx) => {
                await seedItem(unitId, tx);
                inserted();
                await hold;
            });
            await insertedSignal;
            return { release, transaction };
        };

        test("remove maps the FK error P2003 to 409 when an item insert wins the race (D14)", async () => {
            const unit = await seedUnit("Race One");
            const { release, transaction } = await startItemInsertHolding(unit.id);

            const removal = conflictOf(() => unitService.remove(unit.id, ACTOR));
            await Bun.sleep(300);
            release();
            await transaction;

            const error = await removal;
            expect(error.message).toBe(USED_MESSAGE);
            expect(await prisma.unit.findUnique({ where: { id: unit.id } })).not.toBeNull();
        });

        test("bulkRemove maps the FK error P2003 to 409 when an item insert wins the race (D14)", async () => {
            const unit = await seedUnit("Race Two");
            const other = await seedUnit("Race Other");
            const { release, transaction } = await startItemInsertHolding(unit.id);

            const removal = conflictOf(() => unitService.bulkRemove([other.id, unit.id], ACTOR));
            await Bun.sleep(300);
            release();
            await transaction;

            await removal;
            expect(await prisma.unit.findUnique({ where: { id: unit.id } })).not.toBeNull();
            expect(await prisma.unit.findUnique({ where: { id: other.id } })).not.toBeNull();
        });
    });
});
