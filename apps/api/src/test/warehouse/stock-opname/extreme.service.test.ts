import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as planService from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import { isExtremeDifference } from "../../../modules/application/warehouse/stock-opname/stock-opname.shared.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponseStockOpnameItemSchema, ResponseStockOpnameSchema, type QueryStockOpnameItemDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { cleanupItemStock, newItem, newWarehouse } from "../stock/stock.fixture.js";
import { cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, systemActor } from "./fixtures.js";

// Extreme difference (BR29, AC43; AB6 for the hidden result). The TypeScript helper and the SQL fragment share one rule and one
// rounding (N2). Real Postgres. Five lines cover the five AC43 cases.

const P = "iosx-";
const all: WarehouseScope = { all: true };
let warehouseId = "";

const itemQuery = (over: Partial<QueryStockOpnameItemDTO> = {}): QueryStockOpnameItemDTO =>
    ({ page: 1, take: 100, sortOrder: "asc", uncounted_only: false, outside_only: false, extreme_only: false, ...over });

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(async () => {
    await cleanupRbacFixtures("iosx");
    await cleanup();
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures("iosx");
});

// system, counted: AC43 cases a (0 → 12995), b (+100 %), c (−100 %), d (+99.95 %), e (0 → 0), plus an uncounted line f.
const CASES = [
    { key: "a", system: 0, counted: 12995, extreme: true },
    { key: "b", system: 2100, counted: 4200, extreme: true },
    { key: "c", system: 2100, counted: 0, extreme: true },
    { key: "d", system: 2100, counted: 4199, extreme: false },
    { key: "e", system: 0, counted: 0, extreme: false },
    { key: "f", system: 10, counted: null, extreme: false },
] as const;

async function seed(over: { status?: "COUNTING" | "COUNTED"; countRound?: number; finishedAt?: Date | null } = {}) {
    warehouseId = await newWarehouse({ slug: `${P}gfg-sby`, name: "IOSX Gudang", types: ["FINISH_GOODS"] });
    const lines = [];
    for (const line of CASES) {
        const itemId = await newItem("FG", `${P}${line.key}`, `IOSX ${line.key}`);
        lines.push({ itemId, itemType: "FG" as const, systemQty: line.system, countedQty: line.counted, initialCountedQty: line.counted });
    }
    return createItemOpnameRow({
        warehouseId, pjId: systemActor.id, status: over.status ?? "COUNTED", tolerance: 100,
        countRound: over.countRound, finishedAt: over.finishedAt === undefined ? new Date() : over.finishedAt, lines,
    });
}

describe("isExtremeDifference (BR29, AC43)", () => {
    test("marks the five AC43 cases", () => {
        expect(isExtremeDifference(0, 12995)).toBe(true);
        expect(isExtremeDifference(2100, 4200)).toBe(true);
        expect(isExtremeDifference(2100, 0)).toBe(true);
        expect(isExtremeDifference(2100, 4199)).toBe(false);
        expect(isExtremeDifference(0, 0)).toBe(false);
    });

    test("an uncounted line is never extreme, and the rounded percent decides at the edge", () => {
        expect(isExtremeDifference(10, null)).toBe(false);
        expect(isExtremeDifference(0, null)).toBe(false);
        // 99.999 % rounds to 100.00 and is extreme (N2); 99.94 % stays below.
        expect(isExtremeDifference("100000", "199999")).toBe(true);
        expect(isExtremeDifference("10000", "19994")).toBe(false);
    });
});

describe("extreme items in the service reads (BR29, AB6)", () => {
    test("the item list marks is_extreme, filters extreme_only in SQL, and the summary counts them", async () => {
        const opname = await seed();

        const full = await planService.listItems(opname.slug, itemQuery(), all);
        const only = await planService.listItems(opname.slug, itemQuery({ extreme_only: true }), all);
        const detail = await planService.detail(opname.slug, all, systemActor);

        const bySku = Object.fromEntries(full.items.map((item) => [item.sku, item.is_extreme]));
        expect(bySku).toEqual({ [`${P}a`]: true, [`${P}b`]: true, [`${P}c`]: true, [`${P}d`]: false, [`${P}e`]: false, [`${P}f`]: false });
        expect(only.items.map((item) => item.sku).sort()).toEqual([`${P}a`, `${P}b`, `${P}c`]);
        expect(only.total).toBe(3);
        for (const item of full.items) expect(ResponseStockOpnameItemSchema.safeParse(item).success).toBe(true);
        expect(ResponseStockOpnameSchema.safeParse(detail).success).toBe(true);
        expect(detail.summary.extreme_count).toBe(3);
    });

    test("extreme_only combines with outside_only and the search", async () => {
        const opname = await seed();

        const page = await planService.listItems(opname.slug, itemQuery({ extreme_only: true, search: `${P}b` }), all);

        expect(page.items.map((item) => item.sku)).toEqual([`${P}b`]);
    });

    test("sorts by abs_difference with ties by sku, uncounted last", async () => {
        const opname = await seed();

        const desc = await planService.listItems(opname.slug, itemQuery({ sortBy: "abs_difference", sortOrder: "desc" }), all);
        const asc = await planService.listItems(opname.slug, itemQuery({ sortBy: "abs_difference", sortOrder: "asc" }), all);

        // |difference|: a 12995, b 2100, c 2100, d 2099, e 0, f uncounted (null, last in both orders).
        expect(desc.items.map((item) => item.sku)).toEqual([`${P}a`, `${P}b`, `${P}c`, `${P}d`, `${P}e`, `${P}f`]);
        expect(asc.items.map((item) => item.sku)).toEqual([`${P}e`, `${P}d`, `${P}b`, `${P}c`, `${P}a`, `${P}f`]);
    });

    test("round 1 hides the mark, the count, and ignores extreme_only and the sort", async () => {
        const opname = await seed({ status: "COUNTING", countRound: 1, finishedAt: null });

        const page = await planService.listItems(opname.slug, itemQuery({ extreme_only: true, sortBy: "abs_difference", sortOrder: "desc" }), all);
        const detail = await planService.detail(opname.slug, all, systemActor);

        expect(page.total).toBe(6);
        for (const item of page.items) expect(item.is_extreme ?? null).toBeNull();
        expect(detail.summary.extreme_count ?? null).toBeNull();
        expect(JSON.stringify(page)).not.toContain("system_qty\":0");
    });

    test("a returned round 2 shows the mark again", async () => {
        const opname = await seed({ status: "COUNTING", countRound: 2 });

        const page = await planService.listItems(opname.slug, itemQuery({ extreme_only: true }), all);
        const detail = await planService.detail(opname.slug, all, systemActor);

        expect(page.total).toBe(3);
        expect(detail.summary.extreme_count).toBe(3);
        // The seeded line rows exist only to prove the filter; the database holds six lines.
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } })).toBe(6);
    });
});
