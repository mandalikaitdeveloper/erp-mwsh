import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import prisma from "../../config/prisma.js";
import { listItemCategories } from "../../modules/application/item/category/category.service.js";
import {
    createItem,
    getItem,
    listItems,
    updateItem,
} from "../../modules/application/item/shared/item.shared.js";

const PREFIX = "ITS-";
const ACTOR = "its-editor@example.test";
const UNIT = `${PREFIX}UNIT`;
const SIZES = [9901, 9902];

async function cleanup(): Promise<void> {
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: SIZES } } });
}

beforeEach(cleanup);
afterEach(cleanup);

const fgBody = (sku: string, overrides: Record<string, unknown> = {}) => ({
    sku,
    name: `${PREFIX}GORGEOUS TUBEROSE 30ML`,
    category: `${PREFIX}Parfum`,
    unit: UNIT,
    size: SIZES[0]!,
    gender: "WOMEN" as const,
    ...overrides,
});

const rmBody = (sku: string, overrides: Record<string, unknown> = {}) => ({
    sku,
    name: `${PREFIX}Botol Kaca`,
    category: `${PREFIX}Botol`,
    unit: UNIT,
    ...overrides,
});

const seedFg = (sku: string) => createItem({ type: "FG", data: fgBody(sku) }, ACTOR);
const seedRm = (sku: string) => createItem({ type: "RM", data: rmBody(sku) }, ACTOR);

describe("item service: create", () => {
    test("AC1 creates an FG item with type FG, status ACTIVE, version 1, and stores the master rows", async () => {
        const created = await seedFg(`${PREFIX}GOR-30`);

        expect(ResponseItemSchema.safeParse(created).success).toBe(true);
        expect(created).toMatchObject({
            sku: `${PREFIX}GOR-30`,
            type: "FG",
            status: "ACTIVE",
            unit: UNIT,
            size: SIZES[0],
            gender: "WOMEN",
            min_stock: null,
            is_others: false,
            description: null,
            version: 1,
            updated_by: ACTOR,
            deleted_at: null,
            category: { name: `${PREFIX}Parfum` },
        });
        const row = await prisma.item.findUniqueOrThrow({ where: { id: created.id } });
        expect(row.type).toBe("FG");
        expect(row.size_id).not.toBeNull();
        expect(row.min_stock).toBeNull();
    });

    test("creates an RM item with min stock and the Others flag defaulting to false", async () => {
        const created = await createItem({ type: "RM", data: rmBody(`${PREFIX}A10M`, { min_stock: 12.5 }) }, ACTOR);

        expect(created).toMatchObject({
            type: "RM",
            status: "ACTIVE",
            min_stock: 12.5,
            is_others: false,
            size: null,
            gender: null,
        });
    });

    test("AC2 never stores a field of the other type", async () => {
        const created = await createItem(
            { type: "RM", data: rmBody(`${PREFIX}RM-X`, { size: 30, gender: "MEN" }) },
            ACTOR,
        );

        const row = await prisma.item.findUniqueOrThrow({ where: { id: created.id } });
        expect(row.size_id).toBeNull();
        expect(row.gender).toBeNull();
    });

    test("AC7 accepts a SKU of exactly 100 characters", async () => {
        const sku = `${PREFIX}${"X".repeat(100 - PREFIX.length)}`;

        const created = await seedFg(sku);

        expect(created.sku).toHaveLength(100);
    });

    test("AC4 refuses an FG SKU that an RM item in Trash holds, with a sku field detail", async () => {
        const rm = await seedRm(`${PREFIX}A10M-GOR`);
        await prisma.item.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });

        const attempt = seedFg(`${PREFIX}A10M-GOR`);

        await expect(attempt).rejects.toMatchObject({
            statusCode: 409,
            code: "SKU_TAKEN",
            details: [{ path: ["sku"] }],
        });
        expect(await prisma.item.count({ where: { sku: `${PREFIX}A10M-GOR` } })).toBe(1);
    });

    test("AC9 creates a missing category with the RM item and the FG form lookup lists it", async () => {
        expect(await prisma.itemCategory.count({ where: { name: `${PREFIX}Botol` } })).toBe(0);

        const created = await seedRm(`${PREFIX}BTL-1`);

        expect(created.category.name).toBe(`${PREFIX}Botol`);
        const lookup = await listItemCategories({ search: `${PREFIX}Botol`, take: 25 });
        expect(lookup.map((row) => row.name)).toEqual([`${PREFIX}Botol`]);
    });

    test("reuses an existing category and does not create a second row", async () => {
        const first = await seedRm(`${PREFIX}BTL-1`);
        const again = await createItem({ type: "RM", data: rmBody(`${PREFIX}BTL-3`) }, ACTOR);

        expect(again.category.id).toBe(first.category.id);
        expect(await prisma.itemCategory.count({ where: { name: `${PREFIX}Botol` } })).toBe(1);
    });

    test("AB1 a parallel FG and RM create with the same SKU leaves one item and one SKU_TAKEN", async () => {
        const sku = `${PREFIX}Z-01`;

        const results = await Promise.allSettled([
            createItem({ type: "FG", data: fgBody(sku) }, ACTOR),
            createItem({ type: "RM", data: rmBody(sku) }, ACTOR),
        ]);

        const fulfilled = results.filter((result) => result.status === "fulfilled");
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: "SKU_TAKEN" });
        expect(await prisma.item.count({ where: { sku } })).toBe(1);
    });
});

describe("item service: get", () => {
    test("returns an item of the path type and answers 404 for the other type or a trashed item", async () => {
        const fg = await seedFg(`${PREFIX}G-1`);
        const trashed = await seedFg(`${PREFIX}G-2`);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        expect((await getItem("FG", fg.id)).sku).toBe(`${PREFIX}G-1`);
        await expect(getItem("RM", fg.id)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        await expect(getItem("FG", trashed.id)).rejects.toMatchObject({ statusCode: 404 });
        await expect(getItem("FG", "00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("item service: update", () => {
    test("AC3 keeps the type when the body carries another type, ignores RM-only fields, and stores Others on an FG item (BR6)", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const { sku: _sku, ...updateBody } = fgBody(`${PREFIX}GOR-30`);
        const hostileBody = { ...updateBody, version: fg.version, type: "RM", min_stock: 5, is_others: true };

        const updated = await updateItem({ type: "FG", id: fg.id, data: hostileBody }, ACTOR);

        expect(updated.type).toBe("FG");
        const row = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(row.type).toBe("FG");
        expect(row.min_stock).toBeNull();
        expect(row.is_others).toBe(true);
    });

    test("AC8 sets DISCONTINUE; the discontinue view lists it and the main view hides it", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const updated = await updateItem(
            { type: "FG", id: fg.id, data: { ...fgBody(`${PREFIX}GOR-30`), status: "DISCONTINUE", version: 1 } },
            ACTOR,
        );

        expect(updated.status).toBe("DISCONTINUE");
        const discontinue = await listItems("FG", { view: "discontinue", search: PREFIX });
        const main = await listItems("FG", { view: "main", search: PREFIX });
        expect(discontinue.items.map((item) => item.sku)).toEqual([`${PREFIX}GOR-30`]);
        expect(main.items).toHaveLength(0);
    });

    test("AC20a the first save with version 3 wins and the second save with version 3 answers STALE_VERSION", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        await prisma.item.update({ where: { id: fg.id }, data: { version: 3 } });

        const first = await updateItem(
            { type: "FG", id: fg.id, data: { ...fgBody(`${PREFIX}GOR-30`, { name: `${PREFIX}First` }), version: 3 } },
            ACTOR,
        );
        const second = updateItem(
            { type: "FG", id: fg.id, data: { ...fgBody(`${PREFIX}GOR-30`, { name: `${PREFIX}Second` }), version: 3 } },
            ACTOR,
        );

        expect(first.version).toBe(4);
        await expect(second).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const row = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(row).toMatchObject({ name: `${PREFIX}First`, version: 4 });
    });

    test("two parallel saves with the same version leave exactly one winner", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const results = await Promise.allSettled(
            ["A", "B"].map((tag) =>
                updateItem(
                    { type: "FG", id: fg.id, data: { ...fgBody(`${PREFIX}GOR-30`, { name: `${PREFIX}${tag}` }), version: 1 } },
                    ACTOR,
                ),
            ),
        );

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected?.reason).toMatchObject({ code: "STALE_VERSION" });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).version).toBe(2);
    });

    test("a stale save rolls back the new category it would have created", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const attempt = updateItem(
            { type: "FG", id: fg.id, data: { ...fgBody(`${PREFIX}GOR-30`, { category: `${PREFIX}Baru` }), version: 9 } },
            ACTOR,
        );

        await expect(attempt).rejects.toMatchObject({ code: "STALE_VERSION" });
        expect(await prisma.itemCategory.count({ where: { name: `${PREFIX}Baru` } })).toBe(0);
    });

    test("answers 404 for an id of the other type and for a trashed item", async () => {
        const rm = await seedRm(`${PREFIX}R-1`);
        const fg = await seedFg(`${PREFIX}G-1`);
        await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });

        await expect(
            updateItem({ type: "FG", id: rm.id, data: { ...fgBody(`${PREFIX}R-1`), version: 1 } }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        await expect(
            updateItem({ type: "FG", id: fg.id, data: { ...fgBody(`${PREFIX}G-1`), version: 1 } }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).version).toBe(1);
    });

    test("BR20 never writes a SKU on update, even when the caller passes one, and a taken SKU cannot collide", async () => {
        await seedRm(`${PREFIX}R-1`);
        const fg = await seedFg(`${PREFIX}G-1`);

        const updated = await updateItem(
            { type: "FG", id: fg.id, data: { ...fgBody(`${PREFIX}R-1`, { name: `${PREFIX}Baru` }), version: 1 } },
            ACTOR,
        );

        expect(updated).toMatchObject({ sku: `${PREFIX}G-1`, name: `${PREFIX}Baru`, version: 2 });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ sku: `${PREFIX}G-1`, version: 2 });
    });

    test("edits an RM item: min stock, Others flag, and clears the description", async () => {
        const rm = await createItem({ type: "RM", data: rmBody(`${PREFIX}R-1`, { description: "lama" }) }, ACTOR);

        const updated = await updateItem(
            {
                type: "RM",
                id: rm.id,
                data: { ...rmBody(`${PREFIX}R-1`, { min_stock: 3, is_others: true, description: null }), version: 1 },
            },
            "its-other@example.test",
        );

        expect(updated).toMatchObject({
            min_stock: 3,
            is_others: true,
            description: null,
            version: 2,
            updated_by: "its-other@example.test",
            size: null,
        });
    });
});

describe("item service: list", () => {
    test("AC19 pages 30 FG items with 25 rows per page: page 2 shows 5 rows", async () => {
        await prisma.itemCategory.create({ data: { name: `${PREFIX}Bulk`, slug: "its-bulk" } });
        for (let index = 0; index < 30; index += 1) {
            await seedFg(`${PREFIX}P-${String(index).padStart(2, "0")}`);
        }

        const page1 = await listItems("FG", { page: 1, take: 25, search: PREFIX, sortBy: "sku", sortOrder: "asc" });
        const page2 = await listItems("FG", { page: 2, take: 25, search: PREFIX, sortBy: "sku", sortOrder: "asc" });

        expect(page1.items).toHaveLength(25);
        expect(page2.items.map((item) => item.sku)).toEqual(
            ["25", "26", "27", "28", "29"].map((n) => `${PREFIX}P-${n}`),
        );
        expect(page2).toMatchObject({ total: 30, page: 2, take: 25 });
    });

    test("lists only the path type and filters by search, category, status, and the trash view", async () => {
        const fgA = await seedFg(`${PREFIX}ALPHA`);
        const fgB = await createItem({ type: "FG", data: fgBody(`${PREFIX}BETA`, { category: `${PREFIX}Lain`, status: "NEW_LAUNCHING" }) }, ACTOR);
        const fgTrash = await seedFg(`${PREFIX}GONE`);
        await seedRm(`${PREFIX}RMX`);
        await prisma.item.update({ where: { id: fgTrash.id }, data: { deleted_at: new Date() } });
        const skus = (result: { items: Array<{ sku: string }> }) => result.items.map((item) => item.sku).sort();

        const all = await listItems("FG", { search: PREFIX });
        const bySearch = await listItems("FG", { search: "alph" });
        const byCategory = await listItems("FG", { search: PREFIX, category_id: fgB.category.id });
        const byStatus = await listItems("FG", { search: PREFIX, status: "NEW_LAUNCHING" });
        const trash = await listItems("FG", { search: PREFIX, view: "trash" });

        expect(skus(all)).toEqual([fgA.sku, fgB.sku].sort());
        expect(skus(bySearch)).toEqual([fgA.sku]);
        expect(skus(byCategory)).toEqual([fgB.sku]);
        expect(skus(byStatus)).toEqual([fgB.sku]);
        expect(skus(trash)).toEqual([`${PREFIX}GONE`]);
        expect(trash.items[0]?.deleted_at).toBeInstanceOf(Date);
    });

    test("sorts by the requested key with the id as tie-breaker", async () => {
        await seedFg(`${PREFIX}B`);
        await seedFg(`${PREFIX}A`);
        await seedFg(`${PREFIX}C`);

        const asc = await listItems("FG", { search: PREFIX, sortBy: "sku", sortOrder: "asc" });
        const desc = await listItems("FG", { search: PREFIX, sortBy: "sku", sortOrder: "desc" });

        expect(asc.items.map((item) => item.sku)).toEqual([`${PREFIX}A`, `${PREFIX}B`, `${PREFIX}C`]);
        expect(desc.items.map((item) => item.sku)).toEqual([`${PREFIX}C`, `${PREFIX}B`, `${PREFIX}A`]);
    });
});
