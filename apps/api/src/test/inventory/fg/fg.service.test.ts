import { describe, test, it, expect, beforeEach, afterEach } from "bun:test";
import { FG_BULK_STATUS_BLOCKED } from "@erp/shared/inventory/fg/fg.schema";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import { FGImportRowSchema } from "../../../modules/application/inventory/fg/import/import.schema.js";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "./fg-item.fixture.js";

// Item master (T6, N9): the FG service on `items` with the FG role row. No old FG table is read or written.

const ACTOR_EMAIL = "test.actor@test.local";
const ACTOR = itemActor(ACTOR_EMAIL);

const createCountingDatabase = <T extends object>(database: T): {
    db: T;
    callCount: () => number;
} => {
    let calls = 0;
    const wrap = <U extends object>(target: U): U =>
        new Proxy(target, {
            get(current, property, receiver): unknown {
                const value: unknown = Reflect.get(current, property, receiver);
                if (typeof value === "function") {
                    return (...args: unknown[]) => {
                        calls += 1;
                        return Reflect.apply(value, current, args);
                    };
                }
                return typeof value === "object" && value !== null
                    ? wrap(value)
                    : value;
            },
        });
    return { db: wrap(database), callCount: () => calls };
};

const BASE_FG = {
    sku:      "TEST-FG-001",
    name:     "Test FG One",
    size:     99901,
    category: "Test Category 999",
    unit:     "PCS",
};

async function cleanupFG() {
    await deleteItems({ sku: { startsWith: "TEST-" } });
    await deleteItemLeftovers("TEST-");
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: "TEST-GROUP-" } } });
    await prisma.itemCategory.deleteMany({
        where: { name: { in: ["Test Category 999", "Brand New Category 999"] } },
    });
    await prisma.finishGoodSize.deleteMany({
        where: { size: { in: [99901, 99902, 99903] } },
    });
}

beforeEach(async () => {
    await cleanupFG();
});
afterEach(async () => {
    await cleanupFG();
});

describe("fgService.create", () => {
    test("creates FG with forecast_param", async () => {
        const result = await fgService.create({
            ...BASE_FG,
            distribution_percentage: 125,
            safety_percentage: 150,
        }, ACTOR);

        expect(result.sku).toBe("TEST-FG-001");
        expect(result.slug).toBe("test-fg-one");
        expect(result.size).toBe(99901);
        expect(result.category).toBe("Test Category 999");
        expect(result.unit).toBe("PCS");
        expect(result.updated_by).toBe(ACTOR_EMAIL);
        expect(result.roles).toEqual(["FG"]);
        expect(result.forecast_param).not.toBeNull();
        expect(result.forecast_param?.z_value).toBe(1.65);
        expect(result.forecast_param?.lead_time).toBe(30);
        expect(result.forecast_param?.distribution_percentage).toBe(125);
        expect(result.forecast_param?.safety_percentage).toBe(150);
    });

    test("z_value/lead_time explicitly null → stored as null, response falls back to defaults", async () => {
        const result = await fgService.create({ ...BASE_FG, z_value: null, lead_time: null }, ACTOR);
        expect(result.forecast_param?.z_value).toBe(1.65);
        expect(result.forecast_param?.lead_time).toBe(30);

        const item = await prisma.item.findUniqueOrThrow({ where: { slug: result.slug }, select: { id: true } });
        const param = await prisma.finishGoodForecastParam.findUnique({ where: { fg_id: item.id } });
        expect(param?.z_value).toBeNull();
        expect(param?.lead_time).toBeNull();
    });

    test("auto-generates slug from name (normalizeSlug)", async () => {
        const result = await fgService.create({ ...BASE_FG, sku: "TEST-FG ROSE 99", name: "Rose Product 99" }, ACTOR);
        expect(result.slug).toBe("rose-product-99");
    });

    test("adds a suffix when normalized name slug collides", async () => {
        const first = await fgService.create({ ...BASE_FG, sku: "TEST-FG-ROSE-01", name: "Rose/01" }, ACTOR);
        const second = await fgService.create({ ...BASE_FG, sku: "TEST-FG-ROSE-02", name: "Rose01" }, ACTOR);

        expect(first.slug).toBe("rose01");
        expect(second.slug).toBe("rose01-2");

        const stored = await prisma.item.findMany({
            where: { sku: { in: ["TEST-FG-ROSE-01", "TEST-FG-ROSE-02"] } },
            orderBy: { sku: "asc" },
            select: { slug: true },
        });
        expect(stored.map((row) => row.slug)).toEqual(["rose01", "rose01-2"]);
    });

    test("rejects a name that normalizes to an empty slug", async () => {
        await expect(fgService.create({ ...BASE_FG, sku: "TEST-FG-SLUG-EMPTY", name: "///" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("slug") });
    });

    test("refuses a duplicate SKU with ITEM_SKU_TAKEN", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await expect(fgService.create({ ...BASE_FG, name: "A Different Product" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: ITEM_ERROR_CODE.ITEM_SKU_TAKEN });
    });

    test("inline-creates new category on first use", async () => {
        const result = await fgService.create({ ...BASE_FG, category: "Brand New Category 999" }, ACTOR);
        expect(result.category).toBe("Brand New Category 999");
        const cat = await prisma.itemCategory.findFirst({ where: { name: "Brand New Category 999" } });
        expect(cat).not.toBeNull();
    });

    test("defaults is_others to false when omitted", async () => {
        const result = await fgService.create(BASE_FG, ACTOR);
        expect(result.is_others).toBe(false);
    });

    test("persists explicit is_others true", async () => {
        const result = await fgService.create({ ...BASE_FG, is_others: true }, ACTOR);
        expect(result.is_others).toBe(true);
    });

    test("blank/null/omitted category stores null instead of junk master rows", async () => {
        const blank = await fgService.create({ ...BASE_FG, sku: "TEST-FG-CAT-BLANK", category: "" }, ACTOR);
        const nullCat = await fgService.create({ ...BASE_FG, sku: "TEST-FG-CAT-NULL", size: 99902, category: null }, ACTOR);
        const omitted = await fgService.create({ ...BASE_FG, sku: "TEST-FG-CAT-OMIT", size: 99903, category: undefined }, ACTOR);

        expect(blank.category).toBeNull();
        expect(nullCat.category).toBeNull();
        expect(omitted.category).toBeNull();

        const stored = await prisma.item.findMany({
            where: { sku: { in: ["TEST-FG-CAT-BLANK", "TEST-FG-CAT-NULL", "TEST-FG-CAT-OMIT"] } },
            select: { category_id: true },
        });
        expect(stored).toHaveLength(3);
        expect(stored.every((row) => row.category_id === null)).toBe(true);
    });

    test("blank/null unit falls back to PCS instead of an empty unit row", async () => {
        const blank = await fgService.create({ ...BASE_FG, sku: "TEST-FG-UNIT-BLANK", unit: "" }, ACTOR);
        const nullUnit = await fgService.create({ ...BASE_FG, sku: "TEST-FG-UNIT-NULL", size: 99902, unit: null }, ACTOR);

        expect(blank.unit).toBe("PCS");
        expect(nullUnit.unit).toBe("PCS");

        const stored = await prisma.item.findMany({
            where: { sku: { in: ["TEST-FG-UNIT-BLANK", "TEST-FG-UNIT-NULL"] } },
            include: { unit: true },
        });
        expect(stored.map((row) => row.unit?.name)).toEqual(["PCS", "PCS"]);
    });
});

describe("fgService.update", () => {
    test("updates name and sets updated_by", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { name: "Updated Name" }, itemActor("editor@test.local"));
        expect(result.name).toBe("Updated Name");
        expect(result.updated_by).toBe("editor@test.local");
    });

    test("never mutates slug, and refuses a SKU change with ITEM_SKU_LOCKED (IM1a)", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { name: "New Name" }, ACTOR);
        expect(result.slug).toBe("test-fg-one");
        expect(result.sku).toBe("TEST-FG-001");

        await expect(fgService.update("test-fg-one", { sku: "TEST-FG-CHANGED" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: ITEM_ERROR_CODE.ITEM_SKU_LOCKED });

        const stored = await prisma.item.findUniqueOrThrow({
            where: { sku: "TEST-FG-001" },
            select: { sku: true, slug: true },
        });
        expect(stored).toEqual({ sku: "TEST-FG-001", slug: "test-fg-one" });
    });

    test("updates forecast_param when forecast fields provided", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { z_value: 2.05, lead_time: 21 }, ACTOR);
        expect(result.forecast_param?.z_value).toBe(2.05);
        expect(result.forecast_param?.lead_time).toBe(21);
    });

    test("updates EDAR and SAFETY independently and preserves omitted fields", async () => {
        await fgService.create({
            ...BASE_FG,
            distribution_percentage: 125,
            safety_percentage: 150,
        }, ACTOR);

        const edarUpdate = await fgService.update(
            "test-fg-one",
            { distribution_percentage: 175 },
            ACTOR,
        );
        expect(edarUpdate.forecast_param?.distribution_percentage).toBe(175);
        expect(edarUpdate.forecast_param?.safety_percentage).toBe(150);

        const safetyUpdate = await fgService.update(
            "test-fg-one",
            { safety_percentage: 180 },
            ACTOR,
        );
        expect(safetyUpdate.forecast_param?.distribution_percentage).toBe(175);
        expect(safetyUpdate.forecast_param?.safety_percentage).toBe(180);
    });

    test("explicit null resets only the supplied percentage to zero", async () => {
        await fgService.create({
            ...BASE_FG,
            distribution_percentage: 125,
            safety_percentage: 150,
        }, ACTOR);

        const result = await fgService.update(
            "test-fg-one",
            { distribution_percentage: null },
            ACTOR,
        );

        expect(result.forecast_param?.distribution_percentage).toBe(0);
        expect(result.forecast_param?.safety_percentage).toBe(150);
    });

    test("explicit null on SAFETY resets only safety to zero", async () => {
        await fgService.create({
            ...BASE_FG,
            distribution_percentage: 125,
            safety_percentage: 150,
        }, ACTOR);

        const result = await fgService.update(
            "test-fg-one",
            { safety_percentage: null },
            ACTOR,
        );

        expect(result.forecast_param?.distribution_percentage).toBe(125);
        expect(result.forecast_param?.safety_percentage).toBe(0);
    });

    test("explicit null on z_value/lead_time resets to default (not coerced to 0)", async () => {
        await fgService.create({ ...BASE_FG, z_value: 2.05, lead_time: 21 }, ACTOR);
        const result = await fgService.update("test-fg-one", { z_value: null, lead_time: null }, ACTOR);
        expect(result.forecast_param?.z_value).toBe(1.65);
        expect(result.forecast_param?.lead_time).toBe(30);
    });

    test("throws 404 on unknown slug", async () => {
        await expect(fgService.update("does-not-exist", { name: "x" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("flips is_others on an existing FG", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { is_others: true }, ACTOR);
        expect(result.is_others).toBe(true);
    });

    test("clearing category sets the FK to null without a 'null'/'' master row", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { category: null }, ACTOR);
        expect(result.category).toBeNull();

        const stored = await prisma.item.findUniqueOrThrow({
            where: { slug: "test-fg-one" },
            select: { category_id: true },
        });
        expect(stored.category_id).toBeNull();
    });

    test("blank category on update sets the FK to null, not an empty category", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { category: "   " }, ACTOR);
        expect(result.category).toBeNull();
    });

    test("clearing unit sets the FK to null without a 'null' unit row", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { unit: null }, ACTOR);
        expect(result.unit).toBeNull();

        const stored = await prisma.item.findUniqueOrThrow({
            where: { slug: "test-fg-one" },
            select: { unit_id: true },
        });
        expect(stored.unit_id).toBeNull();
    });

    test("omitting category/unit leaves existing values untouched", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update("test-fg-one", { name: "Name Only" }, ACTOR);
        expect(result.category).toBe("Test Category 999");
        expect(result.unit).toBe("PCS");
    });
});

describe("fgService.list is_others filter", () => {
    test("filters by is_others boolean", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.create({ ...BASE_FG, sku: "TEST-FG-002", name: "FG Two", size: 99902, is_others: true }, ACTOR);

        const { items } = await fgService.list({ is_others: true, search: "TEST-FG-", page: 1, take: 20 });
        expect(items).toHaveLength(1);
        expect(items[0]!.slug).toBe("fg-two");
    });
});

describe("fgService.list search", () => {
    test("keeps groups contiguous by role and puts ungrouped rows last", async () => {
        const alpha = await prisma.forecastGroup.create({
            data: { name: "Alpha", name_key: "TEST-GROUP-FG-ALPHA" },
        });
        const beta = await prisma.forecastGroup.create({
            data: { name: "Beta", name_key: "TEST-GROUP-FG-BETA" },
        });
        const inputs = [
            ["TEST-FG-GRP-Z-ANCHOR", "Group Z Anchor"],
            ["TEST-FG-GRP-A-MIRROR", "Group A Mirror"],
            ["TEST-FG-GRP-B-ATOM", "Group B Atom"],
            ["TEST-FG-GRP-C-INDEPENDENT", "Group C Independent"],
            ["TEST-FG-GRP-D-NULL", "Group D Null"],
            ["TEST-FG-GRP-E-BETA", "Group E Beta"],
            ["TEST-FG-GRP-0-UNGROUPED", "Group 0 Ungrouped"],
        ] as const;
        const rows = [];
        for (const [sku, name] of inputs) {
            rows.push(await fgService.create({ ...BASE_FG, sku, name }, ACTOR));
        }
        const stored = await prisma.item.findMany({
            where: { slug: { in: rows.map((row) => row.slug) } },
            select: { id: true, sku: true },
        });
        const idBySku = new Map(stored.map((row) => [row.sku, row.id]));
        const roles = ["MAIN_BOTTLE", "VIAL", "ATOMIZER", "SINGLE", null] as const;
        for (const [index, role] of roles.entries()) {
            await prisma.finishGoodForecastParam.update({
                where: { fg_id: idBySku.get(inputs[index]![0])! },
                data: { forecast_group_id: alpha.id, forecast_role: role },
            });
        }
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: idBySku.get(inputs[5]![0])! },
            data: { forecast_group_id: beta.id, forecast_role: "MAIN_BOTTLE" },
        });

        const first = await fgService.list({
            search: "TEST-FG-GRP-",
            sortBy: "sku",
            sortOrder: "asc",
            page: 1,
            take: 4,
        });
        const second = await fgService.list({
            search: "TEST-FG-GRP-",
            sortBy: "sku",
            sortOrder: "asc",
            page: 2,
            take: 4,
        });
        const items = [...first.items, ...second.items];

        expect(items.map((item) => item.sku)).toEqual(inputs.map(([sku]) => sku));
        expect(items[0]?.forecast_group).toEqual({
            id: alpha.id,
            name: "Alpha",
            role: "MAIN_BOTTLE",
        });
        expect(items.at(-1)?.forecast_group).toBeNull();
        expect(first.total).toBe(7);
        expect(new Set(items.map((item) => item.slug)).size).toBe(7);
    });

    test("uses three database calls for one or many rows", async () => {
        await fgService.create({ ...BASE_FG, sku: "TEST-FG-CAP-1", name: "Query Cap 1" }, ACTOR);
        await fgService.create({ ...BASE_FG, sku: "TEST-FG-CAP-2", name: "Query Cap 2" }, ACTOR);
        await fgService.create({ ...BASE_FG, sku: "TEST-FG-CAP-3", name: "Query Cap 3" }, ACTOR);
        const oneRowDatabase = createCountingDatabase(prisma);
        await fgService.list(
            { search: "TEST-FG-CAP-", page: 1, take: 1 },
            oneRowDatabase.db,
        );
        const manyRowDatabase = createCountingDatabase(prisma);
        await fgService.list(
            { search: "TEST-FG-CAP-", page: 1, take: 20 },
            manyRowDatabase.db,
        );

        expect(oneRowDatabase.callCount()).toBe(3);
        expect(manyRowDatabase.callCount()).toBe(oneRowDatabase.callCount());
    });

    test("matches by SKU as well as name", async () => {
        await fgService.create({ ...BASE_FG, sku: "TEST-FG-CODEONLY", name: "Unrelated Label" }, ACTOR);

        const bySku = await fgService.list({ search: "CODEONLY", page: 1, take: 20 });
        expect(bySku.items.find((item) => item.sku === "TEST-FG-CODEONLY")).toBeDefined();

        const byName = await fgService.list({ search: "Unrelated", page: 1, take: 20 });
        expect(byName.items.find((item) => item.sku === "TEST-FG-CODEONLY")).toBeDefined();
    });
});

describe("fgService.setForecastEligibility", () => {
    test("bulk-sets is_others on the given slugs, skipping soft-deleted", async () => {
        const fg1 = await fgService.create(BASE_FG, ACTOR);
        const fg2 = await fgService.create({ ...BASE_FG, sku: "TEST-FG-002", name: "FG Two", size: 99902 }, ACTOR);
        await fgService.create({ ...BASE_FG, sku: "TEST-FG-003", name: "FG Three", size: 99903 }, ACTOR);
        await fgService.softDelete("fg-three", ACTOR);

        const result = await fgService.setForecastEligibility(
            [fg1.slug, fg2.slug, "fg-three"],
            true,
            ACTOR,
        );

        expect(result).toEqual({ affected: 2 });
        expect((await prisma.item.findFirst({ where: { slug: fg1.slug } }))?.is_others).toBe(true);
        expect((await prisma.item.findFirst({ where: { slug: fg2.slug } }))?.is_others).toBe(true);
        expect((await prisma.item.findFirst({ where: { slug: "fg-three" } }))?.is_others).toBe(false);
    });
});

describe("fgService.changeBulkStatus", () => {
    const originalTimestamp = new Date("2020-01-01T00:00:00.000Z");
    const seed = async (slug: string, status: "ACTIVE" | "NEW_LAUNCHING" = "ACTIVE", deleted_at: Date | null = null) => {
        const item = await seedItem({ sku: `TEST-${slug}`, slug, status, deleted_at });
        return prisma.item.update({
            where: { id: item.id },
            data: { updated_by: "original@test.local", updated_at: originalTimestamp },
        });
    };

    test("sets only the selected statuses that differ from the target", async () => {
        const changed = await seed("bulk-status-changed");
        const same = await seed("bulk-status-same", "NEW_LAUNCHING");
        const unselected = await seed("bulk-status-unselected");
        const request = { slugs: [changed.slug, same.slug, changed.slug], status: "NEW_LAUNCHING" as const };

        expect(await fgService.changeBulkStatus(request, ACTOR))
            .toEqual({ changed_count: 1, firstChangedSlug: changed.slug });

        const saved = await prisma.item.findUniqueOrThrow({ where: { id: changed.id } });
        expect(saved.status).toBe("NEW_LAUNCHING");
        expect(saved.updated_by).toBe(ACTOR_EMAIL);
        expect(saved.updated_at.getTime()).toBeGreaterThan(originalTimestamp.getTime());
        expect(await prisma.item.findUnique({ where: { id: same.id } })).toEqual(same);
        expect(await prisma.item.findUnique({ where: { id: unselected.id } })).toEqual(unselected);

        expect(await fgService.changeBulkStatus(request, itemActor("replay@test.local")))
            .toEqual({ changed_count: 0, firstChangedSlug: null });
        expect(await prisma.item.findUnique({ where: { id: changed.id } })).toEqual(saved);
    });

    test("refuses the entire batch when a selected product is missing or trashed", async () => {
        const live = await seed("bulk-status-live");
        const trashed = await seed("bulk-status-trashed", "ACTIVE", originalTimestamp);
        const missing = "bulk-status-missing";

        await expect(fgService.changeBulkStatus({ slugs: [live.slug, trashed.slug, missing], status: "DISCONTINUE" }, ACTOR))
            .rejects.toMatchObject({
                statusCode: 409,
                code: FG_BULK_STATUS_BLOCKED,
                details: { blocked: [
                    { slug: trashed.slug, sku: null, reason: "UNAVAILABLE" },
                    { slug: missing, sku: null, reason: "UNAVAILABLE" },
                ] },
            });

        expect(await prisma.item.findUnique({ where: { id: live.id } })).toEqual(live);
        expect(await prisma.item.findUnique({ where: { id: trashed.id } })).toEqual(trashed);
    });

    test("the second overlapping batch sees the committed status and changes nothing", async () => {
        const left = await seed("bulk-status-race-left");
        const right = await seed("bulk-status-race-right");

        const results = await Promise.all([
            fgService.changeBulkStatus({ slugs: [left.slug, right.slug], status: "DISCONTINUE" }, ACTOR),
            fgService.changeBulkStatus({ slugs: [right.slug, left.slug], status: "DISCONTINUE" }, ACTOR),
        ]);

        expect(results.map((result) => result.changed_count).sort()).toEqual([0, 2]);
        expect(await prisma.item.count({ where: {
            id: { in: [left.id, right.id] }, status: "DISCONTINUE", updated_by: ACTOR_EMAIL,
        } })).toBe(2);
    });
});

describe("fgService.changeStatus", () => {
    test("changes status to DISCONTINUE", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.changeStatus("test-fg-one", "DISCONTINUE", ACTOR);
        expect(result.status).toBe("DISCONTINUE");
    });

    test("throws 404 on unknown slug", async () => {
        await expect(fgService.changeStatus("ghost", "ACTIVE", ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("fgService.softDelete and restore", () => {
    test("softDelete sets deleted_at", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-one", ACTOR);

        const item = await prisma.item.findFirst({ where: { slug: "test-fg-one" } });
        expect(item?.deleted_at).not.toBeNull();
    });

    test("softDeleted FG not returned by detail", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-one", ACTOR);
        await expect(fgService.detail("test-fg-one")).rejects.toMatchObject({ statusCode: 404 });
    });

    test("softDeleted FG appears in trash list", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-one", ACTOR);
        const { items } = await fgService.list({
            trash: true,
            page: 1,
            take: 20,
            sortBy: "updated_at",
            sortOrder: "desc",
        });
        expect(items.some((i) => i.slug === "test-fg-one")).toBe(true);
    });

    test("restore clears deleted_at", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-one", ACTOR);
        const result = await fgService.restore("test-fg-one", ACTOR);
        expect(result.deleted_at).toBeNull();
    });
});

describe("fgService.clean", () => {
    test("deletes all trash records and returns count", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.create({ ...BASE_FG, sku: "TEST-FG-002", name: "FG Two", size: 99902 }, ACTOR);
        await fgService.softDelete("test-fg-one", ACTOR);
        await fgService.softDelete("fg-two", ACTOR);

        const { count } = await fgService.clean(ACTOR);
        expect(count).toBeGreaterThanOrEqual(2);

        const trash = await prisma.item.count({
            where: { sku: { in: ["TEST-FG-001", "TEST-FG-002"] }, deleted_at: { not: null } },
        });
        expect(trash).toBe(0);
    });

    test("returns count 0 when no trash", async () => {
        const { count } = await fgService.clean(ACTOR);
        expect(count).toBe(0);
    });
});

describe("fgService race condition", () => {
    test("parallel create with same SKU → 1 success + 1 ITEM_SKU_TAKEN 409", async () => {
        const results = await Promise.allSettled([
            fgService.create(BASE_FG, ACTOR),
            fgService.create(BASE_FG, ACTOR),
        ]);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r) => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect((rejected[0] as PromiseRejectedResult).reason)
            .toMatchObject({ statusCode: 409, code: ITEM_ERROR_CODE.ITEM_SKU_TAKEN });
    });
});

// ── exportCsv ────────────────────────────────────────────────────────────────

const mockDecimal = (n: number) => ({ toNumber: () => n });

const mockFGForExport = {
    id:          "aaaaaaaa-0000-0000-0000-000000000001",
    sku:         "EXP-001",
    slug:        "exp-001",
    name:        "Export Test FG",
    status:      "ACTIVE" as const,
    is_others:   false,
    updated_by:  "admin@test.local",
    created_at:  new Date("2026-01-01"),
    updated_at:  new Date("2026-01-02"),
    deleted_at:  null,
    category_id: 1,
    unit_id:     1,
    category:    { id: 1, name: "T-Shirt", slug: "t-shirt" },
    unit:        { id: 1, name: "PCS" },
    rm_detail:   null,
    fg_detail: {
        item_id:     "aaaaaaaa-0000-0000-0000-000000000001",
        gender:      "UNISEX" as const,
        description: null,
        size_id:     1,
        removed_at:  null,
        size:        { id: 1, size: 60 },
        forecast_param: {
            fg_id:                    "aaaaaaaa-0000-0000-0000-000000000001",
            z_value:                  mockDecimal(1.65),
            lead_time:                14,
            distribution_percentage:  mockDecimal(30),
            safety_percentage:        mockDecimal(15),
            forecast_group:           null,
            forecast_role:            null,
        },
    },
};

const baseExportQuery = {
    page: 1, take: 25,
    sortBy: "updated_at" as const,
    sortOrder: "desc" as const,
};

const parseCsvHeaders = (buf: Buffer): string[] => {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    return (text.split(/\r?\n/)[0] ?? "")
        .split(",")
        .map((h: string) => h.trim().replace(/^"|"$/g, ""));
};

type ItemDelegate = typeof prisma.item;

/**
 * Replaces the item count and read of the export with fixed rows; `restore` puts the originals back.
 * Direct assignment, as before T6: a `spyOn` on the Prisma delegate does not reach the service.
 */
const mockExportReads = () => {
    const original = { count: prisma.item.count, findMany: prisma.item.findMany };
    const setCount = (total: number): void => {
        prisma.item.count = (() => Promise.resolve(total)) as unknown as ItemDelegate["count"];
    };
    const setRows = (rows: unknown[]): void => {
        prisma.item.findMany = (() => Promise.resolve(rows)) as unknown as ItemDelegate["findMany"];
    };
    setCount(1);
    setRows([mockFGForExport]);
    return {
        setCount,
        setRows,
        restore: (): void => {
            prisma.item.count = original.count;
            prisma.item.findMany = original.findMany;
        },
    };
};

describe("exportCsv", () => {
    let mocks: ReturnType<typeof mockExportReads>;

    beforeEach(() => {
        mocks = mockExportReads();
    });

    afterEach(() => {
        mocks.restore();
    });

    it("returns Buffer with all 14 headers by default", async () => {
        const buf = await fgService.exportCsv(baseExportQuery, { includeForecast: true });
        expect(buf).toBeInstanceOf(Buffer);
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("SLUG");
        expect(headers).toContain("SKU");
        expect(headers).toContain("NAME");
        expect(headers).toContain("STATUS");
        expect(headers).toContain("UPDATED BY");
        expect(headers.length).toBe(14);

        // Header order: SLUG first
        const csv = buf.toString("utf-8");
        const headerLine = csv.split("\n")[0]!;
        expect(headerLine).toContain("SLUG,SKU,SAFETY,NAME,CATEGORY,GENDER,SIZE,UOM,DISTRIBUTION");
    });

    it("visibleColumns=sku,name — only 2 columns", async () => {
        const buf = await fgService.exportCsv(
            { ...baseExportQuery, visibleColumns: "sku,name" },
            { includeForecast: true },
        );
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers[0]).toBe("SKU");
        expect(headers[1]).toBe("NAME");
    });

    it("visibleColumns can include display-only status column", async () => {
        const buf = await fgService.exportCsv(
            { ...baseExportQuery, visibleColumns: "sku,status" },
            { includeForecast: true },
        );
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("STATUS");
        expect(headers).toHaveLength(2);
    });

    it("invalid visibleColumns keys are silently filtered out", async () => {
        const buf = await fgService.exportCsv(
            { ...baseExportQuery, visibleColumns: "sku,INVALID_KEY,name" },
            { includeForecast: true },
        );
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers).toContain("SKU");
        expect(headers).toContain("NAME");
    });

    it("includeForecast: false — 4 forecast columns absent", async () => {
        const buf = await fgService.exportCsv(baseExportQuery, { includeForecast: false });
        const headers = parseCsvHeaders(buf);
        expect(headers).not.toContain("DISTRIBUTION");
        expect(headers).not.toContain("SAFETY");
        expect(headers).not.toContain("Z VALUE");
        expect(headers).not.toContain("LEAD TIME");
    });

    it("includeForecast: true — all 4 forecast columns present", async () => {
        const buf = await fgService.exportCsv(baseExportQuery, { includeForecast: true });
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("DISTRIBUTION");
        expect(headers).toContain("SAFETY");
        expect(headers).toContain("Z VALUE");
        expect(headers).toContain("LEAD TIME");
    });

    it("throws BadRequestError 400 when count > EXPORT_MAX_ROWS", async () => {
        mocks.setCount(50_001);
        await expect(
            fgService.exportCsv(baseExportQuery, { includeForecast: true }),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("exports OTHERS column reflecting is_others", async () => {
        mocks.setRows([{ ...mockFGForExport, is_others: true }]);
        const buf = await fgService.exportCsv(
            { ...baseExportQuery, visibleColumns: "slug,sku,others" },
            { includeForecast: true },
        );
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("OTHERS");
        const lines = buf.toString("utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
        const values = (lines[1] ?? "").split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
        const obj: Record<string, string> = {};
        headers.forEach((h: string, i: number) => { obj[h] = values[i] ?? ""; });
        expect(obj["OTHERS"]).toBe("TRUE");
    });

    it("round-trip: import-compatible columns pass FGImportRowSchema", async () => {
        const buf = await fgService.exportCsv(
            {
                ...baseExportQuery,
                // only import-compatible keys — exclude display-only (status, updatedBy)
                visibleColumns: "slug,sku,safety,name,category,gender,size,uom,distribution,zValue,leadTime",
            },
            { includeForecast: true },
        );
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const lines = text.split(/\r?\n/).filter((l: string) => l.trim());
        expect(lines.length).toBeGreaterThan(1); // header + at least 1 data row

        const headers = (lines[0] ?? "").split(",").map((h: string) => h.trim().replace(/^"|"$/g, ""));
        const values  = (lines[1] ?? "").split(",").map((v: string) => v.trim().replace(/^"|"$/g, ""));
        const obj: Record<string, string> = {};
        headers.forEach((h: string, i: number) => { obj[h] = values[i] ?? ""; });

        const result = FGImportRowSchema.safeParse(obj);
        expect(result.success).toBe(true);
    });
});

describe("exportRows", () => {
    let mocks: ReturnType<typeof mockExportReads>;

    beforeEach(() => {
        mocks = mockExportReads();
    });

    afterEach(() => {
        mocks.restore();
    });

    it("returns all 14 columns by default, same shape as exportCsv", async () => {
        const data = await fgService.exportRows(baseExportQuery, { includeForecast: true });
        expect(data.columns).toHaveLength(14);
        expect(data.columns.map((c) => c.key)).toContain("slug");
        expect(data.columns[0]).toEqual({ key: "slug", label: "SLUG" });
        expect(data.rows).toHaveLength(1);
        expect(data.rows[0]).toMatchObject({ sku: mockFGForExport.sku, name: mockFGForExport.name });
    });

    it("visibleColumns=sku,name — only 2 columns, same subset as exportCsv", async () => {
        const data = await fgService.exportRows(
            { ...baseExportQuery, visibleColumns: "sku,name" },
            { includeForecast: true },
        );
        expect(data.columns.map((c) => c.key)).toEqual(["sku", "name"]);
        expect(Object.keys(data.rows[0]!).sort()).toEqual(["name", "sku"]);
    });

    it("includeForecast: false — forecast columns absent from both columns and rows", async () => {
        const data = await fgService.exportRows(baseExportQuery, { includeForecast: false });
        const keys = data.columns.map((c) => c.key);
        expect(keys).not.toContain("distribution");
        expect(keys).not.toContain("safety");
        expect(keys).not.toContain("zValue");
        expect(keys).not.toContain("leadTime");
        expect(data.rows[0]).not.toHaveProperty("distribution");
    });

    it("throws BadRequestError 400 when count > EXPORT_MAX_ROWS", async () => {
        mocks.setCount(50_001);
        await expect(
            fgService.exportRows(baseExportQuery, { includeForecast: true }),
        ).rejects.toMatchObject({ statusCode: 400 });
    });
});
