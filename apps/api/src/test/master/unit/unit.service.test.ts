import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as unitService from "../../../modules/application/master/unit/unit.service.js";

const PREFIX = "UNIT-SVC-";
const ACTOR = "unit-service@test.local";

async function cleanup(): Promise<void> {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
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

    test("adds a numeric suffix when the generated slug already exists", async () => {
        await unitService.create({ name: `${PREFIX} Liter` }, ACTOR);

        const result = await unitService.create({ name: `${PREFIX} Liter` }, ACTOR);

        expect(result.slug).toBe("unit-svc-liter-2");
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

    test("rejects deleting a unit referenced by finish goods", async () => {
        const created = await unitService.create({ name: `${PREFIX} Referenced` }, ACTOR);
        await prisma.finishGood.create({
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
});
